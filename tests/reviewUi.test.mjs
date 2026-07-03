import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../review.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../styles/review.css', import.meta.url), 'utf8');
const reviewJs = readFileSync(new URL('../src/review.js', import.meta.url), 'utf8');
const detectDomWordsBody = reviewJs.match(/function\s+detectDomWords\(\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';

assert.equal(html.includes('class="traffic"'), false, 'review UI should not render inert window-control dots');
assert.equal(/\.traffic\b/.test(css), false, 'review UI should not keep unused traffic-dot styles');
assert.ok(
  /aggressiveOcr:\s*true/.test(detectDomWordsBody),
  'DOM scan should use the same safety fallbacks as OCR scan'
);
assert.ok(
  reviewJs.includes('buildTypeGroups') && reviewJs.includes('group-header'),
  'review UI should render detected-item group controls'
);
assert.ok(
  /\.group-header\b/.test(css),
  'review UI should style detected-item group controls'
);
assert.ok(
  /setGroupSelection\(/.test(reviewJs),
  'review UI should wire group selection controls'
);

assert.ok(
  reviewJs.includes('resize-handle'),
  'review UI should render resize handles'
);
assert.ok(
  /\.resize-handle\b/.test(css),
  'review UI should style resize handles'
);
assert.ok(
  reviewJs.includes('meta?.truncated') || reviewJs.includes('meta && state.capture.meta.truncated'),
  'review UI should surface truncated full-page captures'
);

console.log('review UI tests passed');
