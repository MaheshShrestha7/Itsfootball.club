-- ==============================================================================
-- Migration: The club playbook (Coach area)
--
-- A coach saves a tactics board (a corner routine, a press, a move in steps) to the club's playbook
-- and adds it to any later game's board. One row per club with the plays as JSON, like match_tactics.
--   * Staff with the Lineups area read it, and edit it with Edit. Players and the public never read it:
--     a club's set pieces are not for the other team.
-- The app hides the playbook until this has run.
--
-- Safe to run more than once. Only adds things.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS club_playbooks (
    club_id UUID PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
    boards JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- 30 plays of drawings and steps is well under this; it stops the column being used as a file store
    CONSTRAINT club_playbooks_boards_size CHECK (jsonb_typeof(boards) = 'array' AND pg_column_size(boards) < 600000)
);

ALTER TABLE club_playbooks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read" ON club_playbooks;
CREATE POLICY "Staff read" ON club_playbooks FOR SELECT
    USING (has_club_perm(club_id, '{lineup}', 'view'));

DROP POLICY IF EXISTS "Staff insert" ON club_playbooks;
CREATE POLICY "Staff insert" ON club_playbooks FOR INSERT
    WITH CHECK (has_club_perm(club_id, '{lineup}', 'edit'));

DROP POLICY IF EXISTS "Staff update" ON club_playbooks;
CREATE POLICY "Staff update" ON club_playbooks FOR UPDATE
    USING (has_club_perm(club_id, '{lineup}', 'edit'))
    WITH CHECK (has_club_perm(club_id, '{lineup}', 'edit'));

DROP POLICY IF EXISTS "Staff delete" ON club_playbooks;
CREATE POLICY "Staff delete" ON club_playbooks FOR DELETE
    USING (has_club_perm(club_id, '{lineup}', 'full'));

GRANT SELECT, INSERT, UPDATE, DELETE ON club_playbooks TO authenticated;

NOTIFY pgrst, 'reload schema';
