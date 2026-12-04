'use client';

// "Run it again": a new draft tournament from an old one, with its settings and, if ticked, its guest
// clubs (with their contacts, on new entry links not yet sent), its sponsors and its prizes and fee.
// Never copied: results, squads, payments, Player of the Tournament, the cover photo.
import { useEffect, useState } from 'react';
import { Copy } from 'lucide-react';
import { useClub } from '@/lib/club-context';
import { getSupabaseClient } from '@/lib/supabase/client';
import type { Tournament, TournamentEntry, TournamentParticipant } from '@/lib/supabase/types';
import type { TournamentSponsor } from '@/lib/tournament-sponsors';
import { nextYearName, nextYearStart, runAgainFields } from '@/lib/tournament-draw';
import { SheetDialog } from '@/components/tournament/DrawDialogs';

const CONTACT = ['contact_name', 'contact_email', 'contact_phone', 'assistant_name', 'first_aid_name'] as const;

export default function RunAgainDialog({ tournament, ageGroups, onClose, onDone }: {
  tournament: Tournament;
  /** The tournament's other age groups: not copied, named in the fine print */
  ageGroups: number;
  onClose: () => void;
  onDone: (message: string, created: Tournament) => void;
}) {
  const { tournamentParticipants, createTournament, saveNow } = useClub();
  const teams = tournamentParticipants.filter(p => p.tournament_id === tournament.id);
  const guests = teams.filter(p => p.team_type === 'external');
  const [name, setName] = useState(() => nextYearName(tournament.name));
  const [start, setStart] = useState(() => nextYearStart(tournament.start_date));
  const [bring, setBring] = useState({ guests: guests.length > 0, sponsors: true, prizes: true });
  const [entries, setEntries] = useState<TournamentEntry[]>([]);
  const [sponsors, setSponsors] = useState<TournamentSponsor[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const db = getSupabaseClient();
    if (!db) return;
    // Missing tables (older database) just mean nothing to bring across
    db.from('tournament_entries').select('*').eq('tournament_id', tournament.id).then(({ data }) => setEntries((data || []) as TournamentEntry[]));
    db.from('tournament_sponsors').select('*').eq('tournament_id', tournament.id).order('display_order').then(({ data }) => setSponsors((data || []) as TournamentSponsor[]));
  }, [tournament.id]);

  const hasPrizes = !!(tournament.prizes?.length || tournament.entry_fee_cents || tournament.team_info);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !start) return;
    setBusy(true);
    const copied = teams.filter(p => p.team_type === 'internal' || bring.guests);
    const inputs = copied.map(p => ({
      team_type: p.team_type, internal_team_id: p.internal_team_id, name: p.name, short_name: p.short_name, logo_url: p.logo_url,
      color: p.color, secondary_color: p.secondary_color, manager_name: p.manager_name, coach_name: p.coach_name,
    } as Omit<TournamentParticipant, 'id' | 'tournament_id'>));
    const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
    const created = createTournament(
      { ...runAgainFields(tournament, { name: name.trim(), start, prizes: bring.prizes && hasPrizes }), slug: `${slug}-${Date.now().toString().slice(-4)}` },
      inputs, { noDraw: true });
    const notes: string[] = [];
    const db = getSupabaseClient();
    const contacts = bring.guests ? entries.filter(en => CONTACT.some(k => en[k])) : [];
    const sponsorRows = bring.sponsors ? sponsors : [];
    if (db && (contacts.length || sponsorRows.length)) {
      // The new tournament and its teams save in the background; entries and sponsors point at them
      let saved: { id: string; name: string }[] = [];
      const deadline = Date.now() + 15000;
      while (Date.now() < deadline) {
        await saveNow();
        const { data } = await db.from('tournament_participants').select('id, name').eq('tournament_id', created.id);
        saved = data || [];
        if (saved.length >= inputs.length) break;
        await new Promise(r => setTimeout(r, 400));
      }
      if (contacts.length) {
        const rows = contacts.flatMap(en => {
          const old = guests.find(g => g.id === en.participant_id);
          const team = old && saved.find(s => s.name === old.name);
          return team ? [{
            participant_id: team.id, tournament_id: created.id, club_id: '00000000-0000-0000-0000-000000000000',
            entry_key: `te-${crypto.randomUUID().replace(/-/g, '')}`, ...Object.fromEntries(CONTACT.map(k => [k, en[k]])),
          }] : [];
        });
        const { error } = rows.length ? await db.from('tournament_entries').insert(rows) : { error: null };
        notes.push(error ? ' The club contacts didn\'t copy: add them on the Teams tab.' : ` ${rows.length} club contact${rows.length === 1 ? '' : 's'} copied. Send each club its new entry link from the Teams tab.`);
      }
      if (sponsorRows.length) {
        // club_id is filled in by the database from the tournament; logo_size only where the column exists
        const rows = sponsorRows.map(sp => ({
          name: sp.name, logo_url: sp.logo_url, website_url: sp.website_url, category: sp.category, placement: sp.placement,
          display_order: sp.display_order, is_active: sp.is_active, ...('logo_size' in sp ? { logo_size: sp.logo_size } : {}),
          tournament_id: created.id, club_id: '00000000-0000-0000-0000-000000000000',
        }));
        const { error } = await db.from('tournament_sponsors').insert(rows);
        notes.push(error ? ' The sponsors didn\'t copy: add them on the Sponsors tab.' : ` ${rows.length} sponsor${rows.length === 1 ? '' : 's'} copied.`);
      }
    }
    setBusy(false);
    onDone(`✓ Set up "${created.name}" as a draft.${notes.join('')}`, created);
  };

  const tick = (k: keyof typeof bring) => (e: React.ChangeEvent<HTMLInputElement>) => setBring(b => ({ ...b, [k]: e.target.checked }));
  return (
    <SheetDialog title={`Run ${tournament.name} again`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="ht-dlg-lead">A new draft with the same setup. Nothing changes on this one.</p>
        <div className="ht-dlg-row">
          <div className="form-group">
            <label className="form-label" htmlFor="ra-name">Name</label>
            <input id="ra-name" className="form-input" required maxLength={120} value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="ra-start">Starts</label>
            <input id="ra-start" className="form-input" type="datetime-local" required value={start} onChange={e => setStart(e.target.value)} />
          </div>
        </div>
        <fieldset className="ht-dlg-sec">
          <legend>Bring across</legend>
          <div className="ht-opt">
            <label><input type="checkbox" checked disabled /><span>Format and game lengths<small>Groups, points, tie-breakers, pitches and times</small></span></label>
            {guests.length > 0 && (
              <label><input type="checkbox" checked={bring.guests} onChange={tick('guests')} />
                <span>{guests.length} guest club{guests.length === 1 ? '' : 's'} and their contacts<small>Draft until you send them their new entry links</small></span></label>
            )}
            {sponsors.length > 0 && (
              <label><input type="checkbox" checked={bring.sponsors} onChange={tick('sponsors')} />
                <span>{sponsors.length} tournament sponsor{sponsors.length === 1 ? '' : 's'}<small>Logos, links and where they show</small></span></label>
            )}
            {hasPrizes && (
              <label><input type="checkbox" checked={bring.prizes} onChange={tick('prizes')} />
                <span>Prizes, entry fee and info pack</span></label>
            )}
          </div>
        </fieldset>
        <p className="ht-dlg-fine">
          Not copied: results, squads, payments, Player of the Tournament and the cover photo.
          {ageGroups > 0 ? ` The other ${ageGroups === 1 ? 'age group' : `${ageGroups} age groups`} can be added again from More on the new tournament.` : ''}
        </p>
        <div className="confirm-dialog-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={e => (e.currentTarget.closest('dialog') as HTMLDialogElement | null)?.close()}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim() || !start} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
            <Copy size={15} aria-hidden="true" /><span>{busy ? 'Setting it up…' : 'Set it up'}</span>
          </button>
        </div>
      </form>
    </SheetDialog>
  );
}
