import { ArrowRight } from 'lucide-react';
import type { ClubMember } from '@/lib/supabase/types';
import type { SubSwap } from '@/lib/sub-plan';

/** First names for a squad, with a last initial where two players share one ("Sam T.", "Sam K.") */
export function firstNames(players: Pick<ClubMember, 'id' | 'full_name'>[]): (id: string | null | undefined) => string {
  const parts = new Map(players.map(p => [p.id, p.full_name.trim().split(/\s+/)]));
  const count = new Map<string, number>();
  for (const [first] of parts.values()) count.set(first, (count.get(first) || 0) + 1);
  return id => {
    const name = parts.get(id || '');
    if (!name) return 'Player';
    return (count.get(name[0]) || 0) > 1 && name.length > 1 ? `${name[0]} ${name[name.length - 1][0]}.` : name[0];
  };
}

/** "Omar, Ruby and Zoe" */
export const listNames = (names: string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** "Half time" or "41 min" */
export const stopLabel = (minute: number, half: number): string => (minute === half ? 'Half time' : `${minute} min`);

export function SwapList({ swaps, name }: { swaps: SubSwap[]; name: (id: string | null) => string }) {
  return (
    <ul className="sp-swaps">
      {swaps.map(s => (
        <li key={s.on}>
          <span>{s.off ? `${name(s.off)} off` : 'Extra player'}</span>
          <ArrowRight size={16} aria-hidden="true" />
          <b>{name(s.on)} on</b>
        </li>
      ))}
    </ul>
  );
}
