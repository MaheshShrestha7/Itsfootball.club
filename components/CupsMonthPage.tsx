// The cups-this-month page (lib/cups-month.ts), shared by /tournaments and /tournaments/month/{yyyy-mm}
import Link from 'next/link';
import { MapPin, Trophy } from 'lucide-react';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import JsonLd from '@/components/JsonLd';
import { SITE_URL } from '@/lib/seo';
import { MAKER_PATH, addMonths, loadCupsMonth, monthName, monthPath, thisMonth } from '@/lib/cups-month';

const dayBits = (d: string) => {
  const at = new Date(`${d.slice(0, 10)}T12:00:00Z`);
  const f = (o: Intl.DateTimeFormatOptions) => at.toLocaleDateString('en-AU', { ...o, timeZone: 'UTC' });
  return { wd: f({ weekday: 'short' }), d: f({ day: 'numeric' }), m: f({ month: 'short' }) };
};

export default async function CupsMonthPage({ month }: { month: string }) {
  const data = await loadCupsMonth(month);
  const now = thisMonth();
  const months = [-1, 0, 1, 2].map(n => addMonths(now, n));
  const path = month === now ? '/tournaments' : monthPath(month);
  const schema = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ItemList', '@id': `${SITE_URL}${path}#cups`, name: `Football tournaments and cups, ${monthName(month)}`,
        itemListElement: data.cups.map((c, i) => ({
          '@type': 'ListItem', position: i + 1,
          item: {
            '@type': 'SportsEvent', name: c.name, url: `${SITE_URL}${c.href}`, startDate: c.date, sport: 'Soccer',
            eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
            ...(c.place ? { location: { '@type': 'Place', name: c.place, address: c.place } } : {}),
            ...(c.host ? { organizer: { '@type': 'SportsOrganization', name: c.host.name, url: `${SITE_URL}${c.host.href}` } } : {}),
            ...(c.entryFeeCents ? { offers: { '@type': 'Offer', name: 'Team entry', price: (c.entryFeeCents / 100).toFixed(2), priceCurrency: 'AUD', url: `${SITE_URL}${c.href}` } } : {}),
          },
        })),
      },
      { '@type': 'FAQPage', '@id': `${SITE_URL}${path}#faq`, mainEntity: data.faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) },
    ],
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PlatformNavbar />
      <JsonLd data={schema} />
      <main className="container cups-month" style={{ padding: '3rem 1rem 4rem', flex: 1, maxWidth: '920px' }}>
        <h1 className="cups-month-h1">Football tournaments and cups: {monthName(month)}</h1>
        <p className="cups-month-lead">{data.lead}</p>
        <nav aria-label="Months" className="cups-month-chips">
          {months.map(m => (
            <Link key={m} href={m === now ? '/tournaments' : monthPath(m)} className={`btn btn-sm ${m === month ? 'btn-primary' : 'btn-secondary'}`} aria-current={m === month ? 'page' : undefined}>
              {monthName(m, false)}
            </Link>
          ))}
        </nav>

        {data.cups.length > 0 && (
          <div className="cups-month-list">
            {data.cups.map(c => {
              const d = dayBits(c.date);
              return (
                <article key={c.key} className={`glass-panel cups-month-cup${c.outside ? ' is-outside' : ''}`}>
                  <div className="cups-month-date"><small>{d.wd}</small><b>{d.d}</b><small>{d.m}</small></div>
                  <div>
                    <h2><Link href={c.href}>{c.name}</Link></h2>
                    <p className="cups-month-line">
                      {c.host ? <span>Hosted by <Link href={c.host.href}>{c.host.name}</Link></span> : c.outside ? <span>Run outside itsfootball.club</span> : null}
                      {c.place && <span><MapPin size={13} aria-hidden="true" /> {c.place}</span>}
                    </p>
                    {c.tags.length > 0 && <p className="cups-month-tags">{c.tags.map(t => <span key={t}>{t}</span>)}</p>}
                  </div>
                  <div className="cups-month-act">
                    <Link className={`btn btn-sm ${c.previewHref ? 'btn-primary' : 'btn-secondary'}`} href={c.previewHref || c.href}>
                      {c.previewHref ? 'Read the preview' : c.outside ? 'Our clubs’ games' : 'See the cup'}
                    </Link>
                    {c.note && <small>{c.note}</small>}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {data.winners.length > 0 && (
          <section aria-labelledby="cm-won" style={{ marginTop: '2.25rem' }}>
            <h2 id="cm-won" className="cups-month-h2">Finished in {monthName(month, false)}</h2>
            <ul className="cups-month-wins">
              {data.winners.map(w => (
                <li key={w.href + w.name}>
                  <span><Link href={w.href}>{w.name}</Link></span>
                  <span><Trophy size={15} color="var(--c-amber)" aria-hidden="true" /> {w.winner}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="cm-faq" style={{ marginTop: '2.25rem' }}>
          <h2 id="cm-faq" className="cups-month-h2">Questions</h2>
          <div className="council-faq">
            {data.faqs.map((f, i) => <details key={f.q} open={i === 0}><summary>{f.q}</summary><p>{f.a}</p></details>)}
          </div>
        </section>
        <p className="cups-month-lead" style={{ marginTop: '1.75rem' }}>
          Running a cup? <Link href={MAKER_PATH}>Make the draw for free with the tournament maker</Link>.
        </p>
      </main>
      <Footer />
    </div>
  );
}
