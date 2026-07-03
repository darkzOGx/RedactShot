import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const root = fileURLToPath(new URL('../', import.meta.url));
const outputPath = path.join(root, 'redactshot-webstore.zip');
const allowlistFiles = [
  'manifest.json',
  'popup.html',
  'options.html',
  'onboarding.html',
  'review.html'
];
const allowlistDirs = [
  'src',
  'styles',
  'vendor',
  'assets/icons'
];
const crcTable = buildCrcTable();

runManifestAudit();
const files = collectPackageFiles();
const zip = buildZip(files);
fs.writeFileSync(outputPath, zip);
console.log(`package complete: ${files.length} files, ${formatBytes(zip.length)} written to ${path.basename(outputPath)}`);

function runManifestAudit() {
  const result = spawnSync(process.execPath, ['tools/audit-manifest.mjs'], {
    cwd: root,
    stdio: 'inherit'
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exit(result.status || 1);
  }
}

function collectPackageFiles() {
  const files = [];
  for (const file of allowlistFiles) {
    const absolute = path.join(root, file);
    if (!fs.statSync(absolute).isFile()) throw new Error(`Missing package file: ${file}`);
    files.push(normalizeZipPath(file));
  }
  for (const dir of allowlistDirs) {
    collectDirectory(dir, files);
  }
  return [...new Set(files)].sort((a, b) => a.localeCompare(b));
}

function collectDirectory(relativeDir, files) {
  const absoluteDir = path.join(root, relativeDir);
  const entries = fs.readdirSync(absoluteDir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const relativePath = path.join(relativeDir, entry.name);
    if (entry.isDirectory()) {
      collectDirectory(relativePath, files);
    } else if (entry.isFile()) {
      files.push(normalizeZipPath(relativePath));
    }
  }
}

function buildZip(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    const absolute = path.join(root, ...file.split('/'));
    const data = fs.readFileSync(absolute);
    const compressed = deflateRawSync(data);
    const stats = fs.statSync(absolute);
    const { dosTime, dosDate } = dateToDos(stats.mtime);
    const crc = crc32(data);
    const name = Buffer.from(file, 'utf8');
    const localHeader = createLocalHeader({ name, crc, compressed, data, dosTime, dosDate });
    const centralHeader = createCentralHeader({ name, crc, compressed, data, dosTime, dosDate, offset });

    localParts.push(localHeader, name, compressed);
    centralParts.push(centralHeader, name);
    offset += localHeader.length + name.length + compressed.length;
  }

  const centralOffset = offset;
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = createEndOfCentralDirectory(files.length, centralSize, centralOffset);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

function createLocalHeader({ name, crc, compressed, data, dosTime, dosDate }) {
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(0, 6);
  header.writeUInt16LE(8, 8);
  header.writeUInt16LE(dosTime, 10);
  header.writeUInt16LE(dosDate, 12);
  header.writeUInt32LE(crc, 14);
  header.writeUInt32LE(compressed.length, 18);
  header.writeUInt32LE(data.length, 22);
  header.writeUInt16LE(name.length, 26);
  header.writeUInt16LE(0, 28);
  return header;
}

function createCentralHeader({ name, crc, compressed, data, dosTime, dosDate, offset }) {
  const header = Buffer.alloc(46);
  header.writeUInt32LE(0x02014b50, 0);
  header.writeUInt16LE(20, 4);
  header.writeUInt16LE(20, 6);
  header.writeUInt16LE(0, 8);
  header.writeUInt16LE(8, 10);
  header.writeUInt16LE(dosTime, 12);
  header.writeUInt16LE(dosDate, 14);
  header.writeUInt32LE(crc, 16);
  header.writeUInt32LE(compressed.length, 20);
  header.writeUInt32LE(data.length, 24);
  header.writeUInt16LE(name.length, 28);
  header.writeUInt16LE(0, 30);
  header.writeUInt16LE(0, 32);
  header.writeUInt16LE(0, 34);
  header.writeUInt16LE(0, 36);
  header.writeUInt32LE(0, 38);
  header.writeUInt32LE(offset, 42);
  return header;
}

function createEndOfCentralDirectory(fileCount, centralSize, centralOffset) {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(fileCount, 8);
  end.writeUInt16LE(fileCount, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(centralOffset, 16);
  end.writeUInt16LE(0, 20);
  return end;
}

function dateToDos(date) {
  const year = Math.max(1980, date.getFullYear());
  return {
    dosTime: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    dosDate: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  };
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let i = 0; i < table.length; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
}

function normalizeZipPath(relativePath) {
  return relativePath.split(path.sep).join('/');
}

function formatBytes(size) {
  const mb = size / 1024 / 1024;
  return `${mb.toFixed(2)} MB`;
}
