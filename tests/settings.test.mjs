import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as settings from '../src/settings.js';

const { DEFAULT_SETTINGS, mergeSettings, OCR_LANGUAGE_DEFS } = settings;

assert.equal(DEFAULT_SETTINGS.ocrLanguage, 'eng', 'default OCR language should be English');
assert.equal(mergeSettings({}).ocrLanguage, 'eng', 'mergeSettings should fill default OCR language');
assert.equal(mergeSettings({ ocrLanguage: 'eng+spa' }).ocrLanguage, 'eng+spa', 'mergeSettings should preserve OCR language overrides');
assert.ok(Array.isArray(OCR_LANGUAGE_DEFS), 'OCR_LANGUAGE_DEFS should be exported');

for (const language of OCR_LANGUAGE_DEFS) {
  assert.match(language.key, /^eng(\+(spa|fra|deu|por))?$/, `${language.key} should be an allowed bundled OCR language`);
  const components = language.key.split('+').filter((component) => component !== 'eng');
  for (const component of components) {
    assert.ok(
      existsSync(new URL(`../vendor/tesseract/lang/${component}.traineddata.gz`, import.meta.url)),
      `${component} OCR language pack should be vendored`
    );
  }
}

console.log('settings tests passed');
