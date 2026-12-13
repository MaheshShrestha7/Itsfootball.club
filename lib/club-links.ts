/** A club on itsfootball.club that a fixture's team name can link to (its public club page) */
export type ClubLink = { id: string; slug: string; name: string; short_name: string | null; logo_url: string | null };

/**
 * The club page one side of a game links to: the club the admin picked for the opponent (linkedId), else the one
 * club whose name or short name is exactly the team's name. Never the club whose page this is, and no link
 * when two clubs share the name.
 */
export function findClubLink(clubs: ClubLink[], ownClubId: string, teamName: string | null | undefined, linkedId?: string | null): ClubLink | null {
  const others = clubs.filter(c => c.id !== ownClubId);
  if (linkedId) {
    const linked = others.find(c => c.id === linkedId);
    if (linked) return linked;
  }
  const name = (teamName || '').trim().toLowerCase();
  if (!name) return null;
  const named = others.filter(c => [c.name, c.short_name].some(n => n?.trim().toLowerCase() === name));
  return named.length === 1 ? named[0] : null;
}
