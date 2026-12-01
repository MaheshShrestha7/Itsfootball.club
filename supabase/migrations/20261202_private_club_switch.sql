-- Mission Control's "Hide from public view" (clubs.config.private) and "Test club" (clubs.config.hidden) switches
-- belong to platform admins. A club's own admins save clubs.config too (Branding: time zone, socials), so a copy
-- loaded before the switch changed could quietly undo it. Any signed-in change to either key from someone who
-- isn't a platform admin is dropped; the rest of their save still goes through.
-- Mission Control and the server use the service role (no signed-in user), so they pass.
-- The switch works without this migration; this only stops a club save from undoing it. Safe to run more than once.

CREATE OR REPLACE FUNCTION keep_visibility_switches_for_platform()
RETURNS TRIGGER AS $$
DECLARE
    k TEXT;
BEGIN
    IF auth.uid() IS NOT NULL AND NOT is_platform_admin() THEN
        FOREACH k IN ARRAY ARRAY['private', 'hidden'] LOOP
            IF (NEW.config -> k) IS DISTINCT FROM (OLD.config -> k) THEN
                IF OLD.config ? k THEN
                    NEW.config := jsonb_set(COALESCE(NEW.config, '{}'::jsonb), ARRAY[k], OLD.config -> k);
                ELSE
                    NEW.config := COALESCE(NEW.config, '{}'::jsonb) - k;
                END IF;
            END IF;
        END LOOP;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS clubs_visibility_switches_platform_only ON clubs;
CREATE TRIGGER clubs_visibility_switches_platform_only
    BEFORE UPDATE OF config ON clubs
    FOR EACH ROW EXECUTE FUNCTION keep_visibility_switches_for_platform();
