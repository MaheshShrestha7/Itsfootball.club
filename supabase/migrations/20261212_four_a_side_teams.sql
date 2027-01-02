-- 4v4 teams (MiniRoos under 6 and under 7), which club_teams.match_format refused until now.
-- club_team_formats() tells the team form the database takes 4v4; until this runs the form keeps offering
-- 5v5 for those ages. Existing teams are not changed. Safe to run more than once.
ALTER TABLE club_teams DROP CONSTRAINT IF EXISTS club_teams_match_format_check;
ALTER TABLE club_teams ADD CONSTRAINT club_teams_match_format_check
    CHECK (match_format IN ('4v4', '5v5', '7v7', '9v9', '11v11'));

CREATE OR REPLACE FUNCTION club_team_formats()
RETURNS TEXT[] AS $$
    SELECT ARRAY['4v4', '5v5', '7v7', '9v9', '11v11'];
$$ LANGUAGE sql IMMUTABLE SET search_path = public;
REVOKE ALL ON FUNCTION club_team_formats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION club_team_formats() TO authenticated;
