-- ==============================================================================
-- Fixture opponents linked to their club on itsfootball.club (2026-12-04)
--
--   matches.opponent_club_id   the opponent's club, when it is on itsfootball.club. The admin picks it
--                              with "Find a club on itsfootball.club" on the fixture form. The public
--                              match page then links to their club page.
--   matches.opponent_team_id   which of their teams is playing. It starts the team picker on the
--                              other club's "Fixtures to add" card.
--
-- Putting the game on their site too reuses fixture_offers (migration 20261159): the offer is now
-- also made without a friendly invitation (inquiry_id stays empty).
--
-- Run after 20261159. Safe to run again.
-- ==============================================================================

ALTER TABLE matches ADD COLUMN IF NOT EXISTS opponent_club_id UUID REFERENCES clubs(id) ON DELETE SET NULL;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS opponent_team_id UUID REFERENCES club_teams(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_matches_opponent_club ON matches (opponent_club_id) WHERE opponent_club_id IS NOT NULL;

-- A club is never its own opponent, and the team must be one of the opponent club's teams
CREATE OR REPLACE FUNCTION check_opponent_club() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.opponent_club_id IS NULL OR NEW.opponent_club_id = NEW.club_id THEN
        NEW.opponent_club_id := NULL;
        NEW.opponent_team_id := NULL;
    ELSIF NEW.opponent_team_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM club_teams WHERE id = NEW.opponent_team_id AND club_id = NEW.opponent_club_id
    ) THEN
        NEW.opponent_team_id := NULL;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS matches_check_opponent_club ON matches;
CREATE TRIGGER matches_check_opponent_club BEFORE INSERT OR UPDATE OF opponent_club_id, opponent_team_id, club_id ON matches
    FOR EACH ROW EXECUTE FUNCTION check_opponent_club();

COMMENT ON COLUMN matches.opponent_club_id IS 'The opponent''s club on itsfootball.club, when linked from the fixture form';
COMMENT ON COLUMN matches.opponent_team_id IS 'Which of the opponent club''s teams is playing';
