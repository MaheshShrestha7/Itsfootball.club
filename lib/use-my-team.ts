'use client';

// The team a visitor follows on a public tournament page, saved on this phone only (localStorage
// ifc_my_team_{tournamentId}). Every part of the page that uses it stays in step through one event.
import { useCallback, useEffect, useState } from 'react';

const EVENT = 'ifc-my-team';

export function useMyTeam(tournamentId: string | undefined, names: string[]): [string | null, (name: string | null) => void] {
  const key = tournamentId ? `ifc_my_team_${tournamentId}` : null;
  const [team, setTeam] = useState<string | null>(null);
  const known = names.join('\n');

  useEffect(() => {
    if (!key) return;
    const read = () => {
      try {
        const saved = window.localStorage.getItem(key);
        setTeam(saved && known.split('\n').includes(saved) ? saved : null);
      } catch {
        // Storage unavailable (private window): nothing is followed
      }
    };
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener(EVENT, read); window.removeEventListener('storage', read); };
  }, [key, known]);

  const pick = useCallback((name: string | null) => {
    setTeam(name);
    if (!key) return;
    try {
      if (name) window.localStorage.setItem(key, name);
      else window.localStorage.removeItem(key);
    } catch {
      // Storage unavailable: it lasts for this visit only
    }
    window.dispatchEvent(new Event(EVENT));
  }, [key]);

  return [team, pick];
}
