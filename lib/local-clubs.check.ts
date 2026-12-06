// Self-check for local search helpers.
// Run: npx esbuild lib/local-clubs.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { areaAnswer, areaPath, isIndexableArea, planPrice, playSentence, teamChips } from './local-clubs';

assert.equal(areaPath({ key: 'canterbury-bankstown' }), '/clubs/canterbury-bankstown');

// Junior teams fold into one age range; senior names are the club's own
assert.deepEqual(teamChips([
  { name: 'Under 9 Blue', age_group: 'U9', is_junior: true },
  { name: 'U12 Girls', age_group: 'U12', is_junior: true },
  { name: 'First Grade', is_junior: false },
  { name: 'Over 35s', is_junior: false },
]), ['Juniors U9 to U12', 'First Grade', 'Over 35s']);
assert.deepEqual(teamChips([{ name: 'Minis', is_junior: true }]), ['Juniors']);
assert.deepEqual(teamChips([{ name: 'U7', age_group: 'U7', is_junior: true }]), ['Juniors U7']);
assert.deepEqual(teamChips([]), []);

assert.equal(planPrice({ price_cents: 12000, duration_months: 12 }), '$120 a year');
assert.equal(planPrice({ price_cents: 1550, duration_months: 1 }), '$15.50 a month');
assert.equal(planPrice({ price_cents: 9000, duration_months: 6 }), '$90 for 6 months');
assert.equal(planPrice({ price_cents: 0, duration_months: 12 }), null, 'Free plan: no price line');
assert.equal(planPrice(null), null);

assert.equal(
  playSentence({ name: 'Austral Nepalese Community Club', place: 'Austral NSW', chips: ['Men’s open', 'Over 35s'], ground: 'Craik Park', price: '$120 a year' }),
  'Austral Nepalese Community Club is a football (soccer) club in Austral NSW. It fields Men’s open and Over 35s, with home games at Craik Park. Membership starts at $120 a year.'
);
assert.equal(playSentence({ name: 'X FC', chips: [], ground: null }), 'X FC is a football (soccer) club.');
assert.ok(playSentence({ name: 'X FC', chips: ['Juniors U6 to U10'] }).includes('junior teams U6 to U10'));

const one = { name: 'ANCC', suburb: 'Austral', ground: 'Craik Park', chips: ['Seniors'], price: '$120 a year', nextGame: null };
assert.equal(areaAnswer({ key: 'liverpool' }, [one]), 'One football (soccer) club in the Liverpool council area runs on itsfootball.club: ANCC, at Craik Park in Austral. It fields Seniors. Membership starts at $120 a year.');
assert.ok(areaAnswer({ key: 'liverpool' }, [one, { ...one, name: 'B FC', suburb: 'Casula' }]).startsWith('2 football (soccer) clubs'));
assert.ok(areaAnswer({ key: 'liverpool' }, []).startsWith('No football clubs'));

assert.equal(isIndexableArea(0, true), false);
assert.equal(isIndexableArea(1, false), false);
assert.equal(isIndexableArea(1, true), true);
assert.equal(isIndexableArea(2, false), true);
console.log('local-clubs ok');
