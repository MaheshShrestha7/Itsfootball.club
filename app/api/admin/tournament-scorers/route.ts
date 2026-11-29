import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireClubPerm } from '@/lib/supabase/server-auth';
import { getServiceClient } from '@/lib/supabase/service';
import { isUuid } from '@/lib/ids';

const PRIVATE = { 'Cache-Control': 'no-store' };

const newScorerKey = () => `sc-${crypto.randomBytes(12).toString('base64url')}`;

export async function GET(req: NextRequest) {
  const clubId = req.nextUrl.searchParams.get('clubId') || '';
  const tournamentId = req.nextUrl.searchParams.get('tournamentId') || '';
  if (!isUuid(clubId) || !isUuid(tournamentId)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: PRIVATE });
  }
  const auth = await requireClubPerm(req, clubId, ['tournaments'], 'edit');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: PRIVATE });

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'Service unavailable.' }, { status: 503, headers: PRIVATE });

  const { data, error } = await db
    .from('tournament_scorer_links')
    .select('id, tournament_id, club_id, pitch_label, label, scorer_key, expires_at, revoked_at, created_at')
    .eq('club_id', clubId)
    .eq('tournament_id', tournamentId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    // Migration not applied yet
    return NextResponse.json({ ready: false, links: [] }, { status: 200, headers: PRIVATE });
  }
  return NextResponse.json({ ready: true, links: data || [] }, { headers: PRIVATE });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!isUuid(body?.clubId) || !isUuid(body?.tournamentId)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: PRIVATE });
  }
  const auth = await requireClubPerm(req, body.clubId, ['tournaments'], 'edit');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: PRIVATE });

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'Service unavailable.' }, { status: 503, headers: PRIVATE });

  const pitchLabel = typeof body.pitchLabel === 'string' && body.pitchLabel.trim() ? body.pitchLabel.trim().slice(0, 60) : null;
  const label = typeof body.label === 'string' && body.label.trim()
    ? body.label.trim().slice(0, 80)
    : pitchLabel ? `${pitchLabel} Scorer` : 'All Pitches Scorer';
  const hours = Math.min(72, Math.max(1, Number(body.expiresHours) || 12));
  const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();

  const { data, error } = await db
    .from('tournament_scorer_links')
    .insert({
      tournament_id: body.tournamentId,
      club_id: body.clubId,
      pitch_label: pitchLabel,
      label,
      scorer_key: newScorerKey(),
      expires_at: expiresAt,
    })
    .select('id, tournament_id, club_id, pitch_label, label, scorer_key, expires_at, revoked_at, created_at')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Could not create scorer link.' }, { status: 500, headers: PRIVATE });
  }
  return NextResponse.json({ link: data }, { headers: PRIVATE });
}

export async function DELETE(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!isUuid(body?.clubId) || !isUuid(body?.id)) {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400, headers: PRIVATE });
  }
  const auth = await requireClubPerm(req, body.clubId, ['tournaments'], 'edit');
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status, headers: PRIVATE });

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'Service unavailable.' }, { status: 503, headers: PRIVATE });

  const { error } = await db
    .from('tournament_scorer_links')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', body.id)
    .eq('club_id', body.clubId);

  if (error) return NextResponse.json({ error: 'Could not revoke scorer link.' }, { status: 500, headers: PRIVATE });
  return NextResponse.json({ ok: true }, { headers: PRIVATE });
}
