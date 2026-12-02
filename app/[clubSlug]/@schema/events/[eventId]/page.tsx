import JsonLd from '@/components/JsonLd';
import { eventSchema } from '@/lib/schema';
import { eventHasResults, findClubBySlug, findClubEvent } from '@/lib/supabase/club-lookup';

export default async function EventSchema({ params }: { params: Promise<{ clubSlug: string; eventId: string }> }) {
  const { clubSlug, eventId } = await params;
  const [club, event] = await Promise.all([findClubBySlug(clubSlug), findClubEvent(clubSlug, eventId)]);
  if (!club || !event || event.club_id !== club.id) return null;
  const report = !!event.completed_at && await eventHasResults(event.id);
  return <JsonLd data={eventSchema(club, event, report)} />;
}
