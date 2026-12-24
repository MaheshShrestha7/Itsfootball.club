import type { Metadata } from 'next';
import { pageMetadata } from '@/lib/seo';
import { tournamentManagePath } from '@/lib/public-tournaments';
import { sendToClubCup } from '@/lib/supabase/started-club';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return pageMetadata({ title: 'Manage tournament | itsfootball.club', description: 'Enter scores and update your tournament.', path: tournamentManagePath(slug), noIndex: true });
}

// A cup that has become a club is run from that club's admin
export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  await sendToClubCup((await params).slug, '/admin');
  return children;
}
