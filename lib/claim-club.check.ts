import assert from 'node:assert/strict';
import { parseClaim, claimMessage } from './claim-club';

const ok = parseClaim({ clubId: 'c1', want: 'claim', name: ' Sam <b> ', email: 'Sam@Club.org', phone: '0400 000 000', role: 'Secretary', note: 'hi' });
assert.ok(!('error' in ok));
if (!('error' in ok)) {
  assert.equal(ok.name, 'Sam b');
  assert.equal(ok.email, 'sam@club.org');
  assert.equal(claimMessage(ok, 'X FC (/x)'), 'Wants to run: X FC (/x)\nRole at the club: Secretary\nPhone: 0400 000 000\n\nhi');
}
assert.deepEqual(parseClaim({ clubId: 'c1', want: 'claim', name: 'Sam', email: 'sam@club.org', phone: '123', role: 'Secretary' }), { error: 'Type a phone number we can call.' });
assert.deepEqual(parseClaim({ clubId: 'c1', want: 'x', name: 'Sam', email: 'sam@club.org', phone: '0400000000', role: 'Secretary' }), { error: 'Pick Claim this club or Remove this page.' });
assert.deepEqual(parseClaim({ clubId: 'c1', want: 'remove', name: 'Sam', email: 'sam@club.org', phone: '0400000000', role: 'King' }), { error: 'Pick your role at the club.' });
console.log('claim-club ok');
