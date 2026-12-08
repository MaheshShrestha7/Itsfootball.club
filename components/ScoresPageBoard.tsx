'use client';

import React, { useMemo } from 'react';
import { ScoresBoard, scoreGames, type ScoreClub } from '@/components/HomeScores';
import type { HomeResultRow, HomeUpcomingRow } from '@/lib/supabase/club-lookup';

/** /scores: the home page's board with every game (scoreGames builds links, so it runs on the client side) */
export default function ScoresPageBoard({ clubs, results, upcoming }: { clubs: ScoreClub[]; results: HomeResultRow[]; upcoming: HomeUpcomingRow[] }) {
  const games = useMemo(() => scoreGames(clubs, results, upcoming), [clubs, results, upcoming]);
  if (!games.length) return <p style={{ color: 'var(--text-muted)' }}>No games yet. Check back on the weekend.</p>;
  return <ScoresBoard games={games} />;
}
