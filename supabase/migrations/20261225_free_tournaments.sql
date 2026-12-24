-- ==============================================================================
-- Migration: free tournaments aren't clubs, and go after 15 quiet days
--
-- A tournament from the free maker still sits in a hidden club record (clubs.config.kind = 'event'),
-- because scores, permissions and live updates all hang off club_id. This migration:
--   1. free_tournaments(): every free tournament, when it was last active and when it comes down.
--      Last active = the latest of: made, any change by the organiser, the last match day. So a cup
--      set up weeks ahead is never removed before it's played.
--   2. free_tournament_comes_down(): that date for one tournament, for its organiser's screen.
--   3. purge_free_tournaments(): deletes the ones 15 days past that, but only once the organiser was
--      emailed 5 days before (free_tournament_warnings). Run by the hourly health job.
--   4. Only a new record can be a free tournament: a real club can't be turned into one (it would be deleted).
--   5. Mission Control stops counting them as clubs.
--
-- Run after 20261224. Safe to run again.
-- ==============================================================================

CREATE OR REPLACE FUNCTION is_free_tournament(p_config JSONB) RETURNS BOOLEAN AS $$
    SELECT COALESCE(p_config ->> 'kind', '') = 'event';
$$ LANGUAGE sql IMMUTABLE SET search_path = public;

