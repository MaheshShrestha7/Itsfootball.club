-- Unclaimed club profiles (Mission Control's "Show as unclaimed" switch, clubs.config.unclaimed).
-- An unclaimed club's pages show "Unclaimed club profile, Basic info only" with a "Claim or request removal"
-- link, and online joining is off (lib/public-tournaments.ts isUnclaimedClub, lib/club-features.ts featureOn).
--
--   1. Only Mission Control (the server's service role, no signed-in user) changes the switch. A club's own
--      Branding save carries clubs.config too, and a copy loaded before the switch changed could undo it,
--      so a signed-in change to config.unclaimed is dropped (the rest of the save goes through). That
--      includes platform admins, who own these clubs and also save them from the club admin pages.
--   2. Accepting an Owner or Club Admin invite clears it: someone from the club runs the site now.
--   3. Switched on once for the clubs set up by a platform admin that nobody from the club runs yet: the
--      owner is a platform admin who isn't a member of the club, and nobody has an admin grant.
-- The site works without this migration (the switch still saves); it adds the guard, the auto clear and the
-- first list. Safe to run more than once.

-- 1. Keep the switch for Mission Control
CREATE OR REPLACE FUNCTION keep_unclaimed_switch()
RETURNS TRIGGER AS $$
BEGIN
    IF auth.uid() IS NOT NULL
       AND COALESCE(current_setting('app.unclaimed_clear', true), '') <> 'on'
       AND (NEW.config -> 'unclaimed') IS DISTINCT FROM (OLD.config -> 'unclaimed') THEN
        IF OLD.config ? 'unclaimed' THEN
            NEW.config := jsonb_set(COALESCE(NEW.config, '{}'::jsonb), ARRAY['unclaimed'], OLD.config -> 'unclaimed');
        ELSE
            NEW.config := COALESCE(NEW.config, '{}'::jsonb) - 'unclaimed';
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS clubs_unclaimed_switch_platform_only ON clubs;
CREATE TRIGGER clubs_unclaimed_switch_platform_only
    BEFORE UPDATE OF config ON clubs
    FOR EACH ROW EXECUTE FUNCTION keep_unclaimed_switch();

-- 2. An accepted invite clears it
CREATE OR REPLACE FUNCTION clear_unclaimed_on_invite_accept()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.accepted_at IS NOT NULL AND OLD.accepted_at IS NULL THEN
        PERFORM set_config('app.unclaimed_clear', 'on', true);
        UPDATE clubs SET config = config - 'unclaimed'
         WHERE id = NEW.club_id AND config ? 'unclaimed';
        PERFORM set_config('app.unclaimed_clear', '', true);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS club_admin_invites_clear_unclaimed ON club_admin_invites;
CREATE TRIGGER club_admin_invites_clear_unclaimed
    AFTER UPDATE OF accepted_at ON club_admin_invites
    FOR EACH ROW EXECUTE FUNCTION clear_unclaimed_on_invite_accept();

-- 3. The first list (only clubs never switched either way)
UPDATE clubs c
   SET config = COALESCE(c.config, '{}'::jsonb) || '{"unclaimed": true}'::jsonb
 WHERE NOT (COALESCE(c.config, '{}'::jsonb) ? 'unclaimed')
   AND COALESCE(c.config ->> 'kind', '') <> 'event'
   AND EXISTS (SELECT 1 FROM platform_admins p WHERE p.user_id = c.owner_id)
   AND NOT EXISTS (SELECT 1 FROM club_members m WHERE m.club_id = c.id AND m.user_id = c.owner_id)
   AND NOT EXISTS (SELECT 1 FROM club_admin_grants g WHERE g.club_id = c.id);
