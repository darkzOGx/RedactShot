import assert from 'node:assert/strict';
import { detectSensitive } from '../src/detector.js';
import { extractOcrWords } from '../src/ocrWords.js';

const tsv = [
  'level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext',
  '1\t1\t0\t0\t0\t0\t0\t0\t800\t600\t-1\t',
  '5\t1\t1\t1\t1\t1\t40\t52\t48\t18\t95\tEmail',
  '5\t1\t1\t1\t1\t2\t100\t52\t260\t18\t92\tdiego_volkov63@protonmail.com',
  '5\t1\t1\t1\t2\t1\t40\t92\t42\t18\t96\tSSN',
  '5\t1\t1\t1\t2\t2\t100\t92\t118\t18\t94\t518-27-2747',
  '5\t1\t1\t1\t3\t1\t40\t132\t34\t18\t96\tVisa',
  '5\t1\t1\t1\t3\t2\t100\t132\t48\t18\t96\t4242',
  '5\t1\t1\t1\t3\t3\t158\t132\t48\t18\t96\t4242',
  '5\t1\t1\t1\t3\t4\t216\t132\t48\t18\t96\t4242',
  '5\t1\t1\t1\t3\t5\t274\t132\t48\t18\t96\t4242',
  '5\t1\t1\t1\t4\t1\t40\t172\t28\t18\t96\tAPI',
  '5\t1\t1\t1\t4\t2\t78\t172\t30\t18\t96\tkey',
  '5\t1\t1\t1\t4\t3\t118\t172\t310\t18\t91\tsk_live_3d32f28ff3c329d17cde5223b695b74b'
].join('\n');

const words = extractOcrWords({ data: { tsv } });
const boxes = detectSensitive(words);

assert.equal(words.length, 12);
assert.ok(boxes.some((box) => box.type === 'EMAIL'), 'TSV OCR words should detect emails');
assert.ok(boxes.some((box) => box.type === 'SSN'), 'TSV OCR words should detect SSNs');
assert.ok(boxes.some((box) => box.type === 'CARD'), 'TSV OCR words should detect split cards');
assert.ok(boxes.some((box) => box.type === 'API_KEY'), 'TSV OCR words should detect API keys');

const emailWord = words.find((word) => word.text.includes('@'));
assert.deepEqual(
  { x: emailWord.x, y: emailWord.y, w: emailWord.w, h: emailWord.h, confidence: emailWord.confidence },
  { x: 100, y: 52, w: 260, h: 18, confidence: 0.92 }
);

const headerlessTsv = [
  '1\t1\t0\t0\t0\t0\t0\t0\t1280\t900\t-1\t',
  '5\t1\t1\t2\t1\t1\t49\t141\t47\t13\t91.687508\tEmail',
  '5\t1\t1\t2\t1\t2\t108\t141\t286\t17\t64.527382\tdiego_volkov63@protonmail.com'
].join('\n');

const headerlessWords = extractOcrWords({ data: { tsv: headerlessTsv } });
assert.equal(headerlessWords.length, 2);
assert.ok(detectSensitive(headerlessWords).some((box) => box.type === 'EMAIL'), 'headerless TSV should detect emails');

console.log('ocr word extraction tests passed');
