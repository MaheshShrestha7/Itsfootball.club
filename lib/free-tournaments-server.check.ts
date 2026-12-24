// Self-check for the free tournament warning emails: who gets one, and that a failed one isn't counted as sent.
// Run: npx esbuild lib/free-tournaments-server.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { tidyFreeTournaments } from './free-tournaments-server';

const DAY = 86400000;
const now = Date.parse('2027-02-01T00:00:00Z');
const row = (club_id: string, days: number, extra = {}) => ({
  club_id, name: `Cup ${club_id}`, slug: club_id, is_active: true, owner_email: `${club_id}@example.com`,
  comes_down_at: new Date(now + days * DAY).toISOString(), last_match_day: new Date(now + (days - 15) * DAY).toISOString(), warned_at: null, ...extra,
});
const rows = [row('later', 6), row('soon', 4), row('late', -3), row('told', 2, { warned_at: 'x' }), row('noemail', 1, { owner_email: null }), row('bounces', 1)];
const saved: { club_id: string; comes_down_at: string }[] = [];
let purged = 0;
const db = {
  rpc: async (fn: string) => (fn === 'free_tournaments' ? { data: rows, error: null } : (purged++, { data: [], error: null })),
  from: (t: string) => ({
    upsert: async (r: { club_id: string; comes_down_at: string }) => { if (t === 'free_tournament_warnings') saved.push(r); return { error: null }; },
    insert: async () => ({ error: null }),
  }),
} as unknown as SupabaseClient;

const sent: { to: string; subject: string; html: string }[] = [];
process.env.RESEND_API_KEY = 'test';
globalThis.fetch = (async (_url: string, init?: { body?: string }) => {
  const mail = JSON.parse(init?.body || '{}');
  const to = String(mail.to);
  if (to.startsWith('bounces')) return new Response('{"message":"no"}', { status: 422 });
  if (mail.subject) sent.push({ to, subject: mail.subject, html: mail.html });
  return new Response('{"id":"1"}', { status: 200 });
}) as unknown as typeof fetch;

void (async () => {
  const out = await tidyFreeTournaments(db, now);
  assert.deepEqual(sent.map(m => m.to), ['soon@example.com', 'late@example.com']);
  assert.deepEqual(saved.map(s => s.club_id), ['soon', 'late', 'noemail']);
  assert.equal(saved[0].comes_down_at, rows[1].comes_down_at);
  assert.deepEqual([out.warned, out.failed, purged], [3, 1, 1]);
  assert.match(sent[0].subject, /comes down on Saturday 6 February/); // 5 full days from the email
  // Already overdue when we first got to it: still 5 days' notice
  assert.match(sent[1].subject, /comes down on Saturday 6 February/);
  assert.match(sent[0].html, /tournaments\/soon\/manage\?keep=1/);
  console.log('free-tournaments-server checks passed');
})();
