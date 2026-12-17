// Football clubs in one council area: /clubs/{council} (mockup mockups/near-me-local). For "football near me"
// and "soccer club {suburb}" searches: which clubs play in the area, at which ground, what they field and
// what it costs, all server-rendered from the clubs' own data. Only clubs that chose to be listed in the
// grounds directory appear (Admin -> Branding), and the page is indexed only once it is more than one
// club's details copied out (lib/local-clubs.ts isIndexableArea).
import { Info } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import JsonLd from '@/components/JsonLd';
import { fitDescription, fitTitle, pageMetadata, SITE_URL } from '@/lib/seo';
import { COUNCILS, councilPath, councilPlace } from '@/lib/councils';
import { groundPath, pitchSummary } from '@/lib/grounds';
import { areaAnswer, areaPath, isIndexableArea } from '@/lib/local-clubs';
import { listAreaClubs, type AreaClubRow } from '@/lib/supabase/local-lookup';

type Params = { params: Promise<{ area: string }> };

const today = () => new Date().toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Sydney' });

function questions(place: string, clubs: AreaClubRow[]) {
  const priced = clubs.filter(c => c.price);
  return [
    {
      q: `How do I join a football club in ${place}?`,
      a: 'Pick a club on this page and press Join. You choose a membership, pay online and you’re on the club’s list. Parents join for juniors.',
    },
    priced.length > 0 && {
      q: `How much does it cost to play soccer in ${place}?`,
      a: `${priced.map(c => `Membership at ${c.name} starts at ${c.price}.`).join(' ')} Each club sets its own fees, shown on its Join page.`,
    },
    {
      q: 'Why isn’t my club listed?',
      a: 'Only clubs that run their site on itsfootball.club, have set a home ground and chose to be listed show here. Setting it up is free.',
    },
  ].filter((x): x is { q: string; a: string } => !!x);
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { area } = await params;
  const data = await listAreaClubs(area);
  if (!data) return pageMetadata({ title: 'Area not found | itsfootball.club', description: 'No club list for this area.', path: `/clubs/${area}`, noIndex: true });
  const { council, clubs } = data;
  const place = councilPlace(council);
  return pageMetadata({
    title: fitTitle([`Football & Soccer Clubs in ${place} ${council.state}`, `Football Clubs in ${place}`], 'itsfootball.club'),
    description: fitDescription(areaAnswer(council, clubs), 'See what each club fields, where they play and how to join.'),
    path: areaPath(council),
    noIndex: !isIndexableArea(clubs.length, clubs.some(c => c.nextGameIso)),
  });
}

function Crest({ club }: { club: AreaClubRow }) {
  if (club.logo_url) return <img src={club.logo_url} alt="" width={52} height={52} className="council-crest area-crest" />;
  return <span className="council-crest area-crest" aria-hidden="true">{(club.short_name || club.name).slice(0, 2).toUpperCase()}</span>;
}

