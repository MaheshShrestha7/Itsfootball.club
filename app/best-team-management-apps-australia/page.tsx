import Link from 'next/link';
import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import { ArrowRight, CheckCircle2, AlertCircle, Info, DollarSign, CalendarCheck, Users, Radio, ChevronRight } from 'lucide-react';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import JsonLd from '@/components/JsonLd';
import { SourceLink } from '@/app/vs/CellView';
import type { Source } from '@/lib/competitors';
import { CONTACT_EMAIL, FEE_PHRASE } from '@/lib/faq';
import { SITE_URL, fitDescription, pageMetadata } from '@/lib/seo';
import { ORGANIZATION_ID, WEBSITE_ID } from '@/lib/schema';
import { formatUpdated } from '@/lib/tool-pages';

// Same rules as the website-builder comparison: every fact about another platform links to that
// platform's own page (or its App Store listing), checked on LAST_REVIEWED. Say "not published"
// or "not listed" rather than guess, and re-check before changing a price or claim.

const PATH = '/best-team-management-apps-australia';
const PUBLISHED = '2026-12-15';
const LAST_REVIEWED = '2026-12-15';
const TITLE = 'Team Management Apps for Australian Football Clubs (2026)';

export const metadata: Metadata = pageMetadata({
  title: TITLE,
  description: fitDescription(
    'Six team management apps for Australian grassroots football and soccer clubs, compared on price, availability, lineups and live scores.',
    'Written by itsfootball.club, with every fact linked to its source.'
  ),
  path: PATH,
});

const S = {
  ourFaq: { title: 'itsfootball.club FAQ', url: `${SITE_URL}/faq` },
  ourLive: { title: 'itsfootball.club live scores', url: `${SITE_URL}/live-scores` },
  spondApp: { title: 'Spond help: About the Spond app', url: 'https://help.spond.com/app/en/articles/121230-about-the-spond-app' },
  spondFees: { title: 'Spond help: Transaction fees in Spond Club', url: 'https://help.spond.com/club/en/articles/58192-what-is-the-transaction-fee-in-spond-club' },
  spondWebsite: { title: 'Spond club website', url: 'https://www.spond.com/club-website/' },
  teamAppCost: { title: 'Team App Support: Cost of Team App', url: 'https://support.teamapp.com/en/knowledgebase/5-general-faqs/docs/97-cost-of-team-app' },
  teamAppStore: { title: 'Stack Team App on the App Store', url: 'https://apps.apple.com/us/app/stack-team-app/id625607532' },
  hejaPricing: { title: 'Heja pricing', url: 'https://heja.io/pricing' },
  teamsnapPricing: { title: 'TeamSnap pricing', url: 'https://www.teamsnap.com/pricing' },
  clubdeck: { title: 'Clubdeck', url: 'https://www.clubdeck.com.au/' },
} satisfies Record<string, Source>;

interface Fact { text: string; source?: Source }

interface App {
  name: string;
  ours?: boolean;
  bestFor: string;
  price: Fact;
  availability: Fact;
  lineups: Fact;
  scores: Fact;
  strengths: Fact[];
  watchOuts: Fact[];
  link?: { href: string; text: string };
}

