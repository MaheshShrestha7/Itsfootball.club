import LocalTime from '@/components/LocalTime';
import type { PlayerNote } from '@/lib/use-player-notes';

/** One note from a coach, as a parent (and the coach writing the next one) reads it */
export default function CoachNote({ note, heading, isNew }: { note: PlayerNote; heading?: string; isNew?: boolean }) {
  return (
    <li className="glass-panel coach-note">
      {(heading || isNew) && <div className="coach-note-top"><b>{heading}</b>{isNew && <span className="coach-note-new">New</span>}</div>}
      <p>{note.body}</p>
      <small>{note.about}, <LocalTime value={note.about_at} options={{ weekday: 'short', day: 'numeric', month: 'short' }} />. From {note.author_name}</small>
    </li>
  );
}