export default async function AreaClubsPage({ params }: Params) {
  const { area } = await params;
  const data = await listAreaClubs(area);
  if (!data) notFound();
  const { council, grounds, clubs } = data;
  const place = councilPlace(council);
  const path = areaPath(council);
  const faq = questions(place, clubs);
  const groundsShown = grounds.slice(0, 9);
  const others = COUNCILS.filter(o => o.key !== council.key);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <JsonLd data={{
        '@context': 'https://schema.org',
        '@graph': [
          {
            '@type': 'CollectionPage',
            url: `${SITE_URL}${path}`,
            name: `Football clubs in ${place}`,
            mainEntity: {
              '@type': 'ItemList',
              numberOfItems: clubs.length,
              itemListElement: clubs.map((c, i) => ({
                '@type': 'ListItem',
                position: i + 1,
                item: {
                  '@type': 'SportsClub',
                  '@id': `${SITE_URL}/${c.slug}#club`,
                  name: c.name,
                  url: `${SITE_URL}/${c.slug}`,
                  sport: 'Soccer',
                  address: { '@type': 'PostalAddress', addressLocality: c.suburb, addressRegion: council.state, addressCountry: 'AU' },
                  location: { '@type': 'Place', name: c.ground, url: `${SITE_URL}${c.groundPath}` },
                  ...(c.logo_url ? { logo: c.logo_url } : {}),
                  ...(c.banner_url ? { image: c.banner_url } : {}),
                  ...(c.price ? { priceRange: `From ${c.price}` } : {}),
                },
              })),
            },
          },
          {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Clubs', item: `${SITE_URL}/clubs` },
              { '@type': 'ListItem', position: 2, name: place, item: `${SITE_URL}${path}` },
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
          <Link href="/clubs">Clubs</Link><span aria-hidden="true">/</span>
          <span aria-current="page">{place}</span>
        </nav>

        <section className="council-hero" aria-labelledby="h1">
          <div>
            <h1 id="h1">Football clubs in {place}</h1>
            <p className="council-lead">Find a club near you, see who they field, and join online.</p>
            <div className="council-actions">
              {clubs.length > 0 && <a className="btn btn-primary" href="#clubs">See the {clubs.length === 1 ? 'club' : 'clubs'}</a>}
              <Link className={clubs.length ? 'area-link' : 'btn btn-primary'} href="/create-club">Add your club, free</Link>
            </div>
            <p className="council-checked">Clubs whose home ground is in the {council.name} area. Updated {today()} from each club’s own details.</p>
          </div>
          <aside className="glass-panel council-week" aria-labelledby="wp">
            <h2 id="wp">Who plays where</h2>
            <p>Each club, at its home ground.</p>
            <ul className="area-pins">
              {clubs.map(c => (
                <li key={c.id}>
                  <Crest club={c} />
                  <strong><Link href={`/${c.slug}`}>{c.name}</Link></strong>
                  <span>{c.ground}, {c.suburb}</span>
                  {c.chips.length > 0 && <span className="area-open">{c.chips.join(', ')}</span>}
                </li>
              ))}
              <li className="area-empty">
                <span className="council-crest area-crest" aria-hidden="true">+</span>
                <strong>Your club here</strong>
                <span>Any {place} ground</span>
                <span className="area-open">Free club site, live scores and online joining</span>
              </li>
            </ul>
          </aside>
        </section>

        <section className="council-block" id="clubs" aria-labelledby="c">
          <div className="council-head">
            <h2 id="c">Which football clubs are in {place}?</h2>
            <p>{areaAnswer(council, clubs)}</p>
          </div>
          <div className="area-clubs">
            {clubs.map(c => (
              <article key={c.id} className={`glass-panel area-club${c.banner_url ? ' area-has-cover' : ''}`}>
                {c.banner_url && <img className="area-cover" src={c.banner_url} alt={`${c.name} club photo`} width={640} height={200} loading="lazy" />}
                <header><Crest club={c} /><div><h3>{c.name}</h3><p>{c.suburb} {council.state}</p>{c.unclaimed && <span className="uc-chip"><Info size={12} aria-hidden="true" />Unclaimed club profile</span>}</div></header>
                <dl className="area-facts">
                  <dt>Home ground</dt><dd><Link href={c.groundPath}>{c.ground}</Link>, {c.suburb}</dd>
                  {c.chips.length > 0 && <><dt>Teams</dt><dd><ul className="area-chips">{c.chips.map(t => <li key={t}>{t}</li>)}</ul></dd></>}
                  {c.price && <><dt>Fees</dt><dd>From {c.price}</dd></>}
                  {c.nextGame && <><dt>Next game</dt><dd>{c.nextGame}</dd></>}
                </dl>
                <div className="council-actions">
                  {!c.unclaimed && <Link className="btn btn-primary" href={`/${c.slug}/member`}>Join the club</Link>}
                  <Link className="btn btn-secondary" href={`/${c.slug}`}>Club site</Link>
                </div>
              </article>
            ))}
            <article className="area-club area-add">
              <h3>Run a club in {place}?</h3>
              <p>Set your home ground and your club shows here, on the ground page and in Google for people nearby. It’s free.</p>
              <div className="council-actions"><Link className="btn btn-outline" href="/create-club">Create your club site</Link></div>
            </article>
          </div>
        </section>

        {grounds.length > 0 && (
          <section className="council-block" aria-labelledby="g">
            <div className="council-head">
              <h2 id="g">Grounds in {place}</h2>
              <p>Parking, pitches and wet weather, from the <Link href={councilPath(council)}>{place} grounds guide</Link>.</p>
            </div>
            <ul className="council-grounds">
              {groundsShown.map(g => (
                <li key={g.id}>
                  <Link href={groundPath(g)}>
                    <strong>{g.name}</strong>
                    <em>{pitchSummary(g.pitches)}</em>
                    <span>{g.suburb}{clubs.some(c => c.groundPath === groundPath(g)) ? `, home of ${clubs.filter(c => c.groundPath === groundPath(g)).map(c => c.short_name || c.name).join(' and ')}` : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {grounds.length > groundsShown.length && <p className="council-checked"><Link className="area-link" href={councilPath(council)}>All {grounds.length} {place} grounds</Link></p>}
          </section>
        )}

        <section className="council-block council-faq" aria-labelledby="qa">
          <div className="council-head"><h2 id="qa">Questions</h2></div>
          {faq.map((x, i) => (
            <details key={x.q} open={i === 0}><summary>{x.q}</summary><p>{x.a}</p></details>
          ))}
        </section>

        <section className="council-block" aria-labelledby="oa">
          <div className="council-head"><h2 id="oa">Other areas</h2></div>
          <ul className="council-others">
            {others.map(o => <li key={o.key}><Link className="btn btn-secondary" href={areaPath(o)}>{councilPlace(o)}</Link></li>)}
          </ul>
        </section>
      </main>
      <Footer />
    </div>
  );
}
