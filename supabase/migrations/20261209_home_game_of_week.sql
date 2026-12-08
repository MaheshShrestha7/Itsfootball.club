-- ==============================================================================
-- Migration: the home page's Game of the week (HP-2, home page scores redesign 2026-12-08)
-- Date: 2026-12-08
--
-- itsfootball.club's home page shows one game big, with its score and goal timeline. A platform
-- admin picks it in Mission Control -> Matchday (the star on a game). In-house games can't be picked.
-- Until this runs, or while nothing is picked, the home page leaves that card out.
--
-- platform_home_demo.gotw_match_id  the picked game (cleared if the game is deleted). Anyone can read it.
-- platform_set_home_gotw            Super admins and Operators only. NULL clears it.
-- Safe to run more than once.
-- ==============================================================================

ALTER TABLE platform_home_demo ADD COLUMN IF NOT EXISTS gotw_match_id UUID REFERENCES matches(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION platform_set_home_gotw(p_match_id UUID)
RETURNS VOID AS $$
BEGIN
    IF NOT COALESCE(is_platform_operator(), FALSE) THEN
        RAISE EXCEPTION 'Only platform Operators can choose the Game of the week';
    END IF;
    IF p_match_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM matches m JOIN clubs c ON c.id = m.club_id
        WHERE m.id = p_match_id AND c.is_active AND COALESCE(m.match_type, '') <> 'internal'
    ) THEN
        RAISE EXCEPTION 'Pick a club or cup game of an active club';
    END IF;
    INSERT INTO platform_home_demo (id, gotw_match_id, updated_at, updated_by)
    VALUES (TRUE, p_match_id, NOW(), auth.uid())
    ON CONFLICT (id) DO UPDATE SET gotw_match_id = EXCLUDED.gotw_match_id, updated_at = NOW(), updated_by = auth.uid();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION platform_set_home_gotw(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION platform_set_home_gotw(UUID) TO authenticated;
