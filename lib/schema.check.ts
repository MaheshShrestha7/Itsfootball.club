// Self-check for schema.org JSON-LD builders.
// Run: npx esbuild lib/schema.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { homeSchema, clubSchema, matchSchema, matchNode, eventSchema } from './schema';
import type { ClubMetadataRow, MatchMetadataRow, NewsMetadataRow } from './supabase/club-lookup';

// 1. Homepage schema: Organization and the platform Service with sameAs
const home = homeSchema() as { '@context': string; '@graph': any[] };
assert.equal(home['@context'], 'https://schema.org');
const nodes = home['@graph'];

const org = nodes.find(n => n['@type'] === 'Organization');
assert.ok(org, 'Organization node must be present');
assert.ok(Array.isArray(org.sameAs), 'Organization must have sameAs array');
assert.ok(org.sameAs.includes('https://www.facebook.com/ItsFootball.Club'), 'Organization sameAs must include Facebook page');

// No SoftwareApplication: Google reports it as an invalid software-app rich result without aggregateRating/review
assert.ok(!JSON.stringify(nodes).includes('SoftwareApplication'), 'Homepage must not use SoftwareApplication');
const app = nodes.find(n => n['@type'] === 'Service');
assert.ok(app, 'Service node must be present');
assert.equal(app.offers.price, '0', 'Service must offer the free plan');
assert.equal(app.provider['@id'], org['@id'], 'Service must be provided by the Organization');
assert.ok(app.hasOfferCatalog.itemListElement.length > 0, 'Service must list its features');
assert.ok(Array.isArray(app.sameAs), 'Service must have sameAs array');
assert.ok(app.sameAs.includes('https://www.facebook.com/ItsFootball.Club'), 'Service sameAs must include Facebook page');

// 1b. The home WebPage: dateModified and the club table as an ItemList (only with 2+ clubs)
const page = nodes.find(n => n['@type'] === 'WebPage');
assert.ok(page && !page.mainEntity && !page.dateModified, 'Bare WebPage without data');
// 2. Active public club schema: SportsClub / SportsOrganization
const mockClub: ClubMetadataRow = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Ashfield FC',
  short_name: 'Ashfield',
  motto: 'Pride & Passion',
  logo_url: 'https://example.com/logo.png',
  banner_url: 'https://example.com/banner.png',
  slug: 'ashfield-fc',
  previous_slugs: null,
  stadium_name: 'Pratten Park',
  stadium_address: 'Arthur St, Ashfield NSW',
  founded_year: 1970,
  config: null,
};

const mockNews: NewsMetadataRow[] = [
  {
    id: 'news-1',
    title: 'Ashfield wins season opener',
    slug: 'season-opener-win',
    summary: 'A great 3-1 victory to start the year.',
    cover_image_url: 'https://example.com/news.jpg',
    author_name: 'Ashfield Media',
    tags: ['First Grade'],
    published_at: '2026-03-01T10:00:00Z',
  },
];

const mockLiveMatch: MatchMetadataRow = {
  id: 'match-live-1',
  club_id: mockClub.id,
  home_team_name: 'Ashfield FC',
  away_team_name: 'Burwood FC',
  home_score: 2,
  away_score: 1,
  status: 'live',
  competition: 'Premier League',
  match_date: '2026-10-18T15:00:00Z',
  venue: 'Pratten Park',
  is_club_home: true,
  home_team_logo: null,
  away_team_logo: null,
  score_hidden: false,
};

const clubData = clubSchema(mockClub, mockNews, [mockLiveMatch]) as { '@context': string; '@graph': any[] };
assert.equal(clubData['@context'], 'https://schema.org');

const clubEntity = clubData['@graph'].find(n => n.name === 'Ashfield FC' && Array.isArray(n['@type']));
assert.ok(clubEntity, 'Club entity node must exist');
assert.ok(clubEntity['@type'].includes('SportsClub'), 'Club must include SportsClub in @type');
assert.ok(clubEntity['@type'].includes('SportsOrganization'), 'Club must include SportsOrganization in @type');
assert.equal(clubEntity.sameAs, undefined, 'No social pages: no sameAs');
const withSocials = clubSchema({ ...mockClub, config: { socials: { instagram: 'https://instagram.com/ashfieldfc', x: 'javascript:alert(1)' } } }) as { '@graph': any[] };
assert.deepEqual(withSocials['@graph'].find(n => Array.isArray(n['@type'])).sameAs, ['https://instagram.com/ashfieldfc'], 'Club sameAs lists only its valid social pages');

