-- Notes home: a short note from a coach to one player's parent or guardian, after training or a game.
--   can_note_player        club admins, and the coaches, assistants and managers of a team the player is on
--   player_note_list       the players a coach can write to after one session or game
--   send_player_notes      sends them; the coach's name and the session's name are filled in here
--   take_back_player_note  the parent stops seeing it; the club keeps the record
--   mark_player_notes_read the parent has seen them
-- Only that child's parent or guardian, their team's coaches and club admins can read a note.
-- The app hides Notes home until this has run. Only adds things, and is safe to run more than once.
CREATE TABLE IF NOT EXISTS player_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    member_id UUID NOT NULL REFERENCES club_members(id) ON DELETE CASCADE,
    event_id UUID REFERENCES events(id) ON DELETE SET NULL,
    match_id UUID REFERENCES matches(id) ON DELETE SET NULL,
    about TEXT NOT NULL,
    about_at TIMESTAMPTZ NOT NULL,
    body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 500),
    author_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    author_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read_at TIMESTAMPTZ,
    removed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_player_notes_member ON player_notes(member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_player_notes_club ON player_notes(club_id);
-- One note for a player from one session or game, so a double tap can't send it twice
CREATE UNIQUE INDEX IF NOT EXISTS uq_player_notes_event ON player_notes(member_id, event_id) WHERE removed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_player_notes_match ON player_notes(member_id, match_id) WHERE removed_at IS NULL;
ALTER TABLE player_notes ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION can_note_player(p_member_id UUID, p_club_id UUID)
RETURNS BOOLEAN AS $$
    SELECT EXISTS (SELECT 1 FROM club_members m WHERE m.id = p_member_id AND m.club_id = p_club_id)
       AND (is_club_admin(p_club_id) OR (mfa_ok() AND EXISTS (
           SELECT 1
             FROM club_team_members player
             JOIN club_teams t ON t.id = player.team_id AND t.club_id = p_club_id
             JOIN club_team_members staff ON staff.team_id = t.id
             JOIN club_members me ON me.id = staff.member_id
            WHERE player.member_id = p_member_id AND player.team_role = 'player' AND player.is_active
              AND staff.team_role IN ('coach', 'assistant', 'manager')
              AND COALESCE(staff.is_active, TRUE)
              AND me.user_id = auth.uid()
              AND COALESCE(me.membership_status, 'approved') = 'approved'
              AND COALESCE(me.status, 'active') <> 'suspended')));
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'player_notes' AND policyname = 'Coaches read') THEN
        CREATE POLICY "Coaches read" ON player_notes FOR SELECT TO authenticated USING (can_note_player(member_id, club_id));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'player_notes' AND policyname = 'Guardians read') THEN
        CREATE POLICY "Guardians read" ON player_notes FOR SELECT TO authenticated
            USING (removed_at IS NULL AND is_guardian_of(member_id, club_id));
    END IF;
END $$;
-- Written only by the functions below
REVOKE ALL ON player_notes FROM anon, authenticated;
GRANT SELECT ON player_notes TO authenticated;

-- What a note is about: a training session that has started, or a finished game
CREATE OR REPLACE FUNCTION player_note_subject(p_event_id UUID, p_match_id UUID)
RETURNS TABLE (club_id UUID, team_id UUID, about TEXT, about_at TIMESTAMPTZ) AS $$
    SELECT e.club_id, e.team_id, e.title::TEXT, e.start_time
      FROM events e
     WHERE p_match_id IS NULL AND e.id = p_event_id AND e.category = 'training' AND e.start_time <= NOW()
    UNION ALL
    SELECT m.club_id, COALESCE(m.team_id, (SELECT t.id FROM club_teams t WHERE t.club_id = m.club_id AND t.is_default LIMIT 1)),
           'Game vs ' || COALESCE(NULLIF(trim(m.opponent_name), ''), CASE WHEN COALESCE(m.is_club_home, TRUE) THEN m.away_team_name ELSE m.home_team_name END),
           m.match_date::TIMESTAMPTZ
      FROM matches m
     WHERE p_event_id IS NULL AND m.id = p_match_id AND m.status = 'completed';
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION player_note_list(p_event_id UUID DEFAULT NULL, p_match_id UUID DEFAULT NULL)
RETURNS TABLE (member_id UUID, full_name TEXT, has_parent BOOLEAN, came BOOLEAN, note_id UUID, note TEXT, note_by TEXT, last_note_at TIMESTAMPTZ) AS $$
    SELECT p.id, p.full_name, p.has_parent, p.came, n.id, n.body, n.author_name,
           (SELECT MAX(o.created_at) FROM player_notes o WHERE o.member_id = p.id AND o.removed_at IS NULL AND o.id IS DISTINCT FROM n.id)
      FROM (
          SELECT m.id, m.full_name::TEXT AS full_name, COALESCE(trim(m.guardian_email), '') <> '' AS has_parent, s.team_id,
                 EXISTS (SELECT 1 FROM gate_scans g WHERE g.event_id = p_event_id AND g.member_id = m.id
                            AND g.scan_type = 'event_checkin' AND g.valid) AS came,
                 EXISTS (SELECT 1 FROM club_team_members tm WHERE tm.member_id = m.id AND tm.team_role = 'player' AND tm.is_active
                            AND (s.team_id IS NULL OR tm.team_id = s.team_id)) AS in_team
            FROM player_note_subject(p_event_id, p_match_id) s
            JOIN club_members m ON m.club_id = s.club_id
           WHERE COALESCE(m.membership_status, 'approved') = 'approved'
             AND COALESCE(m.status, 'active') <> 'alumni'
             AND can_note_player(m.id, s.club_id)
      ) p
      LEFT JOIN player_notes n ON n.member_id = p.id AND n.removed_at IS NULL
                              AND ((p_match_id IS NULL AND n.event_id = p_event_id) OR (p_event_id IS NULL AND n.match_id = p_match_id))
     WHERE p.in_team OR p.came
     ORDER BY p.full_name;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- p_notes: [{"member_id": "...", "body": "..."}]. Gives back the players whose note was sent.
