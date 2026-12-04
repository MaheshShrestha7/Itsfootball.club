// Small helpers for the link preview cards (app/api/og/route.tsx), kept apart so lib/og-card.check.ts can test them

const HEX = /^#([0-9a-f]{6})$/i;
const BRAND = '#10b981';

const channels = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

/** A hex colour at some opacity, for gradients (the renderer has no color-mix) */
export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = channels(HEX.test(hex) ? hex : BRAND);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** The card's colour from the club colour: the brand green when none is saved, and lifted towards white
 *  when it is so dark its glow would vanish on the near-black card. onMain is the text colour on it. */
export function cardColors(primary: string | null | undefined): { main: string; onMain: string } {
  let [r, g, b] = channels(primary && HEX.test(primary.trim()) ? primary.trim() : BRAND);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum < 0.12) [r, g, b] = [r, g, b].map(v => Math.round(v + (255 - v) * 0.3));
  const main = `#${[r, g, b].map(v => v.toString(16).padStart(2, '0')).join('')}`;
  const after = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return { main, onMain: after > 0.6 ? '#0b0d12' : '#f8fafc' };
}

/** A heading's font size: full size up to `chars` characters, then smaller as the text grows (never below 55%) */
export function fitSize(text: string, max: number, chars: number): number {
  return text.length <= chars ? max : Math.round(Math.max(max * 0.55, (max * chars) / text.length));
}

/** A day as a card shows it. A bare "YYYY-MM-DD" is a calendar day, read as is; a timestamp is shown in the club's zone */
export function ogDay(value: string | null | undefined, zone: string, opts: Intl.DateTimeFormatOptions): string | null {
  if (!value) return null;
  const bare = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const d = new Date(bare ? `${value}T12:00:00Z` : value);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-AU', { ...opts, timeZone: bare ? 'UTC' : zone }).replace(',', '');
}

export interface GoalEvent { event_type: string; team_side?: string | null; player_name: string | null; minute?: number | null }

/** "Goals: Yuvraj Lama 2, Sandesh Rai, Ram Thapa (OG)": named scorers in order of their first goal, at most five */
export function goalLine(events: GoalEvent[]): string | null {
  const counts = new Map<string, number>();
  for (const e of events) {
    if (!e.player_name?.trim() || !['goal', 'penalty', 'own_goal'].includes(e.event_type)) continue;
    const key = `${e.player_name.trim()}${e.event_type === 'own_goal' ? ' (OG)' : ''}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  if (!counts.size) return null;
  const names = [...counts].map(([name, n]) => (n > 1 ? `${name} ${n}` : name));
  const shown = names.slice(0, 5).join(', ');
  return `Goals: ${shown}${names.length > 5 ? ` and ${names.length - 5} more` : ''}`;
}

/** The season a player card shows: the latest with something in it.
 *  shortcut: "latest" is the highest season name ("2026/27" > "2025/26"), fine for year-named seasons; use club_seasons.is_current if clubs name them otherwise. */
export function pickSeason<T extends { season: string; appearances?: number; goals?: number; assists?: number; clean_sheets?: number; motm_awards?: number }>(rows: T[]): T | null {
  const used = rows.filter(r => r.appearances || r.goals || r.assists || r.clean_sheets || r.motm_awards);
  return used.sort((a, b) => b.season.localeCompare(a.season))[0] || null;
}

/** Width and height of a PNG, JPEG, GIF or WebP from its bytes (null when unreadable), so a photo can be
 *  sized to fit a box whole: the renderer needs both sides up front */
export function imageSize(b: Uint8Array): { w: number; h: number } | null {
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const ok = (w: number, h: number) => (w > 0 && h > 0 ? { w, h } : null);
  if (b[0] === 0x89 && b[1] === 0x50) return ok(((b[16] << 24) | (b[17] << 16) | u16be(18)) >>> 0, ((b[20] << 24) | (b[21] << 16) | u16be(22)) >>> 0);
  if (b[0] === 0x47 && b[1] === 0x49) return ok(u16le(6), u16le(8));
  if (b[0] === 0xff && b[1] === 0xd8) {
    // Walk the JPEG segments to the first start-of-frame (SOF0-SOF15, not DHT/JPG/DAC)
    for (let i = 2; i + 9 < b.length; ) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok(u16be(i + 7), u16be(i + 5));
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
      i += 2 + u16be(i + 2);
    }
    return null;
  }
  if (b[0] === 0x52 && b[8] === 0x57) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === 'VP8X') return ok(u24le(24) + 1, u24le(27) + 1);
    if (chunk === 'VP8 ') return ok(u16le(26) & 0x3fff, u16le(28) & 0x3fff);
    if (chunk === 'VP8L') {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return ok((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
    }
  }
  return null;
}

/** The size of a w x h picture shown whole inside a box (scaled down or up to touch two sides) */
export function fitInBox(size: { w: number; h: number }, boxW: number, boxH: number): { w: number; h: number } {
  const s = Math.min(boxW / size.w, boxH / size.h);
  return { w: Math.round(size.w * s), h: Math.round(size.h * s) };
}

/** The founded year worth showing: a new club's form fills in the year it joined (and the database 2024),
 *  so only a year before the one the club joined in is one the club typed */
export function foundedYear(founded: number | null | undefined, createdAt: string | null | undefined): number | null {
  const joined = createdAt ? new Date(createdAt).getFullYear() : NaN;
  return founded && Number.isFinite(joined) && founded >= 1800 && founded < joined ? founded : null;
}
