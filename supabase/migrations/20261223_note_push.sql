-- ==============================================================================
-- Migration: a phone notification to the parent when a coach sends a note home
-- Date: 2026-12-23
--
--   push_subscriptions.user_id  the signed-in person who turned notifications on for this device
--                               (NULL for fans following without an account, as before)
--   player_notes.pushed_at      when the parent's phones were told about the note, so it's told once
--   take_note_pushes()          marks the coach's just-sent notes as pushed and returns each guardian
--                               device to tell. Service role only (/api/push/notes).
-- The lock screen gets the coach's name and the child's first name, never the note itself.
-- Only adds things, and is safe to run more than once.
-- ==============================================================================

ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_id) WHERE user_id IS NOT NULL;

ALTER TABLE player_notes ADD COLUMN IF NOT EXISTS pushed_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION take_note_pushes(p_author UUID, p_event_id UUID, p_match_id UUID, p_member_ids UUID[])
RETURNS TABLE (endpoint TEXT, p256dh TEXT, auth TEXT, member_id UUID, club_slug TEXT, club_name TEXT, child TEXT, author_name TEXT) AS $$
    WITH n AS (
        UPDATE player_notes pn SET pushed_at = NOW()
         WHERE pn.author_id = p_author
           AND pn.member_id = ANY(p_member_ids)
           AND (pn.event_id = p_event_id OR pn.match_id = p_match_id)
           AND pn.pushed_at IS NULL AND pn.removed_at IS NULL
           AND pn.created_at > NOW() - INTERVAL '15 minutes'
        RETURNING pn.club_id, pn.member_id, pn.author_name
    )
    SELECT s.endpoint, s.p256dh, s.auth, n.member_id, c.slug, COALESCE(NULLIF(trim(c.short_name), ''), c.name),
           split_part(trim(m.full_name), ' ', 1), n.author_name
      FROM n
      JOIN club_members m ON m.id = n.member_id AND COALESCE(trim(m.guardian_email), '') <> ''
      JOIN clubs c ON c.id = n.club_id
      JOIN auth.users u ON lower(u.email) = lower(trim(m.guardian_email)) AND u.email_confirmed_at IS NOT NULL
      JOIN push_subscriptions s ON s.user_id = u.id AND s.club_id = n.club_id;
$$ LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION take_note_pushes(UUID, UUID, UUID, UUID[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION take_note_pushes(UUID, UUID, UUID, UUID[]) TO service_role;

NOTIFY pgrst, 'reload schema';
