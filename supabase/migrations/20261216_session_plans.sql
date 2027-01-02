-- Simple session plans: what a coach will run at one training session (activities, minutes, what to bring).
-- Staff only: players and parents never read it. The app hides Session plan until this has run.
-- Only adds things, and is safe to run more than once.
CREATE TABLE IF NOT EXISTS session_plans (
    event_id UUID PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
    club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    plan JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT session_plans_size CHECK (jsonb_typeof(plan) = 'object' AND pg_column_size(plan) < 50000)
);
CREATE INDEX IF NOT EXISTS idx_session_plans_club ON session_plans(club_id);
ALTER TABLE session_plans ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_plans' AND policyname = 'Staff read') THEN
        CREATE POLICY "Staff read" ON session_plans FOR SELECT TO authenticated
            USING (has_club_perm(club_id, '{events}', 'view'));
    END IF;
    -- The row must belong to the club that owns the training session
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_plans' AND policyname = 'Staff insert') THEN
        CREATE POLICY "Staff insert" ON session_plans FOR INSERT TO authenticated
            WITH CHECK (has_club_perm(club_id, '{events}', 'edit')
                        AND EXISTS (SELECT 1 FROM events e WHERE e.id = event_id AND e.club_id = session_plans.club_id AND e.category = 'training'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'session_plans' AND policyname = 'Staff update') THEN
        CREATE POLICY "Staff update" ON session_plans FOR UPDATE TO authenticated
            USING (has_club_perm(club_id, '{events}', 'edit'))
            WITH CHECK (has_club_perm(club_id, '{events}', 'edit')
                        AND EXISTS (SELECT 1 FROM events e WHERE e.id = event_id AND e.club_id = session_plans.club_id AND e.category = 'training'));
    END IF;
END $$;

REVOKE ALL ON session_plans FROM anon;
GRANT SELECT, INSERT, UPDATE ON session_plans TO authenticated;

NOTIFY pgrst, 'reload schema';
