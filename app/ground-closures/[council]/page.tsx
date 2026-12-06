// A council's wet weather page: /ground-closures/{council}. Answers "is the ground closed today" for
// one council (people search by council name), from facts we already hold: the council's own status
// link and decision times (lib/councils.ts) and its grounds, clubs and fixtures in the grounds directory.
// Indexed once the council has a ground in the directory; without one it adds little over the guide.
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ExternalLink, Phone } from 'lucide-react';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import JsonLd from '@/components/JsonLd';
import FixtureRow from '@/components/grounds/FixtureRow';
import { fitDescription, fitTitle, pageMetadata, SITE_URL } from '@/lib/seo';
import { COUNCILS, COUNCILS_CHECKED, councilByKey, councilPath, councilPlace, type Council } from '@/lib/councils';
import { areaPath } from '@/lib/local-clubs';
import { GROUNDS_PATH, groundPath, pitchSummary, type GroundClub } from '@/lib/grounds';
import { clubsWithHomeGrounds, councilFixtures, groundUse, listGrounds } from '@/lib/supabase/grounds-lookup';

type Params = { params: Promise<{ council: string }> };

const GUIDE_PATH = '/guides/is-the-ground-closed-after-rain-sydney-councils';
const TIME_ZONE = 'Australia/Sydney'; // every council listed is in NSW

async function load(key: string) {
  const council = councilByKey(key.toLowerCase());
  if (!council) return null;
  const [all, clubs] = await Promise.all([listGrounds(), clubsWithHomeGrounds()]);
  const grounds = all.filter(g => g.council_key === council.key).sort((a, b) => a.name.localeCompare(b.name));
  return { council, grounds, listed: groundUse(clubs).listed };
}

const checkedOn = new Date(COUNCILS_CHECKED).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE });
const statusLabel = (c: Council) => (c.kind === 'status' ? 'Check today’s status' : 'Council sportsgrounds page');
const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;

function questions(c: Council, place: string) {
  return [
    c.week && {
      q: 'If it stops raining on Saturday morning, will the grounds reopen?',
      a: `Usually not. ${c.name}’s Friday decision stands for the whole weekend${c.week.review ? `, and the council looks again on Monday at ${c.week.review}` : ''}.`,
    },
    {
      q: 'What happens if a team plays on a closed ground?',
      a: 'It breaks the club’s sportsground licence. The council can fine the club, charge it for fixing the turf and take away future seasonal bookings.',
    },
    c.phone && {
      q: `Is there a phone number for ${place} ground closures?`,
      a: `Yes. ${c.name} gives ${c.phone.label}, ${c.phone.number}.`,
    },
  ].filter((x): x is { q: string; a: string } => !!x);
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { council: key } = await params;
  const data = await load(key);
  if (!data) return pageMetadata({ title: 'Council not found | itsfootball.club', description: 'No wet weather page for this council.', path: `/ground-closures/${key}`, noIndex: true });
  const { council: c, grounds } = data;
  const place = councilPlace(c);
  return pageMetadata({
    title: fitTitle([`${place} Council Ground Closures: Is the Ground Open Today?`, `${place} Council Ground Closures`], 'itsfootball.club'),
    description: fitDescription(c.note.replace(/^The council/, c.name), grounds.length ? `Status link and the ${grounds.length} ${place} football grounds.` : 'Where to check before you travel.'),
    path: councilPath(c),
    noIndex: !grounds.length,
  });
}

function Week({ c, place }: { c: Council; place: string }) {
  const w = c.week!;
  const days: { d: string; cls?: string; b?: string; t?: string }[] = [
    w.review ? { d: 'Mon', cls: 'review', b: 'Review', t: w.review } : { d: 'Mon' },
    { d: 'Tue' }, { d: 'Wed' }, { d: 'Thu' },
    { d: 'Fri', cls: 'call', b: 'Call', t: w.decides },
    { d: 'Sat', cls: 'hold', b: 'Holds' }, { d: 'Sun', cls: 'hold', b: 'Holds' },
  ];
  return (
    <aside className="glass-panel council-week" aria-labelledby="week">
      <h2 id="week">A wet weekend in {place}</h2>
      <p>When the council decides, and how long it lasts.</p>
      <ol className="council-days">
        {days.map(x => <li key={x.d} className={x.cls}>{x.d}{x.b && <b>{x.b}</b>}{x.t && <time>{x.t}</time>}</li>)}
      </ol>
      <ul className="council-legend">
        <li><i aria-hidden="true" /><span><strong>{w.decides ? `By ${w.decides} Friday` : 'On Friday'}</strong> the council decides for the whole weekend.</span></li>
        <li><i className="k-hold" aria-hidden="true" /><span><strong>Saturday and Sunday</strong> keep Friday’s call, even if the sun comes out.</span></li>
        {w.review && <li><i className="k-review" aria-hidden="true" /><span><strong>Monday {w.review}</strong> the council looks at the grounds again.</span></li>}
      </ul>
    </aside>
  );
}

