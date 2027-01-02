-- Fair game time: one sub plan per game (who starts, who swaps when), made in the Lineup Workbench and
-- followed in Match Centre, plus 4v4 and 5v5 line-ups in the Lineup Workbench.
-- Staff only: players and parents never read it. The app hides Sub plan until this has run.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS match_sub_plans (
    match_id UUID PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    plan JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT match_sub_plans_size CHECK (jsonb_typeof(plan) = 'object' AND pg_column_size(plan) < 100000)
);
CREATE INDEX IF NOT EXISTS idx_match_sub_plans_club ON match_sub_plans(club_id);
ALTER TABLE match_sub_plans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read" ON match_sub_plans;
CREATE POLICY "Staff read" ON match_sub_plans FOR SELECT TO authenticated
    USING (has_club_perm(club_id, '{lineup,match-center}', 'view'));

-- Whoever runs the game in Match Centre keeps the plan up to date, so either area may write.
-- The row must belong to the club that owns the fixture.
DROP POLICY IF EXISTS "Staff insert" ON match_sub_plans;
CREATE POLICY "Staff insert" ON match_sub_plans FOR INSERT TO authenticated
    WITH CHECK (has_club_perm(club_id, '{lineup,match-center}', 'edit')
                AND EXISTS (SELECT 1 FROM matches m WHERE m.id = match_id AND m.club_id = match_sub_plans.club_id));

DROP POLICY IF EXISTS "Staff update" ON match_sub_plans;
CREATE POLICY "Staff update" ON match_sub_plans FOR UPDATE TO authenticated
    USING (has_club_perm(club_id, '{lineup,match-center}', 'edit'))
    WITH CHECK (has_club_perm(club_id, '{lineup,match-center}', 'edit')
                AND EXISTS (SELECT 1 FROM matches m WHERE m.id = match_id AND m.club_id = match_sub_plans.club_id));

REVOKE ALL ON match_sub_plans FROM anon;
GRANT SELECT, INSERT, UPDATE ON match_sub_plans TO authenticated;

-- Undo in Match Centre. Deleting from the match log needed Full access, so for a coach with Edit (the Youth
-- Coach role) Undo looked done but the goal or sub came back on the next load. While a game is on, whoever
-- can log and change its events can now take one off as well. Finished games still need Full.
DROP POLICY IF EXISTS "Staff undo" ON match_events;
CREATE POLICY "Staff undo" ON match_events FOR DELETE TO authenticated
    USING (has_club_perm(club_id, '{match-center}', 'edit')
           AND EXISTS (SELECT 1 FROM matches m WHERE m.id = match_events.match_id AND m.club_id = match_events.club_id
                                                 AND m.status IN ('live', 'halftime')));

ALTER TABLE draft_lineups DROP CONSTRAINT IF EXISTS draft_lineups_format_check;
ALTER TABLE draft_lineups ADD CONSTRAINT draft_lineups_format_check
    CHECK (format IN ('11v11', '9v9', '7v7', '5v5', '4v4'));

NOTIFY pgrst, 'reload schema';
