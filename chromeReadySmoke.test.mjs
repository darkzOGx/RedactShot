import assert from 'node:assert/strict';
import { detectSensitive } from './src/detector.js';

function requireBox(boxes, predicate, message) {
  const box = boxes.find(predicate);
  assert.ok(box, message);
  return box;
}

function covers(box, left, right, message) {
  assert.ok(box.x <= left && box.x + box.w >= right, `${message}: got x=${box.x}, w=${box.w}`);
}

function coversRect(box, target, message) {
  assert.ok(
    box.x <= target.x && box.y <= target.y && box.x + box.w >= target.x + target.w && box.y + box.h >= target.y + target.h,
    `${message}: got x=${box.x}, y=${box.y}, w=${box.w}, h=${box.h}`
  );
}

const employee = detectSensitive([
  { text: 'Name', x: 0, y: 0, w: 42, h: 14 },
  { text: 'SSN', x: 180, y: 0, w: 30, h: 14 },
  { text: 'Email', x: 340, y: 0, w: 42, h: 14 },
  { text: 'Phone', x: 620, y: 0, w: 50, h: 14 },
  { text: 'Salary', x: 820, y: 0, w: 60, h: 14 },
  { text: 'Amara', x: 0, y: 640, w: 50, h: 14 },
  { text: 'Sharma', x: 58, y: 640, w: 70, h: 14 },
  { text: '697-19-', x: 180, y: 640, w: 72, h: 14 },
  { text: '5169', x: 180, y: 658, w: 42, h: 14 },
  { text: 'amara_sharma97@fastmail', x: 340, y: 640, w: 214, h: 14 },
  { text: 'io', x: 558, y: 640, w: 18, h: 14 },
  { text: '(803)', x: 620, y: 640, w: 50, h: 14 },
  { text: '773-', x: 678, y: 640, w: 38, h: 14 },
  { text: '0215', x: 620, y: 658, w: 42, h: 14 },
  { text: '$163,582', x: 820, y: 640, w: 80, h: 14 }
], { aggressiveOcr: true });
for (const [type, left, right] of [['NAME', 0, 170], ['SSN', 111, 330], ['EMAIL', 275, 610], ['PHONE', 501, 810], ['SALARY', 745, 960]]) {
  covers(requireBox(employee, (box) => box.type === type, `Chrome-ready should detect employee ${type}`), left, right, `Chrome-ready should cover employee ${type} cell`);
}

const tmp = detectSensitive([
  { text: 'tmp', x: 0, y: 0, w: 30, h: 14 },
  { text: '9401218a', x: 34, y: 0, w: 76, h: 14 }
], { aggressiveOcr: true });
covers(requireBox(tmp, (box) => box.type === 'SECRET', 'Chrome-ready should detect split tmp password'), 0, 110, 'Chrome-ready should cover split tmp password');

const rawLog = detectSensitive([
  { text: 'oken=', x: 10, y: 0, w: 48, h: 14 },
  { text: '8c2a35bc453ceb7c9db913c3', x: 64, y: 0, w: 230, h: 14 }
], { aggressiveOcr: true });
covers(requireBox(rawLog, (box) => box.type === 'TOKEN', 'Chrome-ready should detect split oken= token'), 10, 294, 'Chrome-ready should cover split oken= token');

const passport = detectSensitive([
  { text: 'W1130', x: 220, y: 0, w: 46, h: 14 },
  { text: '1547', x: 270, y: 0, w: 38, h: 14 }
], { aggressiveOcr: true });
covers(requireBox(passport, (box) => box.type === 'GOV_ID', 'Chrome-ready should detect split passport value'), 220, 308, 'Chrome-ready should cover split passport value');


