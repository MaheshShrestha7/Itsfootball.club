// "Free football club management software" landing page for Australian grassroots clubs: what each
// committee job does here, the Australian bits, the price, moving from another app, and questions.
// Every feature named here is built; keep it that way.
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import JsonLd from '@/components/JsonLd';
import { FEE_PHRASE } from '@/lib/faq';
import { CHECKED_COMPETITORS } from '@/lib/competitors';
import { ORGANIZATION_ID, WEBSITE_ID } from '@/lib/schema';
import { SITE_URL, pageMetadata } from '@/lib/seo';

const PATH = '/football-club-management-software';
const TITLE = 'Free Club Management Software for Australian Football Clubs';

export const metadata = pageMetadata({
  title: TITLE,
  description: 'Free club management software for Australian football and soccer clubs: members, fees, fixtures, live scores, sponsors and the club website in one place.',
  path: PATH,
});

const JOBS = [
  { role: 'Registrar', does: 'Players and parents join from the club site. You approve them, and everyone gets a member pass with a QR code. Renew the whole club in one go at season end.' },
  { role: 'Treasurer', does: 'Fees, shop orders and sponsor payments come in by card and land in one finance page. Budget against last season and print the AGM report.' },
  { role: 'Coach and manager', does: 'Players say if they’re in. Pick the team on a pitch, then run the match from your phone while families watch the score live.' },
  { role: 'Secretary', does: 'Events and trainings with RSVPs, committee meeting agendas and minutes, and emails to every member from one place.' },
  { role: 'Sponsorship', does: 'Sponsors pick a package and pay online or by invoice. Their logos go on the site and match pages, and you can send them a report of views and clicks.' },
  { role: 'Everyone else', does: 'A public club website in your colours, with fixtures, results, news, the squad and a shop, on its own address or your domain.' },
];

const AUSSIE = [
  { text: 'Players still register with Football Australia on PlayFootball. Everything after that runs here.', href: '/guides/how-to-register-on-playfootball', link: 'PlayFootball guide' },
  { text: 'Card payments are in Australian dollars, paid straight to the club’s own Stripe account.', href: '/pricing', link: 'How payments work' },
  { text: 'Ground guides and council wet weather pages, so families know if the game is on.', href: '/grounds', link: 'Soccer fields' },
  { text: 'Players and parents use it as an app on their phones, with nothing to download from a store.', href: '/football-club-app', link: 'Football club app' },
  { text: 'MiniRoos planners for equal playing time at 4, 7 and 9-a-side.', href: '/tools/equal-playing-time-calculator', link: 'Playing time calculator' },
];

// What a committee should check on any platform, with our own answer, good or not
const CHECKS = [
  { ask: 'The real yearly cost', answer: 'Add the plan, the card fees and the website. Here the plan is $0 and the person paying by card covers the booking fee.' },
  { ask: 'Who holds the money', answer: 'Card payments here go to the club’s own Stripe account, not ours.' },
  { ask: 'Handover', answer: 'Committees change every year. Roles can be given to the next treasurer or secretary without sharing a password.' },
  { ask: 'Children’s details', answer: 'Junior teams can hide scores from the public site, and parents manage their own children.' },
  { ask: 'Fit with your association', answer: 'Registration and insurance stay on PlayFootball. No club software replaces that, including this one.' },
];

const QUESTIONS = [
  { q: 'What is club management software?', a: 'It’s one place for the jobs a sports club’s volunteers do: the member list, fees, teams and fixtures, events, emails, sponsors and often the website. It replaces the spreadsheets and group chats most small clubs start with.' },
  { q: 'Is it really free?', a: `Yes. Every feature is free for the club, with no trial, no paid plan and no ads. When someone pays the club by card, they pay ${FEE_PHRASE} on top, so the club gets its full price.` },
  { q: 'Does it replace PlayFootball?', a: 'No. Players still register with Football Australia on PlayFootball, which is what your association uses. itsfootball.club runs the club side: members, fees, teams, matchdays, sponsors and the website.' },
  { q: 'Can several committee members use it?', a: 'Yes. The club owner sets up access roles, say one for coaches and one for the treasurer, and picks which admin pages each role can open and change.' },
  { q: 'Does it work for junior clubs?', a: 'Yes. Parents can manage their children, junior teams can hide scores from the public site, and the playing time planners follow MiniRoos formats.' },
  { q: 'Do members need an app?', a: 'No. Everything opens in a phone browser, and people can add it to their home screen if they want it to feel like an app.' },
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

export default function ClubManagementSoftwarePage() {
  const compare = CHECKED_COMPETITORS.filter(c => !c.closed).slice(0, 4);
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <JsonLd data={schema} />
      <PlatformNavbar />
      <main className="container cms-page">
        <header className="cms-hero">
          <h1>Free club management software for football clubs</h1>
          <p>Built for Australian grassroots soccer clubs, run by volunteers.</p>
          <div className="cms-actions">
            <Link href="/create-club" className="btn btn-primary btn-lg">Create your club free <ArrowRight size={18} aria-hidden="true" /></Link>
            <Link href="/ancc" className="btn btn-secondary btn-lg">See a club using it</Link>
          </div>
        </header>

        <section className="glass-panel cms-jobs" aria-labelledby="jobs">
          <h2 id="jobs">Each job on the committee, in one place</h2>
          <dl>
            {JOBS.map(j => (
              <div key={j.role}>
                <dt>{j.role}</dt>
                <dd>{j.does}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="cms-split" aria-labelledby="price">
          <div className="cms-price">
            <h2 id="price">What it costs the club</h2>
            <p className="cms-zero">$0</p>
            <p>Every feature, every team, every season. People paying the club by card pay {FEE_PHRASE}, so the club gets its full price.</p>
          </div>
          <div>
            <h2>Made for clubs here</h2>
            <ul className="cms-list">
              {AUSSIE.map(a => (
                <li key={a.href}>{a.text} <Link href={a.href}>{a.link}</Link></li>
              ))}
            </ul>
          </div>
        </section>

        <section className="glass-panel cms-jobs" aria-labelledby="checks">
          <h2 id="checks">What to check before you pick club management software</h2>
          <dl>
            {CHECKS.map(c => (
              <div key={c.ask}>
                <dt>{c.ask}</dt>
                <dd>{c.answer}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="moving">
          <h2 id="moving">Moving from another app?</h2>
          <ul className="cms-compare">
            {compare.map(c => (
              <li key={c.slug}>
                <Link href={`/compare/${c.alternativeSlug}`} className="glass-panel">
                  <strong>{c.searchName ?? c.name}</strong>
                  <span>{c.summary}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="faq">
          <h2 id="faq">Questions committees ask</h2>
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
          <h2>Set up your club this weekend</h2>
          <p>It takes about five minutes to get the site live. Add the rest as the season comes.</p>
          <Link href="/create-club" className="btn btn-primary btn-lg">Create your club free <ArrowRight size={18} aria-hidden="true" /></Link>
        </section>
      </main>
      <Footer />
    </div>
  );
}
