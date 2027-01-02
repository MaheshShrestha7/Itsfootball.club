// The Match feed tab on the public match page: the match told in plain sentences, newest first,
// written in the browser from the events the page has already loaded (no extra query) and the
// match clock, so kick-off, half-time, the second half and full time show without anyone logging them.
// Club and cup games share this, since both are `matches` rows with `match_events`.
import { compareEventMinute, eventMinuteLabel } from './match-length';
import { subPlayers } from './match-subs';
import { goalScoringSide } from './teams';
import type { MatchEvent } from './supabase/types';

type Side = 'home' | 'away';

export type FeedKind = 'kickoff' | 'goal' | 'yellow' | 'red' | 'sub' | 'note' | 'halftime' | 'second_half' | 'fulltime' | 'squad';

export interface FeedLine {
  id: string;
  kind: FeedKind;
  /** "67", "45+2", "HT", "FT", "KO", or '' for the squad line */
  minute: string;
  /** A bold opener ("Goal!") */
  lead?: string;
  text: string;
  /** The score after a goal, home first ("2–1"); never when scores are hidden */
  score?: string;
  /** Small line under the text */
  note?: string;
  /** The squad line's names, listed by the page */
  names?: string[];
}

export interface FeedInput {
  status: string;
  period?: string | null;
  homeName: string;
  awayName: string;
  venue?: string | null;
  half: number;
  /** A team with "hide scores" on: no score anywhere (its goal events are left out already) */
  scoreHidden: boolean;
  shootout?: { home: number; away: number } | null;
  /** The match's own score at full time */
  finalScore?: { home: number; away: number } | null;
  /** Who logs the events, for notes ("Note from ANCC") */
  loggedBy: string;
  /** Each club side's squad, as the Lineups tab lists it */
  squads: { teamName: string; names: string[] }[];
}

const dash = (a: number, b: number) => `${a}–${b}`;

/** "ANCC lead 2–1." / "It's level at 1–1." */
function standing(home: number, away: number, homeName: string, awayName: string): string {
  if (home === away) return `It's level at ${dash(home, away)}.`;
  return home > away ? `${homeName} lead ${dash(home, away)}.` : `${awayName} lead ${dash(away, home)}.`;
}

export function matchFeed(events: MatchEvent[], m: FeedInput): FeedLine[] {
  const team = (s: Side) => (s === 'home' ? m.homeName : m.awayName);
  const started = m.status === 'live' || m.status === 'halftime' || m.status === 'completed';
  const pastHalf = m.status === 'halftime' || m.status === 'completed'
    || (m.status === 'live' && !!m.period && m.period !== 'first_half' && m.period !== 'pre_match');
  const secondHalfOn = m.status === 'completed' || (m.status === 'live' && pastHalf);
  const lines: FeedLine[] = [];
  const score = { home: 0, away: 0 };

  const halfLines = () => {
    lines.push({
      id: 'ht', kind: 'halftime', minute: 'HT',
      text: m.scoreHidden ? 'Half-time.'
        : score.home === score.away ? `Half-time, and it's ${dash(score.home, score.away)}.`
        : `Half-time. ${score.home > score.away ? `${m.homeName} lead ${m.awayName}` : `${m.awayName} lead ${m.homeName}`} ${dash(Math.max(score.home, score.away), Math.min(score.home, score.away))}.`,
    });
    if (secondHalfOn) lines.push({ id: '2h', kind: 'second_half', minute: String(m.half + 1), text: 'The second half is under way.' });
  };

  if (started) lines.push({ id: 'ko', kind: 'kickoff', minute: 'KO', lead: 'Kick-off!', text: `${m.homeName} v ${m.awayName} is under way${m.venue ? ` at ${m.venue}` : ''}.` });

  let halfShown = !pastHalf;
  for (const e of [...events].sort(compareEventMinute)) {
    if (!halfShown && e.minute > m.half) { halfLines(); halfShown = true; }
    const who = (e.player_name || '').trim();
    const side = team(e.team_side);
    const base = { id: e.id, minute: eventMinuteLabel(e) };
    const scoring = goalScoringSide(e);
    if (scoring) {
      score[scoring] += 1;
      const after = m.scoreHidden ? '' : ` ${standing(score.home, score.away, m.homeName, m.awayName)}`;
      const assist = e.assist_player_name?.trim();
      const text = e.event_type === 'own_goal'
        ? `${who ? `${who} of ${side}` : side} put it in the wrong net.`
        : e.event_type === 'penalty'
          ? `${who ? `${who} scores a penalty for ${side}` : `${side} score a penalty`}.`
          : `${who ? `${who} scores for ${side}` : `${side} score`}${assist ? `, set up by ${assist}` : ''}.`;
      lines.push({ ...base, kind: 'goal', lead: e.event_type === 'own_goal' ? 'Own goal!' : e.event_type === 'penalty' ? 'Penalty!' : 'Goal!', text: text + after, score: m.scoreHidden ? undefined : dash(score.home, score.away) });
    } else if (e.event_type === 'yellow_card') {
      lines.push({ ...base, kind: 'yellow', text: `Yellow card for ${who || 'a player'} of ${side}.` });
    } else if (e.event_type === 'red_card') {
      lines.push({ ...base, kind: 'red', lead: 'Red card.', text: `${who || 'A player'} of ${side} is sent off.` });
    } else if (e.event_type === 'sub') {
      const sub = subPlayers(e);
      lines.push({ ...base, kind: 'sub', text: sub ? `Change for ${side}: ${sub.on} comes on for ${sub.off}.` : `Change for ${side}${who ? `: ${who} comes on` : ''}.` });
    } else {
      // Commentary, whistles and VAR: the club's own words, as typed
      const said = (e.detail_text || '').trim() || (e.event_type === 'var' ? 'VAR check.' : '');
      if (said) lines.push({ ...base, kind: 'note', text: said, note: `${e.event_type === 'var' ? 'VAR' : 'Note'} from ${m.loggedBy}` });
    }
  }
  if (!halfShown) halfLines();

  if (m.status === 'completed') {
    // The final score is the match's own, as a score can be entered without every goal logged
    const home = m.finalScore?.home ?? score.home, away = m.finalScore?.away ?? score.away;
    let text = '';
    if (!m.scoreHidden) {
      text = `${m.homeName} ${dash(home, away)} ${m.awayName}.`;
      if (home !== away) text += ` ${home > away ? m.homeName : m.awayName} win.`;
      else if (m.shootout && m.shootout.home !== m.shootout.away) {
        text += ` ${m.shootout.home > m.shootout.away ? m.homeName : m.awayName} win ${dash(Math.max(m.shootout.home, m.shootout.away), Math.min(m.shootout.home, m.shootout.away))} on penalties.`;
      } else text += ' It ends level.';
    }
    lines.push({ id: 'ft', kind: 'fulltime', minute: 'FT', lead: 'Full time.', text });
  }

  // Newest first, with the day's squads last, as in a live text feed
  const feed = lines.reverse();
  for (const s of m.squads) {
    if (s.names.length) feed.push({ id: `squad-${s.teamName}`, kind: 'squad', minute: '', lead: `${s.teamName} squad today (${s.names.length}):`, text: '', names: s.names });
  }
  return feed;
}
