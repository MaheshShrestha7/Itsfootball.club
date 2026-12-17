import { NextRequest, NextResponse } from 'next/server';
import { rateLimit, durableRateLimit, getClientIp } from '@/lib/rate-limit';
import { TURNSTILE_FAILED, verifyTurnstile } from '@/lib/turnstile-server';
import { getServiceClient } from '@/lib/supabase/service';
import { sendEmail } from '@/lib/email/send';
import { isUuid } from '@/lib/ids';
import { SITE_URL } from '@/lib/slugs';
import { isUnclaimedClub } from '@/lib/public-tournaments';
import { CLAIM_TOPICS, claimMessage, parseClaim } from '@/lib/claim-club';

// "Are you from this club? Claim or request removal" on an unclaimed club profile (components/ClaimClubModal.tsx).
//   POST { clubId, want: 'claim' | 'remove', name, email, phone, role, note?, website (honeypot), captchaToken }
// Saved to Mission Control -> Support (support_requests, answered by email from there) and emailed to
// SUPPORT_EMAIL. Only for clubs switched to unclaimed; nothing about the club changes until we act on it.

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SEND_FAILED = 'Your request could not be sent. Please try again in a moment.';

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  if (!rateLimit(`claim:${ip}`, 5, 10 * 60 * 1000).allowed) {
    return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  // Honeypot: bots that fill every field get a quiet "sent"
  if (typeof body?.website === 'string' && body.website.trim()) return NextResponse.json({ ok: true });
  if (!(await verifyTurnstile(body?.captchaToken, ip))) return NextResponse.json({ error: TURNSTILE_FAILED }, { status: 400 });

  const r = parseClaim(body);
  if ('error' in r) return NextResponse.json({ error: r.error }, { status: 400 });
  if (!isUuid(r.clubId)) return NextResponse.json({ error: 'Missing club.' }, { status: 400 });
  if (!(await durableRateLimit(`claim-ip:${ip}`, 10, 60 * 60 * 1000))) {
    return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
  }

  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: SEND_FAILED }, { status: 503 });
  const { data: club } = await db.from('clubs').select('id, name, slug, config, is_active').eq('id', r.clubId).maybeSingle();
  if (!club || !club.is_active) return NextResponse.json({ error: 'Club not found.' }, { status: 404 });
  if (!isUnclaimedClub(club)) return NextResponse.json({ error: 'This club runs its own page. Use Contact us to message them.' }, { status: 400 });

  const topic = CLAIM_TOPICS[r.want];
  const message = claimMessage(r, `${club.name} (/${club.slug})`);
  const { error } = await db.from('support_requests').insert({
    club_id: club.id, from_email: r.email, from_name: r.name, topic, message,
  });
  if (error) return NextResponse.json({ error: SEND_FAILED }, { status: 500 });

  // Best effort: the request is already in Mission Control
  const to = process.env.SUPPORT_EMAIL;
  if (to) {
    const lines = [`From: ${r.name} <${r.email}>`, '', message, '', `Answer it in Mission Control -> Support: ${SITE_URL}/admin/platform`];
    await sendEmail({
      to,
      subject: `[${topic}] ${club.name}`,
      text: lines.join('\n'),
      html: `<pre style="font-family:inherit;white-space:pre-wrap">${esc(lines.join('\n'))}</pre>`,
      replyTo: r.email,
      log: { kind: 'claim_request', clubId: club.id },
    }).catch(() => null);
  }
  return NextResponse.json({ ok: true });
}