const APPS: App[] = [
  {
    name: 'itsfootball.club',
    ours: true,
    bestFor: 'Football (soccer) clubs that want availability, lineups and live scores in the same place as the club website, without paying for it.',
    price: { text: `Free for clubs, every feature, no paid plan. Card payments carry ${FEE_PHRASE}, paid by the person paying`, source: S.ourFaq },
    availability: { text: 'Players answer In, Maybe or Out from a link or the club app' },
    lineups: { text: 'Pick the lineup on a pitch, with subs and positions' },
    scores: { text: 'Live match centre in any phone browser: goals, cards, subs and lineups', source: S.ourLive },
    strengths: [
      { text: 'Built for football only: lineups on a pitch, rolling subs, equal playing time, tournaments.' },
      { text: 'Parents and supporters follow live scores in the browser, with nothing to install.', source: S.ourLive },
      { text: 'The public club website, member passes and club shop come with it.', source: S.ourFaq },
    ],
    watchOuts: [
      { text: 'New, and used by only a few clubs so far, so there are no independent reviews yet.' },
      { text: 'Football only. A multi-sport club would need something else for its other sports.' },
      { text: 'No App Store or Google Play app yet. It runs in the browser and can be added to a phone’s home screen.' },
    ],
    link: { href: '/create-club', text: 'Create your club free' },
  },
  {
    name: 'Spond',
    bestFor: 'Teams across many sports whose main job is events, attendance and collecting payments in an app.',
    price: { text: 'App free to download, also works in a web browser', source: S.spondApp },
    availability: { text: 'Event invitations and attendance in the app', source: S.spondApp },
    lineups: { text: 'Not listed on the pages we checked', source: S.spondWebsite },
    scores: { text: 'Not listed on Spond’s club website page', source: S.spondWebsite },
    strengths: [
      { text: 'Free app that many Australian parents already have.', source: S.spondApp },
      { text: 'Events, payments and memberships in one place.', source: S.spondWebsite },
    ],
    watchOuts: [
      { text: 'Card payments in Spond Club: 2.5% + AUD$0.30, covered by the club by default.', source: S.spondFees },
      { text: 'The club website is AUD $22 a month after the free trial.', source: S.spondWebsite },
    ],
    link: { href: '/compare/spond-alternative', text: 'itsfootball.club vs Spond' },
  },
  {
    name: 'Stack Team App',
    bestFor: 'Multi-sport clubs that want a free, ad-funded club app with news, RSVPs and results.',
    price: { text: '“Completely free to create and use”, no setup fees', source: S.teamAppCost },
    availability: { text: 'RSVPs and attendance tracking', source: S.teamAppStore },
    lineups: { text: 'Not listed on its App Store page', source: S.teamAppStore },
    scores: { text: 'Links to ladders, schedules, results and live scores', source: S.teamAppStore },
    strengths: [
      { text: 'Free for clubs, with no setup fees.', source: S.teamAppCost },
      { text: 'Works for many sports, not just football.', source: S.teamAppStore },
    ],
    watchOuts: [
      { text: 'Funded by mobile ads. A member can remove them for AUD $4.49 a year.', source: S.teamAppStore },
      { text: 'Store payments carry transaction fees; the rate isn’t on the support page.', source: S.teamAppCost },
    ],
    link: { href: '/compare/teamapp-alternative', text: 'itsfootball.club vs Team App' },
  },
  {
    name: 'Heja',
    bestFor: 'A single team that mainly wants a private chat, schedule and RSVPs for players and parents.',
    price: { text: 'Free plan is ad-supported. Team Pro $13.49 a team a month', source: S.hejaPricing },
    availability: { text: 'RSVPs and auto reminders on the free plan', source: S.hejaPricing },
    lineups: { text: 'Not listed on the pricing page', source: S.hejaPricing },
    scores: { text: 'Not listed on the pricing page', source: S.hejaPricing },
    strengths: [
      { text: 'RSVPs and reminders are free.', source: S.hejaPricing },
      { text: 'Heja says nobody under 16 sees ads on the free plan.', source: S.hejaPricing },
    ],
    watchOuts: [
      { text: 'Priced per team, so a club with many teams pays for each one on Pro.', source: S.hejaPricing },
      { text: 'A team app, not a club website.' },
    ],
    link: { href: '/compare/heja-alternative', text: 'itsfootball.club vs Heja' },
  },
  {
    name: 'TeamSnap',
    bestFor: 'Large clubs and leagues that want registration and team management from one vendor.',
    price: { text: 'Free team management through TeamSnap Classic; clubs and leagues get a custom quote', source: S.teamsnapPricing },
    availability: { text: 'Schedules, messages and RSVPs in TeamSnap Classic', source: S.teamsnapPricing },
    lineups: { text: 'Roster management listed; lineups not mentioned', source: S.teamsnapPricing },
    scores: { text: 'Not listed on the pricing page', source: S.teamsnapPricing },
    strengths: [
      { text: 'A free option for a single team.', source: S.teamsnapPricing },
      { text: 'Works for many sports.' },
    ],
    watchOuts: [
      { text: 'Club and league prices aren’t published, so ask their sales team for a quote.', source: S.teamsnapPricing },
    ],
    link: { href: '/compare/teamsnap-alternative', text: 'itsfootball.club vs TeamSnap' },
  },
  {
    name: 'Clubdeck',
    bestFor: 'Australian community football clubs that want separate coach and parent portals with playing-time tracking.',
    price: { text: 'Not published. Its site asks you to get in touch', source: S.clubdeck },
    availability: { text: 'Parents say whether their child can attend', source: S.clubdeck },
    lineups: { text: 'Team lists, games and training in the Coach Portal', source: S.clubdeck },
    scores: { text: 'Live game tracking and statistics for coaches', source: S.clubdeck },
    strengths: [
      { text: 'Built for Australian community football, made in South Australia.', source: S.clubdeck },
      { text: 'Tracks attendance and playing time.', source: S.clubdeck },
    ],
    watchOuts: [
      { text: 'No published price, so you need a demo to find out the cost.', source: S.clubdeck },
    ],
  },
];

