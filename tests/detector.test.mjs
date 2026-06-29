import assert from 'node:assert/strict';
import { cardNetwork, detectSensitive, detectSensitiveText, luhnValid, normalizeDigitString } from '../src/detector.js';

function types(text) {
  return detectSensitiveText(text).map((box) => box.type);
}

function has(text, type) {
  assert.ok(types(text).includes(type), `Expected ${type} in ${text}`);
}

function notHas(text, type) {
  assert.ok(!types(text).includes(type), `Did not expect ${type} in ${text}`);
}

assert.equal(normalizeDigitString('4S32-O0Il-BZG'), '45320011826');
assert.equal(luhnValid('4242424242424242'), true);
assert.equal(luhnValid('4242424242424241'), false);
assert.equal(cardNetwork('4242424242424242'), 'Visa');
assert.equal(cardNetwork('5555555555554444'), 'Mastercard');
assert.equal(cardNetwork('378282246310005'), 'Amex');
assert.equal(cardNetwork('6011111111111117'), 'Discover');
assert.equal(cardNetwork('30569309025904'), 'Diners');
assert.equal(cardNetwork('3530111333300000'), 'JCB');

has('dev@example.com', 'EMAIL');
has('+1 (312) 555-0198', 'PHONE');
has('4242424242424242', 'CARD');
has('4242 4242 4242 4242', 'CARD');
has('4S42 4242 4242 4242', 'CARD');
notHas('1234567890123456', 'CARD');
has('ssn 123-45-6789', 'SSN');
notHas('ssn 000-00-0000', 'SSN');
has('sk-live-thisIsASecretKey123456789', 'API_KEY');
has('ghp_1234567890abcdefABCDEF1234567890abcdef', 'API_KEY');
has('AKIAIOSFODNN7EXAMPLE', 'API_KEY');
has('AIzaSyA-ExampleGoogleApiKeyValue123456', 'API_KEY');
has('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.signature', 'TOKEN');
has('-----BEGIN PRIVATE KEY-----', 'PRIVATE_KEY');
has('arn:aws:iam::123456789012:role/example', 'AWS_ARN');
has('192.168.1.1', 'IP');
has('fe80:0000:0000:0000:0202:b3ff:fe1e:8329', 'IP');
has('00:1A:2B:3C:4D:5E', 'MAC');
has('DOB is 05/14/1977', 'DOB');
has('Date of birth 06/09/2002', 'DOB');
has('Address 5258 Hollis St, Madison, WI 35493', 'ADDRESS');
has('License plate BEE-8996', 'LICENSE_PLATE');
has('Passport No. W05490141', 'GOV_ID');
has("Driver's license WI4210605", 'GOV_ID');
has('Tax ID (EIN) 20-1002761', 'TAX_ID');
has('Medicare ID 0935-FB15', 'MEDICARE_ID');
has('Routing No. 531544666', 'ROUTING');
notHas('Routing No. 531544666', 'SSN');
has('Account No. 31079760482', 'ACCOUNT');
notHas('Account No. 31079760482', 'PHONE');
has('IBAN US85 0248 9316 7344', 'IBAN');
has('Bearer token d96fdee93db7e733fe01f6515148224ff2df7 976', 'TOKEN');
notHas('Bearer token d96fdee93db7e733fe01f6515148224ff2df7 976', 'SECRET');
has('Password P@ssw0rd_904', 'SECRET');
has('SSN ends in 7168', 'SSN');
has('card I was charged on ends in 5634', 'CARD');
notHas('31079760482', 'PHONE');
has('Full name Liam Park', 'NAME');
has('Customer (Diego Bauer): Hi', 'NAME');
has('Elena Bergstrom', 'NAME');
notHas('Personal Identity', 'NAME');
notHas('RedactShot Leak Bench', 'NAME');
notHas('Hollis St,', 'NAME');
notHas('Passport No.', 'NAME');
notHas('Account No.', 'NAME');
notHas('Email Phone', 'NAME');
notHas('Raw Log Dump', 'NAME');
has('$143,605', 'SALARY');
has('Expiry / CVV 09/29 409', 'EXPIRY');
has('Expiry / CVV 09/29 409', 'CVV');
has('Visa card 4890 2307 2002 5833', 'CARD');
has('temp password was sent to diego.bauer@example.com', 'EMAIL');
has('session=741fe1b97f06ae15 action=download', 'TOKEN');
has('oken=8c2a35bc453ceb7c9db913c3', 'TOKEN');
has('tmp9401218a was sent to diego.bauer@example.com', 'SECRET');
notHas('Email liam.park93@gmail.com Phone (803) 944-3037', 'PHONE');
has('02/27/1998', 'DOB');
has('A69034709', 'GOV_ID');
has('WI0144392', 'GOV_ID');
has('69-5835779', 'TAX_ID');
has('9465-IY05', 'MEDICARE_ID');
has('TGN-3652', 'LICENSE_PLATE');
has('SHA256:619151e2a620283e1607988a8eb1a44558aa9fc718d', 'SECRET');
has('user=ingrid.nguyen@internal', 'EMAIL');
notHas('2026-07-21 15:30:50', 'DOB');
has('945-15-S706', 'SSN');
has('sr_live_f215c2d69572feb1b5ac16e15eec3025', 'API_KEY');
has('I535-TKSO', 'MEDICARE_ID');

