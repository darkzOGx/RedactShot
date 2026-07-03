import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeCropRect, filterDomWordsToRegion } from '../src/snip.js';

const backgroundJs = readFileSync(new URL('../src/background.js', import.meta.url), 'utf8');
assert.equal(
  backgroundJs.includes('fetch('),
  false,
  'background service worker must not use fetch (CSP connect-src self blocks data: URLs and the worker must stay network-silent)'
);
assert.ok(
  backgroundJs.includes('__redactshotTest'),
  'background service worker should expose the SW-only e2e test hook'
);

assert.deepEqual(
  computeCropRect(
    { x: 10, y: 20, w: 300, h: 150 },
    { width: 800, height: 600 },
    800,
    600
  ),
  { x: 10, y: 20, w: 300, h: 150 },
  'computeCropRect should keep CSS and image pixels identical at dpr 1'
);

assert.deepEqual(
  computeCropRect(
    { x: 10, y: 20, w: 100, h: 80 },
    { width: 800, height: 600 },
    1600,
    1200
  ),
  { x: 20, y: 40, w: 200, h: 160 },
  'computeCropRect should scale regions to device pixels'
);

assert.deepEqual(
  computeCropRect(
    { x: 100, y: 50, w: 200, h: 100 },
    { width: 1519, height: 800 },
    3038,
    1600
  ),
  { x: 200, y: 100, w: 400, h: 200 },
  'computeCropRect should use viewport dimensions instead of document or scrollbar math'
);

assert.deepEqual(
  computeCropRect(
    { x: -10, y: 90, w: 30, h: 20 },
    { width: 100, height: 100 },
    200,
    200
  ),
  { x: 0, y: 180, w: 40, h: 20 },
  'computeCropRect should clamp selections to image bounds'
);

assert.deepEqual(
  computeCropRect(
    { x: 10, y: 10, w: 0.1, h: 0.1 },
    { width: 1000, height: 1000 },
    1000,
    1000
  ),
  { x: 10, y: 10, w: 1, h: 1 },
  'computeCropRect should keep output dimensions at least one pixel'
);

const filtered = filterDomWordsToRegion([
  { text: 'inside', x: 110, y: 60, w: 20, h: 10 },
  { text: 'outside', x: 250, y: 60, w: 10, h: 10 },
  { text: 'partial', x: 90, y: 70, w: 20, h: 10 },
  { text: 'below', x: 110, y: 140, w: 20, h: 10 }
], { x: 100, y: 50, w: 100, h: 80 });

assert.deepEqual(
  filtered.map((word) => ({ text: word.text, x: word.x, y: word.y, w: word.w, h: word.h })),
  [
    { text: 'inside', x: 10, y: 10, w: 20, h: 10 },
    { text: 'partial', x: -10, y: 20, w: 20, h: 10 }
  ],
  'filterDomWordsToRegion should keep overlapping words and translate them relative to the region'
);

console.log('snip tests passed');
