// Self-check for the safety card's contacts. Run: npx esbuild lib/safety-card.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { safetyContacts } from './safety-card';

const of = (guardian_name: string | null, guardian_phone: string | null, emergency_contact: string | null) => safetyContacts({ guardian_name, guardian_phone, emergency_contact });
const brief = (r: ReturnType<typeof of>) => r.contacts.map(c => `${c.name}|${c.role}|${c.tel}`);

assert.deepEqual(brief(of('Grace Lee', '0400 000 010', 'Nan Lee 0411 222 010')), ['Grace Lee|parent|0400000010', 'Nan Lee|emergency|0411222010']);
assert.deepEqual(brief(of(null, '(02) 9555 0100', null)), ['Parent or guardian|parent|0295550100']);
assert.deepEqual(brief(of('Grace', null, 'Uncle Bilal (+61 411-222-014)')), ['Uncle Bilal|emergency|+61411222014']);
assert.deepEqual(brief(of('Grace', null, '0411 222 014, Nan')), ['Nan|emergency|0411222014']);
assert.deepEqual(brief(of('Grace', '0400000010', 'Grace 0400 000 010')), ['Grace|parent|0400000010'], 'the same number once');
assert.deepEqual(of('Grace', 'ask', 'Nan Lee'), { contacts: [], unreachable: 'Nan Lee' }, 'a name with no number is not a contact');
assert.deepEqual(of(null, null, null), { contacts: [], unreachable: null });
