'use client';

import Link from 'next/link';
import { HeartPulse } from 'lucide-react';
import { useSafetyCard } from '@/lib/use-safety-card';

/** "Safety card, 2 medical notes" for the team's coaches and club admins; nothing for anyone else */
export default function SafetyCardLink({ clubSlug, teamId, className = 'btn btn-secondary btn-sm row' }: { clubSlug: string; teamId: string | null | undefined; className?: string }) {
  const { rows } = useSafetyCard(teamId || undefined);
  if (!rows?.length) return null;
  const notes = rows.filter(r => r.medical_notes?.trim()).length;
  return (
    <Link href={`/${clubSlug}/admin/safety?team=${teamId}`} className={className}>
      <HeartPulse size={15} aria-hidden="true" />
      <span>Safety card{notes ? `, ${notes} medical note${notes === 1 ? '' : 's'}` : ''}</span>
    </Link>
  );
}
