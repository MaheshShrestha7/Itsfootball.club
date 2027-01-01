import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin } from '@/lib/supabase/server-auth';
import { getServiceClient } from '@/lib/supabase/service';
import { summarise, type AuthUserLite } from '@/lib/email-verification';

// Mission Control -> People -> Email verification (components/admin/platform/EmailVerificationCard.tsx)
//   GET -> EmailVerification: confirmed vs waiting accounts, and Supabase's "Confirm email" switch
// auth.users is read with the service role here, on the server, and only for platform admins.

const PER_PAGE = 1000;

/** GoTrue's public settings: mailer_autoconfirm true means "Confirm email" is off. null when it can't be read. */
async function confirmEmailSetting(): Promise<boolean | null> {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: key }, cache: 'no-store' });
    if (!res.ok) return null;
    const s = await res.json();
    return typeof s?.mailer_autoconfirm === 'boolean' ? !s.mailer_autoconfirm : null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const auth = await requirePlatformAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const db = getServiceClient();
  if (!db) return NextResponse.json({ error: 'Account tools are not configured on the server.' }, { status: 503 });

  const users: AuthUserLite[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    for (const u of data.users) {
      users.push({
        id: u.id, email: u.email, created_at: u.created_at, email_confirmed_at: u.email_confirmed_at,
        last_sign_in_at: u.last_sign_in_at, provider: (u.app_metadata?.provider as string) || null,
      });
    }
    if (data.users.length < PER_PAGE) break;
  }
  return NextResponse.json(summarise(users, await confirmEmailSetting()), { headers: { 'Cache-Control': 'no-store' } });
}
