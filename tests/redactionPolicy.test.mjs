import assert from 'node:assert/strict';
import { pixelateMaskAlpha, shouldSolidMaskPixelateBox } from '../src/redactionPolicy.js';

assert.equal(shouldSolidMaskPixelateBox({ w: 90, h: 18 }), true);
assert.equal(shouldSolidMaskPixelateBox({ w: 240, h: 28 }), true);
assert.equal(shouldSolidMaskPixelateBox({ w: 240, h: 42 }), false);
assert.ok(pixelateMaskAlpha({ w: 240, h: 28 }) >= 0.9, 'pixelate mask should be strong enough for single-line text');
assert.ok(pixelateMaskAlpha({ w: 240, h: 42 }) >= 0.7, 'pixelate mask should have meaningful alpha for multi-line boxes');

console.log('redaction policy tests passed');