const FAQS = [
  {
    q: 'What is the best team management app for an Australian grassroots football club?',
    a: 'It depends on what the club needs. For availability, lineups on a pitch and live scores that parents follow in a browser, built only for football and free, that is what itsfootball.club does (we make it, so weigh that). Spond and Stack Team App are free apps that work across many sports. Heja suits one team that mainly wants chat and RSVPs. Clubdeck is Australian and football-only but doesn’t publish its price.',
  },
  {
    q: 'Which of these are free?',
    a: `itsfootball.club is free for clubs, with ${FEE_PHRASE} on card payments paid by the person paying. The Spond app is free to download, and Spond Club card payments are 2.5% + AUD$0.30, covered by the club by default. Stack Team App is free and funded by ads. Heja and TeamSnap have free plans for a single team. Clubdeck doesn’t publish a price.`,
  },
  {
    q: 'Do we still need PlayFootball?',
    a: 'Yes, for official player registration. Football Australia’s registration happens in PlayFootball, and a team app sits alongside it for availability, lineups and matchday. On itsfootball.club you can bring players in from a PlayFootball export.',
  },
  {
    q: 'Do parents need to download an app?',
    a: 'Not with itsfootball.club: availability links and the live match centre open in any phone browser. The Spond app also works in a web browser.',
  },
  {
    q: 'Why should I trust a comparison written by itsfootball.club?',
    a: `You shouldn’t take our word for it, which is why every fact about another platform links to that platform’s own page, and we list where we fall short. Prices change, so check the linked page before you decide. If something here is wrong or out of date, email ${CONTACT_EMAIL} and we’ll fix it.`,
  },
];

const schema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Article',
      '@id': `${SITE_URL}${PATH}#article`,
      headline: TITLE,
      description: 'A comparison of six team management apps for Australian football clubs, written by itsfootball.club, with every fact about other platforms linked to its source.',
      url: `${SITE_URL}${PATH}`,
      mainEntityOfPage: `${SITE_URL}${PATH}`,
      inLanguage: 'en-AU',
      datePublished: PUBLISHED,
      dateModified: LAST_REVIEWED,
      author: { '@type': 'Person', name: 'Mahesh Shrestha', jobTitle: 'Founder, itsfootball.club', url: `${SITE_URL}/about` },
      publisher: { '@id': ORGANIZATION_ID },
      isPartOf: { '@id': WEBSITE_ID },
      about: 'Football team management apps in Australia',
    },
    {
      '@type': 'ItemList',
      '@id': `${SITE_URL}${PATH}#platforms`,
      name: 'Football team management apps compared',
      numberOfItems: APPS.length,
      itemListElement: APPS.map((a, i) => ({ '@type': 'ListItem', position: i + 1, name: a.name, description: `Best for: ${a.bestFor}` })),
    },
    {
      '@type': 'FAQPage',
      '@id': `${SITE_URL}${PATH}#faq`,
      mainEntity: FAQS.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'itsfootball.club', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Compare', item: `${SITE_URL}/compare` },
        { '@type': 'ListItem', position: 3, name: 'Team management apps in Australia', item: `${SITE_URL}${PATH}` },
      ],
    },
  ],
};

const ctaStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: '0.45rem' };
const cell: CSSProperties = { padding: '0.75rem 0.5rem', verticalAlign: 'top' };

function FactText({ fact }: { fact: Fact }) {
  return (
    <>
      {fact.text}
      {fact.source && <SourceLink source={fact.source} />}
    </>
  );
}

const CRITERIA = [
  { Icon: DollarSign, color: 'var(--c-green)', title: 'What the club pays', text: 'Free plans, per-team prices, and who pays the card fees.' },
  { Icon: CalendarCheck, color: 'var(--c-sky)', title: 'Availability', text: 'How players and parents say whether they can play.' },
  { Icon: Users, color: 'var(--c-amber)', title: 'Lineups', text: 'Whether a coach can pick the team and positions in the app.' },
  { Icon: Radio, color: 'var(--c-purple)', title: 'Live scores', text: 'Whether a parent at home can follow the match as it happens.' },
];

export default function BestTeamManagementAppsAustraliaPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <JsonLd data={schema} />
      <PlatformNavbar />

      <nav aria-label="Breadcrumb" className="container" style={{ padding: '1rem 1rem 0', maxWidth: '1040px' }}>
        <ol style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem', listStyle: 'none', padding: 0, margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
          <li><Link href="/" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Home</Link></li>
          <li><ChevronRight size={13} /></li>
          <li><Link href="/compare" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>Compare</Link></li>
          <li><ChevronRight size={13} /></li>
          <li style={{ color: 'var(--club-ink)', fontWeight: 600 }}>Team management apps in Australia</li>
        </ol>
      </nav>

      <main className="container" style={{ padding: '2rem 1rem 4rem', flex: 1, maxWidth: '1040px' }}>
        <header style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div className="badge badge-primary" style={{ marginBottom: '0.85rem' }}>
            AUSTRALIAN GRASSROOTS FOOTBALL · 2026
          </div>
          <h1 style={{ fontSize: 'clamp(2.1rem, 5.5vw, 3.2rem)', fontWeight: 900, lineHeight: 1.15, letterSpacing: '-0.02em', maxWidth: '900px', margin: '0 auto' }}>
            Team management apps for Australian football clubs, compared
          </h1>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '720px', margin: '1.1rem auto 0', fontSize: '1.1rem', lineHeight: 1.65 }}>
            Six apps a community soccer club might use to run its teams, compared on what the club pays, availability, lineups and live scores.
          </p>
          <p className="tool-updated" style={{ marginTop: '0.85rem' }}>
            By Mahesh Shrestha, founder of itsfootball.club • Facts checked <time dateTime={LAST_REVIEWED}>{formatUpdated(LAST_REVIEWED)}</time>
          </p>
        </header>

        <section aria-label="About this comparison" className="glass-panel" style={{ padding: '1.4rem 1.6rem', marginBottom: '1.5rem', display: 'flex', gap: '0.85rem', alignItems: 'flex-start' }}>
          <Info size={20} color="var(--club-ink)" style={{ flexShrink: 0, marginTop: 2 }} />
          <p style={{ margin: 0, color: 'var(--text-secondary)', lineHeight: 1.65 }}>
            <strong style={{ color: 'var(--text-primary)' }}>We make itsfootball.club, so weigh this page with that in mind.</strong>{' '}
            Every fact about another app links to that app&apos;s own page (the <span style={{ whiteSpace: 'nowrap' }}>↗</span> icons), or to its App Store listing.
            Where an app doesn&apos;t publish something, we say so rather than guess. We list where we fall short too.
            Spotted something wrong or out of date? Email <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: 'var(--club-ink)' }}>{CONTACT_EMAIL}</a>.
          </p>
        </section>

        <section aria-label="Short answer" className="glass-panel" style={{ padding: '1.6rem', marginBottom: '2.5rem', border: '1px solid rgba(var(--club-primary-rgb), 0.25)', background: 'linear-gradient(135deg, rgba(var(--club-primary-rgb), 0.05) 0%, rgba(var(--club-primary-rgb), 0.01) 100%)', borderRadius: 'var(--radius-lg)' }}>
          <h2 style={{ fontSize: '1.05rem', fontWeight: 800, margin: '0 0 0.6rem', color: 'var(--club-ink)' }}>The short answer</h2>
          <p style={{ fontSize: '1.05rem', lineHeight: 1.7, color: 'var(--text-primary)', margin: 0 }}>
            For a volunteer-run Australian football club, the free options are itsfootball.club (availability, lineups on a pitch and live scores in the browser, football only), Spond (free app, many sports) and Stack Team App (free, ad-funded, many sports).
            Heja and TeamSnap are free for a single team and charge for more. Clubdeck is built for Australian football but doesn&apos;t publish its price.
            Whichever you pick, official player registration still happens in PlayFootball.
          </p>
          <p style={{ fontSize: '1.05rem', lineHeight: 1.7, color: 'var(--text-primary)', margin: '0.85rem 0 0' }}>
            <strong>Our recommendation:</strong> if you&apos;re a football-only club and want availability, lineups and live scores on your club website for free, we built itsfootball.club for that.
            If your club runs other sports too, look at Spond or Team App first.
          </p>
        </section>

        <section aria-labelledby="criteria-heading" style={{ marginBottom: '3rem' }}>
          <h2 id="criteria-heading" style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '1.25rem' }}>
            What we compared
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            {CRITERIA.map(({ Icon, color, title, text }) => (
              <div key={title} className="glass-panel" style={{ padding: '1.25rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800, marginBottom: '0.5rem', color }}>
                  <Icon size={18} /> {title}
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.6, margin: 0 }}>{text}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="matrix-heading" style={{ marginBottom: '3.5rem' }}>
          <h2 id="matrix-heading" style={{ fontSize: '1.65rem', fontWeight: 900, marginBottom: '1.25rem' }}>
            Side by side
          </h2>
          <div className="glass-panel" style={{ overflowX: 'auto', padding: '1rem' }}>
            <table style={{ width: '100%', minWidth: 760, borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--border-subtle)', textAlign: 'left' }}>
                  <th style={{ ...cell, fontWeight: 800 }}>App</th>
                  <th style={{ ...cell, fontWeight: 800 }}>What the club pays</th>
                  <th style={{ ...cell, fontWeight: 800 }}>Availability</th>
                  <th style={{ ...cell, fontWeight: 800 }}>Lineups</th>
                  <th style={{ ...cell, fontWeight: 800 }}>Live scores</th>
                </tr>
              </thead>
              <tbody>
                {APPS.map(a => (
                  <tr key={a.name} style={{ borderBottom: '1px solid var(--border-subtle)', background: a.ours ? 'rgba(var(--club-primary-rgb), 0.06)' : undefined }}>
                    <td style={{ ...cell, fontWeight: 800, color: a.ours ? 'var(--club-ink)' : undefined }}>
                      {a.name}{a.ours && <div style={{ fontWeight: 500, fontSize: '0.75rem', color: 'var(--text-muted)' }}>(ours)</div>}
                    </td>
                    <td style={cell}><FactText fact={a.price} /></td>
                    <td style={cell}><FactText fact={a.availability} /></td>
                    <td style={cell}><FactText fact={a.lineups} /></td>
                    <td style={cell}><FactText fact={a.scores} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="platforms-heading" style={{ marginBottom: '3.5rem' }}>
          <h2 id="platforms-heading" style={{ fontSize: '1.65rem', fontWeight: 900, marginBottom: '0.5rem' }}>
            Each app in detail
          </h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: '1.75rem' }}>
            Ours first because it&apos;s our page, then the others. There are no scores: what suits a club depends on what it needs.
          </p>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {APPS.map(a => (
              <article
                key={a.name}
                id={a.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}
                className="glass-panel"
                style={{ padding: '2rem', borderRadius: 'var(--radius-lg)', borderTop: a.ours ? '4px solid var(--club-ink)' : '2px solid var(--border-subtle)' }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.65rem', marginBottom: '0.5rem' }}>
                  <h3 style={{ fontSize: '1.6rem', fontWeight: 900, margin: 0 }}>{a.name}</h3>
                  {a.ours && <span className="badge badge-primary" style={{ fontSize: '0.72rem', padding: '0.2rem 0.55rem' }}>OURS</span>}
                </div>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65, fontSize: '0.98rem', margin: '0 0 1.1rem' }}>
                  <strong>Best for:</strong> {a.bestFor}
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', padding: '1rem', background: 'rgba(255,255,255,0.03)', borderRadius: 'var(--radius-md)', marginBottom: '1.25rem', fontSize: '0.9rem' }}>
                  <div><strong>Price:</strong> <FactText fact={a.price} /></div>
                  <div><strong>Availability:</strong> <FactText fact={a.availability} /></div>
                  <div><strong>Lineups:</strong> <FactText fact={a.lineups} /></div>
                  <div><strong>Live scores:</strong> <FactText fact={a.scores} /></div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem', marginBottom: a.link ? '1.5rem' : 0 }}>
                  <div>
                    <h4 style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--c-green)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Good at
                    </h4>
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {a.strengths.map(f => (
                        <li key={f.text} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                          <CheckCircle2 size={15} color="var(--c-green)" style={{ flexShrink: 0, marginTop: 3 }} />
                          <span><FactText fact={f} /></span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--c-amber)', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Worth knowing
                    </h4>
                    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {a.watchOuts.map(f => (
                        <li key={f.text} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                          <AlertCircle size={15} color="var(--c-amber)" style={{ flexShrink: 0, marginTop: 3 }} />
                          <span><FactText fact={f} /></span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {a.link && (
                  <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '1.1rem' }}>
                    <Link href={a.link.href} className={`btn ${a.ours ? 'btn-primary' : 'btn-secondary'}`} style={ctaStyle}>
                      {a.link.text} <ArrowRight size={15} />
                    </Link>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="faq-heading" style={{ marginBottom: '3.5rem' }}>
          <h2 id="faq-heading" style={{ fontSize: '1.65rem', fontWeight: 900, marginBottom: '1.25rem' }}>
            Questions clubs ask
          </h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {FAQS.map(f => (
              <details key={f.q} className="glass-panel" style={{ padding: '1.15rem 1.4rem', borderRadius: 'var(--radius-md)', cursor: 'pointer' }}>
                <summary style={{ fontWeight: 800, fontSize: '1.05rem', color: 'var(--text-primary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>{f.q}</span>
                  <span style={{ color: 'var(--club-ink)', fontSize: '1.2rem', fontWeight: 300 }}>+</span>
                </summary>
                <p style={{ color: 'var(--text-secondary)', lineHeight: 1.65, marginTop: '0.85rem', fontSize: '0.98rem' }}>
                  {f.a}
                </p>
              </details>
            ))}
          </div>
        </section>

        <section className="glass-panel" style={{ padding: '2.5rem 1.5rem', textAlign: 'center', borderRadius: 'var(--radius-lg)', borderTop: '3px solid var(--club-ink)' }}>
          <h2 style={{ fontSize: 'clamp(1.6rem, 4.5vw, 2.2rem)', fontWeight: 900, margin: 0 }}>
            Try itsfootball.club for your teams
          </h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '600px', margin: '0.85rem auto 1.75rem', fontSize: '1.05rem', lineHeight: 1.6 }}>
            Send availability links, pick lineups on a pitch and run live scores from your phone. Free for clubs, every feature.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.85rem' }}>
            <Link href="/create-club" className="btn btn-primary btn-lg" style={ctaStyle}>
              Create your club free <ArrowRight size={18} />
            </Link>
            <Link href="/best-free-football-club-website-builders-australia" className="btn btn-secondary btn-lg">
              Club website builders compared
            </Link>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