// 3. SportsEvent on live match fixtures
const liveMatchEvent = clubData['@graph'].find(n => n['@type'] === 'SportsEvent' && n.name === 'Ashfield FC vs Burwood FC');
assert.ok(liveMatchEvent, 'SportsEvent schema must be emitted for live match fixture');
assert.equal(liveMatchEvent.sport, 'Soccer');
assert.ok(liveMatchEvent.description.startsWith('LIVE: 2-1') || liveMatchEvent.description.includes('LIVE: Ashfield FC 2-1 Burwood FC'), `Description should indicate live match: ${liveMatchEvent.description}`);
assert.equal(liveMatchEvent.eventStatus, 'https://schema.org/EventScheduled');
assert.ok(Array.isArray(liveMatchEvent.organizer['@type']) && liveMatchEvent.organizer['@type'].includes('SportsClub'), 'Match organizer must be SportsClub');

// 4. Match schema standalone
const standaloneMatch = matchSchema(mockClub, mockLiveMatch) as { '@context': string; '@graph': any[] };
const standaloneEvent = standaloneMatch['@graph'][0];
assert.equal(standaloneEvent['@type'], 'SportsEvent');
// Google validates every nested SportsEvent: a bare competition one (no date or place) is flagged as an error
assert.equal(standaloneEvent.superEvent, undefined, 'No bare superEvent for the competition');
assert.ok(standaloneEvent.description.includes('Premier League'), 'Competition stays in the description');
assert.ok(standaloneEvent.description.includes('LIVE:'));
assert.ok(standaloneEvent.endDate, 'SportsEvent must have endDate');
assert.ok(new Date(standaloneEvent.endDate).getTime() > new Date(standaloneEvent.startDate).getTime(), 'endDate must be after startDate');

// Match schema with linked ground
const mockGround: any = {
  id: 'g1',
  name: 'Craik Park',
  suburb: 'Austral',
  suburb_slug: 'austral',
  slug: 'craik-park',
  state: 'NSW',
  address: 'Fifteenth Ave',
  lat: -33.93,
  lng: 150.81,
};
const matchWithGround = matchSchema(mockClub, mockLiveMatch, mockGround) as { '@graph': any[] };
const groundEvent = matchWithGround['@graph'][0];
assert.equal(groundEvent.location['@type'], 'Place');
assert.ok(groundEvent.location.url.includes('/grounds/austral/craik-park'));
assert.equal(groundEvent.location.address['@type'], 'PostalAddress');
assert.equal(groundEvent.location.address.addressLocality, 'Austral');
assert.equal(groundEvent.location.geo.latitude, -33.93);

// Club with a home ground: full address + map pin for local search
const localClub = (clubSchema(mockClub, [], [], mockGround) as { '@graph': any[] })['@graph'][0];
assert.equal(localClub.address.addressLocality, 'Austral');
assert.equal(localClub.address.addressRegion, 'NSW');
assert.equal(localClub.geo.longitude, 150.81);
assert.ok(localClub.location.url.includes('/grounds/austral/craik-park'));
assert.equal(clubEntity.address, undefined, 'No home ground: no address guessed');
assert.equal((clubSchema(mockClub, [], [], mockGround, 'From $120 a year') as { '@graph': any[] })['@graph'][0].priceRange, 'From $120 a year');
assert.equal(clubEntity.priceRange, undefined);

// Founder Person entity E-E-A-T
import { FOUNDER } from './schema';
assert.ok(Array.isArray(FOUNDER.sameAs) && FOUNDER.sameAs.some(url => url.includes('linkedin.com')), 'FOUNDER must have LinkedIn sameAs');

// 5. Match with score hidden (junior rules)
const mockJuniorMatch: MatchMetadataRow = {
  ...mockLiveMatch,
  id: 'match-junior-1',
  score_hidden: true,
};
const juniorNode = matchNode(mockClub, mockJuniorMatch);
const desc = String(juniorNode.description || '');
assert.ok(!desc.includes('2-1'), 'Hidden score must not leak score into description');

