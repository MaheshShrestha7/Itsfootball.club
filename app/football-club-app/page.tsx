// "Football club app" landing page: the installable club app (app/[clubSlug]/app) explained to committees
// looking for an app for their soccer club. Every feature named here is built; keep it that way.
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import JsonLd from '@/components/JsonLd';
import { FEE_PHRASE } from '@/lib/faq';
import { ORGANIZATION_ID, WEBSITE_ID } from '@/lib/schema';
import { SITE_URL, pageMetadata } from '@/lib/seo';

const PATH = '/football-club-app';
const TITLE = 'Free Football Club App for Australian Soccer Clubs';

export const metadata = pageMetadata({
  title: TITLE,
  description: 'A free app for your community football (soccer) club: availability, live scores, member passes and fixtures. Opens in the browser, no app store needed.',
  path: PATH,
});

const PEOPLE = [
  { role: 'Players', does: 'Answer In, Maybe or Out for the next game, check the kick-off and the ground, and keep a member pass with a QR code on the phone.' },
  { role: 'Parents', does: 'Answer for each child, see their teams’ games, and follow the score live when they can’t get to the ground.' },
  { role: 'Coaches', does: 'See who’s in, pick the team on a pitch, then run the match from the sideline.' },
  { role: 'Committee', does: 'Approve new members, scan passes at the gate, and check fees and shop orders. Each person only sees the tools their role opens.' },
  { role: 'Supporters', does: 'Fixtures, results, news, event tickets and the club shop, with no account needed to look.' },
];

const STEPS = [
  { name: 'Create your club', text: 'Add the name, crest and colours. It takes about five minutes.' },
  { name: 'Share the link', text: 'Post your club’s address in the group chat. It opens in any phone browser.' },
  { name: 'Add it to the home screen', text: 'On iPhone, tap Share, then Add to Home Screen. On Android, open the browser menu and choose Install app or Add to Home screen.' },
];

const QUESTIONS = [
  { q: 'Is the football club app free?', a: `Yes. Every feature is free for the club, with no trial, no paid plan and no ads. When someone pays the club by card, they pay ${FEE_PHRASE} on top.` },
  { q: 'Is it on the App Store or Google Play?', a: 'No. It’s a web app: it opens in the phone’s browser and can be added to the home screen, where it opens full screen like any other app. Nobody has to download or update anything.' },
  { q: 'Can members get notifications?', a: 'Yes. People who follow the club can turn on notifications for matches, events and news. On iPhone, the app has to be added to the home screen first.' },
  { q: 'Is this for AFL or for soccer?', a: 'Soccer. Lineups, live matches, MiniRoos formats and tournaments are all built for football played with a round ball.' },
  { q: 'Does it replace our WhatsApp group?', a: 'It doesn’t have to. Keep the chat for chat, and share links to the fixture, the availability page or the live score in it, so the answers stay in one place.' },
  { q: 'Does it work offline?', a: 'No. It needs a connection, so check the signal at your ground if you plan to score a match live.' },
];

const schema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebPage',
      '@id': `${SITE_URL}${PATH}#webpage`,
      url: `${SITE_URL}${PATH}`,
      name: TITLE,
      isPartOf: { '@id': WEBSITE_ID },
      about: { '@id': `${SITE_URL}/#app` },
      publisher: { '@id': ORGANIZATION_ID },
      inLanguage: 'en-AU',
    },
    {
      '@type': 'FAQPage',
      mainEntity: QUESTIONS.map(i => ({ '@type': 'Question', name: i.q, acceptedAnswer: { '@type': 'Answer', text: i.a } })),
    },
  ],
};

export default function FootballClubAppPage() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <JsonLd data={schema} />
      <PlatformNavbar />
      <main className="container cms-page">
        <header className="cms-hero">
          <h1>A free football club app for your soccer club</h1>
          <p>Your club’s name and colours on everyone’s phone. No app store, and nothing for the club to pay.</p>
          <div className="cms-actions">
            <Link href="/create-club" className="btn btn-primary btn-lg">Create your club free <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link href="/ancc" className="btn btn-secondary btn-lg">See a club using it</Link>
          </div>
        </header>

        <section className="glass-panel cms-jobs" aria-labelledby="people">
          <h2 id="people">What each person does in the app</h2>
          <dl>
            {PEOPLE.map(p => (
              <div key={p.role}>
                <dt>{p.role}</dt>
                <dd>{p.does}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="glass-panel cms-jobs" aria-labelledby="steps">
          <h2 id="steps">How to get your club’s app</h2>
          <dl>
            {STEPS.map((s, i) => (
              <div key={s.name}>
                <dt>{i + 1}. {s.name}</dt>
                <dd>{s.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="website">
          <h2 id="website">The app and the website are the same thing</h2>
          <ul className="cms-list">
            <li>Change a kick-off once and it changes for everyone, on the site and in the app.</li>
            <li>New families find the club in a search, then join from the same place. <Link href="/clubs">See clubs on it</Link></li>
            <li>The committee runs members, fees and sponsors behind it. <Link href="/football-club-management-software">Club management software</Link></li>
            <li>Supporters follow a game live without signing up. <Link href="/live-scores">How live scores work</Link></li>
            <li>Coaches get availability and lineups without a separate team app. <Link href="/best-team-management-apps-australia">Team apps compared</Link></li>
          </ul>
        </section>

        <section aria-labelledby="faq">
          <h2 id="faq">Questions clubs ask</h2>
          <div className="cms-faq">
            {QUESTIONS.map(i => (
              <details key={i.q} className="glass-panel">
                <summary>{i.q}</summary>
                <p>{i.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="glass-panel cms-close">
          <h2>Have it ready before preseason</h2>
          <p>Create the club, share the link, and let players answer for the first game.</p>
          <Link href="/create-club" className="btn btn-primary btn-lg">Create your club free <ArrowRight size={18} aria-hidden="true" /></Link>
        </section>
      </main>
      <Footer />
    </div>
  );
}
