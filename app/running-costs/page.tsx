import Link from 'next/link';
import type { Metadata } from 'next';
import PlatformNavbar from '@/components/PlatformNavbar';
import Footer from '@/components/Footer';
import { pageMetadata } from '@/lib/seo';
import { bookingFeeText } from '@/lib/finance';
import { AUD_PER_USD, COST_ITEMS, DONATE_URL, MONEY_IN, PAID_SO_FAR, UPDATED, aud, audMonthly, monthlyTotal } from '@/lib/running-costs';
import '../home.css';

const PATH = '/running-costs';

export const metadata: Metadata = pageMetadata({
  title: 'What it costs to run itsfootball.club',
  description: 'itsfootball.club is free for football clubs. Here is every bill it takes to keep it running, what each one pays for, and how it is funded.',
  path: PATH,
});

export default function RunningCostsPage() {
  const total = monthlyTotal();
  const raised = MONEY_IN.supporters + MONEY_IN.bookingFees;
  const max = Math.max(...COST_ITEMS.map(audMonthly));
  const paidMax = Math.max(...PAID_SO_FAR.map(p => p.aud));

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PlatformNavbar />

      <main className="lp pr" style={{ flex: 1 }}>
        <section className="container pr-top">
          <p className="pr-crumb"><Link href="/">itsfootball.club</Link> / Running costs</p>
          <h1>Free for clubs. Here&apos;s what it costs to run.</h1>
          <p className="hm-lede">
            Every club gets itsfootball.club for nothing. Someone still pays for the servers, the database and the domain, so here
            are all the bills, line by line. We update this page each month from the real invoices.
          </p>
        </section>

        <section className="hm-sec" aria-labelledby="rc-total-h">
          <div className="container">
            <div className="hm-block pr-price">
              <div>
                <h2 id="rc-total-h" className="hm-h2">Running costs this month.</h2>
                <p className="pr-zero"><b>{aud(total)}</b><span>a month</span></p>
                <p className="hm-lede">About {aud(total / 30)} a day to keep every club&apos;s website, live scores and app running.</p>
                <a href={DONATE_URL} className="hm-block-btn" target="_blank" rel="noopener noreferrer">Buy us a coffee</a>
                <p className="hm-small">Optional, any amount. Clubs never have to pay.</p>
              </div>
              <div>
                <div className="rc-meter" role="progressbar" aria-label="Running costs covered this month" aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(Math.min(raised, total))}>
                  <i style={{ width: `${Math.min(100, (raised / total) * 100)}%` }} />
                </div>
                <dl className="pr-sum">
                  <div><dt>Chipped in by supporters</dt><dd>{aud(MONEY_IN.supporters)}</dd></div>
                  <div><dt>From booking fees</dt><dd>{aud(MONEY_IN.bookingFees)}</dd></div>
                  <div><dt>Still to cover</dt><dd>{aud(Math.max(0, total - raised))}</dd></div>
                </dl>
              </div>
            </div>
          </div>
        </section>

        <section className="hm-sec" aria-labelledby="rc-items-h">
          <div className="container">
            <h2 id="rc-items-h" className="hm-h2">Where the money goes.</h2>
            <p className="hm-lede">Monthly cost of each service. Yearly bills are split over 12 months, and US dollar bills are shown in Australian dollars.</p>
            <ul className="rc-list">
              {COST_ITEMS.map(item => {
                const a = audMonthly(item);
                return (
                  <li key={item.name}>
                    <div>
                      <h3>{item.name}</h3>
                      <p>{item.service}. {item.what}</p>
                    </div>
                    <b className={a ? undefined : 'rc-free'}>{a ? aud(a) : 'Free'}</b>
                    <span className="rc-bar"><i style={{ width: `${(a / max) * 100}%` }} /></span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <section className="hm-sec" aria-labelledby="rc-who-h">
          <div className="container">
            <h2 id="rc-who-h" className="hm-h2">Who pays for it.</h2>
            <p className="hm-lede">There are no ads and no subscription. Three things cover the bills.</p>
            <div className="pr-cols">
              <div>
                <h3>The founder</h3>
                <p>Mahesh built itsfootball.club as a volunteer and pays whatever isn&apos;t covered.</p>
              </div>
              <div>
                <h3>Booking fee</h3>
                <p>A booking fee of {bookingFeeText()} on card payments to clubs, paid by the person checking out, goes toward these costs. <Link href="/pricing" className="pr-inline">How card payments work</Link>.</p>
              </div>
              <div>
                <h3>Supporters</h3>
                <p>Coffees from players, parents and committee members. Every dollar goes to the bills on this page.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="hm-sec" aria-labelledby="rc-paid-h">
          <div className="container">
            <h2 id="rc-paid-h" className="hm-h2">What we&apos;ve paid so far.</h2>
            <p className="hm-lede">Every bill since the platform started in September 2026.</p>
            <ul className="rc-paid">
              {PAID_SO_FAR.map(p => (
                <li key={p.month}>
                  <span>{p.month}</span>
                  <span className="rc-bar" title={p.what}><i style={{ width: `${paidMax ? (p.aud / paidMax) * 100 : 0}%` }} /></span>
                  <b>{aud(p.aud)}</b>
                  <small>{p.what}</small>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="hm-sec hm-sec-last" aria-labelledby="rc-not-h">
          <div className="container">
            <h2 id="rc-not-h" className="hm-h2">What we don&apos;t spend money on.</h2>
            <ul className="rc-not">
              <li>No ads</li><li>No paid tracking</li><li>No salaries</li><li>No sales team</li><li>No selling club or player data</li>
            </ul>
            <p className="hm-small" style={{ color: 'var(--text-muted)' }}>
              Last updated from the invoices on {UPDATED}. US dollar bills are converted at about A${AUD_PER_USD.toFixed(2)} per US$1.
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
