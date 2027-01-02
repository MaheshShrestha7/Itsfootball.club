-- The pitch-side safety card: medical notes, parents and emergency contacts for one team's players.
-- Only that team's coaches, assistants, managers and physios, and club admins, get rows back (the same
-- people who can already read the medical notes, can_read_member_health); anyone else gets none.
-- The Safety card buttons stay hidden until this runs. Safe to run more than once.
CREATE OR REPLACE FUNCTION team_safety_card(p_team_id UUID)
RETURNS TABLE (member_id UUID, full_name TEXT, guardian_name TEXT, guardian_phone TEXT, emergency_contact TEXT, medical_notes TEXT) AS $$
    SELECT m.id, m.full_name::TEXT, m.guardian_name::TEXT, m.guardian_phone::TEXT, m.emergency_contact::TEXT, h.medical_notes::TEXT
      FROM club_teams t
      JOIN club_team_members player ON player.team_id = t.id AND player.team_role = 'player' AND player.is_active
      JOIN club_members m ON m.id = player.member_id AND m.club_id = t.club_id
      LEFT JOIN club_member_health h ON h.member_id = m.id AND h.club_id = t.club_id
     WHERE t.id = p_team_id
       AND COALESCE(m.membership_status, 'approved') = 'approved'
       AND COALESCE(m.status, 'active') <> 'alumni'
       AND (is_club_admin(t.club_id) OR (mfa_ok() AND EXISTS (
           SELECT 1
             FROM club_team_members staff
             JOIN club_members me ON me.id = staff.member_id
            WHERE staff.team_id = t.id
              AND staff.team_role IN ('coach', 'assistant', 'manager', 'physio')
              AND COALESCE(staff.is_active, TRUE)
              AND me.user_id = auth.uid()
              AND COALESCE(me.membership_status, 'approved') = 'approved'
              AND COALESCE(me.status, 'active') <> 'suspended')))
     ORDER BY m.full_name;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION team_safety_card(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION team_safety_card(UUID) TO authenticated;
