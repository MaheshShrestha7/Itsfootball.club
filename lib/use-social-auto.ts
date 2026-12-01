'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useClub } from '@/lib/club-context';
import { useAuth } from '@/lib/auth-context';
import { getSupabaseClient } from '@/lib/supabase/client';
import { clubTimeZone } from '@/lib/dates';
import { drawMatchCard, shareLink } from '@/lib/share-card';
import { matchCardSponsors } from '@/lib/sponsors';
import { juniorMemberIds, publicScoreHidden } from '@/lib/teams';
import {
  AUTO_TRIGGERS,
  LIVE_AUTO_TRIGGERS,
  SCHEDULED_AUTO_TRIGGERS,
  autoTriggerFor,
  isAutoEligible,
  socialCaption,
  socialContentHash,
  socialQueue,
  type BirthdayMember,
  type SocialPost,
} from '@/lib/social-posts';
import {
  fetchScheduledSocial,
  publishSocial,
  scheduleSocialPost,
  useSocialAccount,
} from '@/lib/social-publish';
import { renderSocialPostImage } from '@/lib/social-render';
import { useMatchShare } from '@/lib/use-match-share';
import type { Club, Match } from '@/lib/supabase/types';

const WINDOW_MS = 36 * 3600000;
const READY_SWEEP_MAX_AGE_MS = 48 * 3600000;
const SCHEDULE_LOOKAHEAD_MS = 14 * 24 * 3600000;
const MAX_RENDERS_PER_SWEEP = 6;

const hasOwnLineup = (m: Match) => !!((m.is_club_home ?? true) ? m.home_lineup_coords : m.away_lineup_coords)?.length;

/**
 * Automated social posting for all 9 triggers (Admin > Social media > When to post):
 *  1. Immediate live transitions: kick-off, half time, full time, team announced (lineup saved),
 *     and Player of the Match (MOTM saved), rendered on-the-spot in the browser and posted.
 *  2. Queue sweep for newly ready auto-enabled posts (Matchday, Events, Birthdays, Welcome) that
 *     became ready after `autoSince`.
 *  3. Background pre-scheduler: during idle time, pre-renders upcoming Matchday, Event, and
 *     Birthday graphics (next 14 days) and queues them in /api/social/schedule so the hourly
 *     Cloudflare Worker cron (/api/cron/social) publishes them on time even with no browser open.
 */
