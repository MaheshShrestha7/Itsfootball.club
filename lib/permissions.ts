// ==============================================================================
// Admin access areas and levels
//
// Each club defines access roles (table club_access_roles) that give a level per area. The area
// keys are the admin page names (the URL segment after /admin/). The database enforces them
// (has_club_perm() in supabase/migrations/20261023_access_roles.sql); the app only uses them to
// show the right menu and pages.
// ==============================================================================

export type AccessLevel = 'view' | 'edit' | 'full';

export const ACCESS_LEVELS: { value: AccessLevel; label: string; desc: string }[] = [
  { value: 'view', label: 'View', desc: 'Open the page and read its data' },
  { value: 'edit', label: 'Edit', desc: 'Also create and change records' },
  { value: 'full', label: 'Full', desc: 'Also delete records' },
];

export interface AccessArea {
  key: string;
  label: string;
  group: string;
}

// Same order and grouping as the admin menu
export const ACCESS_AREAS: AccessArea[] = [
  { key: 'inquiries', label: 'Inbox', group: 'Overview' },
  { key: 'availability', label: 'Player Availability', group: 'Coach area' },
  { key: 'lineup', label: 'Line-ups, Tactics & Playbook', group: 'Coach area' },
  { key: 'match-center', label: 'Match Centre', group: 'Matchday' },
  { key: 'scanner', label: 'Gate Scanner', group: 'Matchday' },
  { key: 'matches', label: 'Fixtures & Results', group: 'Fixtures & Events' },
  { key: 'tournaments', label: 'Tournaments & Cups, incl. In-house Sides', group: 'Fixtures & Events' },
  { key: 'events', label: 'Events & Training', group: 'Fixtures & Events' },
  { key: 'squad', label: 'People: everyone, incl. contact details (was Squad & Players)', group: 'Players & Teams' },
  { key: 'teams', label: 'Club Teams', group: 'Players & Teams' },
  { key: 'members', label: 'People: applications & member passes', group: 'Players & Teams' },
  { key: 'committee', label: 'Committee', group: 'Players & Teams' },
  { key: 'finance', label: 'Finance', group: 'Money' },
  { key: 'shop', label: 'Club Shop (products; edit also hands out orders)', group: 'Money' },
  { key: 'shop-orders', label: 'Club Shop: see and hand out orders only', group: 'Money' },
  { key: 'sponsors', label: 'Sponsors', group: 'Money' },
  { key: 'content', label: 'News', group: 'Club Content' },
  { key: 'gallery', label: 'Photo Gallery', group: 'Club Content' },
  { key: 'hero-slider', label: 'Homepage Slider', group: 'Club Content' },
  { key: 'emails', label: 'Email Notifications', group: 'Fans & Engagement' },
  { key: 'gamification', label: 'ClubScore', group: 'Fans & Engagement' },
  { key: 'analytics', label: 'Website Analytics (incl. Sponsor Report)', group: 'Fans & Engagement' },
  { key: 'branding', label: 'Club Profile & Branding', group: 'Club Settings' },
  { key: 'seasons', label: 'Seasons', group: 'Club Settings' },
];

/** Admin pages only super users (Owner, Club Admin) open; never granted by a role */
export const SUPER_USER_AREAS = ['roles', 'activity', 'features'];

const RANK: Record<string, number> = { view: 1, edit: 2, full: 3 };

/** Does `have` (a role's level, or nothing) reach `need`? */
export function levelAtLeast(have: string | null | undefined, need: AccessLevel = 'view'): boolean {
  return (RANK[have || ''] || 0) >= RANK[need];
}

/** The area an admin URL belongs to: '/club/admin/lineup/draft' -> 'lineup'. The dashboard has none. */
export function areaFromPath(pathname: string): string | null {
  return pathname.match(/\/admin\/([^/?#]+)/)?.[1] ?? null;
}

/** Admin pages with no area of their own: "Start here" (the welcome pack) shows each person their own steps, Coach home shows each
 *  part only to those whose roles cover it, and the
 *  safety card opens by team (the database only gives it to that team's staff and club admins) */
export const OPEN_ADMIN_PAGES = ['start', 'safety', 'notes', 'coach'] as const;

/** People page tabs (?tab=) that show applications and passes; the rest of the page is the squad */
export const PEOPLE_MEMBER_TABS = ['applications', 'passes', 'rejected'] as const;

/**
 * The access area of the page showing: the People page is the squad's (Squad & Players) until it
 * shows applications or passes, which are the Members area's.
 */
export function areaFromLocation(pathname: string, tab: string | null): string | null {
  const area = areaFromPath(pathname);
  // Pages for everyone with admin access, like the dashboard (each shows only what their roles allow)
  if (area && (OPEN_ADMIN_PAGES as readonly string[]).includes(area)) return null;
  // Social media posts and the Year in review belong to whoever runs the News
  if (area === 'social' || area === 'year-review') return 'content';
  // In-house sides are only used in cups, so whoever runs Tournaments manages them (the database agrees)
  if (area === 'sides') return 'tournaments';
  if (area !== 'people') return area;
  return (PEOPLE_MEMBER_TABS as readonly string[]).includes(tab || '') ? 'members' : 'squad';
}

/** Sent with the target hash (like '#junior-settings', or '') when an admin menu item is clicked; pages with hash sections listen */
export const ADMIN_HASH_EVENT = 'admin-menu-hash';

/** A member's squad labels ('Player, Treasurer' and/or ['Player', 'Treasurer']) */
export function memberLabels(role?: string | null, roles?: string[] | null): string[] {
  const all = [...(Array.isArray(roles) ? roles : []), ...(role || '').split(',')].map(r => r.trim()).filter(Boolean);
  return all.filter((r, i) => all.findIndex(o => o.toLowerCase() === r.toLowerCase()) === i);
}