const split = detectSensitive([
  { text: '4242', x: 0, y: 0, w: 40, h: 14 },
  { text: '4242', x: 44, y: 0, w: 40, h: 14 },
  { text: '4242', x: 88, y: 0, w: 40, h: 14 },
  { text: '4242', x: 132, y: 0, w: 40, h: 14 }
]);
assert.ok(split.some((box) => box.type === 'CARD'), 'split card groups should be detected');
assert.ok(split.find((box) => box.type === 'CARD').w > 130, 'split card redaction should cover the full sequence');

const passwordValue = detectSensitive([
  { text: 'Password', x: 0, y: 0, w: 70, h: 14 },
  { text: 'P@ssw0rd_904', x: 96, y: 0, w: 110, h: 14 }
]);
const passwordBox = passwordValue.find((box) => box.type === 'SECRET');
assert.ok(passwordBox, 'password values should be detected');
assert.ok(passwordBox.x >= 90, 'password box should cover the value, not just the label');

const dobValue = detectSensitive([
  { text: 'DOB', x: 0, y: 0, w: 28, h: 14 },
  { text: 'is', x: 35, y: 0, w: 14, h: 14 },
  { text: '05/14/1977', x: 60, y: 0, w: 90, h: 14 }
]);
const dobBox = dobValue.find((box) => box.type === 'DOB');
assert.ok(dobBox, 'DOB values should be detected');
assert.ok(dobBox.x >= 55 && dobBox.w <= 105, 'DOB box should stay focused on the date value');

const ibanValue = detectSensitive([
  { text: 'IBAN', x: 0, y: 0, w: 38, h: 14 },
  { text: 'US85', x: 50, y: 0, w: 42, h: 14 },
  { text: '0248', x: 100, y: 0, w: 42, h: 14 },
  { text: '9316', x: 150, y: 0, w: 42, h: 14 },
  { text: '7344', x: 200, y: 0, w: 42, h: 14 }
]);
const ibanBox = ibanValue.find((box) => box.type === 'IBAN');
assert.ok(ibanBox, 'IBAN values should be detected');
assert.ok(ibanBox.w > 180, 'IBAN box should cover the full grouped value');

const wrappedPhone = detectSensitive([
  { text: '(803)', x: 0, y: 0, w: 45, h: 14 },
  { text: '944-3037', x: 0, y: 18, w: 80, h: 14 }
]);
assert.ok(wrappedPhone.some((box) => box.type === 'PHONE'), 'line-wrapped phones should be detected');

const wrappedToken = detectSensitive([
  { text: 'token', x: 0, y: 0, w: 45, h: 14 },
  { text: '=b9bdbc7d38043d714659c5', x: 0, y: 18, w: 210, h: 14 }
]);
assert.ok(wrappedToken.some((box) => box.type === 'TOKEN' || box.type === 'SECRET'), 'line-wrapped token values should be detected');

const employeeRow = detectSensitive([
  { text: 'Caleb', x: 0, y: 0, w: 50, h: 14 },
  { text: 'Lindqvist', x: 58, y: 0, w: 80, h: 14 },
  { text: '993-71-1476', x: 200, y: 0, w: 100, h: 14 },
  { text: 'caleb.lindqvist84@gmail.com', x: 350, y: 0, w: 220, h: 14 },
  { text: '(276)', x: 620, y: 0, w: 50, h: 14 },
  { text: '723-3999', x: 678, y: 0, w: 80, h: 14 },
  { text: '$176,645', x: 820, y: 0, w: 80, h: 14 }
]);
for (const type of ['NAME', 'SSN', 'EMAIL', 'PHONE', 'SALARY']) {
  assert.ok(employeeRow.some((box) => box.type === type), `employee rows should detect ${type}`);
}

