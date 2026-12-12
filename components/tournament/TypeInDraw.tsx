'use client';

// Type in the draw: the organiser's own games and times, pasted or typed one per line. Beside the
// text, "What we read" shows every game as it will be made, and any line that needs fixing.
import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, ListChecks } from 'lucide-react';
import type { Tournament, TournamentParticipant } from '@/lib/supabase/types';
import { DEFAULT_CREST } from '@/lib/crest';
import { tournamentMatchLabel } from '@/lib/tournament-engine';
import { readDraw, slotName, type ReadDraw, type ReadLine } from '@/lib/tournament-paste';
import { SheetDialog } from '@/components/tournament/DrawDialogs';

const clock = (t: string) => {
  if (!t) return 'No time';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'pm' : 'am'}`;
};
const dayLabel = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' });
};
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function TypeInDrawDialog({ tournament, participants, games, played, onClose, onMake }: {
  tournament: Tournament;
  participants: TournamentParticipant[];
  /** Games there now (they're replaced) and how many have started or finished */
  games: number;
  played: number;
  onClose: () => void;
  onMake: (built: NonNullable<ReadDraw['built']>) => void;
}) {
  const [text, setText] = useState('');
  const read = useMemo(() => readDraw(text, tournament, participants), [text, tournament, participants]);
  const logo = (name?: string) => participants.find(p => p.name === name)?.logo_url || DEFAULT_CREST;
  const toFix = read.lines.filter(l => l.problem).length;
  const gameLines = read.lines.filter(l => !l.ko);
  const koLines = read.lines.filter(l => l.ko);
  // The knockout games the lines' times go to, in order, once everything reads
  const koGames = (read.built?.matches || [])
    .filter(m => m.tournament_stage !== 'group' && !(tournament.format === 'knockout' && m.tournament_round === 1))
    .sort((a, b) => (a.tournament_match_number ?? 0) - (b.tournament_match_number ?? 0));
  const pm = read.lines.find(l => l.pmGuess);
  const made = read.built?.matches.length ?? 0;

  // The one-tap fix: the name we think they meant goes into their text, on that line
  const applyFix = (l: ReadLine) => {
    if (!l.fix) return;
    setText(prev => prev.split(/\r?\n/).map((row, i) => (i === l.line - 1 ? row.replace(l.fix!.raw, l.fix!.name) : row)).join('\n'));
  };

  // A day heading above the first game of each day, in the order the lines are listed
  const listed = [...gameLines, ...koLines];
  const dayRow = (l: ReadLine) => {
    const i = listed.indexOf(l);
    return i === 0 || listed[i - 1].date !== l.date ? <div className="ht-td-day">{dayLabel(l.date)}</div> : null;
  };
  const team = (name: string | undefined, raw: string | undefined, bad: boolean, side: 'h' | 'a') => (
    <span className={`ht-td-tm ht-td-${side}`} data-bad={bad || undefined}>
      <img src={name ? logo(name) : DEFAULT_CREST} alt="" width={20} height={20} style={name ? undefined : { opacity: 0.3 }} />
      <span>{name || raw}</span>
    </span>
  );

  return (
    <SheetDialog title="Type in the draw" onClose={onClose} wide>
      <p className="ht-dlg-lead">{tournament.name}. {plural(participants.length, 'team')} on the Teams tab.</p>
      <div className="ht-td">
        <section className="ht-td-card" aria-labelledby="ht-td-in">
          <h3 id="ht-td-in"><ClipboardPaste size={16} aria-hidden="true" />The organiser&apos;s draw</h3>
          <p>One game per line: time, pitch, then the two teams with &quot;v&quot;. Full names, part of a name or the short names on the Teams tab all work. A line with just a day starts that day&apos;s games.</p>
          <label className="sr-only" htmlFor="ht-td-text">The organiser&apos;s draw</label>
          <textarea id="ht-td-text" className="ht-td-text" value={text} onChange={e => setText(e.target.value)} spellCheck={false} autoFocus
            placeholder={'Saturday 13 Dec\n8:00  Pitch 1  SFC v FCD\n8:00  Pitch 2  Tamang RC v Macchapuchare\n...\n12:00 Pitch 1  Semi 1: Winner A v Runner-up B\n2:00  Pitch 1  Final'} />
          <p className="ht-td-eg">Also fine: <code>Sat 9am Field 2 Tamang v Myagdi</code>, columns copied from a spreadsheet, or <code>Group A</code> at the end of a line. Knockout lines (semi-finals, final) set the times of the knockout games in order.</p>
        </section>

        <section className="ht-td-card" aria-labelledby="ht-td-out" aria-live="polite">
          <h3 id="ht-td-out"><ListChecks size={16} aria-hidden="true" />What we read</h3>
          {read.lines.length === 0 ? (
            <p>Nothing yet. Paste or type the games on the left and each one shows here as it&apos;s read.</p>
          ) : (
            <>
              <div className="ht-td-sum">
                <span className="ht-state" data-tone={toFix ? undefined : 'ok'}>{plural(gameLines.length, 'game')}</span>
                {read.groups.map(g => <span key={g.letter} className="ht-state">Group {g.letter}, {plural(g.teams.length, 'team')}</span>)}
                {koLines.length > 0 && <span className="ht-state">{plural(koLines.length, 'knockout game')}</span>}
                {toFix > 0 && <span className="ht-state" data-tone="warn">{toFix} to fix</span>}
              </div>
              <ul className="ht-td-rows">
                {gameLines.map(l => (
                  <li key={l.line} className="ht-td-li">
                    {dayRow(l)}
                    <div className="ht-td-row" data-bad={l.problem ? 'true' : undefined}>
                      <span className="ht-td-t">{clock(l.time)}</span>
                      <span className="ht-td-p">{l.pitch || ''}</span>
                      {team(l.home, l.homeRaw, !l.home, 'h')}
                      <span className="ht-td-v">v</span>
                      {team(l.away, l.awayRaw, !l.away, 'a')}
                      <span className="ht-td-g">
                        {l.problem ? <span className="ht-state" data-tone="warn">Line {l.line}</span>
                          : l.group ? <span className="ht-state">Group {l.group}</span> : null}
                      </span>
                      {l.problem && (
                        <div className="ht-td-fix">
                          <span>{l.problem}</span>
                          {l.fix && <button type="button" className="btn btn-sm btn-primary" onClick={() => applyFix(l)}><CheckCircle2 size={14} aria-hidden="true" />Use {l.fix.name}</button>}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
                {koLines.map((l, i) => {
                  const m = koGames[i];
                  return (
                    <li key={l.line} className="ht-td-li">
                      {dayRow(l)}
                      <div className="ht-td-row" data-bad={l.problem ? 'true' : undefined}>
                        <span className="ht-td-t">{clock(l.time)}</span>
                        <span className="ht-td-p">{l.pitch || ''}</span>
                        <span className="ht-td-tm ht-td-h ht-td-slot"><span>{m ? slotName(m.home_team_source || m.home_team_name) : l.ko}</span></span>
                        <span className="ht-td-v">{m ? 'v' : ''}</span>
                        <span className="ht-td-tm ht-td-a ht-td-slot"><span>{m ? slotName(m.away_team_source || m.away_team_name) : ''}</span></span>
                        <span className="ht-td-g"><span className="ht-state">{(m && tournamentMatchLabel(m)) || 'Knockout'}</span></span>
                        {l.problem && <div className="ht-td-fix"><span>{l.problem}</span></div>}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <ul className="ht-chk ht-td-chk">
                {read.problems.map(p => (
                  <li key={p} data-tone="warn"><AlertTriangle size={16} aria-hidden="true" /><span>{p}</span></li>
                ))}
                {read.built && (
                  <li data-tone="ok"><CheckCircle2 size={16} aria-hidden="true" /><span>Every team is found, nobody is in two games at once and no pitch is booked twice.</span></li>
                )}
                {pm && <li data-tone="ok"><CheckCircle2 size={16} aria-hidden="true" /><span>Times with no am or pm that come after a later time, or are 1 to 6, are read as afternoon, like <b>{clock(pm.time)}</b> on line {pm.line}.</span></li>}
                {read.built && koLines.length > 0 && tournament.format === 'group_knockout' && (
                  <li data-tone="ok"><CheckCircle2 size={16} aria-hidden="true" /><span>Knockout games are filled from the group tables, group winners against runners-up, as shown above.</span></li>
                )}
                {read.koLeft > 0 && (
                  <li data-tone="warn"><AlertTriangle size={16} aria-hidden="true" /><span>{plural(read.koLeft, 'knockout game')} {read.koLeft === 1 ? 'has' : 'have'} no line, so {read.koLeft === 1 ? 'it keeps' : 'they keep'} the time the app works out. You can change it on the Games tab.</span></li>
                )}
              </ul>
            </>
          )}
        </section>
      </div>
      <div className="ht-td-foot">
        <p>
          {games > 0 ? `This replaces the ${plural(games, 'game')} there now${played > 0 ? `, and deletes the ${plural(played, 'result')} already in. That can't be undone` : ''}. ` : ''}
          You can still change any game afterwards on the Games tab.
        </p>
        <div className="confirm-dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={e => (e.currentTarget.closest('dialog') as HTMLDialogElement | null)?.close()}>Cancel</button>
          <button type="button" className={`btn ${played > 0 ? 'btn-danger' : 'btn-primary'}`} disabled={!read.built}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
            onClick={e => { if (!read.built) return; onMake(read.built); (e.currentTarget.closest('dialog') as HTMLDialogElement | null)?.close(); }}>
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>{!read.lines.length ? 'Make the games'
              : !read.built ? `Fix ${plural(toFix + read.problems.length, 'thing')} first`
              : played > 0 ? `Delete results and make ${plural(made, 'game')}` : `Make ${plural(made, 'game')}`}</span>
          </button>
        </div>
      </div>
    </SheetDialog>
  );
}
