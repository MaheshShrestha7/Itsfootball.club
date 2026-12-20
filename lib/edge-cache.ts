// A short-lived shared copy of public (signed-out) Supabase reads, kept in Cloudflare's Cache API.
//
// Why: the root layout renders every page dynamically (CSP nonce), and the `next: { revalidate }`
// option on our fetches isn't holding anything between requests on Workers, so every page view
// (and every crawler hit) re-downloaded the same rows from Supabase. That is what used up the
// free plan's egress. With this, each data centre asks Supabase at most once per key per `ttl`.
//
// Only for data the anon key can read: every visitor gets the same answer. Never use it for a
// signed-in user's reads. Where the Cache API isn't there (next dev, node scripts) it just loads.

const KEY_ORIGIN = 'https://itsfootball.club/__edge-cache/';

type EdgeCache = { match(req: Request): Promise<Response | undefined>; put(req: Request, res: Response): Promise<void> };

function edgeStore(): EdgeCache | null {
  const store = (globalThis as unknown as { caches?: { default?: EdgeCache } }).caches?.default;
  return store ?? null;
}

/**
 * `load()`'s value for `key`, from the edge cache when a copy younger than `ttlSeconds` is there.
 * null and values `keep` turns down are never stored, so a failed or partial load is retried next time.
 */
export async function edgeCached<T>(
  key: string,
  ttlSeconds: number,
  load: () => Promise<T | null>,
  keep: (value: T) => boolean = () => true
): Promise<T | null> {
  const store = edgeStore();
  if (!store || ttlSeconds <= 0) return load();
  const req = new Request(KEY_ORIGIN + encodeURIComponent(key));
  try {
    const hit = await store.match(req);
    if (hit) return (await hit.json()) as T;
  } catch {
    // A cache miss or a broken entry: load it as usual
  }
  const value = await load();
  if (value !== null && keep(value)) {
    const res = new Response(JSON.stringify(value), {
      headers: { 'content-type': 'application/json', 'cache-control': `public, max-age=${Math.round(ttlSeconds)}` },
    });
    // Not awaited on the page's critical path for long: put() is quick, and a failed put only costs a reload
    await store.put(req, res).catch(() => {});
  }
  return value;
}

/** The JSON of a public Supabase REST/RPC GET, shared for `ttlSeconds`; null when it failed */
export function cachedPublicJson<T>(url: string, headers: Record<string, string>, ttlSeconds: number): Promise<T | null> {
  return edgeCached<T>(`get:${url}`, ttlSeconds, async () => {
    try {
      const res = await fetch(url, { headers, cache: 'no-store' });
      return res.ok ? ((await res.json()) as T) : null;
    } catch {
      return null;
    }
  });
}