function WhereToCheck({ c }: { c: Council }) {
  return (
    <aside className="glass-panel council-week" aria-labelledby="where">
      <h2 id="where">Where to check</h2>
      <ul className="council-where">
        <li><strong>{c.kind === 'status' ? 'The council’s live status page' : 'The council’s sportsgrounds page'}</strong><span>{c.kind === 'status' ? 'Open or closed, straight from the council.' : 'It links on to the council’s closures information.'}</span></li>
        {c.phone && <li><strong>{c.phone.label}</strong><a href={tel(c.phone.number)}>{c.phone.number}</a></li>}
        <li><strong>Your club’s site</strong><span>Postponed or cancelled games show there as soon as the club marks them.</span></li>
      </ul>
    </aside>
  );
}

function Crest({ club }: { club: GroundClub }) {
  if (club.logo_url) return <img src={club.logo_url} alt="" width={40} height={40} className="council-crest" />;
  return <span className="council-crest" aria-hidden="true">{(club.short_name || club.name).slice(0, 2).toUpperCase()}</span>;
}

export default async function CouncilClosuresPage({ params }: Params) {
  const { council: key } = await params;
  const data = await load(key);
  if (!data) notFound();
  const { council: c, grounds, listed } = data;
  const place = councilPlace(c);
  const path = councilPath(c);

  const homeClubs = grounds.flatMap(g => (listed.get(g.id) || []).map(club => ({ club, ground: g })));
  const fixtures = await councilFixtures(grounds, listed);
  const now = Date.now();
  const upcoming = fixtures.filter(f => Date.parse(f.date) >= now - 3 * 3600_000).reverse().slice(0, 6);
  const recent = fixtures.filter(f => Date.parse(f.date) < now - 3 * 3600_000).slice(0, upcoming.length ? 3 : 6);
  const faq = questions(c, place);
  const others = COUNCILS.filter(o => o.key !== c.key);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Grounds', item: `${SITE_URL}${GROUNDS_PATH}` },
              { '@type': 'ListItem', position: 2, name: 'Wet weather', item: `${SITE_URL}${GUIDE_PATH}` },
              { '@type': 'ListItem', position: 3, name: place, item: `${SITE_URL}${path}` },
            ],
          },
          {
            '@type': 'FAQPage',
            mainEntity: faq.map(x => ({ '@type': 'Question', name: x.q, acceptedAnswer: { '@type': 'Answer', text: x.a } })),
          },
        ],
      }} />
      <PlatformNavbar />
      <main className="container council-page">
        <nav aria-label="Breadcrumb" className="council-crumbs">
          <Link href={GROUNDS_PATH}>Grounds</Link><span aria-hidden="true">/</span>
          <Link href={GUIDE_PATH}>Wet weather</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{place}</span>
        </nav>

        <section className="council-hero" aria-labelledby="h1">
          <div>
            <h1 id="h1">{place} council ground closures</h1>
            <p className="council-lead">{c.note.replace(/^The council/, c.name)}</p>
            <div className="council-actions">
              <a className="btn btn-primary" href={c.url} target="_blank" rel="noopener">
                {statusLabel(c)} <ExternalLink size={16} aria-hidden="true" />
              </a>
              {grounds.length > 0
                ? <a className="btn btn-outline" href="#grounds">See the {grounds.length === 1 ? 'ground' : `${grounds.length} grounds`}</a>
                : c.phone && <a className="btn btn-outline" href={tel(c.phone.number)}><Phone size={16} aria-hidden="true" /> {c.phone.number}</a>}
            </div>
            <p className="council-checked">Opens {c.name}’s own page. Council details checked {checkedOn}.</p>
          </div>
          {c.week ? <Week c={c} place={place} /> : <WhereToCheck c={c} />}
        </section>

        <section className="council-block" id="grounds" aria-labelledby="g">
          <div className="council-head">
            <h2 id="g">{place} grounds</h2>
            <p>{grounds.length
              ? `Each guide has parking, pitches and directions. ${grounds.length === 1 ? 'It follows' : grounds.length === 2 ? 'Both follow' : `All ${grounds.length} follow`} the council’s status.`
              : 'We don’t have a guide for a ground here yet.'}</p>
          </div>
          {grounds.length > 0 ? (
            <ul className="council-grounds">
              {grounds.map(g => (
                <li key={g.id}>
                  <Link href={groundPath(g)}>
                    <strong>{g.name}</strong>
                    <em>{pitchSummary(g.pitches)}</em>
                    <span>{g.suburb}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="council-text"><Link href={GROUNDS_PATH}>Browse every ground in the directory</Link></p>
          )}
        </section>

        {(fixtures.length > 0 || homeClubs.length > 0) && (
          <section className="council-block" aria-labelledby="gm">
            <div className="council-head">
              <h2 id="gm">Games at these grounds</h2>
              <p>From clubs that run their fixtures on itsfootball.club.</p>
            </div>
            <div className="council-games">
              <div>
                <h3>{upcoming.length ? 'Coming up' : 'Nothing booked yet'}</h3>
                {!upcoming.length && <p className="council-text">When a club adds a game at a {place} ground, it shows here with a link to the match page.</p>}
                <div className="council-fixtures">
                  {upcoming.map(f => <FixtureRow key={f.id} f={f} timeZone={TIME_ZONE} />)}
                </div>
                {recent.length > 0 && (
                  <>
                    <h3 style={{ marginTop: '1.5rem' }}>Latest results</h3>
                    <div className="council-fixtures">{recent.map(f => <FixtureRow key={f.id} f={f} timeZone={TIME_ZONE} />)}</div>
                  </>
                )}
              </div>
              {homeClubs.length > 0 && (
                <div className="glass-panel council-clubs">
                  <h3>Clubs that play here</h3>
                  <ul>
                    {homeClubs.map(({ club, ground }) => (
                      <li key={club.id}>
                        <Crest club={club} />
                        <p><Link href={`/${club.slug}`}>{club.name}</Link><br />Home ground: {ground.name}, {ground.suburb}</p>
                      </li>
                    ))}
                  </ul>
                  <p className="council-text">Clubs mark a game postponed or cancelled on their own site, and it shows straight away.</p>
                  <p className="council-text"><Link href={areaPath(c)}>Football clubs in {place}: teams, fees and how to join</Link></p>
                </div>
              )}
            </div>
          </section>
        )}

        <section className="council-block" aria-labelledby="cl">
          <div className="council-head">
            <h2 id="cl">Closed or called off?</h2>
            <p>They’re different decisions, made by different people.</p>
          </div>
          <div className="council-split">
            <div className="glass-panel">
              <h3>The council closes the ground</h3>
              <p>Nobody can train or play there. A club that plays anyway can lose its seasonal licence and be charged for the turf damage.</p>
            </div>
            <div className="glass-panel">
              <h3>The ground is open, the game is off</h3>
              <p>The home club or the referee checks the pitch before kick-off. Standing water, muddy goalmouths or lightning can still postpone the game.</p>
            </div>
          </div>
        </section>

        <section className="council-block" aria-labelledby="sat">
          <div className="council-head"><h2 id="sat">Before you leave on Saturday</h2></div>
          <ol className="council-steps">
            <li><strong>Check the council</strong><p>If {c.name} lists the ground as closed, your game is off.</p></li>
            <li><strong>Check your club’s site</strong><p>Postponed or cancelled games show there as soon as the club marks them.</p></li>
            <li><strong>Don’t trust the group chat alone</strong><p>A two-minute check saves a drive to a locked gate.</p></li>
          </ol>
        </section>

        <section className="council-block council-faq" aria-labelledby="qa">
          <div className="council-head"><h2 id="qa">Questions</h2></div>
          {faq.map((x, i) => (
            <details key={x.q} open={i === 0}><summary>{x.q}</summary><p>{x.a}</p></details>
          ))}
        </section>

        <section className="council-block" aria-labelledby="oc">
          <div className="council-head">
            <h2 id="oc">Other councils</h2>
            <p>Every council side by side in our <Link href={GUIDE_PATH}>Sydney wet weather guide</Link>.</p>
          </div>
          <ul className="council-others">
            {others.map(o => <li key={o.key}><Link className="btn btn-secondary" href={councilPath(o)}>{councilPlace(o)}</Link></li>)}
          </ul>
        </section>
      </main>
      <Footer />
    </div>
  );
}
