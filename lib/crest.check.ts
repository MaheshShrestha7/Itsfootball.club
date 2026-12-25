// Run: npx esbuild lib/crest.check.ts --bundle --platform=node --log-level=warning --define:process.env.MEDIA_ORIGIN='"https://media.example.com"' | node
import assert from 'node:assert/strict';
import { sized, crestOf, hasCrest, shortNameCrest, withCrest, withMatchCrests, DEFAULT_CREST } from './crest';

const m = 'https://media.example.com';
assert.equal(sized(`${m}/clubs/a/crest.jpg`, 96), `${m}/cdn-cgi/image/width=96,fit=scale-down,format=auto,onerror=redirect/clubs/a/crest.jpg`);
assert.equal(sized(`${m}/clubs/a/logo.svg`, 96), `${m}/clubs/a/logo.svg`);
assert.equal(sized(`${m}/clubs/a/anim.GIF?x=1`, 96), `${m}/clubs/a/anim.GIF?x=1`);
assert.equal(sized('https://media.example.com.evil.net/x.jpg', 96), 'https://media.example.com.evil.net/x.jpg');
assert.equal(sized('https://abc.supabase.co/storage/v1/object/public/club-assets/x.png', 96), 'https://abc.supabase.co/storage/v1/object/public/club-assets/x.png');
assert.equal(sized(DEFAULT_CREST, 96), DEFAULT_CREST);
assert.equal(sized(null, 96), null);
assert.equal(sized(undefined, 96), undefined);

// Short-name crest: only when nothing was uploaded
const svg = (u: string) => decodeURIComponent(u.slice(u.indexOf(',') + 1));
const roos = { name: 'Red Roos FC', short_name: 'RRFC', logo_url: DEFAULT_CREST, color: '#2563EB', secondary_color: '#FFFFFF' };
const real = { name: 'Beni FC', short_name: 'BFC', logo_url: `${m}/beni.jpg` };
assert.equal(crestOf(real), real.logo_url);
assert.ok(svg(crestOf(roos)).includes('>RRFC</text>') && crestOf(roos).includes('2563EB'));
assert.ok(svg(crestOf({ name: 'Bayside United', logo_url: '' })).includes('>BU</text>'), 'no short name: its initials');
assert.ok(svg(shortNameCrest('ESPERÉNCE')).includes('>ESPER</text>') && svg(shortNameCrest('HEB - B')).includes('>HEBB</text>'));
assert.equal(shortNameCrest(' - '), DEFAULT_CREST);
// Nothing a club types can add markup
const bad = svg(shortNameCrest('<b>"&', '"/><script>', 'red'));
assert.ok(!bad.includes('<b>') && !bad.includes('script') && !bad.includes('&'));
// A drawn crest that got saved is drawn again, so a new colour or name shows
assert.ok(!hasCrest(crestOf(roos)));
assert.ok(crestOf({ ...roos, logo_url: crestOf(roos), short_name: 'NEW' }).includes('NEW'));
assert.equal(withCrest(roos), withCrest(roos), 'same row, same object');
assert.equal(withCrest(real), real);

const cup = { tournament_id: 't', home_team_name: 'Red Roos FC', away_team_name: 'Beni FC', home_team_logo: DEFAULT_CREST, away_team_logo: real.logo_url };
const shown = withMatchCrests(cup, [roos, real], real);
assert.equal(shown.home_team_logo, crestOf(roos));
assert.equal(shown.away_team_logo, real.logo_url);
assert.equal(withMatchCrests(cup, [roos, real]), shown, 'same game, same object');
const semi = { tournament_id: 't', home_team_name: '1st Group A', away_team_name: 'Winner M#3', home_team_logo: DEFAULT_CREST, away_team_logo: '' };
assert.deepEqual([withMatchCrests(semi, [roos], real).home_team_logo, withMatchCrests(semi, [roos], real).away_team_logo], [DEFAULT_CREST, DEFAULT_CREST]);
// A club game: our crest on our side, theirs from their name
const away = withMatchCrests({ is_club_home: false, home_team_name: 'Yarsha Co. FC', away_team_name: 'Beni FC', home_team_logo: '', away_team_logo: '' }, [], real);
assert.equal(away.away_team_logo, real.logo_url);
assert.ok(svg(away.home_team_logo).includes('>YCF</text>'));
console.log('crest.check: ok');