export function useSocialAuto(club: Club | undefined) {
  const { matches, events, members, clubTeams, clubTeamMembers, isHydrated, syncStatus, sponsors } = useClub();
  const { can, user } = useAuth();
  const clubId = club?.id;
  const allowed = !!clubId && (
    can(clubId, 'content', 'edit') ||
    can(clubId, 'match-center', 'edit') ||
    can(clubId, 'matches', 'edit') ||
    can(clubId, 'lineup', 'edit') ||
    can(clubId, 'events', 'edit') ||
    can(clubId, 'squad', 'edit')
  );
  const { account } = useSocialAccount(clubId, allowed);
  const shareProps = useMatchShare(club as Club);

  const seenStatus = useRef<Record<string, Match['status']>>({});
  const seenLineup = useRef<Record<string, boolean>>({});
  const seenMotm = useRef<Record<string, string | undefined>>({});
  const settled = useRef(false);
  const attemptedImmediate = useRef<Set<string>>(new Set());
  const scheduledHashes = useRef<Map<string, string>>(new Map());

  const loaded = isHydrated && syncStatus.phase !== 'loading';
  const settings = account?.connected ? account.settings : undefined;
  const on = !!settings && AUTO_TRIGGERS.some(t => settings.rules[t].on && settings.rules[t].auto);

  const socialMembers: BirthdayMember[] = useMemo(() => {
    if (!clubId || !on) return [];
    const clubMems = members.filter(m => m.club_id === clubId);
    const teams = clubTeams.filter(t => t.club_id === clubId);
    const teamById = new Map(teams.map(t => [t.id, t]));
    const juniorIds = juniorMemberIds(clubMems, teams, clubTeamMembers, { includeU18: club?.junior_includes_u18 !== false });
    const teamNameFor = new Map<string, string>();
    for (const row of clubTeamMembers) {
      if (row.is_active === false || teamNameFor.has(row.member_id)) continue;
      const t = teamById.get(row.team_id);
      if (t) teamNameFor.set(row.member_id, t.name);
    }
    return clubMems.map(m => ({
      id: m.id,
      full_name: m.full_name,
      date_of_birth: m.date_of_birth,
      role: m.role,
      roles: m.roles,
      is_executive: m.is_executive,
      executive_title: m.executive_title,
      membership_tier: m.membership_tier,
      jersey_number: m.jersey_number,
      player_position: m.player_position,
      photo_url: m.photo_url,
      photo_consent: m.photo_consent,
      status: m.status,
      membership_status: m.membership_status,
      reviewed_at: m.reviewed_at,
      created_at: m.created_at,
      is_junior: juniorIds.has(m.id),
      team_name: teamNameFor.get(m.id) || null,
    }));
  }, [clubId, club?.junior_includes_u18, on, members, clubTeams, clubTeamMembers]);

  // 1. Live match transitions: kick-off, half time, full time, lineup saved (team), MOTM saved
  useEffect(() => {
    if (!club || !allowed) return;
    if (loaded) settled.current = true;
    const tz = clubTimeZone(club);
    const by = user?.full_name || '';

    for (const m of matches) {
      if (m.club_id !== club.id) continue;
      const prevStatus = seenStatus.current[m.id];
      const prevLineup = seenLineup.current[m.id];
      const prevMotm = seenMotm.current[m.id];
      const curLineup = hasOwnLineup(m);
      const curMotm = shareProps(m).motm?.name;

      if (!settled.current) continue;
      seenStatus.current[m.id] = m.status;
      seenLineup.current[m.id] = curLineup;
      seenMotm.current[m.id] = curMotm;

      if (!on || !settings) continue;
      if (m.tournament_id || (m.match_type || 'friendly') === 'internal') continue;

      // 1a. Live score transitions (kickoff / halftime / fulltime)
      if (prevStatus) {
        const trigger = autoTriggerFor(prevStatus, m.status);
        if (trigger && settings.rules[trigger].on && settings.rules[trigger].auto) {
          if (Math.abs(Date.now() - new Date(m.match_date).getTime()) <= WINDOW_MS) {
            const share = shareProps(m);
            if (!(trigger === 'halftime' && share.hideScore)) {
              const key = `${trigger}:${m.id}`;
              if (!attemptedImmediate.current.has(key)) {
                attemptedImmediate.current.add(key);
                const kickoff00 = trigger === 'kickoff' && m.home_score + m.away_score === 0;
                const cardSponsors = matchCardSponsors(sponsors, club.id);
                void drawMatchCard(share.match, club, 'score', shareLink(club), {
                  hideScore: share.hideScore, format: 'post', events: share.hideScore ? undefined : share.events,
                  ...(kickoff00 ? { headline: ['KICK', 'OFF'] as [string, string] } : {}),
                  ...(cardSponsors.length ? { sponsors: cardSponsors, sponsorsLabel: 'CLUB SPONSORS' } : {}),
                }).then(image => publishSocial({
                  clubId: club.id, key, auto: true, by, image,
                  caption: socialCaption(trigger, { club, settings, timeZone: tz }, { match: m, hideScore: share.hideScore }),
                })).catch(() => undefined);
              }
            }
          }
        }
      }

      // 1b. Lineup just saved for an upcoming game -> Team announced
      if (prevLineup === false && curLineup && m.status === 'upcoming' && settings.rules.team.on && settings.rules.team.auto) {
        const key = `team:${m.id}`;
        if (!attemptedImmediate.current.has(key)) {
          attemptedImmediate.current.add(key);
          const share = shareProps(m);
          const post: SocialPost = {
            key, trigger: 'team', title: `Team announced`, readyAt: Date.now(), ready: true, match: m,
            caption: socialCaption('team', { club, settings, timeZone: tz }, { match: m, hideScore: share.hideScore }),
          };
          void renderSocialPostImage(post, { club, sponsors, shareProps })
            .then(image => image && publishSocial({ clubId: club.id, key, auto: true, by, image, caption: post.caption }))
            .catch(() => undefined);
        }
      }

      // 1c. Player of the Match just saved for a completed game -> MOTM
      if (prevMotm === undefined && curMotm && m.status === 'completed' && settings.rules.motm.on && settings.rules.motm.auto) {
        const key = `motm:${m.id}`;
        if (!attemptedImmediate.current.has(key)) {
          attemptedImmediate.current.add(key);
          const share = shareProps(m);
          const post: SocialPost = {
            key, trigger: 'motm', title: `Player of the Match`, readyAt: Date.now(), ready: true, match: m,
            caption: socialCaption('motm', { club, settings, timeZone: tz }, { match: m, hideScore: share.hideScore, motm: curMotm }),
          };
          void renderSocialPostImage(post, { club, sponsors, shareProps })
            .then(image => image && publishSocial({ clubId: club.id, key, auto: true, by, image, caption: post.caption }))
            .catch(() => undefined);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [club?.id, allowed, loaded, matches, on]);

  // 2. Idle-time sweep: auto-post newly ready items (respecting autoSince) and pre-schedule
  //    upcoming Matchday, Event, and Birthday posts for the hourly Cloudflare cron.
  useEffect(() => {
    if (!club || !allowed || !loaded || !on || !settings) return;
    const hasNonLiveAuto = AUTO_TRIGGERS.some(
      t => !(LIVE_AUTO_TRIGGERS as readonly string[]).includes(t) && settings.rules[t].on && settings.rules[t].auto,
    );
    if (!hasNonLiveAuto) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void (async () => {
        const now = Date.now();
        const tz = clubTimeZone(club);
        const by = user?.full_name || '';
        const currentSeason = club.seasons?.find(s => s.is_current)?.name || String(new Date(now).getFullYear());

        const posts = socialQueue({
          matches: matches.filter(m => m.club_id === club.id),
          events: events.filter(e => e.club_id === club.id),
          members: socialMembers,
          seasonLabel: currentSeason,
          settings,
          club,
          timeZone: tz,
          now,
          hideScore: m => publicScoreHidden(m, clubTeams),
          motm: m => shareProps(m).motm?.name,
          hasLineup: hasOwnLineup,
        });
        if (!posts.length || cancelled) return;

        // Load existing marks + scheduled rows so we only render what actually needs work
        const sb = getSupabaseClient();
        const since = new Date(now - 31 * 864e5).toISOString();
        const [marksRes, schedRes] = await Promise.all([
          sb
            ? sb.from('social_post_marks').select('post_key, status').eq('club_id', club.id).gte('at', since).limit(500)
            : Promise.resolve({ data: null }),
          fetchScheduledSocial(club.id),
        ]);
        if (cancelled) return;

        const markedKeys = new Set<string>(((marksRes.data || []) as { post_key: string }[]).map(r => r.post_key));
        const serverScheduled = new Map<string, string>(
          (schedRes.items || []).map(item => [item.post_key, item.content_hash]),
        );
        const canSchedule = !schedRes.missing;

        let rendered = 0;
        for (const post of posts) {
          if (cancelled || rendered >= MAX_RENDERS_PER_SWEEP) break;
          if ((LIVE_AUTO_TRIGGERS as readonly string[]).includes(post.trigger)) continue;
          if (markedKeys.has(post.key)) continue;

          const rule = settings.rules[post.trigger];
          if (!isAutoEligible(post, rule)) continue;

          if (post.ready) {
            if (now - post.readyAt > READY_SWEEP_MAX_AGE_MS) continue;
            if (attemptedImmediate.current.has(post.key)) continue;
            attemptedImmediate.current.add(post.key);
            rendered++;
            try {
              const image = await renderSocialPostImage(post, { club, sponsors, shareProps });
              if (!image || cancelled) continue;
              await publishSocial({ clubId: club.id, key: post.key, auto: true, by, image, caption: post.caption });
            } catch { /* retryable manually in Ready to share */ }
          } else if (
            canSchedule &&
            (SCHEDULED_AUTO_TRIGGERS as readonly string[]).includes(post.trigger) &&
            post.readyAt - now <= SCHEDULE_LOOKAHEAD_MS
          ) {
            const hash = socialContentHash(post);
            if (serverScheduled.get(post.key) === hash || scheduledHashes.current.get(post.key) === hash) continue;
            rendered++;
            try {
              const image = await renderSocialPostImage(post, { club, sponsors, shareProps });
              if (!image || cancelled) continue;
              const res = await scheduleSocialPost({
                clubId: club.id,
                key: post.key,
                trigger: post.trigger,
                publishAt: new Date(post.readyAt).toISOString(),
                caption: post.caption,
                contentHash: hash,
                by,
                image,
              });
              if (res.ok) scheduledHashes.current.set(post.key, hash);
            } catch { /* will retry on next visit */ }
          }

          // Yield briefly between canvas renders to keep the admin UI responsive
          await new Promise(r => setTimeout(r, 200));
        }
      })();
    }, 1500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [club?.id, allowed, loaded, on, settings, matches, events, socialMembers]);
}
