import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Support new publishable key (sb_publishable_xxx) and legacy anon key (eyJxxx)
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl && 
  supabaseAnonKey && 
  !supabaseUrl.includes('your-project-id') &&
  !supabaseAnonKey.includes('your-supabase-anon-key') &&
  !supabaseAnonKey.includes('your-anon-key') &&
  !supabaseAnonKey.includes('your-publishable-key')
);

let client: SupabaseClient | null = null;

// Some in-app browsers have no WebSocket at all, and the Realtime client refuses to even start without
// one, which took createClient (and the whole page) down with it. This stand-in only fails when live
// updates try to connect, where club-context already catches it and turns them off.
class NoWebSocket {
  constructor() { throw new Error('WebSocket not available in this browser'); }
}
const noWebSocket = typeof window !== 'undefined' && typeof window.WebSocket === 'undefined';

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  
  if (!client && supabaseUrl && supabaseAnonKey) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ...(noWebSocket ? { realtime: { transport: NoWebSocket as any } } : {}),
    });
  }
  
  return client;
}

export const supabase = getSupabaseClient();

/** Access token of the signed-in user, for calls to our own API routes */
export async function getAccessToken(): Promise<string | null> {
  const supabase = getSupabaseClient();
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
