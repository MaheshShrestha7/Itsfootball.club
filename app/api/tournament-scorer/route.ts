import { NextRequest, NextResponse } from 'next/server';
import { getServiceClient } from '@/lib/supabase/service';
import { durableRateLimit, getClientIp } from '@/lib/rate-limit';
import { isUuid } from '@/lib/ids';

const PRIVATE = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const BAD_LINK = 'This scorer link has expired or been revoked. Ask the tournament organiser for a new link.';

interface ScorerLinkRow {
  id: string;
  tournament_id: string;
  club_id: string;
  pitch_label: string | null;
  label: string;
  scorer_key: string;
  expires_at: string;
  revoked_at: string | null;
}

async function resolveLink(db: NonNullable<ReturnType<typeof getServiceClient>>, rawKey: string | null): Promise<ScorerLinkRow | null> {
  const key = (rawKey || '').trim();
  if (!key || key.length < 8 || key.length > 80) return null;
  const { data } = await db
    .from('tournament_scorer_links')
    .select('id, tournament_id, club_id, pitch_label, label, scorer_key, expires_at, revoked_at')
    .eq('scorer_key', key)
    .maybeSingle();
  if (!data) return null;
  const row = data as ScorerLinkRow;
  if (row.revoked_at) return null;
  if (Date.parse(row.expires_at) < Date.now()) return null;
  return row;
}

export async function GET(req: NextRequest) {
  if (!(await durableRateLimit(`scorer-view:${getClientIp(req.headers)}`, 120, 10 * 60 * 1000))) {
    return NextResponse.json({ error: 'Too many requests.' }, { status: 429, headers: PRIVATE });
  }
  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'Unavailable right now.' }, { status: 503, headers: PRIVATE });

  const link = await resolveLink(db, req.nextUrl.searchParams.get('k'));
  if (!link) return NextResponse.json({ error: BAD_LINK }, { status: 404, headers: PRIVATE });

  const [{ data: tournament }, { data: club }, { data: allMatches }] = await Promise.all([
    db.from('tournaments').select('id, name, venue, status').eq('id', link.tournament_id).maybeSingle(),
    db.from('clubs').select('id, name, slug, primary_color').eq('id', link.club_id).maybeSingle(),
    db.from('matches')
      .select('id, tournament_id, home_team_name, away_team_name, home_team_logo, away_team_logo, home_score, away_score, home_penalty_score, away_penalty_score, status, period, current_minute, match_date, match_time, pitch_label, tournament_stage, tournament_group, tournament_match_number')
      .eq('tournament_id', link.tournament_id)
      .order('match_date', { ascending: true })
      .order('match_time', { ascending: true }),
  ]);

  if (!tournament || !club) return NextResponse.json({ error: BAD_LINK }, { status: 404, headers: PRIVATE });

  const scopedMatches = (allMatches || []).filter(m =>
    !link.pitch_label || (m.pitch_label || '').toLowerCase() === link.pitch_label.toLowerCase()
  );

  return NextResponse.json({
    link: { label: link.label, pitch_label: link.pitch_label, expires_at: link.expires_at },
    tournament,
    club,
    matches: scopedMatches,
  }, { headers: PRIVATE });
}

type ScorerAction = 'kickoff' | 'goal' | 'undo_goal' | 'halftime' | 'resume' | 'fulltime';

