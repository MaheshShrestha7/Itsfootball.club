'use client';

// Renders any queued SocialPost (matchday, team lineup, kickoff, halftime, fulltime, MOTM,
// event, birthday, or welcome) into a Blob using the club's existing HTML5 <canvas> renderers.
// Shared by useSocialAuto for both immediate auto-posting and background pre-scheduling.
import { drawBirthdayCard } from '@/lib/birthday-card';
import { drawEventFlyer } from '@/lib/event-flyer';
import { clubSponsorsToGraphic } from '@/lib/graphics';
import { drawMatchCard, shareLink } from '@/lib/share-card';
import { matchCardSponsors } from '@/lib/sponsors';
import { drawWelcomeCard } from '@/lib/welcome-card';
import { defaultWelcomeHeadline } from '@/lib/welcome-card-meta';
import type { SocialPost } from '@/lib/social-posts';
import type { Club, Match, MatchEvent, Sponsor } from '@/lib/supabase/types';

export interface MatchShareProps {
  match: Match;
  hideScore: boolean;
  events?: MatchEvent[];
  photos: Record<string, string | undefined>;
  subs: { number: number; name: string }[];
  motm?: { name: string; photo?: string };
}

export async function renderSocialPostImage(
  post: SocialPost,
  ctx: {
    club: Club;
    sponsors: Sponsor[];
    shareProps: (m: Match) => MatchShareProps;
  },
): Promise<Blob | null> {
  const { club, sponsors, shareProps } = ctx;
  const graphicSponsors = clubSponsorsToGraphic(sponsors, { clubId: club.id, max: 12 });
  const cardSponsors = matchCardSponsors(sponsors, club.id);
  const link = shareLink(club);

  if (post.birthday) {
    return drawBirthdayCard(post.birthday, club, {
      style: post.birthday.photoUrl ? 'ucl' : 'kit',
      format: 'post',
      paletteMode: 'club',
      showAge: false,
      graphicSponsors,
      clubLink: link,
    });
  }

  if (post.welcome) {
    return drawWelcomeCard(post.welcome, club, {
      style: post.welcome.photoUrl ? 'ucl' : 'seal',
      format: 'post',
      paletteMode: 'club',
      headlineId: defaultWelcomeHeadline(post.welcome.category),
      showSeason: true,
      graphicSponsors,
      clubLink: link,
    });
  }

  if (post.event) {
    if (post.event.flyer_url) {
      try {
        const res = await fetch(post.event.flyer_url, { mode: 'cors' });
        if (res.ok) return await res.blob();
      } catch {
        // Fall through to drawing a clean club-branded flyer
      }
    }
    const eventSponsors = cardSponsors.map(s => ({ src: s.src, name: s.name }));
    return drawEventFlyer(post.event, club, { size: 'post', sponsors: eventSponsors });
  }

  if (post.match) {
    const share = shareProps(post.match);
    if (post.trigger === 'team') {
      return drawMatchCard(share.match, club, 'lineup-list', link, {
        hideScore: share.hideScore,
        format: 'post',
        photos: share.photos,
        headline: ['MATCHDAY', 'SQUAD'] as [string, string],
        subs: share.subs,
        graphicSponsors,
      });
    }
    if (post.trigger === 'motm') {
      if (!share.motm?.name) return null;
      return drawMatchCard(share.match, club, 'motm', link, {
        hideScore: share.hideScore,
        format: 'post',
        icons: true,
        motm: { name: share.motm.name, photo: share.motm.photo },
        graphicSponsors,
      });
    }
    const kickoff00 = post.trigger === 'kickoff' && post.match.home_score + post.match.away_score === 0;
    return drawMatchCard(share.match, club, 'score', link, {
      hideScore: share.hideScore,
      format: 'post',
      events: share.hideScore ? undefined : share.events,
      ...(kickoff00 ? { headline: ['KICK', 'OFF'] as [string, string] } : {}),
      ...(cardSponsors.length ? { sponsors: cardSponsors, sponsorsLabel: 'CLUB SPONSORS' } : {}),
      graphicSponsors,
    });
  }

  return null;
}