// An away or cup game with no venue must not claim the club's home ground
const awayNode = matchNode(mockClub, { ...mockLiveMatch, id: 'match-away-1', venue: '', is_club_home: false });
assert.ok(!JSON.stringify(awayNode).includes('Pratten Park'), 'Away game without a venue must not fall back to the home ground');

// 6. Competitor comparison routes & data validation
import { COMPETITORS, competitorBySlugOrAlternative, ALL_COMPARE_SLUGS } from './competitors';
assert.ok(ALL_COMPARE_SLUGS.includes('pitchero-alternative'), 'pitchero-alternative slug must exist');
assert.ok(ALL_COMPARE_SLUGS.includes('spond-alternative'), 'spond-alternative slug must exist');
assert.ok(ALL_COMPARE_SLUGS.includes('teamapp-alternative'), 'teamapp-alternative slug must exist');

for (const slug of ['pitchero', 'pitchero-alternative', 'spond', 'spond-alternative', 'teamapp', 'teamapp-alternative']) {
  const comp = competitorBySlugOrAlternative(slug);
  assert.ok(comp, `Slug ${slug} must resolve to a valid competitor`);
  assert.ok(comp.aiOverview && comp.aiOverview.length > 50, `${comp.name} must have an AEO aiOverview`);
  assert.ok(comp.keyTakeaways && comp.keyTakeaways.length >= 3, `${comp.name} must have key takeaways`);
  assert.ok(comp.faqs && comp.faqs.length >= 2, `${comp.name} must have FAQs`);
  assert.ok(comp.rows.length >= 5, `${comp.name} must have comparison rows`);
}

console.log('schema checks passed');


// A finished match with a report carries a NewsArticle about its own SportsEvent
const reported = matchSchema(mockClub, { ...mockLiveMatch, status: 'completed', home_score: 3, away_score: 1 }, null, true) as { '@graph': any[] };
const reportNode = reported['@graph'].find(n => n['@type'] === 'NewsArticle');
assert.ok(reportNode, 'report node present');
assert.equal(reportNode.about['@id'], reported['@graph'].find(n => n['@type'] === 'SportsEvent')['@id']);
assert.ok(!(standaloneMatch['@graph'] as any[]).some(n => n['@type'] === 'NewsArticle'), 'no report node without a report');

// A completed cup with results: a SportsEvent plus its cup report as a NewsArticle about it
const cup = { id: 'e1', club_id: mockClub.id, title: '2026 MNFC Cup', category: 'tournament', start_time: '2026-11-01T08:00:00+11:00', end_time: null, location: 'Macarthur', description: null, completed_at: '2026-11-01T10:00:00Z' };
const cupGraph = (eventSchema(mockClub, cup, true) as { '@graph': any[] })['@graph'];
assert.equal(cupGraph[0]['@type'], 'SportsEvent');
assert.equal(cupGraph[1]['@type'], 'NewsArticle');
assert.equal(cupGraph[1].about['@id'], cupGraph[0]['@id']);
assert.equal(cupGraph[1].datePublished, '2026-11-01T10:00:00Z');
assert.equal((eventSchema(mockClub, { ...cup, completed_at: null }, true) as { '@graph': any[] })['@graph'].length, 1, 'no report before Completed');
assert.equal((eventSchema(mockClub, { ...cup, category: 'social' }) as { '@graph': any[] })['@graph'][0]['@type'], 'Event');

// 1c. Home WebPage with data
{
  const g = (homeSchema({ modified: '2026-12-12', clubs: [mockClub, { ...mockClub, slug: 'b-fc', name: 'B FC' }] }) as { '@graph': any[] })['@graph'];
  const p = g.find(n => n['@type'] === 'WebPage');
  assert.equal(p.dateModified, '2026-12-12');
  assert.equal(p.mainEntity.itemListElement.length, 2);
  assert.equal(p.mainEntity.itemListElement[1].url, 'https://itsfootball.club/b-fc');
  const one = (homeSchema({ clubs: [mockClub] }) as { '@graph': any[] })['@graph'].find(n => n['@type'] === 'WebPage');
  assert.ok(!one.mainEntity, 'One club is not a list');
}
