import assert from 'node:assert/strict';
import { summarise, settingLabel } from './email-verification';

const now = Date.parse('2027-01-01T00:00:00Z');
const users = [
  { id: 'a', email: 'a@x.com', created_at: '2026-12-20T00:00:00Z', email_confirmed_at: '2026-12-20T00:10:00Z', last_sign_in_at: '2026-12-20T00:11:00Z' },
  { id: 'b', email: 'b@x.com', created_at: '2026-12-21T00:00:00Z', email_confirmed_at: null },
  { id: 'c', email: 'c@x.com', created_at: '2026-10-01T00:00:00Z', email_confirmed_at: null, last_sign_in_at: null },
  { id: 'd', email: 'd@x.com', created_at: '2026-12-22T00:00:00Z', email_confirmed_at: '2026-12-22T00:00:01Z', provider: 'google' },
];
const v = summarise(users, null, now);
assert.equal(v.total, 4);
assert.equal(v.confirmed, 2);
assert.deepEqual(v.waiting.map(w => w.id), ['b', 'c']); // newest first
assert.equal(v.waiting[0].signed_in, false);
assert.deepEqual(v.recent, { signups: 2, confirmed: 1, instant: 0 }); // Google sign-ins don't count
assert.deepEqual(settingLabel(v), { on: true, text: 'Looks on, from recent sign-ups' });

const off = summarise([{ id: 'e', email: 'e@x.com', created_at: '2026-12-30T00:00:00Z', email_confirmed_at: '2026-12-30T00:00:00Z' }], null, now);
assert.equal(settingLabel(off).on, false);
assert.equal(settingLabel(summarise([], true, now)).text, 'On in Supabase');
assert.equal(settingLabel(summarise([], null, now)).on, null);
console.log('email-verification ok');
