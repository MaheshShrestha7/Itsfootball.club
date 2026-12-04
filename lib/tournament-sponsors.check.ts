import assert from 'node:assert/strict';
import { sponsorGroups, sponsorSize, logoSpan, headerSponsors, titleSponsor, moveSponsor, normaliseWebsite, defaultPlacement, categoryLabel, sponsorAgeGroups, showsInAgeGroup, TournamentSponsor } from './tournament-sponsors';

const s = (id: string, category: string, display_order: number, placement: 'title' | 'header' | 'list' = 'list', is_active = true): TournamentSponsor =>
  ({ id, tournament_id: 't', name: id, category, placement, display_order, is_active });
const list = [s('food', 'Food partner', 0), s('radio', 'media', 1, 'header'), s('gold2', 'gold', 2, 'header'), s('plat', 'platinum', 3, 'header'), s('gold1', 'gold', 4), s('off', 'gold', 5, 'header', false)];

const groups = sponsorGroups(list);
assert.deepEqual(groups.map(g => g.title), ['Platinum', 'Gold', 'Media partner', 'Food partner'], 'presets in order, own categories last, hidden left out');
assert.deepEqual(groups[1].sponsors.map(x => x.id), ['gold2', 'gold1'], 'host order inside a category');
assert.equal(groups[0].size, 'platinum');
assert.equal(groups[3].size, 'small', 'own categories are small');
assert.deepEqual(headerSponsors(list).map(x => x.id), ['plat', 'gold2', 'radio'], 'header strip biggest first, hidden left out');
assert.equal(sponsorSize({ category: 'Food partner', logo_size: 'silver' }), 'silver', 'host size wins');
assert.equal(sponsorSize({ category: 'gold', logo_size: null }), 'gold', 'no size: the category');
assert.equal(sponsorSize({ category: 'gold' }), 'gold', 'before the migration');
assert.deepEqual(logoSpan('silver', 'small'), { desk: 2, phone: 2 }, 'a bigger logo spans more of a small row');
assert.deepEqual(logoSpan('platinum', 'small'), { desk: 3, phone: 3 });
assert.deepEqual(logoSpan('small', 'platinum'), { desk: 1, phone: 1 });
assert.deepEqual(logoSpan('gold', 'gold'), { desk: 1, phone: 1 });
assert.deepEqual(moveSponsor(list, 'plat', -1), [{ id: 'plat', display_order: 2 }, { id: 'gold2', display_order: 3 }]);
assert.deepEqual(moveSponsor(list, 'food', -1), [], 'first stays first');
assert.equal(normaliseWebsite(' momohouse.com.au '), 'https://momohouse.com.au');
assert.equal(normaliseWebsite('http://a.au'), 'http://a.au');
assert.equal(normaliseWebsite(''), '');
assert.equal(defaultPlacement('gold'), 'header');
assert.equal(defaultPlacement('media'), 'list');
assert.equal(categoryLabel('media'), 'Media partner');
assert.equal(categoryLabel('Food partner'), 'Food partner');
assert.equal(titleSponsor(list), undefined);
const withTitle = [...list, s('main', 'platinum', 9, 'title')];
assert.equal(titleSponsor(withTitle)!.id, 'main');
assert.ok(!headerSponsors(withTitle).some(x => x.id === 'main'), 'the main sponsor is not repeated in the strip');
assert.ok(sponsorGroups(withTitle)[0].sponsors.some(x => x.id === 'main'), 'but it is in the list');
// Age groups: the first age group is 'root', the others 'u11' and 'u13'
const ag = (tournament_id: string, age_group_ids?: string[] | null) => ({ tournament_id, age_group_ids });
assert.equal(sponsorAgeGroups(ag('root', null), 'root'), 'all', 'on the first age group with no list: every age group');
assert.equal(sponsorAgeGroups(ag('root'), 'root'), 'all', 'before the migration');
assert.deepEqual(sponsorAgeGroups(ag('u11', null), 'root'), ['u11'], 'older sponsor on another age group: only that one');
assert.deepEqual(sponsorAgeGroups(ag('root', ['u11', 'u13']), 'root'), ['u11', 'u13']);
assert.equal(showsInAgeGroup(ag('root', null), 'u13', 'root'), true, 'all includes an age group added later');
assert.equal(showsInAgeGroup(ag('root', ['u11']), 'u13', 'root'), false);
assert.equal(showsInAgeGroup(ag('root', ['u11']), 'root', 'root'), false, 'picked away from the first age group');
assert.equal(showsInAgeGroup(ag('u11', null), 'u11', 'root'), true);
assert.equal(showsInAgeGroup(ag('u11', null), 'u13', 'root'), false);
assert.equal(showsInAgeGroup(ag('t'), 't', 't'), true, 'a tournament with one age group');
console.log('tournament-sponsors.check: ok');
