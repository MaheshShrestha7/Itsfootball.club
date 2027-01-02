import assert from 'node:assert/strict';
import { buildYearReview, cardText, defaultReviewYear, emptySettings, isYearReview, onClubHome, readSettings, shortTitle, yearTeaser, type YearCard, type YearCardId, type YearReviewInput } from './year-review';
import type { ClubEvent, ClubMember, ClubTeam, Match, MatchEvent, MediaGalleryItem, Sponsor, Tournament } from './supabase/types';

const C = 'c1';
const team = (id: string, extra: Partial<ClubTeam> = {}) => ({ id, club_id: C, name: id, slug: id, is_junior: false, hide_public_scores: false, is_active: true, is_default: id === 'sen', sort_order: 1, ...extra }) as ClubTeam;
const member = (id: string, full_name: string, extra: Partial<ClubMember> = {}) => ({ id, club_id: C, full_name, membership_status: 'approved', ...extra }) as ClubMember;
let n = 0;
const game = (team_id: string, us: number, them: number, at: string, extra: Partial<Match> = {}) => ({
  id: `m${++n}`, club_id: C, team_id, home_team_name: 'ANCC', away_team_name: `Opp ${n}`, is_club_home: true, match_date: at, venue: 'Rofe Park, Pitch 2',
  status: 'completed', home_score: us, away_score: them, match_type: 'league', ...extra,
}) as Match;
const line = (member_id: string, goals = 0, played = true) => ({ member_id, played, minutes: 90, goals, assists: 0, yellow_cards: 0, red_cards: 0, clean_sheet: false, motm: false });
const event = (id: string, title: string, category: string, start_time: string, extra: Partial<ClubEvent> = {}) => ({ id, club_id: C, title, category, start_time, location: 'Rofe Park', is_public: true, ...extra }) as ClubEvent;
const photo = (id: string, extra: Partial<MediaGalleryItem> = {}) => ({ id, club_id: C, media_type: 'image', media_url: `${id}.jpg`, album_name: 'Tihar 2026', created_at: '2026-11-10T00:00:00Z', ...extra }) as MediaGalleryItem;

const m = [
  game('sen', 3, 1, '2026-06-01T04:00:00Z'), game('sen', 2, 2, '2026-06-08T04:00:00Z'), game('sen', 0, 4, '2026-06-15T04:00:00Z'),
  game('sen', 1, 0, '2026-06-22T04:00:00Z'), game('sen', 2, 1, '2026-06-29T04:00:00Z'),
];
const statLines = {
  [m[0].id]: [line('p1', 2), line('p2', 1), line('p3')], [m[1].id]: [line('p1', 1), line('p3', 1)], [m[2].id]: [line('p1'), line('p2')],
  [m[3].id]: [line('p1', 1), line('p2')], [m[4].id]: [line('p1', 1), line('p2', 1)],
};
const base: YearReviewInput = {
  club: { id: C, name: 'Austral Nepalese Community Club', short_name: 'ANCC', slug: 'ancc', timezone: 'Australia/Sydney' } as YearReviewInput['club'],
  year: 2026, teams: [team('sen'), team('u9', { is_junior: true, hide_public_scores: true })],
  members: [member('p1', 'Yuvraj Lama', { jersey_number: 9 }), member('p2', 'Tom Wells'), member('p3', 'Sam Patel'), member('k1', 'Ruby Smith')],
  juniorIds: new Set(['k1']), matches: m, matchEvents: [], statLines, events: [], tournaments: [], participants: [], gallery: [], sponsors: [],
  settings: emptySettings(), now: Date.parse('2026-12-24T00:00:00Z'),
};
const build = (x: Partial<YearReviewInput> = {}) => buildYearReview({ ...base, ...x });
const card = <K extends YearCardId>(b: ReturnType<typeof build>, id: K) => b.review.cards.find(c => c.id === id) as Extract<YearCard, { id: K }> | undefined;

// --- Games, goals and scorers
const b = build();
assert.ok(isYearReview(JSON.parse(JSON.stringify(b.review))), 'survives being saved');
assert.equal(card(b, 'games')!.n, 5);
assert.match(card(b, 'games')!.sub, /^3 of us/);
assert.deepEqual(card(b, 'games')!.rows, [{ badge: '5', text: 'Rofe Park', n: null }], 'pitches at one ground count together');
assert.equal(card(b, 'goals')!.n, 8);
assert.match(card(b, 'goals')!.sub, /Three different players scored them\. One got five/, 'only said when every goal has a scorer');
const quiz = card(b, 'quiz')!;
assert.equal(quiz.options.length, 3);
assert.equal(quiz.answer, 'Yuvraj Lama scored five of our eight.');
assert.equal(card(b, 'best')!.score, '3-1', 'most goals wins');
assert.deepEqual(card(b, 'ever')!.players, [{ name: 'Yuvraj', number: '9' }], 'first name on the shirt');
assert.equal(b.checks.length, 0);
assert.ok(!/loss|lost|defeat/i.test(b.review.cards.map(c => cardText(c, b.review)).join(' ')));

// --- A result that can't be right is flagged, never quietly changed
const wrong = build({ statLines: { ...statLines, [m[2].id]: [line('p1', 2)] } });
assert.equal(wrong.checks.length, 1);
assert.equal(wrong.checks[0].matchId, m[2].id);
assert.equal(card(wrong, 'goals')!.n, 8);

// --- The year is the club's own: 31 December 11 pm UTC is already 1 January in Sydney
assert.equal(card(build({ matches: [...m, game('sen', 9, 0, '2026-12-31T23:00:00Z'), game('sen', 9, 0, '2025-12-31T23:00:00Z')] }), 'games')!.n, 6);