const ocrConfusedEmployeeRow = detectSensitive([
  { text: 'Yuki', x: 0, y: 0, w: 40, h: 14 },
  { text: 'Hassan', x: 48, y: 0, w: 58, h: 14 },
  { text: '966-69-O560', x: 180, y: 0, w: 100, h: 14 },
  { text: 'yuki_hassan44@protonmail.com', x: 340, y: 0, w: 220, h: 14 },
  { text: '(787)', x: 620, y: 0, w: 50, h: 14 },
  { text: '223-8270', x: 678, y: 0, w: 80, h: 14 },
  { text: '$148,732', x: 820, y: 0, w: 80, h: 14 }
]);
assert.ok(ocrConfusedEmployeeRow.some((box) => box.type === 'SSN'), 'OCR-confused employee SSNs should be detected');

const damagedEmailRow = detectSensitive([
  { text: 'Email', x: 0, y: 0, w: 42, h: 14 },
  { text: 'fatimabergstrom74@acme-corp,net', x: 180, y: 0, w: 260, h: 14 }
]);
const damagedEmailBox = damagedEmailRow.find((box) => box.type === 'EMAIL');
assert.ok(damagedEmailBox, 'label/value fallback should cover OCR-damaged email values');
assert.ok(damagedEmailBox.x >= 170, 'email fallback should cover the value, not the label');

const labelsOnlyRow = detectSensitive([
  { text: 'Name', x: 0, y: 0, w: 42, h: 14 },
  { text: 'SSN', x: 180, y: 0, w: 30, h: 14 },
  { text: 'Email', x: 340, y: 0, w: 42, h: 14 },
  { text: 'Phone', x: 620, y: 0, w: 50, h: 14 },
  { text: 'Salary', x: 820, y: 0, w: 60, h: 14 }
]);
assert.ok(!labelsOnlyRow.some((box) => ['EMAIL', 'PHONE', 'SALARY'].includes(box.type)), 'table headers alone should not produce value fallback boxes');

const ocrOnlyDocumentTable = detectSensitive([
  { text: 'Name', x: 0, y: 0, w: 42, h: 14 },
  { text: 'SSN', x: 180, y: 0, w: 30, h: 14 },
  { text: 'Email', x: 340, y: 0, w: 42, h: 14 },
  { text: 'Phone', x: 620, y: 0, w: 50, h: 14 },
  { text: 'Salary', x: 820, y: 0, w: 60, h: 14 },
  { text: 'A1sha', x: 0, y: 30, w: 48, h: 14 },
  { text: 'Pate1', x: 56, y: 30, w: 46, h: 14 },
  { text: '709-70-', x: 180, y: 30, w: 72, h: 14 },
  { text: '9712', x: 180, y: 48, w: 42, h: 14 },
  { text: 'aishapatel42@gmail', x: 340, y: 30, w: 168, h: 14 },
  { text: 'com', x: 512, y: 30, w: 30, h: 14 },
  { text: '(276)', x: 620, y: 30, w: 50, h: 14 },
  { text: '2ll-', x: 678, y: 30, w: 38, h: 14 },
  { text: '4923', x: 620, y: 48, w: 42, h: 14 },
  { text: 'S83,45G', x: 820, y: 30, w: 70, h: 14 }
], { aggressiveOcr: true });
for (const type of ['NAME', 'SSN', 'EMAIL', 'PHONE', 'SALARY']) {
  assert.ok(ocrOnlyDocumentTable.some((box) => box.type === type && box.source === 'ocr-table'), `OCR table fallback should detect ${type}`);
}

const ocrTableEmailBox = ocrOnlyDocumentTable.find((box) => box.type === 'EMAIL' && box.source === 'ocr-table');
assert.ok(ocrTableEmailBox.w > 170, 'OCR table email fallback should cover the column value region');

const inlineContext = detectSensitive([
  { text: 'Hi,', x: 0, y: 0, w: 24, h: 14 },
  { text: 'my', x: 34, y: 0, w: 20, h: 14 },
  { text: 'account', x: 64, y: 0, w: 70, h: 14 },
  { text: 'email', x: 144, y: 0, w: 48, h: 14 },
  { text: 'is', x: 202, y: 0, w: 18, h: 14 },
  { text: 'sofia.castillO1O@zentech', x: 230, y: 0, w: 230, h: 14 },
  { text: 'io', x: 468, y: 0, w: 20, h: 14 },
  { text: 'SSN', x: 0, y: 28, w: 30, h: 14 },
  { text: 'ends', x: 40, y: 28, w: 42, h: 14 },
  { text: 'in', x: 92, y: 28, w: 18, h: 14 },
  { text: '9153.', x: 120, y: 28, w: 50, h: 14 }
], { aggressiveOcr: true });
const inlineEmailBox = inlineContext.find((box) => box.type === 'EMAIL' && box.source === 'ocr-context');
const inlineSsnBox = inlineContext.find((box) => box.type === 'SSN' && box.source === 'ocr-context');
assert.ok(inlineEmailBox, 'inline context fallback should detect damaged email values');
assert.ok(inlineEmailBox.x <= 205 && inlineEmailBox.w >= 280, 'inline email fallback should cover the value phrase');
assert.ok(inlineSsnBox, 'inline context fallback should detect partial SSN phrases');
assert.ok(inlineSsnBox.x <= 45 && inlineSsnBox.w >= 120, 'inline SSN fallback should cover the phrase after the label');

