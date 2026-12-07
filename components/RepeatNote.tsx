import { Repeat } from 'lucide-react';
import LocalTime from '@/components/LocalTime';

const DAY_MONTH: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };

/** "Every Thursday, 9 sessions, 10 Dec to 4 Feb" for weekly sessions shown as one card */
export default function RepeatNote({ sessions }: { sessions: { start_time: string }[] }) {
  const times = sessions.map(s => s.start_time).sort((a, b) => Date.parse(a) - Date.parse(b));
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
      <Repeat size={14} aria-hidden="true" />
      <span>Every <LocalTime value={times[0]} options={{ weekday: 'long' }} />, {times.length} sessions, <LocalTime value={times[0]} options={DAY_MONTH} /> to <LocalTime value={times[times.length - 1]} options={DAY_MONTH} /></span>
    </span>
  );
}
