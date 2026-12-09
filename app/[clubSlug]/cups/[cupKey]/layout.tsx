import type { Metadata } from 'next';
import { publicRows } from '@/lib/supabase/club-lookup';
import { clubImage, clubName, clubPageMetadata, fitDescription, fitTitle, pageMetadata } from '@/lib/seo';
import { cupBaseName, cupYear, tournamentCupKey } from '@/lib/cup-history';
import type { Tournament } from '@/lib/supabase/types';

export async function generateMetadata({ params }: { params: Promise<{ clubSlug: string; cupKey: string }> }): Promise<Metadata> {
  const { clubSlug, cupKey } = await params;
  return clubPageMetadata(clubSlug, async club => {
    const path = `/${club.slug}/cups/${cupKey}`;
    // * so age_group comes along where its migration ran
    const rows = (await publicRows<Tournament>(`tournaments?select=*&club_id=eq.${club.id}&order=start_date`)) || [];
    const years = rows.filter(t => tournamentCupKey(t) === decodeURIComponent(cupKey));
    const today = new Date().toISOString().slice(0, 10);
    const played = years.filter(t => (t.start_date || '') < today);
    if (!played.length) {
      return pageMetadata({ title: fitTitle('Cup history', clubName(club)), description: fitDescription(`Cups hosted by ${club.name}.`), path, ...clubImage(club), noIndex: true });
    }
    const t = years[0];
    const base = cupBaseName(t.name) + (t.age_group && !t.name.includes(t.age_group) ? ` ${t.age_group}` : '');
    return pageMetadata({
      title: fitTitle(`${base} winners by year`, clubName(club)),
      description: fitDescription(
        `Every ${base} winner since ${cupYear(played[0])}, hosted by ${club.name}${t.venue ? ` at ${t.venue}` : ''}.`,
        'Finals, scores, top scorers and the next cup date.',
      ),
      path,
      ...clubImage(club),
    });
  });
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
