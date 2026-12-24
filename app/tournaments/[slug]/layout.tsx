import React from 'react';
import { notFound } from 'next/navigation';
import { clubExists } from '@/lib/supabase/server-data';

// A public tournament page lives in a tournament-only club (lib/public-tournaments.ts). Unknown slugs
// get a real 404. The page and Manage send a real club's slug on to that club (lib/supabase/started-club.ts); the
// embed doesn't, since a club page can't be framed by other sites.
export default async function PublicTournamentLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  // Fails open on a database error, like club pages do (see clubExists)
  if (!(await clubExists(slug))) notFound();
  return children;
}