CREATE OR REPLACE FUNCTION send_player_notes(p_event_id UUID, p_match_id UUID, p_notes JSONB)
RETURNS SETOF UUID AS $$
DECLARE
    v_subject RECORD;
    v_author TEXT;
BEGIN
    SELECT * INTO v_subject FROM player_note_subject(p_event_id, p_match_id);
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Notes can be sent once training has started or the game has finished' USING ERRCODE = '22023';
    END IF;
    IF jsonb_typeof(p_notes) IS DISTINCT FROM 'array' OR jsonb_array_length(p_notes) > 100 THEN
        RAISE EXCEPTION 'Too many notes at once' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1 FROM jsonb_to_recordset(p_notes) AS x(member_id UUID, body TEXT)
          LEFT JOIN club_members m ON m.id = x.member_id AND m.club_id = v_subject.club_id
         WHERE NOT can_note_player(x.member_id, v_subject.club_id) OR COALESCE(trim(m.guardian_email), '') = ''
    ) THEN
        RAISE EXCEPTION 'You can only send notes to the parents of players in your team' USING ERRCODE = '42501';
    END IF;
    SELECT m.full_name INTO v_author FROM club_members m
     WHERE m.club_id = v_subject.club_id AND m.user_id = auth.uid() AND COALESCE(trim(m.full_name), '') <> '' LIMIT 1;
    v_author := COALESCE(v_author, (SELECT c.name FROM clubs c WHERE c.id = v_subject.club_id));

    RETURN QUERY
    INSERT INTO player_notes AS n (club_id, member_id, event_id, match_id, about, about_at, body, author_id, author_name)
    SELECT v_subject.club_id, x.member_id, p_event_id, p_match_id, v_subject.about, v_subject.about_at, trim(x.body), auth.uid(), v_author
      FROM jsonb_to_recordset(p_notes) AS x(member_id UUID, body TEXT)
     WHERE COALESCE(trim(x.body), '') <> ''
    ON CONFLICT DO NOTHING
    RETURNING n.member_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION take_back_player_note(p_note_id UUID)
RETURNS BOOLEAN AS $$
    WITH gone AS (
        UPDATE player_notes SET removed_at = NOW()
         WHERE id = p_note_id AND removed_at IS NULL AND can_note_player(member_id, club_id)
           AND (author_id = auth.uid() OR is_club_admin(club_id))
        RETURNING 1)
    SELECT EXISTS (SELECT 1 FROM gone);
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION mark_player_notes_read(p_club_id UUID)
RETURNS VOID AS $$
    UPDATE player_notes SET read_at = NOW()
     WHERE club_id = p_club_id AND read_at IS NULL AND removed_at IS NULL AND is_guardian_of(member_id, club_id);
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION can_note_player(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION player_note_subject(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION player_note_list(UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION send_player_notes(UUID, UUID, JSONB) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION take_back_player_note(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION mark_player_notes_read(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION can_note_player(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION player_note_list(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION send_player_notes(UUID, UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION take_back_player_note(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION mark_player_notes_read(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
