// "Are you from this club? Claim or request removal" on an unclaimed club profile (components/ClaimClubModal.tsx,
// app/api/claim-club). Requests land in Mission Control -> Support under these topics.

export const CLAIM_ROLES = ['President', 'Secretary', 'Treasurer', 'Committee member', 'Coach', 'Other'] as const;
export type ClaimWant = 'claim' | 'remove';
export const CLAIM_TOPICS: Record<ClaimWant, string> = { claim: 'Claim this club', remove: 'Remove this page' };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[<>]/g, '').trim().slice(0, max) : '');

export interface ClaimRequest { clubId: string; want: ClaimWant; name: string; email: string; phone: string; role: string; note: string }

/** Checks the form; the phone needs at least 8 digits */
export function parseClaim(body: unknown): ClaimRequest | { error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const want = b.want === 'remove' ? 'remove' : b.want === 'claim' ? 'claim' : null;
  const name = clean(b.name, 120);
  const email = clean(b.email, 200).toLowerCase();
  const phone = clean(b.phone, 40);
  const role = CLAIM_ROLES.find(r => r === b.role);
  const note = clean(b.note, 2000);
  if (typeof b.clubId !== 'string' || !b.clubId) return { error: 'Missing club.' };
  if (!want) return { error: 'Pick Claim this club or Remove this page.' };
  if (!name) return { error: 'Type your name.' };
  if (!EMAIL_RE.test(email)) return { error: 'Type a valid email address.' };
  if (phone.replace(/\D/g, '').length < 8) return { error: 'Type a phone number we can call.' };
  if (!role) return { error: 'Pick your role at the club.' };
  return { clubId: b.clubId, want, name, email, phone, role, note };
}

/** The message kept in Mission Control and emailed to support */
export const claimMessage = (r: ClaimRequest, clubLabel: string) => [
  `${r.want === 'claim' ? 'Wants to run' : 'Wants removed'}: ${clubLabel}`,
  `Role at the club: ${r.role}`,
  `Phone: ${r.phone}`,
  ...(r.note ? ['', r.note] : []),
].join('\n');
