// The pitch-side safety card: who to ring for each player
export interface SafetyRow {
  member_id: string; full_name: string; guardian_name: string | null; guardian_phone: string | null;
  emergency_contact: string | null; medical_notes: string | null;
}
export interface SafetyContact { name: string; role: 'parent' | 'emergency'; phone: string; tel: string }

const PHONE = /\+?\(?\d[\d\s().-]{4,}\d/;
/** What a phone dials, or null when the text has no number long enough to ring */
const dialable = (s: string) => {
  const tel = s.replace(/[^\d+]/g, '');
  return tel.replace(/\D/g, '').length >= 6 ? tel : null;
};

/** The people to ring, parent first. The emergency contact is typed as one line ("Sam Lee 0400 000 000"),
 *  so its number is picked out; one with no number still counts as `unreachable` so nobody thinks it's fine. */
export function safetyContacts(r: Pick<SafetyRow, 'guardian_name' | 'guardian_phone' | 'emergency_contact'>): { contacts: SafetyContact[]; unreachable: string | null } {
  const contacts: SafetyContact[] = [];
  const parentTel = dialable(r.guardian_phone || '');
  if (parentTel) contacts.push({ name: r.guardian_name?.trim() || 'Parent or guardian', role: 'parent', phone: r.guardian_phone!.trim(), tel: parentTel });
  const line = r.emergency_contact?.trim() || '';
  const phone = PHONE.exec(line)?.[0].trim() || '';
  const tel = dialable(phone);
  if (tel && tel !== parentTel) {
    const name = line.replace(phone, ' ').replace(/[\s,;:()/-]+$/, '').replace(/^[\s,;:()/-]+/, '').replace(/\s{2,}/g, ' ');
    contacts.push({ name: name || 'Emergency contact', role: 'emergency', phone, tel });
  }
  return { contacts, unreachable: line && !tel ? line : null };
}
