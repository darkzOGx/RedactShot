import assert from 'node:assert/strict';
import { dedupeWords, maxCapturedCssHeight, planScrollSteps } from '../src/fullPage.js';

assert.deepEqual(planScrollSteps(800, 1000, 5000), [0], 'short pages should capture one viewport');
assert.deepEqual(planScrollSteps(3000, 1000, 5000), [0, 1000, 2000], 'exact multiples should end at the last full viewport');
assert.deepEqual(planScrollSteps(2500, 1000, 5000), [0, 1000, 1500], 'non-multiples should include a final clamped step');
assert.deepEqual(planScrollSteps(50000, 1000, 3000), [0, 1000, 2000], 'capture cap should limit scroll steps');

assert.equal(maxCapturedCssHeight(1000, 1), 100000, 'dpr 1 max captured height should use the device-pixel area budget');
assert.equal(maxCapturedCssHeight(1000, 2), 25000, 'dpr 2 max captured height should account for both axes of device scale');

assert.deepEqual(
  dedupeWords([
    { text: 'token', x: 10.2, y: 20.4, w: 30, h: 10 },
    { text: 'token', x: 10.4, y: 20.49, w: 30, h: 10 },
    { text: 'token', x: 10.2, y: 21.6, w: 30, h: 10 },
    { text: 'email', x: 10.2, y: 20.4, w: 30, h: 10 }
  ]).map((word) => `${word.text}:${Math.round(word.x)}:${Math.round(word.y)}`),
  ['token:10:20', 'token:10:22', 'email:10:20'],
  'dedupeWords should drop exact rounded dupes and keep distinct words'
);

console.log('full-page tests passed');