const wrappedSsn = detectSensitive([
  { text: 'Customer:', x: 0, y: 0, w: 70, h: 14 },
  { text: 'Sure,', x: 80, y: 0, w: 40, h: 14 },
  { text: 'SSN', x: 130, y: 0, w: 30, h: 14 },
  { text: 'ends', x: 0, y: 48, w: 34, h: 14 },
  { text: 'in', x: 42, y: 48, w: 14, h: 14 },
  { text: '9153.', x: 64, y: 48, w: 46, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(wrappedSsn, (box) => box.type === 'SSN' && String(box.source || '').includes('continuation'), 'Chrome-ready should detect wrapped SSN continuation'),
  { x: 0, y: 48, w: 110, h: 14 },
  'Chrome-ready should cover wrapped SSN continuation'
);

const wrappedSsh = detectSensitive([
  { text: 'SSH', x: 300, y: 0, w: 30, h: 14 },
  { text: 'fingerprint', x: 340, y: 0, w: 82, h: 14 },
  { text: 'SHA256:u2RzQX9tbA1bC2dE3fG4hI5jK6lM7n', x: 430, y: 0, w: 470, h: 14 },
  { text: '44b3456b', x: 0, y: 48, w: 76, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(wrappedSsh, (box) => box.type === 'SECRET' && String(box.source || '').includes('continuation'), 'Chrome-ready should detect wrapped SSH fingerprint tail'),
  { x: 0, y: 48, w: 76, h: 14 },
  'Chrome-ready should cover wrapped SSH fingerprint tail'
);

const wrappedCredential = detectSensitive([
  { text: 'token=6d3ea97bc41d2fd958cd3ae3fdf92c', x: 520, y: 0, w: 380, h: 14 },
  { text: 'a074cf498175293d29', x: 0, y: 48, w: 170, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(wrappedCredential, (box) => box.type === 'TOKEN' && String(box.source || '').includes('continuation'), 'Chrome-ready should detect wrapped token tail'),
  { x: 0, y: 48, w: 170, h: 14 },
  'Chrome-ready should cover wrapped token tail'
);

const wrappedEmployeePhone = detectSensitive([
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
coversRect(
  requireBox(wrappedEmployeePhone, (box) => box.type === 'PHONE' && String(box.source || '').includes('continuation'), 'Chrome-ready should detect split employee phone continuation'),
  { x: 620, y: 658, w: 42, h: 14 },
  'Chrome-ready should cover split employee phone continuation'
);


const headerlessEmployee = detectSensitive([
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
  coversRect(
    requireBox(headerlessEmployee, (box) => box.type === type, `Chrome-ready should detect headerless employee ${type}`),
    target,
    `Chrome-ready should cover headerless employee ${type}`
  );
}

const invalidLabeledAmex = detectSensitive([
  { text: 'Amex', x: 0, y: 0, w: 42, h: 14 },
  { text: 'card', x: 50, y: 0, w: 34, h: 14 },
  { text: '3000', x: 180, y: 0, w: 42, h: 14 },
  { text: '074802', x: 230, y: 0, w: 62, h: 14 },
  { text: '32591', x: 300, y: 0, w: 52, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(invalidLabeledAmex, (box) => box.type === 'CARD' && String(box.source || '').includes('label'), 'Chrome-ready should detect labeled invalid Amex card value'),
  { x: 180, y: 0, w: 172, h: 14 },
  'Chrome-ready should cover labeled invalid Amex card value'
);

const wrappedAddressCell = detectSensitive([
  { text: 'Address', x: 0, y: 0, w: 70, h: 14 },
  { text: '4173', x: 180, y: 0, w: 42, h: 14 },
  { text: 'Oakview', x: 230, y: 0, w: 68, h: 14 },
  { text: 'Raleigh,', x: 180, y: 18, w: 68, h: 14 },
  { text: 'NC', x: 256, y: 18, w: 22, h: 14 },
  { text: '12176', x: 286, y: 18, w: 50, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(wrappedAddressCell, (box) => box.type === 'ADDRESS' && (String(box.source || '').includes('label') || String(box.source || '').includes('continuation')), 'Chrome-ready should detect wrapped address value cell'),
  { x: 180, y: 0, w: 156, h: 32 },
  'Chrome-ready should cover wrapped address value cell'
);

const wrappedCredentialCell = detectSensitive([
  { text: 'API', x: 0, y: 0, w: 28, h: 14 },
  { text: 'key', x: 36, y: 0, w: 28, h: 14 },
  { text: 'sk_live_51N9QpL3kW82m', x: 180, y: 0, w: 210, h: 14 },
  { text: '09db4f1afb', x: 180, y: 18, w: 92, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(wrappedCredentialCell, (box) => box.type === 'API_KEY' && (String(box.source || '').includes('label') || String(box.source || '').includes('continuation')), 'Chrome-ready should detect credential tail in label/value layout'),
  { x: 180, y: 18, w: 92, h: 14 },
  'Chrome-ready should cover credential tail in label/value layout'
);

const addressPartialValueCell = detectSensitive([
  { text: 'Address', x: 0, y: 0, w: 70, h: 14 },
  { text: '4173', x: 180, y: 0, w: 42, h: 14 },
  { text: 'Oak', x: 180, y: 56, w: 36, h: 14 },
  { text: 'Ridge', x: 224, y: 56, w: 50, h: 14 },
  { text: 'Rd,', x: 282, y: 56, w: 30, h: 14 },
  { text: 'Raleigh,', x: 180, y: 104, w: 68, h: 14 },
  { text: 'NC', x: 256, y: 104, w: 22, h: 14 },
  { text: '12176', x: 286, y: 104, w: 50, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(addressPartialValueCell, (box) => box.type === 'ADDRESS' && String(box.source || '').includes('label'), 'Chrome-ready should detect partial-start wrapped address value cell'),
  { x: 180, y: 0, w: 156, h: 118 },
  'Chrome-ready should cover partial-start wrapped address value cell'
);

const credentialWideGapValueCell = detectSensitive([
  { text: 'API', x: 0, y: 0, w: 28, h: 14 },
  { text: 'key', x: 36, y: 0, w: 28, h: 14 },
  { text: 'sk_live_51N9QpL3kW82m', x: 180, y: 0, w: 210, h: 14 },
  { text: '09db4f1afb', x: 180, y: 56, w: 92, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(credentialWideGapValueCell, (box) => box.type === 'API_KEY' && String(box.source || '').includes('label'), 'Chrome-ready should detect wide-gap credential value-cell tail'),
  { x: 180, y: 0, w: 210, h: 70 },
  'Chrome-ready should cover wide-gap credential value-cell tail'
);

const sshWideGapValueCell = detectSensitive([
  { text: 'SSH', x: 0, y: 0, w: 30, h: 14 },
  { text: 'fingerprint', x: 38, y: 0, w: 82, h: 14 },
  { text: 'SHA256:u2RzQX9tbA1bC2dE3fG4hI5jK6lM7n', x: 180, y: 0, w: 470, h: 14 },
  { text: '44b3456b', x: 180, y: 56, w: 76, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(sshWideGapValueCell, (box) => box.type === 'SECRET' && String(box.source || '').includes('label'), 'Chrome-ready should detect wide-gap SSH fingerprint value-cell tail'),
  { x: 180, y: 0, w: 470, h: 70 },
  'Chrome-ready should cover wide-gap SSH fingerprint value-cell tail'
);


const topEdgePartialEmployee = detectSensitive([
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
  coversRect(
    requireBox(topEdgePartialEmployee, (box) => box.type === type && (String(box.source || '').includes('edge') || String(box.source || '').includes('employee')), `Chrome-ready should detect top-edge partial employee ${type}`),
    target,
    `Chrome-ready should cover top-edge partial employee ${type}`
  );
}

const topEdgeCredentialTail = detectSensitive([
  { text: '92cf65d3a995d50d1', x: 12, y: 0, w: 174, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(topEdgeCredentialTail, (box) => box.type === 'TOKEN' && String(box.source || '').includes('edge'), 'Chrome-ready should detect standalone top-edge token tail'),
  { x: 12, y: 0, w: 174, h: 14 },
  'Chrome-ready should cover standalone top-edge token tail'
);

const bottomEdgeRawLogFragment = detectSensitive([
  { text: 'INFO', x: 0, y: 360, w: 38, h: 14 },
  { text: 'action=transfer', x: 48, y: 360, w: 122, h: 14 },
  { text: 't', x: 178, y: 360, w: 8, h: 14 },
  { text: '5b1b414', x: 48, y: 408, w: 68, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(bottomEdgeRawLogFragment, (box) => box.type === 'TOKEN' && String(box.source || '').includes('edge'), 'Chrome-ready should detect short bottom-edge raw-log token fragment'),
  { x: 48, y: 408, w: 68, h: 14 },
  'Chrome-ready should cover short bottom-edge raw-log token fragment'
);
assert.ok(
  !bottomEdgeRawLogFragment.some((box) => box.type === 'TOKEN' && String(box.source || '').includes('edge') && box.y <= 360 && box.x <= 48 && box.x + box.w >= 186),
  'Chrome-ready should not redact INFO/action prose as the edge token fragment'
);

const nonSensitiveEdgeProse = detectSensitive([
  { text: 'INFO', x: 0, y: 0, w: 38, h: 14 },
  { text: 'action=transfer', x: 48, y: 0, w: 122, h: 14 }
], { aggressiveOcr: true });
assert.equal(
  nonSensitiveEdgeProse.filter((box) => String(box.source || '').includes('edge')).length,
  0,
  'Chrome-ready should not redact ordinary edge log prose without sensitive-looking fragments'
);


const chromeBankPhiCredentialDevice = detectSensitive([
  { text: 'SWIFT/BIC', x: 0, y: 0, w: 80, h: 14 },
  { text: 'LPEZDBQW', x: 180, y: 0, w: 86, h: 14 },
  { text: 'Sort', x: 0, y: 28, w: 38, h: 14 },
  { text: 'code', x: 46, y: 28, w: 38, h: 14 },
  { text: '90-37-46', x: 180, y: 28, w: 78, h: 14 },
  { text: 'MRN', x: 0, y: 72, w: 34, h: 14 },
  { text: 'MRN-UX677804', x: 180, y: 72, w: 124, h: 14 },
  { text: 'Blood', x: 0, y: 100, w: 48, h: 14 },
  { text: 'type', x: 56, y: 100, w: 36, h: 14 },
  { text: 'AB-', x: 180, y: 100, w: 32, h: 14 },
  { text: 'OAuth', x: 0, y: 136, w: 52, h: 14 },
  { text: 'refresh', x: 60, y: 136, w: 62, h: 14 },
  { text: '1/0TM748KSKFD1EL10BZV3235L8N4', x: 180, y: 136, w: 300, h: 14 },
  { text: 'Seed', x: 0, y: 164, w: 42, h: 14 },
  { text: 'phrase', x: 50, y: 164, w: 54, h: 14 },
  { text: 'velvet', x: 180, y: 164, w: 54, h: 14 },
  { text: 'spruce', x: 242, y: 164, w: 60, h: 14 },
  { text: 'ridge', x: 310, y: 164, w: 46, h: 14 },
  { text: 'copper', x: 364, y: 164, w: 58, h: 14 },
  { text: 'quartz', x: 430, y: 164, w: 58, h: 14 },
  { text: 'spruce', x: 496, y: 164, w: 60, h: 14 },
  { text: 'UUID', x: 0, y: 200, w: 42, h: 14 },
  { text: '51d55d85-e0be-46e8-9c5d-a778b4d5f14e', x: 180, y: 200, w: 370, h: 14 },
  { text: 'Hostname', x: 0, y: 228, w: 76, h: 14 },
  { text: 'db-prod-0.internal', x: 180, y: 228, w: 150, h: 14 },
  { text: 'Your', x: 0, y: 264, w: 38, h: 14 },
  { text: 'case', x: 48, y: 264, w: 38, h: 14 },
  { text: '#', x: 94, y: 264, w: 10, h: 14 },
  { text: 'is', x: 112, y: 264, w: 14, h: 14 },
  { text: 'CASE-3837376.', x: 134, y: 264, w: 122, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'ACCOUNT' && String(box.source || '').includes('label'), 'Chrome-ready should detect SWIFT/BIC label values'),
  { x: 180, y: 0, w: 86, h: 14 },
  'Chrome-ready should cover SWIFT/BIC value'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'ROUTING' && String(box.source || '').includes('label'), 'Chrome-ready should detect sort code label values'),
  { x: 180, y: 28, w: 78, h: 14 },
  'Chrome-ready should cover sort code value'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'MEDICARE_ID' && String(box.source || '').includes('label') && box.y <= 72),
  { x: 180, y: 72, w: 124, h: 14 },
  'Chrome-ready should cover MRN value'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'MEDICARE_ID' && String(box.source || '').includes('label') && box.y <= 100 && box.y + box.h >= 114),
  { x: 180, y: 100, w: 32, h: 14 },
  'Chrome-ready should cover blood type value'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'TOKEN' && String(box.source || '').includes('label') && box.y <= 136 && box.y + box.h >= 150, 'Chrome-ready should detect OAuth refresh values'),
  { x: 180, y: 136, w: 300, h: 14 },
  'Chrome-ready should cover OAuth refresh token'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'SECRET' && String(box.source || '').includes('label') && box.y <= 164 && box.y + box.h >= 178, 'Chrome-ready should detect seed phrase values'),
  { x: 180, y: 164, w: 376, h: 14 },
  'Chrome-ready should cover seed phrase words'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'TOKEN' && String(box.source || '').includes('label') && box.y <= 200 && box.y + box.h >= 214, 'Chrome-ready should detect labeled UUID values'),
  { x: 180, y: 200, w: 370, h: 14 },
  'Chrome-ready should cover labeled UUID value'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'TOKEN' && String(box.source || '').includes('label') && box.y <= 228 && box.y + box.h >= 242, 'Chrome-ready should detect labeled hostnames'),
  { x: 180, y: 228, w: 150, h: 14 },
  'Chrome-ready should cover labeled hostname value'
);
coversRect(
  requireBox(chromeBankPhiCredentialDevice, (box) => box.type === 'GOV_ID' && String(box.source || '').includes('label'), 'Chrome-ready should detect case/reference IDs'),
  { x: 134, y: 264, w: 122, h: 14 },
  'Chrome-ready should cover case/reference ID'
);

const chromePhiTableAndLogSecrets = detectSensitive([
  { text: 'HEALTH', x: 0, y: 0, w: 58, h: 14 },
  { text: '(PHI)', x: 66, y: 0, w: 42, h: 14 },
  { text: 'MRN-', x: 0, y: 40, w: 38, h: 14 },
  { text: 'W1076916', x: 56, y: 40, w: 78, h: 14 },
  { text: 'AET685815910', x: 220, y: 40, w: 118, h: 14 },
  { text: 'K21.9', x: 360, y: 40, w: 48, h: 14 },
  { text: 'GERD', x: 416, y: 40, w: 42, h: 14 },
  { text: 'TWILIO_AUTH_TOKEN=85abc123def456', x: 0, y: 96, w: 300, h: 14 },
  { text: 'SENDGRID_API_KEY=SG', x: 0, y: 124, w: 170, h: 14 },
  { text: 'SSH_PRIVATE_KEY=', x: 0, y: 152, w: 136, h: 14 },
  { text: '-----BEGIN', x: 144, y: 152, w: 86, h: 14 }
], { aggressiveOcr: true });
coversRect(
  requireBox(chromePhiTableAndLogSecrets, (box) => box.type === 'MEDICARE_ID' && (String(box.source || '').includes('health') || String(box.source || '').includes('label')), 'Chrome-ready should detect PHI table rows'),
  { x: 56, y: 40, w: 402, h: 14 },
  'Chrome-ready should cover PHI table row values'
);
for (const [type, target, label] of [
  ['TOKEN', { x: 0, y: 96, w: 300, h: 14 }, 'TWILIO_AUTH_TOKEN'],
  ['API_KEY', { x: 0, y: 124, w: 170, h: 14 }, 'SENDGRID_API_KEY'],
  ['PRIVATE_KEY', { x: 0, y: 152, w: 230, h: 14 }, 'SSH_PRIVATE_KEY']
]) {
  coversRect(
    requireBox(chromePhiTableAndLogSecrets, (box) => box.type === type && (String(box.source || '').includes('key-value') || String(box.source || '').includes('log-secret')), `Chrome-ready should detect ${label}`),
    target,
    `Chrome-ready should cover ${label}`
  );
}


const chromeOrphanCredentialFragment = detectSensitive([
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
coversRect(
  requireBox(chromeOrphanCredentialFragment, (box) => ['API_KEY', 'SECRET', 'TOKEN'].includes(box.type) && String(box.source || '').includes('orphan'), 'Chrome-ready should detect tiny orphan credential fragment'),
  { x: 420, y: 60, w: 22, h: 14 },
  'Chrome-ready should cover tiny orphan credential fragment'
);

const chromeBenignTinyFragments = detectSensitive([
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
  chromeBenignTinyFragments.some((box) => String(box.source || '').includes('orphan')),
  false,
  'Chrome-ready should not redact benign tiny fragments without sensitive geometry'
);


const chromeDenseEmployeeSweep = detectSensitive([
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
for (const [type, target, label] of [
  ['NAME', { x: 20, y: 56, w: 92, h: 11 }, 'dense employee name'],
  ['SSN', { x: 140, y: 56, w: 94, h: 11 }, 'dense employee SSN'],
  ['DOB', { x: 245, y: 56, w: 87, h: 11 }, 'dense employee DOB'],
  ['EMAIL', { x: 330, y: 56, w: 204, h: 11 }, 'dense employee email'],
  ['PHONE', { x: 540, y: 56, w: 118, h: 11 }, 'dense employee phone'],
  ['CARD', { x: 650, y: 56, w: 156, h: 11 }, 'dense employee card'],
  ['SALARY', { x: 820, y: 56, w: 70, h: 11 }, 'dense employee salary']
]) {
  coversRect(
    requireBox(chromeDenseEmployeeSweep, (box) => box.type === type && String(box.source || '').includes('section-sweep'), `Chrome-ready should detect ${label} by section sweep`),
    target,
    `Chrome-ready should cover ${label}`
  );
}

const chromeDomainSectionSweep = detectSensitive([
  { text: 'HEALTH', x: 0, y: 0, w: 58, h: 12 },
  { text: '(PHI)', x: 66, y: 0, w: 42, h: 12 },
  { text: 'Insurance', x: 0, y: 36, w: 74, h: 12 },
  { text: 'ID', x: 82, y: 36, w: 18, h: 12 },
  { text: 'INS-4488271', x: 170, y: 36, w: 98, h: 12 },
  { text: 'Diagnosis', x: 0, y: 64, w: 78, h: 12 },
  { text: 'K21.9', x: 170, y: 64, w: 48, h: 12 },
  { text: 'GERD', x: 226, y: 64, w: 40, h: 12 },
  { text: 'VEHICLE', x: 0, y: 120, w: 62, h: 12 },
  { text: '&', x: 70, y: 120, w: 10, h: 12 },
  { text: 'GEO', x: 88, y: 120, w: 30, h: 12 },
  { text: 'VIN', x: 0, y: 156, w: 30, h: 12 },
  { text: '1HGCM82633A004352', x: 170, y: 156, w: 160, h: 12 },
  { text: 'GPS', x: 0, y: 184, w: 30, h: 12 },
  { text: 'coords', x: 38, y: 184, w: 52, h: 12 },
  { text: '35.7796', x: 170, y: 184, w: 64, h: 12 },
  { text: '-78.6382', x: 242, y: 184, w: 72, h: 12 },
  { text: 'BIOGRAPHIC', x: 0, y: 240, w: 90, h: 12 },
  { text: '&', x: 98, y: 240, w: 10, h: 12 },
  { text: 'MISC', x: 116, y: 240, w: 40, h: 12 },
  { text: 'Ethnicity', x: 0, y: 276, w: 76, h: 12 },
  { text: 'Amazigh', x: 180, y: 276, w: 62, h: 12 },
  { text: 'CREDENTIALS', x: 0, y: 332, w: 110, h: 12 },
  { text: 'Bearer', x: 0, y: 368, w: 54, h: 12 },
  { text: 'eyJhbGciOiJIUzI1NiJ9', x: 180, y: 368, w: 190, h: 12 },
  { text: 'CRYPTO', x: 0, y: 424, w: 62, h: 12 },
  { text: '&', x: 70, y: 424, w: 10, h: 12 },
  { text: 'WALLET', x: 88, y: 424, w: 58, h: 12 },
  { text: 'BTC', x: 0, y: 460, w: 30, h: 12 },
  { text: 'address', x: 38, y: 460, w: 62, h: 12 },
  { text: 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh', x: 180, y: 460, w: 390, h: 12 },
  { text: 'NETWORK', x: 0, y: 516, w: 72, h: 12 },
  { text: '&', x: 80, y: 516, w: 10, h: 12 },
  { text: 'DEVICE', x: 98, y: 516, w: 58, h: 12 },
  { text: 'UUID', x: 0, y: 552, w: 42, h: 12 },
  { text: '51d55d85-e0be-46e8-9c5d-a778b4d5f14e', x: 180, y: 552, w: 370, h: 12 }
], { aggressiveOcr: true });
for (const [type, target, label] of [
  ['MEDICARE_ID', { x: 170, y: 36, w: 98, h: 12 }, 'insurance ID'],
  ['MEDICARE_ID', { x: 170, y: 64, w: 96, h: 12 }, 'diagnosis row'],
  ['GOV_ID', { x: 170, y: 156, w: 160, h: 12 }, 'VIN'],
  ['ADDRESS', { x: 170, y: 184, w: 144, h: 12 }, 'GPS coordinates'],
  ['GOV_ID', { x: 180, y: 276, w: 62, h: 12 }, 'ethnicity'],
  ['TOKEN', { x: 180, y: 368, w: 190, h: 12 }, 'bearer/JWT'],
  ['TOKEN', { x: 180, y: 460, w: 390, h: 12 }, 'BTC address'],
  ['TOKEN', { x: 180, y: 552, w: 370, h: 12 }, 'UUID']
]) {
  coversRect(
    requireBox(
      chromeDomainSectionSweep,
      (box) => box.type === type && String(box.source || '').includes('section-sweep') && box.x <= target.x && box.y <= target.y && box.x + box.w >= target.x + target.w && box.y + box.h >= target.y + target.h,
      `Chrome-ready should detect ${label} by section sweep`
    ),
    target,
    `Chrome-ready should cover ${label}`
  );
}

const chromeSectionSweepNegative = detectSensitive([
  { text: 'Arabic', x: 0, y: 0, w: 52, h: 12 },
  { text: 'and', x: 60, y: 0, w: 28, h: 12 },
  { text: 'Muslim', x: 96, y: 0, w: 54, h: 12 },
  { text: 'are', x: 158, y: 0, w: 26, h: 12 },
  { text: 'ordinary', x: 192, y: 0, w: 70, h: 12 },
  { text: 'words', x: 270, y: 0, w: 46, h: 12 },
  { text: 'with', x: 324, y: 0, w: 34, h: 12 },
  { text: 'UTI', x: 366, y: 0, w: 28, h: 12 }
], { aggressiveOcr: true });
assert.equal(
  chromeSectionSweepNegative.some((box) => String(box.source || '').includes('section-sweep')),
  false,
  'Chrome-ready section sweep should not redact ordinary prose without sensitive section context'
);

function expectChromeRect(boxes, type, target, message) {
  coversRect(requireBox(boxes, (box) => box.type === type && box.x <= target.x && box.y <= target.y && box.x + box.w >= target.x + target.w && box.y + box.h >= target.y + target.h, message), target, message);
}

const chromeDenseBackstop = detectSensitive([
  { text: 'EMPLOYEE', x: 0, y: 0, w: 82, h: 12 },
  { text: 'MASTER', x: 90, y: 0, w: 62, h: 12 },
  { text: 'NAME', x: 0, y: 30, w: 38, h: 10 },
  { text: 'SSN', x: 120, y: 30, w: 30, h: 10 },
  { text: 'DOB', x: 220, y: 30, w: 30, h: 10 },
  { text: 'EMAIL', x: 310, y: 30, w: 44, h: 10 },
  { text: 'PHONE', x: 500, y: 30, w: 48, h: 10 },
  { text: 'CARD', x: 640, y: 30, w: 38, h: 10 },
  { text: 'SALARY', x: 790, y: 30, w: 54, h: 10 },
  { text: 'Priya', x: 0, y: 56, w: 38, h: 10 },
  { text: 'Park', x: 42, y: 56, w: 34, h: 10 },
  { text: '142-', x: 120, y: 56, w: 28, h: 10 },
  { text: '37-', x: 150, y: 56, w: 24, h: 10 },
  { text: '8280', x: 176, y: 56, w: 34, h: 10 },
  { text: '02/27/', x: 220, y: 56, w: 46, h: 10 },
  { text: '1998', x: 268, y: 56, w: 34, h: 10 },
  { text: 'priya.park', x: 310, y: 56, w: 76, h: 10 },
  { text: '@example.', x: 390, y: 56, w: 70, h: 10 },
  { text: 'com', x: 464, y: 56, w: 26, h: 10 },
  { text: '(972)', x: 500, y: 56, w: 42, h: 10 },
  { text: '655-', x: 544, y: 56, w: 32, h: 10 },
  { text: '6289', x: 578, y: 56, w: 34, h: 10 },
  { text: '4111', x: 640, y: 56, w: 34, h: 10 },
  { text: '1111', x: 676, y: 56, w: 34, h: 10 },
  { text: '1111', x: 712, y: 56, w: 34, h: 10 },
  { text: '1111', x: 748, y: 56, w: 34, h: 10 },
  { text: '$192,925', x: 790, y: 56, w: 70, h: 10 },
  { text: 'HEALTH', x: 0, y: 110, w: 55, h: 12 },
  { text: '(PHI)', x: 62, y: 110, w: 42, h: 12 },
  { text: 'Diagnosis', x: 0, y: 138, w: 76, h: 10 },
  { text: 'K21.9', x: 180, y: 138, w: 48, h: 10 },
  { text: 'GERD', x: 236, y: 138, w: 38, h: 10 },
  { text: 'VEHICLE', x: 0, y: 190, w: 60, h: 12 },
  { text: 'VIN', x: 0, y: 218, w: 28, h: 10 },
  { text: '1HGCM82633A004352', x: 180, y: 218, w: 150, h: 10 },
  { text: 'BANKING', x: 0, y: 270, w: 70, h: 12 },
  { text: 'Bank', x: 0, y: 298, w: 38, h: 10 },
  { text: 'Meridian', x: 180, y: 298, w: 70, h: 10 },
  { text: 'CREDENTIALS', x: 0, y: 350, w: 100, h: 12 },
  { text: 'GitHub', x: 0, y: 378, w: 54, h: 10 },
  { text: 'PAT', x: 60, y: 378, w: 30, h: 10 },
  { text: 'ghp_A1bC2dE3fH4iJ5kL6mN7oP8qR9sT0u', x: 180, y: 378, w: 330, h: 10 },
  { text: 'CRYPTO', x: 0, y: 430, w: 60, h: 12 },
  { text: 'ETH', x: 0, y: 458, w: 30, h: 10 },
  { text: 'address', x: 36, y: 458, w: 60, h: 10 },
  { text: '0x52908400098527886E0F7030069857D2E4169EE7', x: 180, y: 458, w: 360, h: 10 },
  { text: 'NETWORK', x: 0, y: 510, w: 70, h: 12 },
  { text: '&', x: 76, y: 510, w: 8, h: 12 },
  { text: 'DEVICE', x: 90, y: 510, w: 56, h: 12 },
  { text: 'UUID', x: 0, y: 538, w: 38, h: 10 },
  { text: '51d55d85-e0be-46e8-9c5d-a778b4d5f14e', x: 180, y: 538, w: 340, h: 10 },
  { text: 'GOVERNMENT', x: 0, y: 590, w: 95, h: 12 },
  { text: 'IDS', x: 102, y: 590, w: 30, h: 12 },
  { text: 'Passport', x: 0, y: 618, w: 70, h: 10 },
  { text: 'W11301547', x: 180, y: 618, w: 88, h: 10 },
  { text: 'PAYMENT', x: 0, y: 670, w: 70, h: 12 },
  { text: 'CARDS', x: 76, y: 670, w: 48, h: 12 },
  { text: 'Card', x: 0, y: 698, w: 36, h: 10 },
  { text: '3000', x: 180, y: 698, w: 34, h: 10 },
  { text: '074802', x: 220, y: 698, w: 54, h: 10 },
  { text: '32596', x: 280, y: 698, w: 48, h: 10 }
], { aggressiveOcr: true });
for (const [type, target, message] of [
  ['NAME', { x: 0, y: 56, w: 76, h: 10 }, 'Chrome-ready backstop should redact dense employee names'],
  ['SSN', { x: 120, y: 56, w: 90, h: 10 }, 'Chrome-ready backstop should redact dense employee SSNs'],
  ['DOB', { x: 220, y: 56, w: 82, h: 10 }, 'Chrome-ready backstop should redact dense employee DOBs'],
  ['EMAIL', { x: 310, y: 56, w: 180, h: 10 }, 'Chrome-ready backstop should redact dense employee emails'],
  ['PHONE', { x: 500, y: 56, w: 112, h: 10 }, 'Chrome-ready backstop should redact dense employee phones'],
  ['CARD', { x: 640, y: 56, w: 142, h: 10 }, 'Chrome-ready backstop should redact dense employee cards'],
  ['SALARY', { x: 790, y: 56, w: 70, h: 10 }, 'Chrome-ready backstop should redact dense employee salaries'],
  ['MEDICARE_ID', { x: 180, y: 138, w: 94, h: 10 }, 'Chrome-ready backstop should redact PHI diagnosis rows'],
  ['GOV_ID', { x: 180, y: 218, w: 150, h: 10 }, 'Chrome-ready backstop should redact vehicle/VIN values'],
  ['ACCOUNT', { x: 180, y: 298, w: 70, h: 10 }, 'Chrome-ready backstop should redact banking institution values'],
  ['TOKEN', { x: 180, y: 378, w: 330, h: 10 }, 'Chrome-ready registry/backstop should redact GitHub PATs'],
  ['TOKEN', { x: 180, y: 458, w: 360, h: 10 }, 'Chrome-ready crypto backstop should redact ETH addresses'],
  ['TOKEN', { x: 180, y: 538, w: 340, h: 10 }, 'Chrome-ready network backstop should redact UUIDs'],
  ['GOV_ID', { x: 180, y: 618, w: 88, h: 10 }, 'Chrome-ready government backstop should redact passport IDs'],
  ['CARD', { x: 180, y: 698, w: 148, h: 10 }, 'Chrome-ready payment backstop should redact synthetic cards']
]) expectChromeRect(chromeDenseBackstop, type, target, message);

const chromeBackstopNegative = detectSensitive([
  { text: 'Meridian', x: 0, y: 0, w: 70, h: 10 },
  { text: 'password', x: 0, y: 24, w: 70, h: 10 },
  { text: 'policy', x: 78, y: 24, w: 48, h: 10 },
  { text: 'changed', x: 132, y: 24, w: 60, h: 10 },
  { text: 'K21.9', x: 0, y: 48, w: 40, h: 10 },
  { text: 'UTI', x: 48, y: 48, w: 24, h: 10 }
], { aggressiveOcr: true });
assert.equal(chromeBackstopNegative.some((box) => ['ACCOUNT', 'SECRET', 'MEDICARE_ID'].includes(box.type)), false, 'Chrome-ready backstop should keep prose/UI negatives outside sensitive sections');

const chromeTwoColumnPdfEmployeeWords = [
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
const chromeTwoColumnPdfEmployeeBoxes = detectSensitive(chromeTwoColumnPdfEmployeeWords, { aggressiveOcr: true });
for (const [type, target, message] of [
  ['NAME', { x: 520, y: 66, w: 90, h: 10 }, 'two-column section sweep should keep right-column employee window open past unrelated left-column headings and redact names'],
  ['SSN', { x: 650, y: 66, w: 96, h: 10 }, 'two-column section sweep should redact right-column SSNs after unrelated left-column headings'],
  ['DOB', { x: 750, y: 66, w: 90, h: 10 }, 'two-column section sweep should redact right-column DOBs after unrelated left-column headings'],
  ['EMAIL', { x: 850, y: 66, w: 178, h: 10 }, 'two-column section sweep should redact right-column emails after unrelated left-column headings'],
  ['PHONE', { x: 1040, y: 66, w: 116, h: 10 }, 'two-column section sweep should redact right-column phones after unrelated left-column headings'],
  ['SALARY', { x: 1180, y: 66, w: 70, h: 10 }, 'two-column section sweep should redact right-column salaries after unrelated left-column headings']
]) expectChromeRect(chromeTwoColumnPdfEmployeeBoxes, type, target, message);

console.log('chrome-ready smoke tests passed');
