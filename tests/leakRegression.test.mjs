import assert from 'node:assert/strict';
import { detectSensitive } from '../src/detector.js';

function covers(box, target, tolerance = 4) {
  return box.x <= target.x + tolerance
    && box.y <= target.y + tolerance
    && box.x + box.w >= target.x + target.w - tolerance
    && box.y + box.h >= target.y + target.h - tolerance;
}

function findCoveringBox(boxes, type, target, predicate = () => true) {
  return boxes.find((box) => box.type === type && predicate(box) && covers(box, target));
}

function employeeRowWords(row, y) {
  return [
    { text: row.first, x: 0, y, w: 50, h: 14 },
    { text: row.last, x: 58, y, w: 80, h: 14 },
    { text: row.ssn, x: 200, y, w: 100, h: 14 },
    { text: row.email, x: 350, y, w: 220, h: 14 },
    { text: row.area, x: 620, y, w: 50, h: 14 },
    { text: row.phone, x: 678, y, w: 80, h: 14 },
    { text: row.salary, x: 820, y, w: 80, h: 14 }
  ];
}

const employeeTableWords = [
  { text: 'Name', x: 0, y: 0, w: 42, h: 14 },
  { text: 'SSN', x: 180, y: 0, w: 30, h: 14 },
  { text: 'Email', x: 340, y: 0, w: 42, h: 14 },
  { text: 'Phone', x: 620, y: 0, w: 50, h: 14 },
  { text: 'Salary', x: 820, y: 0, w: 60, h: 14 }
];
for (let index = 0; index < 11; index += 1) {
  employeeTableWords.push(...employeeRowWords({
    first: `User${index}`,
    last: 'Example',
    ssn: `612-4${index}-10${index}2`,
    email: `user${index}@example.com`,
    area: '(276)',
    phone: `723-39${String(index).padStart(2, '0')}`,
    salary: `$${100 + index},582`
  }, 32 + index * 48));
}
const amaraY = 32 + 11 * 48;
employeeTableWords.push(...employeeRowWords({
  first: 'Amara',
  last: 'Sharma',
  ssn: '697-19-5169',
  email: 'amara_sharma97@fastmail.io',
  area: '(803)',
  phone: '773-0215',
  salary: '$163,582'
}, amaraY));

const employeeBoxes = detectSensitive(employeeTableWords, { aggressiveOcr: true });
const tableSource = (box) => String(box.source || '').startsWith('ocr-table');
for (const [type, target] of [
  ['NAME', { x: 0, y: amaraY, w: 138, h: 14 }],
  ['SSN', { x: 200, y: amaraY, w: 100, h: 14 }],
  ['EMAIL', { x: 350, y: amaraY, w: 220, h: 14 }],
  ['PHONE', { x: 620, y: amaraY, w: 138, h: 14 }],
  ['SALARY', { x: 820, y: amaraY, w: 80, h: 14 }]
]) {
  assert.ok(
    findCoveringBox(employeeBoxes, type, target, tableSource),
    `long employee tables should redact the bottom row ${type} cell using the table fallback`
  );
}

const transcriptBoxes = detectSensitive([
  { text: 'Agent:', x: 0, y: 0, w: 50, h: 14 },
  { text: 'A', x: 60, y: 0, w: 10, h: 14 },
  { text: 'temp', x: 80, y: 0, w: 40, h: 14 },
  { text: 'password', x: 130, y: 0, w: 80, h: 14 },
  { text: 'tmp', x: 220, y: 0, w: 28, h: 14 },
  { text: '9401218a', x: 250, y: 0, w: 75, h: 14 },
  { text: 'was', x: 335, y: 0, w: 30, h: 14 },
  { text: 'sent', x: 375, y: 0, w: 35, h: 14 }
], { aggressiveOcr: true });
const splitTmpBox = findCoveringBox(
  transcriptBoxes,
  'SECRET',
  { x: 220, y: 0, w: 105, h: 14 },
  (box) => box.w <= 140
);
assert.ok(splitTmpBox, 'split temp-password tokens should be redacted as a focused secret value');

const logBoxes = detectSensitive([
  { text: '[2026-07-21', x: 0, y: 0, w: 96, h: 14 },
  { text: '15:30:50]', x: 102, y: 0, w: 76, h: 14 },
  { text: 'INFO', x: 184, y: 0, w: 40, h: 14 },
  { text: 'user=ingrid.nguyen@internal', x: 232, y: 0, w: 220, h: 14 },
  { text: 'ip=192.168.1.1', x: 462, y: 0, w: 120, h: 14 },
  { text: 'mac=00:1A:2B:3C:4D:5E', x: 592, y: 0, w: 210, h: 14 },
  { text: 'ession=741fe1b97f06ae15', x: 812, y: 0, w: 200, h: 14 },
  { text: 'action=download', x: 1022, y: 0, w: 130, h: 14 },
  { text: 'oken=', x: 1162, y: 0, w: 46, h: 14 },
  { text: '8c2a35bc453ceb7c9db913c3', x: 1212, y: 0, w: 230, h: 14 }
], { aggressiveOcr: true });
assert.ok(findCoveringBox(logBoxes, 'EMAIL', { x: 232, y: 0, w: 220, h: 14 }), 'raw log user= email spans should be redacted');
assert.ok(findCoveringBox(logBoxes, 'IP', { x: 462, y: 0, w: 120, h: 14 }), 'raw log ip= spans should be redacted');
assert.ok(findCoveringBox(logBoxes, 'MAC', { x: 592, y: 0, w: 210, h: 14 }), 'raw log mac= spans should be redacted');
assert.ok(findCoveringBox(logBoxes, 'TOKEN', { x: 812, y: 0, w: 200, h: 14 }), 'raw log clipped session spans should be redacted');
assert.ok(findCoveringBox(logBoxes, 'TOKEN', { x: 1162, y: 0, w: 280, h: 14 }), 'raw log clipped oken= spans should include the key fragment and value');

