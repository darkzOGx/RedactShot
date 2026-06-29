import assert from 'node:assert/strict';
import fs from 'node:fs';

const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
assert.equal(manifest.manifest_version, 3, 'Manifest must be MV3');
assert.deepEqual(manifest.permissions, ['activeTab', 'scripting', 'clipboardWrite'], 'Permissions must stay minimal');
assert.ok(!manifest.host_permissions, 'Do not add host_permissions');
assert.ok(!JSON.stringify(manifest).includes('<all_urls>'), 'Do not add all_urls');
assert.ok(manifest.content_security_policy.extension_pages.includes("connect-src 'self'"), 'CSP must prevent remote connections from extension pages');
console.log('manifest audit passed');
