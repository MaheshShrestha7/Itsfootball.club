// "Text from my phone" for fee requests: the admin's own Messages app sends the text, so it costs
// the club nothing and needs no SMS provider. Pure, so it can be checked without a browser
// (lib/fee-text.check.ts).

/**
 * A number a text can go to, as +<digits>, or null. Australian landlines (02/03/07/08) can't take
 * texts; other countries' numbers are accepted when written with their + code.
 */
export function mobileNumber(raw: string | null | undefined): string | null {
  const s = (raw || '').trim().replace(/[\s().-]/g, '');
  if (/^04\d{8}$/.test(s)) return `+61${s.slice(1)}`;
  if (/^(\+?61)4\d{8}$/.test(s)) return `+${s.replace(/^\+/, '')}`;
  if (/^\+(?!61)\d{8,15}$/.test(s)) return s;
  return null;
}

export interface TextTarget {
  /** As typed in People, for showing */
  shown: string;
  /** For the sms: link */
  number: string;
  /** Who the text greets */
  name: string;
  /** Set when the text goes to a parent or guardian */
  childName?: string;
}

/** Juniors' texts go to their parent or guardian, never to the child; everyone else to their own mobile */
export function textTarget(m: { full_name: string; phone?: string | null; guardian_name?: string | null; guardian_phone?: string | null }, junior: boolean): TextTarget | null {
  const parent = mobileNumber(m.guardian_phone);
  if (parent) return { shown: m.guardian_phone!.trim(), number: parent, name: m.guardian_name?.trim() || '', childName: m.full_name };
  if (junior) return null;
  const own = mobileNumber(m.phone);
  return own ? { shown: m.phone!.trim(), number: own, name: m.full_name } : null;
}

export interface TextParts { amount: boolean; link: boolean; bank: boolean; reference: boolean }
export const DEFAULT_PARTS: TextParts = { amount: true, link: true, bank: false, reference: true };

export function feeTextMessage(o: {
  target: Pick<TextTarget, 'name' | 'childName'>;
  clubName: string;
  title: string;
  /** Already formatted, e.g. $85.00 */
  amount: string;
  /** Already formatted, e.g. Fri 12 Dec */
  due: string;
  link: string;
  bank: string;
  reference: string;
  parts: TextParts;
}): string {
  const first = o.target.name.split(/\s+/)[0];
  const forWho = o.target.childName ? ` for ${o.target.childName.split(/\s+/)[0]}` : '';
  const bank = o.parts.bank ? o.bank.replace(/\s+/g, ' ').trim() : '';
  let m = `Hi ${first || 'there'}, ${o.clubName} here. ${o.title}${forWho} is ${o.parts.amount ? `${o.amount}, due ${o.due}` : 'due'}.`;
  if (o.parts.link) m += ` Pay here: ${o.link}`;
  if (bank) m += `${o.parts.link ? ' or' : ' Pay by'} ${bank}`;
  // The reference only matters for a transfer the treasurer has to match by hand
  if (bank && o.parts.reference) m += `, ref ${o.reference}`;
  return m;
}

/** Opens the phone's Messages app with the text filled in. `?&body=` works on both iPhone and Android. */
export const smsHref = (number: string, body: string) => `sms:${number}?&body=${encodeURIComponent(body)}`;

/** How many texts a message takes (160 characters for one, 153 each when split) */
export const textCount = (body: string) => (body.length <= 160 ? 1 : Math.ceil(body.length / 153));