const passportBoxes = detectSensitive([
  { text: 'Passport', x: 0, y: 0, w: 70, h: 14 },
  { text: 'No.', x: 80, y: 0, w: 28, h: 14 },
  { text: 'W113015', x: 200, y: 0, w: 65, h: 14 },
  { text: '47', x: 270, y: 0, w: 20, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(passportBoxes, 'GOV_ID', { x: 200, y: 0, w: 90, h: 14 }),
  'label/value expansion should cover the whole split passport value cell'
);


const wrappedSsnBoxes = detectSensitive([
  { text: 'Customer:', x: 0, y: 0, w: 70, h: 14 },
  { text: 'Sure,', x: 80, y: 0, w: 40, h: 14 },
  { text: 'SSN', x: 130, y: 0, w: 30, h: 14 },
  { text: 'ends', x: 0, y: 48, w: 34, h: 14 },
  { text: 'in', x: 42, y: 48, w: 14, h: 14 },
  { text: '9153.', x: 64, y: 48, w: 46, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(wrappedSsnBoxes, 'SSN', { x: 0, y: 48, w: 110, h: 14 }, (box) => String(box.source || '').includes('continuation')),
  'line continuation shield should redact wrapped SSN last-four prose after Customer: Sure, SSN'
);

const wrappedSshBoxes = detectSensitive([
  { text: 'SSH', x: 300, y: 0, w: 30, h: 14 },
  { text: 'fingerprint', x: 340, y: 0, w: 82, h: 14 },
  { text: 'SHA256:u2RzQX9tbA1bC2dE3fG4hI5jK6lM7n', x: 430, y: 0, w: 470, h: 14 },
  { text: '44b3456b', x: 0, y: 48, w: 76, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(wrappedSshBoxes, 'SECRET', { x: 0, y: 48, w: 76, h: 14 }, (box) => String(box.source || '').includes('continuation')),
  'line continuation shield should redact wrapped SSH fingerprint tail even when it restarts at the left edge'
);

const wrappedTokenBoxes = detectSensitive([
  { text: 'token=6d3ea97bc41d2fd958cd3ae3fdf92c', x: 520, y: 0, w: 380, h: 14 },
  { text: 'a074cf498175293d29', x: 0, y: 48, w: 170, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(wrappedTokenBoxes, 'TOKEN', { x: 0, y: 48, w: 170, h: 14 }, (box) => String(box.source || '').includes('continuation')),
  'line continuation shield should redact bare hex credential/token tails that wrap after a sensitive key/value line'
);

const splitPhoneTableBoxes = detectSensitive([
  { text: 'Name', x: 0, y: 0, w: 42, h: 14 },
  { text: 'SSN', x: 180, y: 0, w: 30, h: 14 },
  { text: 'Email', x: 340, y: 0, w: 42, h: 14 },
  { text: 'Phone', x: 620, y: 0, w: 50, h: 14 },
  { text: 'Salary', x: 820, y: 0, w: 60, h: 14 },
  { text: 'Amara', x: 0, y: 640, w: 50, h: 14 },
  { text: 'Sharma', x: 58, y: 640, w: 70, h: 14 },
  { text: '697-19-5169', x: 180, y: 640, w: 110, h: 14 },
  { text: 'amara_sharma97@fastmail.io', x: 340, y: 640, w: 220, h: 14 },
  { text: '(803)', x: 620, y: 640, w: 50, h: 14 },
  { text: '472-', x: 678, y: 640, w: 40, h: 14 },
  { text: '$163,582', x: 820, y: 640, w: 80, h: 14 },
  { text: '0215', x: 620, y: 658, w: 42, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(splitPhoneTableBoxes, 'PHONE', { x: 620, y: 658, w: 42, h: 14 }, (box) => String(box.source || '').includes('continuation')),
  'table continuation shield should redact a phone tail split onto the next OCR line near the bottom edge'
);


const headerlessEmployeeBoxes = detectSensitive([
  { text: 'Caleb', x: 0, y: 0, w: 50, h: 14 },
  { text: 'Sharma', x: 58, y: 0, w: 70, h: 14 },
  { text: '142-37-', x: 180, y: 0, w: 72, h: 14 },
  { text: '8280', x: 180, y: 18, w: 42, h: 14 },
  { text: 'calebsharma62@protonmail', x: 340, y: 0, w: 230, h: 14 },
  { text: 'com', x: 574, y: 0, w: 30, h: 14 },
  { text: '(972)', x: 620, y: 0, w: 50, h: 14 },
  { text: '655-', x: 678, y: 0, w: 40, h: 14 },
  { text: '6289', x: 620, y: 18, w: 42, h: 14 },
  { text: '$192,925', x: 820, y: 0, w: 80, h: 14 }
], { aggressiveOcr: true });
for (const [type, target] of [
  ['NAME', { x: 0, y: 0, w: 128, h: 14 }],
  ['SSN', { x: 180, y: 0, w: 72, h: 32 }],
  ['EMAIL', { x: 340, y: 0, w: 264, h: 14 }],
  ['PHONE', { x: 620, y: 0, w: 98, h: 32 }],
  ['SALARY', { x: 820, y: 0, w: 80, h: 14 }]
]) {
  assert.ok(
    findCoveringBox(headerlessEmployeeBoxes, type, target, (box) => String(box.source || '').includes('employee') || String(box.source || '').includes('continuation') || String(box.source || '').includes('line-window')),
    `headerless employee row fallback should redact ${type} even when the table header is outside the captured viewport`
  );
}

const labeledAmexBoxes = detectSensitive([
  { text: 'Amex', x: 0, y: 0, w: 42, h: 14 },
  { text: 'card', x: 50, y: 0, w: 34, h: 14 },
  { text: '3000', x: 180, y: 0, w: 42, h: 14 },
  { text: '074802', x: 230, y: 0, w: 62, h: 14 },
  { text: '32591', x: 300, y: 0, w: 52, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(labeledAmexBoxes, 'CARD', { x: 180, y: 0, w: 172, h: 14 }, (box) => String(box.source || '').includes('label')),
  'labeled card fallback should redact card values even when Luhn/network validation fails'
);

const addressCellBoxes = detectSensitive([
  { text: 'Address', x: 0, y: 0, w: 70, h: 14 },
  { text: '4173', x: 180, y: 0, w: 42, h: 14 },
  { text: 'Oakview', x: 230, y: 0, w: 68, h: 14 },
  { text: 'Raleigh,', x: 180, y: 18, w: 68, h: 14 },
  { text: 'NC', x: 256, y: 18, w: 22, h: 14 },
  { text: '12176', x: 286, y: 18, w: 50, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(addressCellBoxes, 'ADDRESS', { x: 180, y: 0, w: 156, h: 32 }, (box) => String(box.source || '').includes('label') || String(box.source || '').includes('continuation')),
  'label/value cell fallback should cover the whole wrapped address value cell, not only the first address fragment'
);

const credentialTailCellBoxes = detectSensitive([
  { text: 'API', x: 0, y: 0, w: 28, h: 14 },
  { text: 'key', x: 36, y: 0, w: 28, h: 14 },
  { text: 'sk_live_51N9QpL3kW82m', x: 180, y: 0, w: 210, h: 14 },
  { text: '09db4f1afb', x: 180, y: 18, w: 92, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(credentialTailCellBoxes, 'API_KEY', { x: 180, y: 18, w: 92, h: 14 }, (box) => String(box.source || '').includes('continuation') || String(box.source || '').includes('label')),
  'credential label/value fallback should redact wrapped bare hex tails in card layouts'
);

const addressPartialStartCardBoxes = detectSensitive([
  { text: 'Address', x: 0, y: 0, w: 70, h: 14 },
  { text: '4173', x: 180, y: 0, w: 42, h: 14 },
  { text: 'Oak', x: 180, y: 56, w: 36, h: 14 },
  { text: 'Ridge', x: 224, y: 56, w: 50, h: 14 },
  { text: 'Rd,', x: 282, y: 56, w: 30, h: 14 },
  { text: 'Raleigh,', x: 180, y: 104, w: 68, h: 14 },
  { text: 'NC', x: 256, y: 104, w: 22, h: 14 },
  { text: '12176', x: 286, y: 104, w: 50, h: 14 },
  { text: 'Status', x: 0, y: 168, w: 54, h: 14 },
  { text: 'Verified', x: 180, y: 168, w: 64, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(addressPartialStartCardBoxes, 'ADDRESS', { x: 180, y: 0, w: 156, h: 118 }, (box) => String(box.source || '').includes('label')),
  'label/value card fallback should collect full wrapped address values even when the first value row is only a street number'
);
assert.ok(
  !findCoveringBox(addressPartialStartCardBoxes, 'ADDRESS', { x: 180, y: 168, w: 64, h: 14 }, (box) => String(box.source || '').includes('label')),
  'label/value card fallback should stop before the next unrelated label row'
);

const credentialWideGapTailBoxes = detectSensitive([
  { text: 'API', x: 0, y: 0, w: 28, h: 14 },
  { text: 'key', x: 36, y: 0, w: 28, h: 14 },
  { text: 'sk_live_51N9QpL3kW82m', x: 180, y: 0, w: 210, h: 14 },
  { text: '09db4f1afb', x: 180, y: 56, w: 92, h: 14 },
  { text: 'Status', x: 0, y: 120, w: 54, h: 14 },
  { text: 'Active', x: 180, y: 120, w: 50, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(credentialWideGapTailBoxes, 'API_KEY', { x: 180, y: 0, w: 210, h: 70 }, (box) => String(box.source || '').includes('label')),
  'credential label/value cell fallback should include short bare hex tails on nearby wrapped value-column lines'
);
assert.ok(
  !findCoveringBox(credentialWideGapTailBoxes, 'API_KEY', { x: 180, y: 120, w: 50, h: 14 }, (box) => String(box.source || '').includes('label')),
  'credential label/value cell fallback should not swallow the next unrelated card row'
);

const sshWideGapTailBoxes = detectSensitive([
  { text: 'SSH', x: 0, y: 0, w: 30, h: 14 },
  { text: 'fingerprint', x: 38, y: 0, w: 82, h: 14 },
  { text: 'SHA256:u2RzQX9tbA1bC2dE3fG4hI5jK6lM7n', x: 180, y: 0, w: 470, h: 14 },
  { text: '44b3456b', x: 180, y: 56, w: 76, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(sshWideGapTailBoxes, 'SECRET', { x: 180, y: 0, w: 470, h: 70 }, (box) => String(box.source || '').includes('label')),
  'SSH fingerprint label/value cell fallback should include short nearby fingerprint tails in the value column'
);


const topEdgePartialEmployeeBoxes = detectSensitive([
  { text: '142-37-', x: 180, y: 0, w: 72, h: 14 },
  { text: 'calebsharma62@protonmail', x: 340, y: 0, w: 230, h: 14 },
  { text: '(972)', x: 620, y: 0, w: 50, h: 14 },
  { text: '655-', x: 678, y: 0, w: 40, h: 14 },
  { text: '$192,925', x: 820, y: 0, w: 80, h: 14 },
  { text: '8280', x: 180, y: 18, w: 42, h: 14 },
  { text: 'com', x: 574, y: 18, w: 30, h: 14 },
  { text: '6289', x: 620, y: 18, w: 42, h: 14 }
], { aggressiveOcr: true });
for (const [type, target] of [
  ['SSN', { x: 180, y: 0, w: 72, h: 32 }],
  ['EMAIL', { x: 340, y: 0, w: 264, h: 32 }],
  ['PHONE', { x: 620, y: 0, w: 98, h: 32 }],
  ['SALARY', { x: 820, y: 0, w: 80, h: 14 }]
]) {
  assert.ok(
    findCoveringBox(topEdgePartialEmployeeBoxes, type, target, (box) => String(box.source || '').includes('edge') || String(box.source || '').includes('employee')),
    `edge fallback should redact top-edge partial employee ${type} fragments without table headers or names`
  );
}

const topEdgeCredentialTailBoxes = detectSensitive([
  { text: '92cf65d3a995d50d1', x: 12, y: 0, w: 174, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(topEdgeCredentialTailBoxes, 'TOKEN', { x: 12, y: 0, w: 174, h: 14 }, (box) => String(box.source || '').includes('edge')),
  'edge fallback should redact standalone long credential/token tails at the top viewport boundary'
);

const bottomEdgeRawLogFragmentBoxes = detectSensitive([
  { text: 'INFO', x: 0, y: 360, w: 38, h: 14 },
  { text: 'action=transfer', x: 48, y: 360, w: 122, h: 14 },
  { text: 't', x: 178, y: 360, w: 8, h: 14 },
  { text: '5b1b414', x: 48, y: 408, w: 68, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(bottomEdgeRawLogFragmentBoxes, 'TOKEN', { x: 48, y: 408, w: 68, h: 14 }, (box) => String(box.source || '').includes('edge')),
  'edge fallback should redact short raw-log token/session fragments adjacent to action context near the bottom viewport boundary'
);
assert.ok(
  !findCoveringBox(bottomEdgeRawLogFragmentBoxes, 'TOKEN', { x: 48, y: 360, w: 138, h: 14 }, (box) => String(box.source || '').includes('edge')),
  'edge fallback should not redact INFO/action prose by itself when only the adjacent fragment is sensitive-looking'
);

const nonSensitiveEdgeProseBoxes = detectSensitive([
  { text: 'INFO', x: 0, y: 0, w: 38, h: 14 },
  { text: 'action=transfer', x: 48, y: 0, w: 122, h: 14 }
], { aggressiveOcr: true });
assert.equal(
  nonSensitiveEdgeProseBoxes.filter((box) => String(box.source || '').includes('edge')).length,
  0,
  'edge fallback should not redact ordinary log labels or action words without a sensitive-looking value fragment'
);


const bankingLabelBoxes = detectSensitive([
  { text: 'SWIFT/BIC', x: 0, y: 0, w: 80, h: 14 },
  { text: 'LPEZDBQW', x: 180, y: 0, w: 86, h: 14 },
  { text: 'Sort', x: 0, y: 28, w: 38, h: 14 },
  { text: 'code', x: 46, y: 28, w: 38, h: 14 },
  { text: '90-37-46', x: 180, y: 28, w: 78, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(bankingLabelBoxes, 'ACCOUNT', { x: 180, y: 0, w: 86, h: 14 }, (box) => String(box.source || '').includes('label')),
  'bank label/value fallback should redact SWIFT/BIC values even when they are 8 uppercase chars'
);
assert.ok(
  findCoveringBox(bankingLabelBoxes, 'ROUTING', { x: 180, y: 28, w: 78, h: 14 }, (box) => String(box.source || '').includes('label')),
  'bank label/value fallback should redact sort code values in NN-NN-NN format'
);

const healthPhiLabelBoxes = detectSensitive([
  { text: 'MRN', x: 0, y: 0, w: 34, h: 14 },
  { text: 'MRN-UX677804', x: 180, y: 0, w: 124, h: 14 },
  { text: 'Blood', x: 0, y: 28, w: 48, h: 14 },
  { text: 'type', x: 56, y: 28, w: 36, h: 14 },
  { text: 'AB-', x: 180, y: 28, w: 32, h: 14 },
  { text: 'Rx', x: 0, y: 56, w: 20, h: 14 },
  { text: 'number', x: 28, y: 56, w: 58, h: 14 },
  { text: 'RX-77391', x: 180, y: 56, w: 76, h: 14 },
  { text: 'Medicare', x: 0, y: 84, w: 70, h: 14 },
  { text: 'AB-928981', x: 180, y: 84, w: 82, h: 14 }
], { aggressiveOcr: true });
for (const target of [
  { x: 180, y: 0, w: 124, h: 14, label: 'MRN value' },
  { x: 180, y: 28, w: 32, h: 14, label: 'blood type value' },
  { x: 180, y: 56, w: 76, h: 14, label: 'Rx number value' },
  { x: 180, y: 84, w: 82, h: 14, label: 'Medicare value' }
]) {
  assert.ok(
    findCoveringBox(healthPhiLabelBoxes, 'MEDICARE_ID', target, (box) => String(box.source || '').includes('label')),
    `PHI label/value fallback should redact ${target.label}`
  );
}

const phiTableBoxes = detectSensitive([
  { text: 'HEALTH', x: 0, y: 0, w: 58, h: 14 },
  { text: '(PHI)', x: 66, y: 0, w: 42, h: 14 },
  { text: 'MRN-', x: 0, y: 40, w: 38, h: 14 },
  { text: 'W1076916', x: 56, y: 40, w: 78, h: 14 },
  { text: 'AET685815910', x: 220, y: 40, w: 118, h: 14 },
  { text: 'K21.9', x: 360, y: 40, w: 48, h: 14 },
  { text: 'GERD', x: 416, y: 40, w: 42, h: 14 },
  { text: 'MRN-', x: 0, y: 68, w: 38, h: 14 },
  { text: 'UP586390', x: 56, y: 68, w: 78, h: 14 },
  { text: 'AET208075262', x: 220, y: 68, w: 118, h: 14 },
  { text: 'UTI', x: 360, y: 68, w: 28, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(phiTableBoxes, 'MEDICARE_ID', { x: 56, y: 40, w: 402, h: 14 }, (box) => String(box.source || '').includes('health') || String(box.source || '').includes('label')),
  'PHI table fallback should redact MRN, medical IDs, diagnosis code, and diagnosis text on a medical row'
);
assert.ok(
  findCoveringBox(phiTableBoxes, 'MEDICARE_ID', { x: 56, y: 68, w: 332, h: 14 }, (box) => String(box.source || '').includes('health') || String(box.source || '').includes('label')),
  'PHI table fallback should redact compact diagnosis text only inside medical/PHI context'
);

const credentialDomainBoxes = detectSensitive([
  { text: 'OAuth', x: 0, y: 0, w: 52, h: 14 },
  { text: 'refresh', x: 60, y: 0, w: 62, h: 14 },
  { text: '1/0TM748KSKFD1EL10BZV3235L8N4', x: 180, y: 0, w: 300, h: 14 },
  { text: 'Seed', x: 0, y: 36, w: 42, h: 14 },
  { text: 'phrase', x: 50, y: 36, w: 54, h: 14 },
  { text: 'velvet', x: 180, y: 36, w: 54, h: 14 },
  { text: 'spruce', x: 242, y: 36, w: 60, h: 14 },
  { text: 'ridge', x: 310, y: 36, w: 46, h: 14 },
  { text: 'copper', x: 364, y: 36, w: 58, h: 14 },
  { text: 'quartz', x: 430, y: 36, w: 58, h: 14 },
  { text: 'spruce', x: 496, y: 36, w: 60, h: 14 },
  { text: 'TWILIO_AUTH_TOKEN=85abc123def456', x: 0, y: 72, w: 300, h: 14 },
  { text: 'SENDGRID_API_KEY=SG', x: 0, y: 100, w: 170, h: 14 },
  { text: 'SSH_PRIVATE_KEY=', x: 0, y: 128, w: 136, h: 14 },
  { text: '-----BEGIN', x: 144, y: 128, w: 86, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(credentialDomainBoxes, 'TOKEN', { x: 180, y: 0, w: 300, h: 14 }, (box) => String(box.source || '').includes('label')),
  'credential label/value fallback should redact OAuth refresh tokens'
);
assert.ok(
  findCoveringBox(credentialDomainBoxes, 'SECRET', { x: 180, y: 36, w: 376, h: 14 }, (box) => String(box.source || '').includes('label')),
  'crypto label/value fallback should redact seed phrase word sequences'
);
for (const target of [
  { type: 'TOKEN', x: 0, y: 72, w: 300, h: 14, label: 'TWILIO_AUTH_TOKEN' },
  { type: 'API_KEY', x: 0, y: 100, w: 170, h: 14, label: 'SENDGRID_API_KEY prefix' },
  { type: 'PRIVATE_KEY', x: 0, y: 128, w: 230, h: 14, label: 'SSH_PRIVATE_KEY prefix' }
]) {
  assert.ok(
    findCoveringBox(credentialDomainBoxes, target.type, target, (box) => String(box.source || '').includes('key-value') || String(box.source || '').includes('log-secret')),
    `raw-log secret fallback should redact ${target.label} as a full key/value span`
  );
}

const deviceAndCaseBoxes = detectSensitive([
  { text: 'UUID', x: 0, y: 0, w: 42, h: 14 },
  { text: '51d55d85-e0be-46e8-9c5d-a778b4d5f14e', x: 180, y: 0, w: 370, h: 14 },
  { text: 'Hostname', x: 0, y: 28, w: 76, h: 14 },
  { text: 'db-prod-0.internal', x: 180, y: 28, w: 150, h: 14 },
  { text: 'Your', x: 0, y: 64, w: 38, h: 14 },
  { text: 'case', x: 48, y: 64, w: 38, h: 14 },
  { text: '#', x: 94, y: 64, w: 10, h: 14 },
  { text: 'is', x: 112, y: 64, w: 14, h: 14 },
  { text: 'CASE-3837376.', x: 134, y: 64, w: 122, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  findCoveringBox(deviceAndCaseBoxes, 'TOKEN', { x: 180, y: 0, w: 370, h: 14 }, (box) => String(box.source || '').includes('label')),
  'device label/value fallback should redact labeled UUID values'
);
assert.ok(
  findCoveringBox(deviceAndCaseBoxes, 'TOKEN', { x: 180, y: 28, w: 150, h: 14 }, (box) => String(box.source || '').includes('label')),
  'device label/value fallback should redact labeled internal hostnames'
);
assert.ok(
  findCoveringBox(deviceAndCaseBoxes, 'GOV_ID', { x: 134, y: 64, w: 122, h: 14 }, (box) => String(box.source || '').includes('label')),
  'case/reference label fallback should redact case IDs without redacting ordinary prose'
);

const noPhiContextBoxes = detectSensitive([
  { text: 'The', x: 0, y: 0, w: 28, h: 14 },
  { text: 'team', x: 36, y: 0, w: 38, h: 14 },
  { text: 'discussed', x: 82, y: 0, w: 76, h: 14 },
  { text: 'UTI', x: 166, y: 0, w: 28, h: 14 },
  { text: 'cleanup', x: 202, y: 0, w: 62, h: 14 }
], { aggressiveOcr: true });
assert.equal(
  noPhiContextBoxes.filter((box) => String(box.source || '').includes('health')).length,
  0,
  'PHI fallback should not redact compact medical-looking words like UTI without PHI/medical context'
);


const orphanCredentialFragmentBoxes = detectSensitive([
  { text: 'CREDENTIALS', x: 0, y: 0, w: 110, h: 14 },
  { text: 'API', x: 0, y: 40, w: 28, h: 14 },
  { text: 'key', x: 36, y: 40, w: 28, h: 14 },
  { text: 'sk_live_51N9QpL3kW82m', x: 180, y: 40, w: 210, h: 14 },
  { text: 'e', x: 420, y: 60, w: 8, h: 14 },
  { text: '2', x: 434, y: 60, w: 8, h: 14 },
  { text: 'Bearer', x: 0, y: 84, w: 54, h: 14 },
  { text: 'token', x: 62, y: 84, w: 46, h: 14 },
  { text: 'bfa73f429ca481f0bb1a7e91475ad5bc', x: 180, y: 84, w: 310, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  orphanCredentialFragmentBoxes.some((box) => ['API_KEY', 'SECRET', 'TOKEN'].includes(box.type) && String(box.source || '').includes('orphan') && covers(box, { x: 420, y: 60, w: 22, h: 14 })),
  'orphan fragment fallback should redact tiny e 2 continuation fragments between credential value boxes in a sensitive section'
);

const benignTinyFragmentBoxes = detectSensitive([
  { text: 'page', x: 0, y: 0, w: 36, h: 14 },
  { text: '2', x: 44, y: 0, w: 8, h: 14 },
  { text: 'line', x: 0, y: 28, w: 32, h: 14 },
  { text: '2', x: 40, y: 28, w: 8, h: 14 },
  { text: 'section', x: 0, y: 56, w: 58, h: 14 },
  { text: '2', x: 66, y: 56, w: 8, h: 14 },
  { text: 'table', x: 0, y: 84, w: 42, h: 14 },
  { text: '2', x: 50, y: 84, w: 8, h: 14 },
  { text: 'This', x: 0, y: 112, w: 34, h: 14 },
  { text: 'benign', x: 42, y: 112, w: 54, h: 14 },
  { text: 'prose', x: 104, y: 112, w: 46, h: 14 },
  { text: 'contains', x: 158, y: 112, w: 66, h: 14 },
  { text: 'e', x: 232, y: 112, w: 8, h: 14 },
  { text: '2', x: 246, y: 112, w: 8, h: 14 },
  { text: 'Toggle', x: 0, y: 140, w: 54, h: 14 },
  { text: 'button', x: 62, y: 140, w: 54, h: 14 },
  { text: '2', x: 124, y: 140, w: 8, h: 14 }
], { aggressiveOcr: true });
assert.equal(
  benignTinyFragmentBoxes.some((box) => String(box.source || '').includes('orphan')),
  false,
  'orphan fragment fallback should not redact page/line/section/table numbers, benign e 2 prose, or UI labels without sensitive geometry'
);

const denseEmployeePdfTableBoxes = detectSensitive([
  { text: 'EMPLOYEE', x: 0, y: 0, w: 72, h: 12 },
  { text: 'MASTER', x: 80, y: 0, w: 58, h: 12 },
  { text: 'NAME', x: 20, y: 28, w: 38, h: 12 },
  { text: 'SSN', x: 140, y: 28, w: 30, h: 12 },
  { text: 'DOB', x: 245, y: 28, w: 30, h: 12 },
  { text: 'EMAIL', x: 330, y: 28, w: 44, h: 12 },
  { text: 'PHONE', x: 540, y: 28, w: 46, h: 12 },
  { text: 'CARD', x: 650, y: 28, w: 38, h: 12 },
  { text: 'SALARY', x: 820, y: 28, w: 54, h: 12 },
  { text: 'Sofia', x: 20, y: 56, w: 40, h: 11 },
  { text: 'Khalil', x: 64, y: 56, w: 48, h: 11 },
  { text: '142-37-', x: 140, y: 56, w: 58, h: 11 },
  { text: '8280', x: 200, y: 56, w: 34, h: 11 },
  { text: '04/11/', x: 245, y: 56, w: 50, h: 11 },
  { text: '1988', x: 298, y: 56, w: 34, h: 11 },
  { text: 'sofia.khalil92@fastmail', x: 330, y: 56, w: 184, h: 11 },
  { text: 'io', x: 518, y: 56, w: 16, h: 11 },
  { text: '(972)', x: 540, y: 56, w: 42, h: 11 },
  { text: '655-', x: 586, y: 56, w: 34, h: 11 },
  { text: '6289', x: 624, y: 56, w: 34, h: 11 },
  { text: '4111', x: 650, y: 56, w: 36, h: 11 },
  { text: '1111', x: 690, y: 56, w: 36, h: 11 },
  { text: '1111', x: 730, y: 56, w: 36, h: 11 },
  { text: '1111', x: 770, y: 56, w: 36, h: 11 },
  { text: '$192,925', x: 820, y: 56, w: 70, h: 11 }
], { aggressiveOcr: true });
for (const [type, target] of [
  ['NAME', { x: 20, y: 56, w: 92, h: 11 }],
  ['SSN', { x: 140, y: 56, w: 94, h: 11 }],
  ['DOB', { x: 245, y: 56, w: 87, h: 11 }],
  ['EMAIL', { x: 330, y: 56, w: 204, h: 11 }],
  ['PHONE', { x: 540, y: 56, w: 118, h: 11 }],
  ['CARD', { x: 650, y: 56, w: 156, h: 11 }],
  ['SALARY', { x: 820, y: 56, w: 70, h: 11 }]
]) {
  assert.ok(
    findCoveringBox(denseEmployeePdfTableBoxes, type, target, (box) => String(box.source || '').includes('section-sweep')),
    `section sweep should redact dense employee PDF table ${type} cells even when values are tiny OCR fragments`
  );
}

const sectionPhiSweepBoxes = detectSensitive([
  { text: 'HEALTH', x: 0, y: 0, w: 58, h: 12 },
  { text: '(PHI)', x: 66, y: 0, w: 42, h: 12 },
  { text: 'MRN', x: 0, y: 36, w: 30, h: 12 },
  { text: 'MRN-OF024364', x: 170, y: 36, w: 116, h: 12 },
  { text: 'Insurance', x: 0, y: 64, w: 74, h: 12 },
  { text: 'ID', x: 82, y: 64, w: 18, h: 12 },
  { text: 'INS-4488271', x: 170, y: 64, w: 98, h: 12 },
  { text: 'Diagnosis', x: 0, y: 92, w: 78, h: 12 },
  { text: 'K21.9', x: 170, y: 92, w: 48, h: 12 },
  { text: 'GERD', x: 226, y: 92, w: 40, h: 12 },
  { text: 'Medicare', x: 0, y: 120, w: 70, h: 12 },
  { text: 'AB-928981', x: 170, y: 120, w: 82, h: 12 }
], { aggressiveOcr: true });
for (const target of [
  { x: 170, y: 36, w: 116, h: 12, label: 'MRN' },
  { x: 170, y: 64, w: 98, h: 12, label: 'insurance ID' },
  { x: 170, y: 92, w: 96, h: 12, label: 'diagnosis code and text' },
  { x: 170, y: 120, w: 82, h: 12, label: 'Medicare ID' }
]) {
  assert.ok(
    findCoveringBox(sectionPhiSweepBoxes, 'MEDICARE_ID', target, (box) => String(box.source || '').includes('section-sweep')),
    `section sweep should redact PHI ${target.label} values inside HEALTH/PHI context`
  );
}
const phiSweepNegativeBoxes = detectSensitive([
  { text: 'The', x: 0, y: 0, w: 28, h: 12 },
  { text: 'code', x: 36, y: 0, w: 34, h: 12 },
  { text: 'K21.9', x: 78, y: 0, w: 46, h: 12 },
  { text: 'and', x: 132, y: 0, w: 28, h: 12 },
  { text: 'UTI', x: 168, y: 0, w: 28, h: 12 },
  { text: 'appear', x: 204, y: 0, w: 52, h: 12 },
  { text: 'in', x: 264, y: 0, w: 14, h: 12 },
  { text: 'ordinary', x: 286, y: 0, w: 70, h: 12 },
  { text: 'prose', x: 364, y: 0, w: 46, h: 12 }
], { aggressiveOcr: true });
assert.equal(
  phiSweepNegativeBoxes.some((box) => String(box.source || '').includes('section-sweep')),
  false,
  'section sweep should not redact diagnosis-like text outside PHI/medical context'
);

const vehicleGeoSweepBoxes = detectSensitive([
  { text: 'VEHICLE', x: 0, y: 0, w: 62, h: 12 },
  { text: '&', x: 70, y: 0, w: 10, h: 12 },
  { text: 'GEO', x: 88, y: 0, w: 30, h: 12 },
  { text: 'License', x: 0, y: 36, w: 58, h: 12 },
  { text: 'plate', x: 66, y: 36, w: 40, h: 12 },
  { text: 'ABC-1234', x: 170, y: 36, w: 78, h: 12 },
  { text: 'VIN', x: 0, y: 64, w: 30, h: 12 },
  { text: '1HGCM82633A004352', x: 170, y: 64, w: 160, h: 12 },
  { text: 'GPS', x: 0, y: 92, w: 30, h: 12 },
  { text: 'coords', x: 38, y: 92, w: 52, h: 12 },
  { text: '35.7796', x: 170, y: 92, w: 64, h: 12 },
  { text: '-78.6382', x: 242, y: 92, w: 72, h: 12 },
  { text: 'what3words', x: 0, y: 120, w: 92, h: 12 },
  { text: 'velvet.spruce.ridge', x: 170, y: 120, w: 154, h: 12 },
  { text: 'Plus', x: 0, y: 148, w: 34, h: 12 },
  { text: 'code', x: 42, y: 148, w: 34, h: 12 },
  { text: '87C4V84Q+M6', x: 170, y: 148, w: 106, h: 12 }
], { aggressiveOcr: true });
for (const [type, target, label] of [
  ['LICENSE_PLATE', { x: 170, y: 36, w: 78, h: 12 }, 'license plate'],
  ['GOV_ID', { x: 170, y: 64, w: 160, h: 12 }, 'VIN'],
  ['ADDRESS', { x: 170, y: 92, w: 144, h: 12 }, 'GPS coordinates'],
  ['ADDRESS', { x: 170, y: 120, w: 154, h: 12 }, 'what3words'],
  ['ADDRESS', { x: 170, y: 148, w: 106, h: 12 }, 'plus code']
]) {
  assert.ok(
    findCoveringBox(vehicleGeoSweepBoxes, type, target, (box) => String(box.source || '').includes('section-sweep')),
    `section sweep should redact vehicle/geo ${label} values only in vehicle/location context`
  );
}
const vehicleGeoNegativeBoxes = detectSensitive([
  { text: 'Meet', x: 0, y: 0, w: 34, h: 12 },
  { text: 'near', x: 42, y: 0, w: 34, h: 12 },
  { text: '35.7796', x: 84, y: 0, w: 64, h: 12 },
  { text: '-78.6382', x: 156, y: 0, w: 72, h: 12 },
  { text: 'after', x: 236, y: 0, w: 42, h: 12 },
  { text: 'velvet', x: 286, y: 0, w: 54, h: 12 },
  { text: 'spruce', x: 348, y: 0, w: 56, h: 12 },
  { text: 'ridge', x: 412, y: 0, w: 46, h: 12 }
], { aggressiveOcr: true });
assert.equal(
  vehicleGeoNegativeBoxes.some((box) => String(box.source || '').includes('section-sweep')),
  false,
  'section sweep should not redact coordinates or three-word prose without vehicle/geo/location context'
);

const biographicSweepBoxes = detectSensitive([
  { text: 'BIOGRAPHIC', x: 0, y: 0, w: 90, h: 12 },
  { text: '&', x: 98, y: 0, w: 10, h: 12 },
  { text: 'MISC', x: 116, y: 0, w: 40, h: 12 },
  { text: 'Native', x: 0, y: 36, w: 52, h: 12 },
  { text: 'language', x: 60, y: 36, w: 72, h: 12 },
  { text: 'Arabic', x: 180, y: 36, w: 52, h: 12 },
  { text: 'Ethnicity', x: 0, y: 64, w: 76, h: 12 },
  { text: 'Amazigh', x: 180, y: 64, w: 62, h: 12 },
  { text: 'Religion', x: 0, y: 92, w: 66, h: 12 },
  { text: 'Muslim', x: 180, y: 92, w: 54, h: 12 },
  { text: 'Salary', x: 0, y: 120, w: 50, h: 12 },
  { text: '$122,000', x: 180, y: 120, w: 76, h: 12 },
  { text: 'Employee', x: 0, y: 148, w: 72, h: 12 },
  { text: 'ID', x: 80, y: 148, w: 18, h: 12 },
  { text: 'EMP-44172', x: 180, y: 148, w: 86, h: 12 },
  { text: 'Badge', x: 0, y: 176, w: 50, h: 12 },
  { text: '#', x: 58, y: 176, w: 10, h: 12 },
  { text: '3830', x: 180, y: 176, w: 36, h: 12 },
  { text: 'Signature', x: 0, y: 204, w: 80, h: 12 },
  { text: 'date', x: 88, y: 204, w: 34, h: 12 },
  { text: '2026-06-26', x: 180, y: 204, w: 90, h: 12 },
  { text: 'Emergency', x: 0, y: 232, w: 84, h: 12 },
  { text: 'contact', x: 92, y: 232, w: 60, h: 12 },
  { text: 'Leila', x: 180, y: 232, w: 42, h: 12 },
  { text: 'Park', x: 230, y: 232, w: 38, h: 12 }
], { aggressiveOcr: true });
for (const [type, target, label] of [
  ['GOV_ID', { x: 180, y: 36, w: 52, h: 12 }, 'native language'],
  ['GOV_ID', { x: 180, y: 64, w: 62, h: 12 }, 'ethnicity'],
  ['GOV_ID', { x: 180, y: 92, w: 54, h: 12 }, 'religion'],
  ['SALARY', { x: 180, y: 120, w: 76, h: 12 }, 'salary'],
  ['GOV_ID', { x: 180, y: 148, w: 86, h: 12 }, 'employee ID'],
  ['GOV_ID', { x: 180, y: 176, w: 36, h: 12 }, 'badge number'],
  ['DOB', { x: 180, y: 204, w: 90, h: 12 }, 'signature date'],
  ['NAME', { x: 180, y: 232, w: 88, h: 12 }, 'emergency contact']
]) {
  assert.ok(
    findCoveringBox(biographicSweepBoxes, type, target, (box) => String(box.source || '').includes('section-sweep')),
    `section sweep should redact biographic/misc ${label} values in context`
  );
}
const biographicNegativeBoxes = detectSensitive([
  { text: 'Arabic', x: 0, y: 0, w: 52, h: 12 },
  { text: 'and', x: 60, y: 0, w: 28, h: 12 },
  { text: 'Muslim', x: 96, y: 0, w: 54, h: 12 },
  { text: 'are', x: 158, y: 0, w: 26, h: 12 },
  { text: 'ordinary', x: 192, y: 0, w: 70, h: 12 },
  { text: 'words', x: 270, y: 0, w: 46, h: 12 },
  { text: 'here', x: 324, y: 0, w: 36, h: 12 }
], { aggressiveOcr: true });
assert.equal(
  biographicNegativeBoxes.some((box) => String(box.source || '').includes('section-sweep')),
  false,
  'section sweep should not redact language/religion words outside biographic/misc context'
);

const credentialCryptoNetworkSweepBoxes = detectSensitive([
  { text: 'CREDENTIALS', x: 0, y: 0, w: 110, h: 12 },
  { text: 'Bearer', x: 0, y: 36, w: 54, h: 12 },
  { text: 'eyJhbGciOiJIUzI1NiJ9', x: 180, y: 36, w: 190, h: 12 },
  { text: 'Password', x: 0, y: 64, w: 74, h: 12 },
  { text: 'correct-horse-22', x: 180, y: 64, w: 132, h: 12 },
  { text: 'OAuth', x: 0, y: 92, w: 52, h: 12 },
  { text: 'refresh', x: 60, y: 92, w: 62, h: 12 },
  { text: '1/0TM748KSKFD1EL10BZV3235L8N4', x: 180, y: 92, w: 300, h: 12 },
  { text: 'Private', x: 0, y: 120, w: 58, h: 12 },
  { text: 'key', x: 66, y: 120, w: 28, h: 12 },
  { text: '-----BEGIN', x: 180, y: 120, w: 86, h: 12 },
  { text: 'OPENSSH', x: 274, y: 120, w: 72, h: 12 },
  { text: 'PRIVATE', x: 354, y: 120, w: 66, h: 12 },
  { text: 'KEY-----', x: 428, y: 120, w: 70, h: 12 },
  { text: 'CRYPTO', x: 0, y: 168, w: 62, h: 12 },
  { text: '&', x: 70, y: 168, w: 10, h: 12 },
  { text: 'WALLET', x: 88, y: 168, w: 58, h: 12 },
  { text: 'BTC', x: 0, y: 204, w: 30, h: 12 },
  { text: 'address', x: 38, y: 204, w: 62, h: 12 },
  { text: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', x: 180, y: 204, w: 390, h: 12 },
  { text: 'Solana', x: 0, y: 232, w: 54, h: 12 },
  { text: 'address', x: 62, y: 232, w: 62, h: 12 },
  { text: '7xKXtg2C4yDzA1b8hY5xKz7k4p9QmY1VQbZ', x: 180, y: 232, w: 360, h: 12 },
  { text: 'NETWORK', x: 0, y: 280, w: 72, h: 12 },
  { text: '&', x: 80, y: 280, w: 10, h: 12 },
  { text: 'DEVICE', x: 98, y: 280, w: 58, h: 12 },
  { text: 'UUID', x: 0, y: 316, w: 42, h: 12 },
  { text: '51d55d85-e0be-46e8-9c5d-a778b4d5f14e', x: 180, y: 316, w: 370, h: 12 },
  { text: 'Hostname', x: 0, y: 344, w: 76, h: 12 },
  { text: 'db-prod-0.internal', x: 180, y: 344, w: 150, h: 12 }
], { aggressiveOcr: true });
for (const [type, target, label] of [
  ['TOKEN', { x: 180, y: 36, w: 190, h: 12 }, 'JWT bearer value'],
  ['SECRET', { x: 180, y: 64, w: 132, h: 12 }, 'password value'],
  ['TOKEN', { x: 180, y: 92, w: 300, h: 12 }, 'OAuth refresh token'],
  ['PRIVATE_KEY', { x: 180, y: 120, w: 318, h: 12 }, 'private key value'],
  ['TOKEN', { x: 180, y: 204, w: 390, h: 12 }, 'BTC address'],
  ['TOKEN', { x: 180, y: 232, w: 360, h: 12 }, 'Solana address'],
  ['TOKEN', { x: 180, y: 316, w: 370, h: 12 }, 'UUID value'],
  ['TOKEN', { x: 180, y: 344, w: 150, h: 12 }, 'hostname value']
]) {
  assert.ok(
    findCoveringBox(credentialCryptoNetworkSweepBoxes, type, target, (box) => String(box.source || '').includes('section-sweep')),
    `section sweep should redact credential/crypto/network ${label} in sensitive section context`
  );
}
const credentialNegativeBoxes = detectSensitive([
  { text: 'The', x: 0, y: 0, w: 28, h: 12 },
  { text: 'agent', x: 36, y: 0, w: 46, h: 12 },
  { text: 'asked', x: 90, y: 0, w: 48, h: 12 },
  { text: 'about', x: 146, y: 0, w: 46, h: 12 },
  { text: 'password', x: 200, y: 0, w: 74, h: 12 },
  { text: 'policy', x: 282, y: 0, w: 48, h: 12 }
], { aggressiveOcr: true });
assert.equal(
  credentialNegativeBoxes.some((box) => String(box.source || '').includes('section-sweep')),
  false,
  'section sweep should not redact ordinary support prose mentioning password without value context'
);

const governmentPaymentSweepBoxes = detectSensitive([
  { text: 'GOVERNMENT', x: 0, y: 0, w: 100, h: 12 },
  { text: 'IDS', x: 108, y: 0, w: 30, h: 12 },
  { text: 'SSN', x: 0, y: 36, w: 30, h: 12 },
  { text: '123-45-6789', x: 180, y: 36, w: 100, h: 12 },
  { text: 'Passport', x: 0, y: 64, w: 70, h: 12 },
  { text: 'W11301547', x: 180, y: 64, w: 86, h: 12 },
  { text: 'PAYMENT', x: 0, y: 112, w: 72, h: 12 },
  { text: 'CARDS', x: 80, y: 112, w: 48, h: 12 },
  { text: 'Card', x: 0, y: 148, w: 36, h: 12 },
  { text: '4111', x: 180, y: 148, w: 36, h: 12 },
  { text: '1111', x: 224, y: 148, w: 36, h: 12 },
  { text: '1111', x: 268, y: 148, w: 36, h: 12 },
  { text: '1111', x: 312, y: 148, w: 36, h: 12 },
  { text: 'CVV', x: 0, y: 176, w: 30, h: 12 },
  { text: '383', x: 180, y: 176, w: 28, h: 12 },
  { text: 'Expiry', x: 0, y: 204, w: 48, h: 12 },
  { text: '04/29', x: 180, y: 204, w: 48, h: 12 }
], { aggressiveOcr: true });
for (const [type, target, label] of [
  ['SSN', { x: 180, y: 36, w: 100, h: 12 }, 'SSN'],
  ['GOV_ID', { x: 180, y: 64, w: 86, h: 12 }, 'passport'],
  ['CARD', { x: 180, y: 148, w: 168, h: 12 }, 'card'],
  ['CVV', { x: 180, y: 176, w: 28, h: 12 }, 'CVV'],
  ['EXPIRY', { x: 180, y: 204, w: 48, h: 12 }, 'expiry']
]) {
  assert.ok(
    findCoveringBox(governmentPaymentSweepBoxes, type, target, (box) => String(box.source || '').includes('section-sweep')),
    `section sweep should redact government/payment ${label} values in context`
  );
}

function expectBox(boxes, type, target, message, predicate = () => true) {
  assert.ok(findCoveringBox(boxes, type, target, predicate), message);
}

function noBox(boxes, type, message) {
  assert.equal(boxes.some((box) => box.type === type), false, message);
}

const densePdfEmployeeWords = [
  { text: 'EMPLOYEE', x: 0, y: 0, w: 82, h: 12 },
  { text: 'MASTER', x: 90, y: 0, w: 62, h: 12 },
  { text: 'NAME', x: 0, y: 30, w: 38, h: 10 },
  { text: 'SSN', x: 120, y: 30, w: 30, h: 10 },
  { text: 'DOB', x: 220, y: 30, w: 30, h: 10 },
  { text: 'EMAIL', x: 310, y: 30, w: 44, h: 10 },
  { text: 'PHONE', x: 500, y: 30, w: 48, h: 10 },
  { text: 'CARD', x: 640, y: 30, w: 38, h: 10 },
  { text: 'SALARY', x: 790, y: 30, w: 54, h: 10 },
  { text: 'Sofia', x: 0, y: 56, w: 38, h: 10 },
  { text: 'Khalil', x: 42, y: 56, w: 46, h: 10 },
  { text: '142-', x: 120, y: 56, w: 28, h: 10 },
  { text: '37-', x: 150, y: 56, w: 24, h: 10 },
  { text: '8280', x: 176, y: 56, w: 34, h: 10 },
  { text: '02/27/', x: 220, y: 56, w: 46, h: 10 },
  { text: '1998', x: 268, y: 56, w: 34, h: 10 },
  { text: 'sofia.khalil', x: 310, y: 56, w: 86, h: 10 },
  { text: '@example.', x: 398, y: 56, w: 70, h: 10 },
  { text: 'com', x: 470, y: 56, w: 26, h: 10 },
  { text: '(972)', x: 500, y: 56, w: 42, h: 10 },
  { text: '655-', x: 544, y: 56, w: 32, h: 10 },
  { text: '6289', x: 578, y: 56, w: 34, h: 10 },
  { text: '4111', x: 640, y: 56, w: 34, h: 10 },
  { text: '1111', x: 676, y: 56, w: 34, h: 10 },
  { text: '1111', x: 712, y: 56, w: 34, h: 10 },
  { text: '1111', x: 748, y: 56, w: 34, h: 10 },
  { text: '$192,925', x: 790, y: 56, w: 70, h: 10 }
];
const densePdfEmployeeBoxes = detectSensitive(densePdfEmployeeWords, { aggressiveOcr: true });
expectBox(densePdfEmployeeBoxes, 'NAME', { x: 0, y: 56, w: 88, h: 10 }, 'section/table backstop should redact dense employee NAME cells');
expectBox(densePdfEmployeeBoxes, 'SSN', { x: 120, y: 56, w: 90, h: 10 }, 'section/table backstop should redact dense employee SSN fragments');
expectBox(densePdfEmployeeBoxes, 'DOB', { x: 220, y: 56, w: 82, h: 10 }, 'section/table backstop should redact dense employee DOB fragments');
expectBox(densePdfEmployeeBoxes, 'EMAIL', { x: 310, y: 56, w: 186, h: 10 }, 'section/table backstop should redact dense employee email fragments');
expectBox(densePdfEmployeeBoxes, 'PHONE', { x: 500, y: 56, w: 112, h: 10 }, 'section/table backstop should redact dense employee phone fragments');
expectBox(densePdfEmployeeBoxes, 'CARD', { x: 640, y: 56, w: 142, h: 10 }, 'section/table backstop should redact dense employee card fragments');
expectBox(densePdfEmployeeBoxes, 'SALARY', { x: 790, y: 56, w: 70, h: 10 }, 'section/table backstop should redact dense employee salary values');

const phiSectionWords = [
  { text: 'HEALTH', x: 0, y: 0, w: 55, h: 12 },
  { text: '(PHI)', x: 62, y: 0, w: 42, h: 12 },
  { text: 'MRN', x: 0, y: 28, w: 30, h: 10 },
  { text: 'MRN-OF024364', x: 180, y: 28, w: 118, h: 10 },
  { text: 'Insurance', x: 0, y: 52, w: 76, h: 10 },
  { text: 'ID', x: 84, y: 52, w: 18, h: 10 },
  { text: 'AET685815910', x: 180, y: 52, w: 120, h: 10 },
  { text: 'Diagnosis', x: 0, y: 76, w: 76, h: 10 },
  { text: 'K21.9', x: 180, y: 76, w: 48, h: 10 },
  { text: 'GERD', x: 236, y: 76, w: 38, h: 10 },
  { text: 'Medicare', x: 0, y: 100, w: 70, h: 10 },
  { text: 'AB-928981', x: 180, y: 100, w: 84, h: 10 },
  { text: 'NPI', x: 0, y: 124, w: 30, h: 10 },
  { text: '1558456149', x: 180, y: 124, w: 86, h: 10 }
];
const phiBoxes = detectSensitive(phiSectionWords, { aggressiveOcr: true });
for (const target of [
  { x: 180, y: 28, w: 118, h: 10 },
  { x: 180, y: 52, w: 120, h: 10 },
  { x: 180, y: 76, w: 94, h: 10 },
  { x: 180, y: 100, w: 84, h: 10 },
  { x: 180, y: 124, w: 86, h: 10 }
]) expectBox(phiBoxes, 'MEDICARE_ID', target, 'PHI section sweep/backstop should redact medical value cells');
noBox(detectSensitive([{ text: 'K21.9', x: 0, y: 0, w: 40, h: 10 }, { text: 'GERD', x: 45, y: 0, w: 35, h: 10 }, { text: 'UTI', x: 90, y: 0, w: 24, h: 10 }], { aggressiveOcr: true }), 'MEDICARE_ID', 'diagnosis-like values outside PHI context should not be globally swept');

const vehicleGeoWords = [
  { text: 'VEHICLE', x: 0, y: 0, w: 60, h: 12 },
  { text: 'License', x: 0, y: 28, w: 58, h: 10 },
  { text: 'plate', x: 64, y: 28, w: 40, h: 10 },
  { text: 'TGN-3652', x: 180, y: 28, w: 80, h: 10 },
  { text: 'VIN', x: 0, y: 52, w: 28, h: 10 },
  { text: '1HGCM82633A004352', x: 180, y: 52, w: 150, h: 10 },
  { text: 'GPS', x: 0, y: 76, w: 28, h: 10 },
  { text: 'coords', x: 34, y: 76, w: 48, h: 10 },
  { text: '35.7796,-78.6382', x: 180, y: 76, w: 138, h: 10 },
  { text: 'what3words', x: 0, y: 100, w: 82, h: 10 },
  { text: 'velvet.spruce.ridge', x: 180, y: 100, w: 142, h: 10 },
  { text: 'Plus', x: 0, y: 124, w: 34, h: 10 },
  { text: 'code', x: 40, y: 124, w: 34, h: 10 },
  { text: '87G8P27Q+MC', x: 180, y: 124, w: 96, h: 10 }
];
const vehicleBoxes = detectSensitive(vehicleGeoWords, { aggressiveOcr: true });
expectBox(vehicleBoxes, 'LICENSE_PLATE', { x: 180, y: 28, w: 80, h: 10 }, 'vehicle section should redact license plate value cells');
expectBox(vehicleBoxes, 'GOV_ID', { x: 180, y: 52, w: 150, h: 10 }, 'vehicle section should redact VIN value cells');
expectBox(vehicleBoxes, 'ADDRESS', { x: 180, y: 76, w: 138, h: 10 }, 'geo section should redact GPS coordinates');
expectBox(vehicleBoxes, 'ADDRESS', { x: 180, y: 100, w: 142, h: 10 }, 'geo section should redact what3words values');
expectBox(vehicleBoxes, 'ADDRESS', { x: 180, y: 124, w: 96, h: 10 }, 'geo section should redact plus codes');
noBox(detectSensitive([{ text: 'velvet', x: 0, y: 0, w: 42, h: 10 }, { text: 'spruce', x: 48, y: 0, w: 46, h: 10 }, { text: 'ridge', x: 100, y: 0, w: 38, h: 10 }], { aggressiveOcr: true }), 'ADDRESS', 'three ordinary words outside geo context should not be swept as what3words');

const bioMiscWords = [
  { text: 'BIOGRAPHIC', x: 0, y: 0, w: 90, h: 12 },
  { text: '&', x: 96, y: 0, w: 8, h: 12 },
  { text: 'MISC', x: 110, y: 0, w: 40, h: 12 },
  { text: 'Native', x: 0, y: 28, w: 54, h: 10 },
  { text: 'language', x: 60, y: 28, w: 72, h: 10 },
  { text: 'Arabic', x: 180, y: 28, w: 52, h: 10 },
  { text: 'Ethnicity', x: 0, y: 52, w: 70, h: 10 },
  { text: 'Arab', x: 180, y: 52, w: 36, h: 10 },
  { text: 'Religion', x: 0, y: 76, w: 62, h: 10 },
  { text: 'Muslim', x: 180, y: 76, w: 54, h: 10 },
  { text: 'Salary', x: 0, y: 100, w: 48, h: 10 },
  { text: '$192,925', x: 180, y: 100, w: 70, h: 10 },
  { text: 'Employee', x: 0, y: 124, w: 72, h: 10 },
  { text: 'ID', x: 78, y: 124, w: 18, h: 10 },
  { text: 'E-204991', x: 180, y: 124, w: 74, h: 10 },
  { text: 'Badge', x: 0, y: 148, w: 48, h: 10 },
  { text: '#', x: 54, y: 148, w: 8, h: 10 },
  { text: 'BDG-7719', x: 180, y: 148, w: 78, h: 10 },
  { text: 'Signature', x: 0, y: 172, w: 76, h: 10 },
  { text: 'date', x: 82, y: 172, w: 34, h: 10 },
  { text: '06/14/2026', x: 180, y: 172, w: 86, h: 10 },
  { text: 'Emergency', x: 0, y: 196, w: 76, h: 10 },
  { text: 'contact', x: 82, y: 196, w: 58, h: 10 },
  { text: 'Nadia Khalil', x: 180, y: 196, w: 100, h: 10 }
];
const bioBoxes = detectSensitive(bioMiscWords, { aggressiveOcr: true });
for (const target of [
  { x: 180, y: 28, w: 52, h: 10 },
  { x: 180, y: 52, w: 36, h: 10 },
  { x: 180, y: 76, w: 54, h: 10 },
  { x: 180, y: 124, w: 74, h: 10 },
  { x: 180, y: 148, w: 78, h: 10 }
]) expectBox(bioBoxes, 'GOV_ID', target, 'biographic section sweep should redact demographic and employee/badge value cells');
expectBox(bioBoxes, 'SALARY', { x: 180, y: 100, w: 70, h: 10 }, 'biographic section should redact salary value cells');
expectBox(bioBoxes, 'DOB', { x: 180, y: 172, w: 86, h: 10 }, 'biographic section should redact signature dates');
expectBox(bioBoxes, 'NAME', { x: 180, y: 196, w: 100, h: 10 }, 'biographic section should redact emergency contacts');
noBox(detectSensitive([{ text: 'Religion', x: 0, y: 0, w: 60, h: 10 }, { text: 'class', x: 66, y: 0, w: 38, h: 10 }, { text: 'starts', x: 110, y: 0, w: 44, h: 10 }], { aggressiveOcr: true }), 'GOV_ID', 'ordinary religion/language prose outside biographic context should not be swept');

const bankingWords = [
  { text: 'BANKING', x: 0, y: 0, w: 70, h: 12 },
  { text: 'Bank', x: 0, y: 28, w: 38, h: 10 },
  { text: 'Meridian', x: 180, y: 28, w: 70, h: 10 },
  { text: 'Account', x: 0, y: 52, w: 66, h: 10 },
  { text: '8493021843', x: 180, y: 52, w: 92, h: 10 },
  { text: 'Routing', x: 0, y: 76, w: 62, h: 10 },
  { text: '101000019', x: 180, y: 76, w: 84, h: 10 },
  { text: 'SWIFT/BIC', x: 0, y: 100, w: 78, h: 10 },
  { text: 'LPEZDBQW', x: 180, y: 100, w: 78, h: 10 },
  { text: 'Sort', x: 0, y: 124, w: 34, h: 10 },
  { text: 'code', x: 40, y: 124, w: 36, h: 10 },
  { text: '90-37-46', x: 180, y: 124, w: 72, h: 10 },
  { text: 'IBAN', x: 0, y: 148, w: 38, h: 10 },
  { text: 'GB82', x: 180, y: 148, w: 36, h: 10 },
  { text: 'WEST', x: 220, y: 148, w: 42, h: 10 },
  { text: '12345698765432', x: 266, y: 148, w: 120, h: 10 }
];
const bankBoxes = detectSensitive(bankingWords, { aggressiveOcr: true });
expectBox(bankBoxes, 'ACCOUNT', { x: 180, y: 28, w: 70, h: 10 }, 'banking section should redact bank/institution names only in banking context');
expectBox(bankBoxes, 'ACCOUNT', { x: 180, y: 52, w: 92, h: 10 }, 'banking section should redact account values');
expectBox(bankBoxes, 'ROUTING', { x: 180, y: 76, w: 84, h: 10 }, 'banking section should redact routing values');
expectBox(bankBoxes, 'ACCOUNT', { x: 180, y: 100, w: 78, h: 10 }, 'banking section should redact SWIFT/BIC values');
expectBox(bankBoxes, 'ROUTING', { x: 180, y: 124, w: 72, h: 10 }, 'banking section should redact sort code values');
expectBox(bankBoxes, 'IBAN', { x: 180, y: 148, w: 206, h: 10 }, 'banking section should redact IBAN values');
noBox(detectSensitive([{ text: 'Meridian', x: 0, y: 0, w: 70, h: 10 }, { text: 'is', x: 78, y: 0, w: 10, h: 10 }, { text: 'sunny', x: 96, y: 0, w: 46, h: 10 }], { aggressiveOcr: true }), 'ACCOUNT', 'bank-like organization names outside banking context should not be swept');

const credentialCryptoNetworkWords = [
  { text: 'CREDENTIALS', x: 0, y: 0, w: 100, h: 12 },
  { text: 'JWT', x: 0, y: 28, w: 28, h: 10 },
  { text: 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk', x: 180, y: 28, w: 620, h: 10 },
  { text: 'Bearer', x: 0, y: 52, w: 56, h: 10 },
  { text: 'token', x: 62, y: 52, w: 42, h: 10 },
  { text: 'abcDEF1234567890abcDEF', x: 180, y: 52, w: 200, h: 10 },
  { text: 'Password', x: 0, y: 76, w: 74, h: 10 },
  { text: 'correct-horse-77', x: 180, y: 76, w: 130, h: 10 },
  { text: 'OAuth', x: 0, y: 100, w: 46, h: 10 },
  { text: 'refresh', x: 52, y: 100, w: 56, h: 10 },
  { text: '1/0TM748KSKFD1IEL10BZV', x: 180, y: 100, w: 210, h: 10 },
  { text: 'AWS', x: 0, y: 124, w: 34, h: 10 },
  { text: 'access', x: 42, y: 124, w: 50, h: 10 },
  { text: 'key', x: 98, y: 124, w: 28, h: 10 },
  { text: 'AKIAIOSFODNN7EXAMPLE', x: 180, y: 124, w: 180, h: 10 },
  { text: 'GitHub', x: 0, y: 148, w: 54, h: 10 },
  { text: 'PAT', x: 60, y: 148, w: 30, h: 10 },
  { text: 'ghp_A1bC2dE3fH4iJ5kL6mN7oP8qR9sT0u', x: 180, y: 148, w: 330, h: 10 },
  { text: 'Stripe', x: 0, y: 172, w: 52, h: 10 },
  { text: 'secret', x: 60, y: 172, w: 52, h: 10 },
  { text: 'sk_live_51N9QpL3kW82mABCDE', x: 180, y: 172, w: 250, h: 10 },
  { text: 'SendGrid', x: 0, y: 196, w: 70, h: 10 },
  { text: 'API', x: 76, y: 196, w: 28, h: 10 },
  { text: 'key', x: 110, y: 196, w: 26, h: 10 },
  { text: 'SG.abcdefghijklmnop.qrstuvwxyz123456', x: 180, y: 196, w: 300, h: 10 },
  { text: 'Private', x: 0, y: 220, w: 58, h: 10 },
  { text: 'key', x: 64, y: 220, w: 28, h: 10 },
  { text: '-----BEGIN', x: 180, y: 220, w: 90, h: 10 },
  { text: 'PRIVATE', x: 276, y: 220, w: 64, h: 10 },
  { text: 'KEY-----', x: 346, y: 220, w: 64, h: 10 },
  { text: 'Seed', x: 0, y: 244, w: 36, h: 10 },
  { text: 'phrase', x: 42, y: 244, w: 52, h: 10 },
  { text: 'velvet', x: 180, y: 244, w: 50, h: 10 },
  { text: 'spruce', x: 236, y: 244, w: 54, h: 10 },
  { text: 'ridge', x: 296, y: 244, w: 42, h: 10 },
  { text: 'copper', x: 344, y: 244, w: 54, h: 10 },
  { text: 'CRYPTO', x: 0, y: 300, w: 60, h: 12 },
  { text: 'BTC', x: 0, y: 328, w: 30, h: 10 },
  { text: 'address', x: 36, y: 328, w: 60, h: 10 },
  { text: 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kygt080', x: 180, y: 328, w: 360, h: 10 },
  { text: 'ETH', x: 0, y: 352, w: 30, h: 10 },
  { text: 'address', x: 36, y: 352, w: 60, h: 10 },
  { text: '0x52908400098527886E0F7030069857D2E4169EE7', x: 180, y: 352, w: 360, h: 10 },
  { text: 'NETWORK', x: 0, y: 408, w: 70, h: 12 },
  { text: '&', x: 76, y: 408, w: 8, h: 12 },
  { text: 'DEVICE', x: 90, y: 408, w: 56, h: 12 },
  { text: 'UUID', x: 0, y: 436, w: 38, h: 10 },
  { text: '51d55d85-e0be-46e8-9c5d-a778b4d5f14e', x: 180, y: 436, w: 340, h: 10 },
  { text: 'Hostname', x: 0, y: 460, w: 74, h: 10 },
  { text: 'db-prod-0.internal', x: 180, y: 460, w: 140, h: 10 }
];
const credBoxes = detectSensitive(credentialCryptoNetworkWords, { aggressiveOcr: true });
for (const [type, target, message] of [
  ['TOKEN', { x: 180, y: 28, w: 620, h: 10 }, 'credentials section should redact JWT values'],
  ['TOKEN', { x: 180, y: 52, w: 200, h: 10 }, 'credentials section should redact bearer token values'],
  ['SECRET', { x: 180, y: 76, w: 130, h: 10 }, 'credentials section should redact password values'],
  ['TOKEN', { x: 180, y: 100, w: 210, h: 10 }, 'credentials section should redact OAuth refresh tokens'],
  ['API_KEY', { x: 180, y: 124, w: 180, h: 10 }, 'credentials section should redact AWS access key IDs'],
  ['TOKEN', { x: 180, y: 148, w: 330, h: 10 }, 'credentials section should redact GitHub PATs'],
  ['SECRET', { x: 180, y: 172, w: 250, h: 10 }, 'credentials section should redact Stripe secret keys'],
  ['API_KEY', { x: 180, y: 196, w: 300, h: 10 }, 'credentials section should redact SendGrid keys'],
  ['PRIVATE_KEY', { x: 180, y: 220, w: 230, h: 10 }, 'credentials section should redact private key blocks'],
  ['SECRET', { x: 180, y: 244, w: 218, h: 10 }, 'credentials section should redact seed phrases'],
  ['TOKEN', { x: 180, y: 328, w: 360, h: 10 }, 'crypto section should redact BTC values'],
  ['TOKEN', { x: 180, y: 352, w: 360, h: 10 }, 'crypto section should redact ETH values'],
  ['TOKEN', { x: 180, y: 436, w: 340, h: 10 }, 'network section should redact UUID values'],
  ['TOKEN', { x: 180, y: 460, w: 140, h: 10 }, 'network section should redact hostnames']
]) expectBox(credBoxes, type, target, message);
noBox(detectSensitive([{ text: 'The', x: 0, y: 0, w: 24, h: 10 }, { text: 'password', x: 30, y: 0, w: 70, h: 10 }, { text: 'policy', x: 106, y: 0, w: 48, h: 10 }, { text: 'changed', x: 160, y: 0, w: 60, h: 10 }], { aggressiveOcr: true }), 'SECRET', 'ordinary prose mentioning password without a value should not be swept');

const govPaymentWords = [
  { text: 'GOVERNMENT', x: 0, y: 0, w: 95, h: 12 },
  { text: 'IDS', x: 102, y: 0, w: 30, h: 12 },
  { text: 'SSN', x: 0, y: 28, w: 30, h: 10 },
  { text: '697-19-5169', x: 180, y: 28, w: 100, h: 10 },
  { text: 'ITIN', x: 0, y: 52, w: 36, h: 10 },
  { text: '912-82-9281', x: 180, y: 52, w: 100, h: 10 },
  { text: 'EIN', x: 0, y: 76, w: 30, h: 10 },
  { text: '69-5835779', x: 180, y: 76, w: 94, h: 10 },
  { text: 'Passport', x: 0, y: 100, w: 70, h: 10 },
  { text: 'W11301547', x: 180, y: 100, w: 88, h: 10 },
  { text: 'Driver', x: 0, y: 124, w: 50, h: 10 },
  { text: 'license', x: 56, y: 124, w: 56, h: 10 },
  { text: 'WI0144392', x: 180, y: 124, w: 86, h: 10 },
  { text: 'PAYMENT', x: 0, y: 180, w: 70, h: 12 },
  { text: 'CARDS', x: 76, y: 180, w: 48, h: 12 },
  { text: 'Card', x: 0, y: 208, w: 36, h: 10 },
  { text: '3000', x: 180, y: 208, w: 34, h: 10 },
  { text: '074802', x: 220, y: 208, w: 54, h: 10 },
  { text: '32596', x: 280, y: 208, w: 48, h: 10 },
  { text: 'CVV', x: 0, y: 232, w: 28, h: 10 },
  { text: '409', x: 180, y: 232, w: 28, h: 10 },
  { text: 'Expiry', x: 0, y: 256, w: 50, h: 10 },
  { text: '09/29', x: 180, y: 256, w: 46, h: 10 }
];
const govBoxes = detectSensitive(govPaymentWords, { aggressiveOcr: true });
expectBox(govBoxes, 'SSN', { x: 180, y: 28, w: 100, h: 10 }, 'government section should redact SSNs');
expectBox(govBoxes, 'TAX_ID', { x: 180, y: 76, w: 94, h: 10 }, 'government section should redact EIN/TIN values');
for (const target of [{ x: 180, y: 52, w: 100, h: 10 }, { x: 180, y: 100, w: 88, h: 10 }, { x: 180, y: 124, w: 86, h: 10 }]) expectBox(govBoxes, 'GOV_ID', target, 'government section should redact national/passport/driver IDs');
expectBox(govBoxes, 'CARD', { x: 180, y: 208, w: 148, h: 10 }, 'payment section should redact labeled synthetic card values even if validation fails');
expectBox(govBoxes, 'CVV', { x: 180, y: 232, w: 28, h: 10 }, 'payment section should redact CVV values');
expectBox(govBoxes, 'EXPIRY', { x: 180, y: 256, w: 46, h: 10 }, 'payment section should redact expiry values');

const twoColumnPdfEmployeeWords = [
  { text: 'EMPLOYEE', x: 520, y: 0, w: 82, h: 12 },
  { text: 'MASTER', x: 610, y: 0, w: 62, h: 12 },
  { text: 'NAME', x: 520, y: 26, w: 38, h: 10 },
  { text: 'SSN', x: 650, y: 26, w: 30, h: 10 },
  { text: 'DOB', x: 750, y: 26, w: 30, h: 10 },
  { text: 'EMAIL', x: 850, y: 26, w: 44, h: 10 },
  { text: 'PHONE', x: 1040, y: 26, w: 48, h: 10 },
  { text: 'SALARY', x: 1180, y: 26, w: 54, h: 10 },
  { text: 'PERSONAL', x: 0, y: 42, w: 76, h: 12 },
  { text: 'IDENTITY', x: 84, y: 42, w: 76, h: 12 },
  { text: 'Sofia', x: 520, y: 66, w: 38, h: 10 },
  { text: 'Khalil', x: 562, y: 66, w: 48, h: 10 },
  { text: '142-37-8280', x: 650, y: 66, w: 96, h: 10 },
  { text: '02/27/1998', x: 750, y: 66, w: 90, h: 10 },
  { text: 'sofia.khalil@example.com', x: 850, y: 66, w: 178, h: 10 },
  { text: '(972)', x: 1040, y: 66, w: 42, h: 10 },
  { text: '655-6289', x: 1086, y: 66, w: 70, h: 10 },
  { text: '$192,925', x: 1180, y: 66, w: 70, h: 10 }
];
const twoColumnPdfEmployeeBoxes = detectSensitive(twoColumnPdfEmployeeWords, { aggressiveOcr: true });
for (const [type, target, message] of [
  ['NAME', { x: 520, y: 66, w: 90, h: 10 }, 'two-column section sweep should keep right-column employee window open past unrelated left-column headings and redact names'],
  ['SSN', { x: 650, y: 66, w: 96, h: 10 }, 'two-column section sweep should redact right-column SSNs after unrelated left-column headings'],
  ['DOB', { x: 750, y: 66, w: 90, h: 10 }, 'two-column section sweep should redact right-column DOBs after unrelated left-column headings'],
  ['EMAIL', { x: 850, y: 66, w: 178, h: 10 }, 'two-column section sweep should redact right-column emails after unrelated left-column headings'],
  ['PHONE', { x: 1040, y: 66, w: 116, h: 10 }, 'two-column section sweep should redact right-column phones after unrelated left-column headings'],
  ['SALARY', { x: 1180, y: 66, w: 70, h: 10 }, 'two-column section sweep should redact right-column salaries after unrelated left-column headings']
]) expectBox(twoColumnPdfEmployeeBoxes, type, target, message);

console.log('leak regression tests passed');