export async function POST(req: NextRequest) {
  if (!(await durableRateLimit(`scorer-act:${getClientIp(req.headers)}`, 180, 10 * 60 * 1000))) {
    return NextResponse.json({ error: 'Too many updates. Please wait a moment.' }, { status: 429, headers: PRIVATE });
  }
  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'Unavailable right now.' }, { status: 503, headers: PRIVATE });

  const body = await req.json().catch(() => null);
  const link = await resolveLink(db, typeof body?.k === 'string' ? body.k : null);
  if (!link) return NextResponse.json({ error: BAD_LINK }, { status: 404, headers: PRIVATE });

  const matchId = typeof body?.matchId === 'string' ? body.matchId : '';
  const action = body?.action as ScorerAction;
  const side = body?.side === 'home' || body?.side === 'away' ? body.side : null;
  if (!isUuid(matchId) || !['kickoff', 'goal', 'undo_goal', 'halftime', 'resume', 'fulltime'].includes(action)) {
    return NextResponse.json({ error: 'Invalid match update.' }, { status: 400, headers: PRIVATE });
  }

  const { data: match } = await db
    .from('matches')
    .select('id, tournament_id, club_id, pitch_label, home_team_name, away_team_name, home_score, away_score, home_penalty_score, away_penalty_score, status, period, current_minute')
    .eq('id', matchId)
    .eq('tournament_id', link.tournament_id)
    .maybeSingle();

  if (!match) return NextResponse.json({ error: 'Match not found in this tournament.' }, { status: 404, headers: PRIVATE });
  if (link.pitch_label && (match.pitch_label || '').toLowerCase() !== link.pitch_label.toLowerCase()) {
    return NextResponse.json({ error: `This link only scores ${link.pitch_label}.` }, { status: 403, headers: PRIVATE });
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: nowIso };
  let home = match.home_score ?? 0;
  let away = match.away_score ?? 0;

  if (action === 'kickoff') {
    patch.status = 'live';
    patch.period = 'first_half';
    patch.period_started_at = nowIso;
    patch.current_minute = 1;
  } else if (action === 'halftime') {
    patch.status = 'halftime';
    patch.period = 'halftime';
  } else if (action === 'resume') {
    patch.status = 'live';
    patch.period = 'second_half';
    patch.period_started_at = nowIso;
  } else if (action === 'fulltime') {
    patch.status = 'completed';
    patch.period = 'full_time';
    if (home !== away) {
      patch.winner_side = home > away ? 'home' : 'away';
    } else if (
      match.home_penalty_score != null &&
      match.away_penalty_score != null &&
      match.home_penalty_score !== match.away_penalty_score
    ) {
      patch.winner_side = match.home_penalty_score > match.away_penalty_score ? 'home' : 'away';
    }
  } else if (action === 'goal' && side) {
    if (side === 'home') home = Math.min(99, home + 1);
    else away = Math.min(99, away + 1);
    patch.home_score = home;
    patch.away_score = away;
    if (match.status === 'upcoming') {
      patch.status = 'live';
      patch.period = 'first_half';
      patch.period_started_at = nowIso;
    }
  } else if (action === 'undo_goal' && side) {
    if (side === 'home') home = Math.max(0, home - 1);
    else away = Math.max(0, away - 1);
    patch.home_score = home;
    patch.away_score = away;
  } else {
    return NextResponse.json({ error: 'Missing team side.' }, { status: 400, headers: PRIVATE });
  }

  const { data: updated, error } = await db
    .from('matches')
    .update(patch)
    .eq('id', matchId)
    .select('id, tournament_id, home_team_name, away_team_name, home_team_logo, away_team_logo, home_score, away_score, home_penalty_score, away_penalty_score, status, period, current_minute, match_date, match_time, pitch_label, tournament_stage, tournament_group, tournament_match_number')
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: 'Could not save score update.' }, { status: 500, headers: PRIVATE });
  }

  // Log a goal event when a scorer taps +1 Goal so live match timelines & Stadium Board stay in sync
  if (action === 'goal' && side) {
    const scorerName = typeof body?.scorerName === 'string' ? body.scorerName.trim().slice(0, 60) : '';
    await db.from('match_events').insert({
      match_id: matchId,
      club_id: match.club_id,
      event_type: 'goal',
      team_side: side,
      minute: match.current_minute || 1,
      player_name: scorerName || null,
      notes: `Logged by ${link.label}`,
    });
  }

  return NextResponse.json({ match: updated }, { headers: PRIVATE });
}
