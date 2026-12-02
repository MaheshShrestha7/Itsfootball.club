-- Readable event and cup addresses: /{club}/events/hnfc-cup-2026 and /{club}/tournaments/hnfc-cup-2026
-- instead of the id. Same idea as match slugs (20261117_match_slugs.sql): the id address keeps working (it
-- redirects), and so does an old slug after a rename (previous_slugs). The slug is always worked out here:
-- events.slug is never sent by the app, and the value the app sends for tournaments.slug is replaced.
-- Safe to run more than once.

ALTER TABLE events ADD COLUMN IF NOT EXISTS slug TEXT;
ALTER TABLE events ADD COLUMN IF NOT EXISTS previous_slugs TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS previous_slugs TEXT[] NOT NULL DEFAULT '{}';

-- "HNFC Cup 2026" -> hnfc-cup-2026 ("St. George's" -> st-georges, "Café" -> cafe, "40+" -> 40-plus)
CREATE OR REPLACE FUNCTION readable_slug(name TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(NULLIF(trim(BOTH '-' FROM left(trim(BOTH '-' FROM regexp_replace(
    translate(regexp_replace(replace(lower(COALESCE(name, '')), '+', ' plus '), '[''’]', '', 'g'),
      'áàâäãåāéèêëēíìîïīóòôöõøōúùûüūçñýÿ', 'aaaaaaaeeeeeiiiiiooooooouuuuucnyy'),
    '[^a-z0-9]+', '-', 'g')), 80)), ''), 'event')
$$;

-- The slug for one row: its name; if another of the club's rows has that, the name and the day
-- (training-2026-12-05); then -2, -3. A rename keeps the old slug working through previous_slugs.
-- Shared by both triggers: TG_TABLE_NAME says which table, and the name/day columns differ.
CREATE OR REPLACE FUNCTION assign_readable_slug()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_row JSONB := to_jsonb(NEW);
  v_name TEXT := CASE WHEN TG_TABLE_NAME = 'events' THEN v_row->>'title' ELSE v_row->>'name' END;
  v_day TEXT := CASE WHEN TG_TABLE_NAME = 'events'
    THEN to_char((v_row->>'start_time')::timestamptz AT TIME ZONE 'Australia/Sydney', 'YYYY-MM-DD')
    ELSE left(v_row->>'start_date', 10) END;
  v_base TEXT := readable_slug(v_name);
  v_dated TEXT := v_base || COALESCE('-' || v_day, '');
  -- Setting slug to NULL asks for a fresh one (the backfill below); the old one isn't kept
  v_old TEXT := CASE WHEN TG_OP = 'UPDATE' AND NEW.slug IS NOT NULL THEN to_jsonb(OLD)->>'slug' END;
  v_slug TEXT;
  v_n INT := 1;
  v_taken BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.previous_slugs := COALESCE(OLD.previous_slugs, '{}');
    -- Same name (and day): keep the slug, including a -2 it already has
    IF v_old IS NOT NULL AND v_old ~ ('^(' || v_base || '|' || v_dated || ')(-[0-9]+)?$') THEN
      NEW.slug := v_old;
      RETURN NEW;
    END IF;
  ELSE
    NEW.previous_slugs := '{}';
  END IF;

  v_slug := v_base;
  LOOP
    EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I t WHERE t.club_id = $1 AND t.id <> $2 AND (t.slug = $3 OR $3 = ANY(t.previous_slugs)))', TG_TABLE_NAME)
      INTO v_taken USING NEW.club_id, NEW.id, v_slug;
    EXIT WHEN NOT v_taken;
    IF v_slug = v_base AND v_dated <> v_base THEN
      v_slug := v_dated;
    ELSE
      v_n := v_n + 1;
      v_slug := v_dated || '-' || v_n;
    END IF;
  END LOOP;

  IF v_old IS NOT NULL AND v_old <> v_slug THEN
    NEW.previous_slugs := array_append(array_remove(NEW.previous_slugs, v_old), v_old);
  END IF;
  NEW.previous_slugs := array_remove(NEW.previous_slugs, v_slug);
  NEW.slug := v_slug;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS events_assign_slug ON events;
CREATE TRIGGER events_assign_slug
  BEFORE INSERT OR UPDATE OF title, start_time, slug, previous_slugs ON events
  FOR EACH ROW EXECUTE FUNCTION assign_readable_slug();

DROP TRIGGER IF EXISTS tournaments_assign_slug ON tournaments;
CREATE TRIGGER tournaments_assign_slug
  BEFORE INSERT OR UPDATE OF name, start_date, slug, previous_slugs ON tournaments
  FOR EACH ROW EXECUTE FUNCTION assign_readable_slug();

-- Lookups by club and slug. Not unique on purpose, like matches: two saves at the same moment must never fail.
CREATE INDEX IF NOT EXISTS events_club_slug_idx ON events (club_id, slug);
CREATE INDEX IF NOT EXISTS events_previous_slugs_idx ON events USING gin (previous_slugs);
CREATE INDEX IF NOT EXISTS tournaments_previous_slugs_idx ON tournaments USING gin (previous_slugs);

-- Existing rows, oldest first, so the earlier of two same-name rows keeps the plain slug. Tournament slugs
-- the app made before ("hnfc-cup-4821") were never in a URL, so they are replaced, not kept as old slugs.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT id FROM events WHERE slug IS NULL ORDER BY created_at NULLS FIRST, id LOOP
    UPDATE events SET slug = NULL WHERE id = r.id;
  END LOOP;
  FOR r IN SELECT id FROM tournaments WHERE previous_slugs = '{}' ORDER BY created_at NULLS FIRST, id LOOP
    UPDATE tournaments SET slug = NULL WHERE id = r.id;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
