// Run: npx esbuild lib/fee-text.check.ts --bundle --platform=node | node   (part of `npm run check`)
import assert from 'node:assert/strict';
import { feeTextMessage, mobileNumber, smsHref, textCount, textTarget, DEFAULT_PARTS } from './fee-text';

// --- numbers ---
assert.equal(mobileNumber('0412 345 678'), '+61412345678');
assert.equal(mobileNumber('+61 412-345-678'), '+61412345678');
assert.equal(mobileNumber('61412345678'), '+61412345678');
assert.equal(mobileNumber('(02) 9876 5432'), null, 'landline');
assert.equal(mobileNumber('+61 2 9876 5432'), null, 'AU landline with code');
assert.equal(mobileNumber('+64 21 123 4567'), '+64211234567', 'NZ mobile');
assert.equal(mobileNumber(''), null);
assert.equal(mobileNumber(null), null);
assert.equal(mobileNumber('0412 345'), null, 'too short');

// --- who gets it ---
const adult = { full_name: 'Sam Patel', phone: '0412 345 678' };
assert.equal(textTarget(adult, false)?.number, '+61412345678');
const junior = { full_name: 'Mia Chen', phone: '0400 000 001', guardian_name: 'Lisa Chen', guardian_phone: '0423 556 901' };
assert.deepEqual(textTarget(junior, true), { shown: '0423 556 901', number: '+61423556901', name: 'Lisa Chen', childName: 'Mia Chen' });
assert.equal(textTarget({ full_name: 'Kid', phone: '0400 000 001' }, true), null, 'never text a child directly');
assert.equal(textTarget({ full_name: 'No Phone' }, false), null);

// --- message ---
const base = {
  target: { name: 'Sam Patel' }, clubName: 'Riverside FC', title: 'Summer camp fee', amount: '$85.00', due: 'Fri 12 Dec',
  link: 'https://itsfootball.club/riverside-fc/pay/x', bank: 'PayID treasurer@example.com\nBSB 062-000', reference: '7C1E9A52',
};
assert.equal(feeTextMessage({ ...base, parts: DEFAULT_PARTS }),
  'Hi Sam, Riverside FC here. Summer camp fee is $85.00, due Fri 12 Dec. Pay here: https://itsfootball.club/riverside-fc/pay/x');
assert.equal(feeTextMessage({ ...base, parts: { amount: true, link: true, bank: true, reference: true } }),
  'Hi Sam, Riverside FC here. Summer camp fee is $85.00, due Fri 12 Dec. Pay here: https://itsfootball.club/riverside-fc/pay/x or PayID treasurer@example.com BSB 062-000, ref 7C1E9A52');
assert.equal(feeTextMessage({ ...base, target: { name: 'Lisa Chen', childName: 'Mia Chen' }, parts: { amount: false, link: false, bank: true, reference: false } }),
  'Hi Lisa, Riverside FC here. Summer camp fee for Mia is due. Pay by PayID treasurer@example.com BSB 062-000');
assert.equal(feeTextMessage({ ...base, target: { name: '' }, bank: '  ', parts: { amount: true, link: false, bank: true, reference: true } }),
  'Hi there, Riverside FC here. Summer camp fee is $85.00, due Fri 12 Dec.', 'empty bank details add nothing, not even the reference');

assert.equal(smsHref('+61412345678', 'Hi & bye'), 'sms:+61412345678?&body=Hi%20%26%20bye');
assert.equal(textCount('x'.repeat(160)), 1);
assert.equal(textCount('x'.repeat(161)), 2);
assert.equal(textCount('x'.repeat(307)), 3);

console.log('fee-text: ok');
