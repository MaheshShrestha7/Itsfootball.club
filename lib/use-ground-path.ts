'use client';

// The public ground guide path (/grounds/{suburb}/{ground}) for a linked ground id, for lists that show
// a venue (fixture cards, the calendar). Each ground is read once per page visit however many rows
// name it; unpublished or missing grounds give null, so the venue stays plain text.
import { useEffect, useState } from 'react';
import { getSupabaseClient } from '@/lib/supabase/client';
import { groundPath } from '@/lib/grounds';

const cache = new Map<string, Promise<string | null>>();

function load(id: string): Promise<string | null> {
  let p = cache.get(id);
  if (!p) {
    const db = getSupabaseClient();
    p = !db ? Promise.resolve(null) : Promise.resolve(
      db.from('grounds').select('slug,suburb_slug,is_published').eq('id', id).maybeSingle()
    ).then(({ data }) => (data?.is_published && data.slug && data.suburb_slug ? groundPath(data) : null), () => null);
    cache.set(id, p);
  }
  return p;
}

export function useGroundPath(id: string | null | undefined): string | null {
  const [path, setPath] = useState<{ id: string; path: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let live = true;
    load(id).then(p => { if (live) setPath({ id, path: p }); });
    return () => { live = false; };
  }, [id]);
  return id && path?.id === id ? path.path : null;
}
