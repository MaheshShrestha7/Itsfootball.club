// Club home "Play football in {suburb}" block (mockup mockups/near-me-local): who the club fields, where,
// the next public training or trial, and the cheapest membership, all from the club's own data. Rendered on
// the server (app/[clubSlug]/page.tsx) so crawlers that skip JavaScript read the sentence under the heading.
// Lines with no data are left out; with no teams, ground or price there is nothing to say and it renders nothing.
import Link from 'next/link';
import { groundPath } from '@/lib/grounds';
import { playSentence } from '@/lib/local-clubs';
import type { ClubLocal } from '@/lib/supabase/local-lookup';

const when = (iso: string, timeZone: string) => {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-AU', { weekday: 'long', timeZone });
  const time = d.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit', timeZone }).replace(':00', '').replace(/\s/g, '');
  const date = d.toLocaleDateString('en-AU', { day: 'numeric', month: 'long', timeZone });
  return { big: `${day} ${time}`, date };
};

export default function PlayFootball({ club, local, timeZone }: { club: { name: string; slug: string; stadium_name?: string | null }; local: ClubLocal; timeZone: string }) {
  const g = local.ground;
  const groundName = g?.name || club.stadium_name || null;
  if (!local.chips.length && !groundName && !local.price) return null;
  const heading = local.place ? `Play football in ${g!.suburb}` : `Play football with ${club.name}`;
  const t = local.training && when(local.training.start_time, timeZone);

  return (
    <section className="club-section" aria-labelledby="play" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
      <div className="container play-block">
        <div>
          <h2 id="play">{heading}</h2>
          <p className="play-lead">{playSentence({ name: club.name, place: local.place, chips: local.chips, ground: groundName, price: local.price })}</p>
          <div className="council-actions">
            <Link className="btn btn-primary" href={`/${club.slug}/member`}>Join the club</Link>
            <a className="btn btn-outline" href="#contact">Message the club</a>
          </div>
        </div>
        <div className="play-grid">
          {local.chips.length > 0 && (
            <div className="glass-panel play-wide">
              <h3>Who we field</h3>
              <ul className="area-chips">{local.chips.map(c => <li key={c}>{c}</li>)}</ul>
            </div>
          )}
          {groundName && (
            <div className={`glass-panel${t ? '' : ' play-wide'}`}>
              <h3>Where</h3>
              <p className="play-big">{groundName}</p>
              {g && (
                <p className="play-sub">
                  {[g.address, `${g.suburb} ${g.state}`].filter(Boolean).join(', ')}. <Link href={groundPath(g)}>Ground guide</Link>
                  {local.area && <><br /><Link href={local.area.path}>Other football clubs in {local.area.name}</Link></>}
                </p>
              )}
            </div>
          )}
          {t && (
            <div className="glass-panel">
              <h3>Next {local.training!.category === 'trial' ? 'trial' : 'training'}</h3>
              <p className="play-big">{t.big}</p>
              <p className="play-sub">{t.date}{local.training!.location ? ` at ${local.training!.location}` : ''}</p>
            </div>
          )}
          {local.price && (
            <div className="glass-panel play-wide">
              <h3>Cost</h3>
              <p className="play-big">From {local.price}</p>
              <p className="play-sub">Pay online when you join. See all plans on the <Link href={`/${club.slug}/member`}>Join page</Link>.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
