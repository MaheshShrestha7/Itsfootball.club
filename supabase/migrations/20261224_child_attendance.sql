-- A parent's "season so far" for each child: training sessions held for the child's teams and how many
-- they came to, one row per season. The roll (gate_scans) stays staff-only; this hands a guardian, or the
-- member themselves, only their own counts. Games, goals and ClubScore come from tables parents can
-- already read. The family view hides the training line until this runs. Safe to run more than once.

CREATE OR REPLACE FUNCTION child_attendance(p_club_id UUID, p_member_id UUID)
RETURNS TABLE (season TEXT, sessions INTEGER, attended INTEGER, last_attended TIMESTAMPTZ) AS $$
BEGIN
    IF NOT (is_guardian_of(p_member_id, p_club_id) OR p_member_id IS NOT DISTINCT FROM my_member_id(p_club_id)) THEN
        RAISE EXCEPTION 'You can only see your own family''s training' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    WITH here AS (
        SELECT DISTINCT g.event_id FROM gate_scans g
         WHERE g.club_id = p_club_id AND g.member_id = p_member_id AND g.scan_type = 'event_checkin' AND g.valid
    ),
    held AS (
        -- Sessions already started: club-wide ones, ones for the child's teams, and any they were ticked at.
        -- shortcut: "for the child's teams" uses today's teams, so a session from a team they've left counts
        -- only if they came; keep team history if parents ask about old seasons.
        SELECT e.id, e.start_time, COALESCE(e.season, club_current_season(p_club_id))::TEXT AS season,
               (e.id IN (SELECT event_id FROM here)) AS came
          FROM events e
         WHERE e.club_id = p_club_id AND e.category = 'training' AND e.start_time <= NOW()
           AND (e.team_id IS NULL
                OR e.team_id IN (SELECT tm.team_id FROM club_team_members tm
                                  WHERE tm.member_id = p_member_id AND tm.club_id = p_club_id AND tm.is_active)
                OR e.id IN (SELECT event_id FROM here))
    )
    SELECT h.season, COUNT(*)::INTEGER, COUNT(*) FILTER (WHERE h.came)::INTEGER, MAX(h.start_time) FILTER (WHERE h.came)
      FROM held h
     GROUP BY h.season;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION child_attendance(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION child_attendance(UUID, UUID) TO authenticated;