// --- Teams that hide scores: the games count, the goals and results never show; juniors keep a short name
const kids = Array.from({ length: 5 }, (_, k) => game('u9', 9, 0, `2026-07-0${k + 1}T04:00:00Z`, { away_team_name: 'Kids Opp' }));
const junior = build({ matches: kids, statLines: Object.fromEntries(kids.map(k => [k.id, [line('k1', 9)]])) });
assert.equal(card(junior, 'games')!.n, 5);
for (const id of ['goals', 'quiz', 'best'] as const) assert.equal(card(junior, id), undefined, `${id} would give away a hidden score`);
assert.ok(!JSON.stringify(junior.review).includes('Smith'), 'no junior surname anywhere');
assert.ok(!card(junior, 'share')!.nums.some(([, w]) => /goal|win/.test(w)));

// --- Events, training and private ones
const events = [
  event('e1', 'Tihar 2026', 'social', '2026-11-08T07:00:00Z'), event('e2', 'ANCC joins MNFC Cup 2026', 'tournament', '2026-10-04T00:00:00Z'),
  event('e3', 'Committee drinks', 'social', '2026-09-04T00:00:00Z', { is_public: false }), event('e4', 'New Year picnic', 'social', '2027-01-10T00:00:00Z'),
  event('t1', 'Kids training', 'training', '2026-12-08T07:00:00Z'), event('t2', 'Kids training', 'training', '2026-12-15T07:00:00Z'), event('t3', 'Kids training', 'training', '2026-12-29T07:00:00Z'),
];
const ev = build({ events });
assert.deepEqual(card(ev, 'events')!.rows.map(r => r.name), ['MNFC Cup', 'Tihar'], 'public ones only');
const tr = card(ev, 'training')!;
assert.equal(tr.title, 'Tuesdays are for the kids');
assert.deepEqual([tr.month, tr.first, tr.days, tr.held, tr.due], ['December', 1, 31, [8, 15], [29]]);
assert.match(card(ev, 'share')!.next!.text, /Kids training, Tuesday 29 December/);

// --- Photos: left-out ones appear nowhere, picks are used, a deleted pick falls back
const gallery = ['a', 'b', 'c', 'd'].map(id => photo(id));
const ph = build({ gallery, settings: { ...emptySettings(), photosOff: ['a'], cover: 'b' } });
assert.deepEqual(card(ph, 'photos')!.photos, ['b.jpg', 'c.jpg', 'd.jpg']);
assert.equal(card(ph, 'cover')!.photo, 'b.jpg');
assert.ok(!JSON.stringify(build({ gallery, settings: { ...emptySettings(), photosOff: ['a'], cover: 'a' } }).review).includes('a.jpg'));
assert.equal(yearTeaser(ph.review).photo, 'b.jpg');
assert.notEqual(yearTeaser(ph.review).photo2, 'b.jpg');
assert.equal(card(build({ gallery: gallery.slice(0, 2) }), 'photos'), undefined);

// --- Own cup, with a final decided on penalties
const cup = { id: 'tr1', club_id: C, name: 'Dashain Cup 2026', status: 'completed', start_date: '2026-10-11T00:00:00Z', venue: 'Rofe Park' } as Tournament;
const final = game('sen', 1, 1, '2026-10-11T04:00:00Z', { tournament_id: 'tr1', tournament_stage: 'final', home_team_name: 'Reds', away_team_name: 'Blues', home_penalty_score: 3, away_penalty_score: 4 } as Partial<Match>);
const cu = card(build({ matches: [...m, final], tournaments: [cup] }), 'cup')!;
assert.deepEqual(cu.result, { winner: 'Blues', loser: 'Reds', ws: '1 (4)', ls: '1 (3)' });
const juniorCup = card(build({ matches: [...m, final], tournaments: [{ ...cup, is_junior: true }] }), 'cup')!;
assert.equal(juniorCup.result, null);

// --- Best win: scorers only when they all have a name
const goal = (match_id: string, player_name: string, minute: number) => ({ id: `${minute}`, match_id, team_side: 'home', event_type: 'goal', player_name, minute }) as MatchEvent;
assert.equal(card(build({ matchEvents: [goal(m[0].id, 'Tom Wells', 5)] }), 'best')!.scorers.length, 0);
assert.equal(card(build({ matchEvents: [goal(m[0].id, 'Tom Wells', 50), goal(m[0].id, 'Yuvraj Lama', 5), goal(m[0].id, 'Yuvraj Lama', 7)] }), 'best')!.scorers[0].name, 'Yuvraj Lama');

// --- Switches, an empty club and saved settings
assert.equal(card(build({ settings: { ...emptySettings(), off: ['goals'] } }), 'goals'), undefined);
assert.ok(build({ settings: { ...emptySettings(), off: ['goals'] } }).available.includes('goals'), 'still offered on the admin page');
assert.deepEqual(build({ matches: [], statLines: {}, sponsors: [] as Sponsor[] }).available, ['cover', 'share']);
assert.deepEqual(readSettings({ off: ['goals', 'cover', 'x', 3], photosOff: ['a', 1], cover: 5 }), { ...emptySettings(), off: ['goals'], photosOff: ['a'] });
assert.deepEqual(readSettings(null), emptySettings());
assert.equal(shortTitle('ANCC joins MNFC Cup 2026', { name: 'Austral', short_name: 'ANCC' }), 'MNFC Cup');
assert.ok(onClubHome(2026, '2027-01-31') && !onClubHome(2026, '2027-02-01'));
assert.deepEqual([defaultReviewYear('2026-12-24'), defaultReviewYear('2027-01-05')], [2026, 2026]);

console.log('year-review: cards, hidden scores, juniors, photos and settings OK');
