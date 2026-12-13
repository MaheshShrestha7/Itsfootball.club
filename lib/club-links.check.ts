import assert from 'node:assert/strict';
import { findClubLink, type ClubLink } from './club-links';

const c = (id: string, name: string, short_name: string | null = null): ClubLink => ({ id, slug: id, name, short_name, logo_url: null });
const clubs = [c('ancc', 'Austral Nepalese Community Club', 'ANCC'), c('fewa-fc', 'Fewa FC', 'Fewa'), c('hnfc', 'Hornsby North FC', 'HNFC'), c('a', 'United FC'), c('b', 'United FC')];

assert.equal(findClubLink(clubs, 'ancc', 'Fewa FC')?.slug, 'fewa-fc');
assert.equal(findClubLink(clubs, 'ancc', ' fewa fc ')?.slug, 'fewa-fc', 'case and spaces ignored');
assert.equal(findClubLink(clubs, 'ancc', 'HNFC')?.slug, 'hnfc', 'short name matches');
assert.equal(findClubLink(clubs, 'ancc', 'ANCC'), null, 'never the own club');
assert.equal(findClubLink(clubs, 'ancc', 'Nepal United FC'), null, 'no club, no link');
assert.equal(findClubLink(clubs, 'ancc', 'United FC'), null, 'two clubs share the name');
assert.equal(findClubLink(clubs, 'ancc', 'Hornsby North', 'hnfc')?.slug, 'hnfc', 'admin-picked club wins over the name');
assert.equal(findClubLink(clubs, 'ancc', 'Fewa FC', 'gone')?.slug, 'fewa-fc', 'a hidden/removed linked club falls back to the name');
console.log('club-links ok');
