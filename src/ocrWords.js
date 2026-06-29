export function extractOcrWords(result) {
  const data = result?.data || {};
  const nativeWords = normalizeNativeWords(data.words || []);
  if (nativeWords.length) return nativeWords;
  return parseTsvWords(data.tsv || '');
}

const TSV_HEADERS = ['level', 'page_num', 'block_num', 'par_num', 'line_num', 'word_num', 'left', 'top', 'width', 'height', 'conf', 'text'];

function normalizeNativeWords(words) {
  if (!Array.isArray(words)) return [];
  return words
    .map((word) => {
      const bbox = word.bbox || {};
      const x0 = bbox.x0 ?? bbox.left ?? 0;
      const y0 = bbox.y0 ?? bbox.top ?? 0;
      const x1 = bbox.x1 ?? (x0 + (bbox.width || 0));
      const y1 = bbox.y1 ?? (y0 + (bbox.height || 0));
      return {
        text: word.text,
        x: x0,
        y: y0,
        w: x1 - x0,
        h: y1 - y0,
        confidence: normalizeConfidence(word.confidence),
        source: 'ocr'
      };
    })
    .filter(isUsableWord);
}

function parseTsvWords(tsv) {
  const lines = String(tsv || '').split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];

  const firstLine = lines[0].split('\t');
  const hasHeader = firstLine.includes('level') && firstLine.includes('text');
  const headers = hasHeader ? firstLine : TSV_HEADERS;
  const rows = hasHeader ? lines.slice(1) : lines;

  return rows
    .map((line) => rowFromTsvLine(headers, line))
    .filter((row) => row.level === '5')
    .map((row) => ({
      text: row.text,
      x: parseNumber(row.left),
      y: parseNumber(row.top),
      w: parseNumber(row.width),
      h: parseNumber(row.height),
      confidence: normalizeConfidence(row.conf),
      source: 'ocr'
    }))
    .filter(isUsableWord);
}

function rowFromTsvLine(headers, line) {
  const cells = String(line || '').split('\t');
  const row = {};
  headers.forEach((header, index) => {
    row[header] = index === headers.length - 1 ? cells.slice(index).join('\t') : cells[index];
  });
  return row;
}

function parseNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function normalizeConfidence(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0.7;
  return number > 1 ? number / 100 : number;
}

function isUsableWord(word) {
  return Boolean(String(word.text || '').trim()) && word.w > 0 && word.h > 0;
}
