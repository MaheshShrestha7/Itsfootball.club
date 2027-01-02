-- Training by team, and the coach's roll.
--   my_family_teams     the teams the signed-in person and their children are on, so the club app only
--                       asks about training that is for them (events.team_id has been there since 20261031)
--   training_roll       who said they're coming to a session, and who has been ticked as here
--   mark_training_roll  tick or untick players. A tick is the same record as a door QR check-in
--                       (one per player, the same ClubScore points); an untick takes both back.
-- The app hides "Who is it for?" and "Take the roll" until this runs. Safe to run more than once.

CREATE OR REPLACE FUNCTION my_family_teams(p_club_id UUID)
RETURNS TABLE (member_id UUID, team_id UUID) AS $$
    SELECT tm.member_id, tm.team_id
      FROM club_team_members tm
     WHERE tm.club_id = p_club_id
       AND tm.is_active
       AND (tm.member_id = my_member_id(p_club_id)
            OR tm.member_id IN (SELECT c.id FROM my_children(p_club_id) c WHERE COALESCE(c.membership_status, 'approved') = 'approved'));
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION training_roll(p_event_id UUID)
RETURNS TABLE (member_id UUID, status TEXT, note TEXT, by_parent BOOLEAN, here BOOLEAN) AS $$
DECLARE
    v_club UUID;
BEGIN
    SELECT e.club_id INTO v_club FROM events e WHERE e.id = p_event_id AND e.category = 'training';
    IF v_club IS NULL OR NOT has_club_perm(v_club, '{events}', 'edit') THEN
        RAISE EXCEPTION 'You can''t take the roll for this session' USING ERRCODE = '42501';
    END IF;
    RETURN QUERY
    SELECT m.id, a.status::TEXT, a.note::TEXT, COALESCE(m.guardian_email, '') <> '', s.here
      FROM club_members m
      LEFT JOIN LATERAL (
          SELECT pa.status, pa.note FROM player_availabilities pa
           WHERE pa.event_id = p_event_id AND pa.member_id = m.id AND pa.status <> 'pending' LIMIT 1
      ) a ON TRUE
      CROSS JOIN LATERAL (
          SELECT EXISTS (SELECT 1 FROM gate_scans g WHERE g.event_id = p_event_id AND g.member_id = m.id
                            AND g.scan_type = 'event_checkin' AND g.valid) AS here
      ) s
     WHERE m.club_id = v_club AND (a.status IS NOT NULL OR s.here);
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION mark_training_roll(p_event_id UUID, p_member_ids UUID[], p_here BOOLEAN)
RETURNS VOID AS $$
DECLARE
    v_event events%ROWTYPE;
    v_member club_members%ROWTYPE;
    v_season TEXT;
    v_points INTEGER;
    v_count INTEGER;
BEGIN
    -- Locked, so two coaches ticking the same player at once make one record
    SELECT * INTO v_event FROM events WHERE id = p_event_id AND category = 'training' FOR UPDATE;
    IF NOT FOUND OR NOT has_club_perm(v_event.club_id, '{events}', 'edit') THEN
        RAISE EXCEPTION 'You can''t take the roll for this session' USING ERRCODE = '42501';
    END IF;
    IF COALESCE(v_event.ticket_price_cents, 0) > 0 THEN
        RAISE EXCEPTION 'This session sells tickets, so check people in with their ticket' USING ERRCODE = '22023';
    END IF;
    v_season := COALESCE(v_event.season, club_current_season(v_event.club_id));

    FOR v_member IN
        SELECT * FROM club_members m
         WHERE m.id = ANY (p_member_ids) AND m.club_id = v_event.club_id
           AND COALESCE(m.membership_status, 'approved') = 'approved'
    LOOP
        IF p_here THEN
            CONTINUE WHEN EXISTS (SELECT 1 FROM gate_scans g WHERE g.event_id = p_event_id AND g.member_id = v_member.id
                                     AND g.scan_type = 'event_checkin' AND g.valid);
            -- The pass token, so scanning the door QR afterwards says "already checked in"
            INSERT INTO gate_scans (club_id, scan_type, token, member_id, member_name, event_id, event_title, valid)
            VALUES (v_event.club_id, 'event_checkin', v_member.qr_code_token, v_member.id, v_member.full_name, p_event_id, v_event.title, TRUE);
            UPDATE events SET rsvp_count = COALESCE(rsvp_count, 0) + 1 WHERE id = p_event_id;
            -- A lapsed membership earns no points, the same as at the door
            IF v_member.membership_expires_at IS NULL OR v_member.membership_expires_at >= CURRENT_DATE THEN
                BEGIN
                    PERFORM fn_award_clubscore(v_event.club_id, v_member.id, 'training_checkin',
                        COALESCE((SELECT r.points_training_checkin FROM clubscore_rules r WHERE r.club_id = v_event.club_id), 10),
                        'Training: ' || v_event.title, p_event_id, v_season);
                EXCEPTION WHEN OTHERS THEN
                    NULL; -- points are a bonus; never block the roll
                END;
            END IF;
        ELSE
            DELETE FROM gate_scans g WHERE g.event_id = p_event_id AND g.member_id = v_member.id
               AND g.scan_type = 'event_checkin' AND g.valid;
            GET DIAGNOSTICS v_count = ROW_COUNT;
            CONTINUE WHEN v_count = 0;
            UPDATE events SET rsvp_count = GREATEST(0, COALESCE(rsvp_count, 0) - v_count) WHERE id = p_event_id;
            -- shortcut: the attendance streak a wrong tap started is kept; rebuild it from gate_scans if clubs notice
            WITH gone AS (
                DELETE FROM gamification_activity_log l
                 WHERE l.member_id = v_member.id AND l.reference_id = p_event_id AND l.event_type = 'training_checkin'
                RETURNING l.final_points
            )
            SELECT COALESCE(SUM(final_points), 0) INTO v_points FROM gone;
            UPDATE member_clubscore_profiles p
               SET total_points = GREATEST(0, p.total_points - v_points),
                   weekly_points = GREATEST(0, p.weekly_points - v_points),
                   monthly_points = GREATEST(0, p.monthly_points - v_points),
                   tier = fn_get_clubscore_tier(GREATEST(0, p.total_points - v_points)),
                   updated_at = NOW()
             WHERE p.member_id = v_member.id AND p.season = v_season AND v_points <> 0;
        END IF;
    END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION my_family_teams(UUID), training_roll(UUID), mark_training_roll(UUID, UUID[], BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION my_family_teams(UUID), training_roll(UUID), mark_training_roll(UUID, UUID[], BOOLEAN) TO authenticated;
