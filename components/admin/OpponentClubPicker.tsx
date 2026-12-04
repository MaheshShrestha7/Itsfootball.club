'use client';

import { useEffect, useState } from 'react';
import { Link2, Search, X } from 'lucide-react';
import { DEFAULT_CREST, crestOnError } from '@/lib/crest';
import { findClubs, type FoundClub } from '@/lib/tournament-links';

/**
 * Fixture form: the opponent linked to their club on itsfootball.club (migration 20261204).
 * A new fixture gets "Find a club on itsfootball.club / Type it in"; an edit with a typed-in opponent
 * gets "Is X on itsfootball.club?". Once linked it shows the club, which of their teams, and `status`.
 */
export default function OpponentClubPicker({ hostClubId, editing, typedName, linked, teamId, status, onPick, onTeam, onUnlink }: {
  hostClubId: string;
  editing: boolean;
  typedName: string;
  linked: FoundClub | null;
  teamId: string | null;
  /** Where the game stands on their site, shown under their name */
  status: string;
  onPick: (club: FoundClub) => void;
  onTeam: (teamId: string) => void;
  onUnlink: () => void;
}) {
  const [finding, setFinding] = useState(false);
  const [q, setQ] = useState('');
  const [list, setList] = useState<FoundClub[] | null>(null);

  useEffect(() => {
    if (!finding || q.trim().length < 2) { setList(null); return; }
    let stale = false;
    const id = setTimeout(() => { findClubs(q, hostClubId).then(r => { if (!stale) setList(r); }); }, 250);
    return () => { stale = true; clearTimeout(id); };
  }, [q, hostClubId, finding]);

  const pick = (c: FoundClub) => { setFinding(false); setQ(''); onPick(c); };

  if (linked) {
    const team = linked.teams.find(t => t.id === teamId);
    return (
      <div className="oc">
        <div className="oc-card is-on">
          <img className="oc-crest" src={team?.logo_url || linked.logo_url || DEFAULT_CREST} alt="" width={40} height={40} onError={crestOnError} />
          <div className="oc-text">
            <b>{editing ? `Linked to ${linked.name}` : linked.name}</b>
            <small>{status || 'Linked to their club page. Name and crest copied from their profile.'}</small>
          </div>
          <button type="button" className="oc-link" onClick={onUnlink}>
            {editing ? <><X size={14} aria-hidden="true" /> Unlink</> : 'Pick another club'}
          </button>
        </div>
        {linked.teams.length > 1 && (
          <div className="form-group oc-team">
            <label className="form-label" htmlFor="oc-team">Which of their teams</label>
            <select id="oc-team" className="form-input" value={teamId || ''} onChange={e => onTeam(e.target.value)}>
              {!teamId && <option value="">Not sure yet</option>}
              {linked.teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="oc">
      {!editing ? (
        <div className="oc-seg" role="group" aria-label="How to add the opponent">
          <button type="button" aria-pressed={finding} onClick={() => setFinding(true)}>Find a club on itsfootball.club</button>
          <button type="button" aria-pressed={!finding} onClick={() => setFinding(false)}>Type it in</button>
        </div>
      ) : !finding && (
        <div className="oc-card">
          <Link2 size={18} aria-hidden="true" className="oc-ico" />
          <div className="oc-text">
            <b>Is {typedName.trim() || 'this club'} on itsfootball.club?</b>
            <small>Link it to their club page. The name you typed stays on this fixture.</small>
          </div>
          <button type="button" className="btn btn-sm btn-secondary" onClick={() => { setFinding(true); setQ(typedName.trim()); }}>Find their club</button>
        </div>
      )}
      {finding && (
        <>
          <div className="form-group oc-search">
            <label className="form-label" htmlFor="oc-find">Club name</label>
            <Search size={16} aria-hidden="true" />
            <input id="oc-find" className="form-input" value={q} onChange={e => setQ(e.target.value)} placeholder="Start typing, e.g. ANCC" autoComplete="off" autoFocus />
          </div>
          {list && (
            <ul className="oc-found" aria-live="polite">
              {list.map(c => (
                <li key={c.id} className="oc-card">
                  <img className="oc-crest" src={c.logo_url || DEFAULT_CREST} alt="" width={38} height={38} onError={crestOnError} />
                  <div className="oc-text">
                    <b>{c.name}</b>
                    <small>{c.teams.length > 1 ? `${c.teams.length} teams` : `itsfootball.club/${c.slug}`}</small>
                  </div>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => pick(c)}><Link2 size={14} aria-hidden="true" /> Link</button>
                </li>
              ))}
              {!list.length && <li className="oc-none">No club by that name on itsfootball.club.</li>}
            </ul>
          )}
          {editing
            ? <button type="button" className="oc-link" onClick={() => setFinding(false)}>Back without a link</button>
            : <p className="oc-none">Not here? Use <b>Type it in</b>, the same as before.</p>}
        </>
      )}
    </div>
  );
}