const wrappedContext = detectSensitive([
  { text: 'Customer:', x: 0, y: 0, w: 80, h: 14 },
  { text: 'Sure,', x: 90, y: 0, w: 45, h: 14 },
  { text: 'SSN', x: 145, y: 0, w: 30, h: 14 },
  { text: 'ends', x: 0, y: 24, w: 42, h: 14 },
  { text: 'in', x: 52, y: 24, w: 18, h: 14 },
  { text: '9153.', x: 80, y: 24, w: 50, h: 14 },
  { text: 'Address', x: 0, y: 70, w: 70, h: 14 },
  { text: '9044', x: 180, y: 70, w: 42, h: 14 },
  { text: 'Birchwood', x: 232, y: 70, w: 80, h: 14 },
  { text: 'Ln,', x: 322, y: 70, w: 28, h: 14 },
  { text: 'WI', x: 180, y: 94, w: 20, h: 14 },
  { text: '19892', x: 210, y: 94, w: 52, h: 14 },
  { text: 'SSH', x: 0, y: 140, w: 30, h: 14 },
  { text: 'fingerprint', x: 40, y: 140, w: 100, h: 14 },
  { text: 'SHA256:abc123def4567890', x: 180, y: 140, w: 220, h: 14 },
  { text: '44b3456b', x: 300, y: 164, w: 80, h: 14 }
], { aggressiveOcr: true });
const wrappedSsnTail = wrappedContext.find((box) => box.type === 'SSN' && box.source === 'ocr-continuation' && box.text.includes('9153'));
const wrappedAddressTail = wrappedContext.find((box) => box.type === 'ADDRESS' && box.source === 'ocr-continuation' && box.text.includes('19892'));
const wrappedSecretTail = wrappedContext.find((box) => box.type === 'SECRET' && box.source === 'ocr-continuation' && box.text.includes('44b3456b'));
assert.ok(wrappedSsnTail, 'wrapped SSN continuation tails should be redacted');
assert.ok(wrappedSsnTail.y >= 20, 'wrapped SSN continuation should cover the next line');
assert.ok(wrappedAddressTail, 'wrapped address state and ZIP tails should be redacted');
assert.ok(wrappedSecretTail, 'wrapped SSH fingerprint tails should be redacted');

const wrappedTableContinuation = detectSensitive([
  { text: 'Name', x: 0, y: 0, w: 42, h: 14 },
  { text: 'SSN', x: 180, y: 0, w: 30, h: 14 },
  { text: 'Email', x: 340, y: 0, w: 42, h: 14 },
  { text: 'Phone', x: 620, y: 0, w: 50, h: 14 },
  { text: 'Salary', x: 820, y: 0, w: 60, h: 14 },
  { text: 'Kenji', x: 0, y: 30, w: 48, h: 14 },
  { text: '589-79-', x: 180, y: 30, w: 72, h: 14 },
  { text: 'kenji_bergstrom24@protonmail', x: 340, y: 30, w: 258, h: 14 },
  { text: '(787)', x: 620, y: 30, w: 50, h: 14 },
  { text: '371-', x: 678, y: 30, w: 38, h: 14 },
  { text: '$83,456', x: 820, y: 30, w: 70, h: 14 },
  { text: 'Bergstrom', x: 0, y: 52, w: 88, h: 14 },
  { text: '7219', x: 180, y: 52, w: 42, h: 14 },
  { text: 'com', x: 512, y: 52, w: 30, h: 14 },
  { text: '7978', x: 620, y: 52, w: 42, h: 14 }
], { aggressiveOcr: true });
assert.ok(
  wrappedTableContinuation.some((box) => box.type === 'SSN' && box.source === 'ocr-table-continuation' && box.text.includes('7219')),
  'OCR table continuation should redact split SSN tails'
);
assert.ok(
  wrappedTableContinuation.some((box) => box.type === 'EMAIL' && box.source === 'ocr-table-continuation' && box.text.includes('com')),
  'OCR table continuation should redact split email domain tails'
);
assert.ok(
  wrappedTableContinuation.some((box) => box.type === 'PHONE' && box.source === 'ocr-table-continuation' && box.text.includes('7978')),
  'OCR table continuation should redact split phone tails'
);


const disabled = detectSensitiveText('dev@example.com', { categories: { emails: false } });
assert.ok(!disabled.some((box) => box.type === 'EMAIL'), 'disabled categories should be respected');

console.log('detector tests passed');