-- ------------------------------------------------------------------------------
-- 1. When each one comes down. Service role and platform admins only (it has emails in it)
-- ------------------------------------------------------------------------------
-- Which date the organiser was warned about. A later change moves comes_down_at, so they're warned again.
CREATE TABLE IF NOT EXISTS free_tournament_warnings (
    club_id UUID PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
    comes_down_at TIMESTAMPTZ NOT NULL,
    warned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE free_tournament_warnings ENABLE ROW LEVEL SECURITY; -- no policies: service role only

CREATE OR REPLACE FUNCTION free_tournament_last_active(p_club_id UUID) RETURNS TIMESTAMPTZ AS $$
    SELECT GREATEST(c.created_at, c.updated_at,
        (SELECT MAX(GREATEST(t.created_at, t.updated_at, t.start_date, t.end_date)) FROM tournaments t WHERE t.club_id = c.id),
        (SELECT MAX(GREATEST(m.updated_at, m.match_date)) FROM matches m WHERE m.club_id = c.id),
        (SELECT MAX(p.created_at) FROM tournament_participants p JOIN tournaments t ON t.id = p.tournament_id WHERE t.club_id = c.id))
      FROM clubs c WHERE c.id = p_club_id;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION free_tournament_last_active(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION free_tournaments()
RETURNS TABLE (club_id UUID, name TEXT, slug TEXT, is_active BOOLEAN, created_at TIMESTAMPTZ, owner_email TEXT,
               teams BIGINT, games BIGINT, played BIGINT, last_active_at TIMESTAMPTZ, last_match_day TIMESTAMPTZ,
               comes_down_at TIMESTAMPTZ, warned_at TIMESTAMPTZ) AS $$
BEGIN
    IF COALESCE(auth.role(), '') <> 'service_role' AND NOT is_platform_admin() THEN
        RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT c.id, c.name::TEXT, c.slug::TEXT, c.is_active, c.created_at, u.email::TEXT,
           (SELECT COUNT(*) FROM tournament_participants p JOIN tournaments t ON t.id = p.tournament_id WHERE t.club_id = c.id),
           (SELECT COUNT(*) FROM matches m WHERE m.club_id = c.id),
           (SELECT COUNT(*) FROM matches m WHERE m.club_id = c.id AND m.status::TEXT = 'completed'),
           a.at,
           (SELECT MAX(GREATEST(t.start_date, t.end_date)) FROM tournaments t WHERE t.club_id = c.id),
           a.at + INTERVAL '15 days',
           w.warned_at
      FROM clubs c
      CROSS JOIN LATERAL (SELECT free_tournament_last_active(c.id) AS at) a
      LEFT JOIN auth.users u ON u.id = c.owner_id
      LEFT JOIN free_tournament_warnings w ON w.club_id = c.id AND w.comes_down_at = a.at + INTERVAL '15 days'
     WHERE is_free_tournament(c.config)
     ORDER BY a.at;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION free_tournaments() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION free_tournaments() TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 2. The date on the organiser's own screen (null for anyone else)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION free_tournament_comes_down(p_club_id UUID) RETURNS TIMESTAMPTZ AS $$
    SELECT free_tournament_last_active(c.id) + INTERVAL '15 days'
      FROM clubs c WHERE c.id = p_club_id AND is_free_tournament(c.config) AND is_club_admin(c.id);
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION free_tournament_comes_down(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION free_tournament_comes_down(UUID) TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. Delete. Members or payments mean it isn't just a free tournament, so those are left alone
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION purge_free_tournaments() RETURNS JSONB AS $$
DECLARE
    v_out JSONB;
BEGIN
    WITH gone AS (
        DELETE FROM clubs c
         USING free_tournament_warnings w
         WHERE w.club_id = c.id
           AND is_free_tournament(c.config)
           AND w.warned_at <= NOW() - INTERVAL '5 days'
           AND w.comes_down_at <= NOW()
           AND w.comes_down_at = free_tournament_last_active(c.id) + INTERVAL '15 days'
           AND NOT EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = c.id)
           AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.club_id = c.id)
        RETURNING c.id, c.name
    )
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name', name)), '[]'::jsonb) INTO v_out FROM gone;
    RETURN v_out;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION purge_free_tournaments() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION purge_free_tournaments() TO service_role;

-- ------------------------------------------------------------------------------
-- 4. kind = 'event' is set when the record is made and can only be taken off (starting a club), never added
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION keep_real_clubs_real() RETURNS TRIGGER AS $$
BEGIN
    IF is_free_tournament(NEW.config) AND NOT is_free_tournament(OLD.config) THEN
        NEW.config := NEW.config - 'kind';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;
DROP TRIGGER IF EXISTS clubs_free_tournament_one_way ON clubs;
CREATE TRIGGER clubs_free_tournament_one_way BEFORE UPDATE OF config ON clubs
    FOR EACH ROW EXECUTE FUNCTION keep_real_clubs_real();

-- ------------------------------------------------------------------------------
-- 5. Mission Control: not clubs. Edits the live functions in place, so nothing else in them changes.
--    A later migration that re-creates one of these must keep its is_free_tournament() filter.
-- ------------------------------------------------------------------------------
DO $do$
DECLARE
    v_fix RECORD;
    v_fn REGPROC;
    v_def TEXT;
    v_new TEXT;
BEGIN
    FOR v_fix IN SELECT * FROM (VALUES
        (1, 'get_platform_clubs', 'FROM clubs c(\s+)WHERE \(', 'FROM clubs c\1WHERE NOT is_free_tournament(c.config) AND ('),
        (2, 'get_platform_metrics', 'FROM clubs;', 'FROM clubs WHERE NOT is_free_tournament(config);'),
        (3, 'get_platform_metrics', 'FROM clubs(\s+)WHERE created_at >= v_since', 'FROM clubs\1WHERE NOT is_free_tournament(config) AND created_at >= v_since'),
        (4, 'get_platform_metrics', '(LEFT JOIN club_teams t ON t\.club_id = c\.id\s+)GROUP BY c\.id', '\1WHERE NOT is_free_tournament(c.config) GROUP BY c.id'),
        (5, 'get_platform_metrics', '(slug AS subtitle, created_at FROM clubs)(\s+)UNION ALL', '\1 WHERE NOT is_free_tournament(config)\2UNION ALL'),
        (6, 'get_platform_overview', 'FROM clubs WHERE (created_at >= v_(since|prev))', 'FROM clubs WHERE NOT is_free_tournament(config) AND \1'),
        (7, 'get_platform_overview', '(ON c\.id = u\.club_id) WHERE c\.is_active', '\1 WHERE NOT is_free_tournament(c.config) AND c.is_active'),
        (8, 'get_platform_overview', 'FROM clubs WHERE is_active', 'FROM clubs WHERE NOT is_free_tournament(config) AND is_active'),
        (9, 'get_platform_users', 'FROM clubs c WHERE c\.owner_id = tu\.id', 'FROM clubs c WHERE NOT is_free_tournament(c.config) AND c.owner_id = tu.id')
    ) AS f(n, fn, find, put) ORDER BY n
    LOOP
        SELECT p.oid::REGPROC, pg_get_functiondef(p.oid) INTO STRICT v_fn, v_def
          FROM pg_proc p WHERE p.pronamespace = 'public'::REGNAMESPACE AND p.proname = v_fix.fn;
        CONTINUE WHEN regexp_count(v_def, 'is_free_tournament') > 0 AND NOT v_def ~ v_fix.find;
        v_new := regexp_replace(v_def, v_fix.find, v_fix.put, 'g');
        IF v_new = v_def THEN
            RAISE EXCEPTION 'Could not update % (step %): its text has changed', v_fix.fn, v_fix.n;
        END IF;
        EXECUTE v_new;
    END LOOP;
END;
$do$;
