// Mission Control -> People -> Email verification: confirmed vs waiting sign-ups (app/api/platform/email-verification).

export type AuthUserLite = {
  id: string;
  email?: string | null;
  created_at: string;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  provider?: string | null;
};

export type WaitingAccount = { id: string; email: string; created_at: string; signed_in: boolean };

export type EmailVerification = {
  /** Supabase's "Confirm email" switch: true = on, false = off, null = couldn't read it */
  setting: boolean | null;
  total: number;
  confirmed: number;
  waiting: WaitingAccount[];
  /** Email sign-ups in the last 30 days, and how many were confirmed the moment they were made (a sign the switch was off) */
  recent: { signups: number; confirmed: number; instant: number };
};

const DAY = 86_400_000;
const INSTANT_MS = 5_000;

export function summarise(users: AuthUserLite[], setting: boolean | null, now = Date.now()): EmailVerification {
  const waiting = users
    .filter(u => !u.email_confirmed_at)
    .map(u => ({ id: u.id, email: u.email || '(no email)', created_at: u.created_at, signed_in: !!u.last_sign_in_at }))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const recent = users.filter(u => (u.provider || 'email') === 'email' && now - Date.parse(u.created_at) <= 30 * DAY);
  const recentConfirmed = recent.filter(u => u.email_confirmed_at);
  return {
    setting,
    total: users.length,
    confirmed: users.length - waiting.length,
    waiting,
    recent: {
      signups: recent.length,
      confirmed: recentConfirmed.length,
      instant: recentConfirmed.filter(u => Date.parse(u.email_confirmed_at!) - Date.parse(u.created_at) < INSTANT_MS).length,
    },
  };
}

/** What the card says about the switch: read from Supabase when we could, otherwise worked out from recent sign-ups */
export function settingLabel(v: EmailVerification): { on: boolean | null; text: string } {
  if (v.setting !== null) return { on: v.setting, text: v.setting ? 'On in Supabase' : 'Off in Supabase' };
  if (!v.recent.signups) return { on: null, text: 'Not known yet' };
  return v.recent.instant === 0
    ? { on: true, text: 'Looks on, from recent sign-ups' }
    : { on: false, text: `Looks off: ${v.recent.instant} recent sign-up${v.recent.instant === 1 ? ' was' : 's were'} confirmed at once` };
}
