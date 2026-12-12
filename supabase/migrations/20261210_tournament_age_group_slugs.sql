-- Age group addresses: /{club}/tournaments/bahari-cup-35-plus instead of bahari-cup-2026-12-12.
-- Each age group is its own tournaments row with the cup's name, so 20261203's slug clashed with the
-- main cup and fell back to the start date. Old addresses stay in previous_slugs and still open the page.
-- Safe to run more than once.

CREATE OR REPLACE FUNCTION assign_readable_slug()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  v_row JSONB := to_jsonb(NEW);
  -- An age group of a cup shares the cup's name, so its age group goes in the address (bahari-cup-35-plus)
  v_name TEXT := CASE WHEN TG_TABLE_NAME = 'events' THEN v_row->>'title'
    WHEN v_row->>'parent_id' IS NOT NULL AND COALESCE(v_row->>'age_group', '') <> '' THEN (v_row->>'name') || ' ' || (v_row->>'age_group')
    ELSE v_row->>'name' END;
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

DROP TRIGGER IF EXISTS tournaments_assign_slug ON tournaments;
CREATE TRIGGER tournaments_assign_slug
  BEFORE INSERT OR UPDATE OF name, start_date, slug, previous_slugs, age_group, parent_id ON tournaments
  FOR EACH ROW EXECUTE FUNCTION assign_readable_slug();

-- Give every existing age group its new address (the trigger keeps the old one in previous_slugs)
UPDATE tournaments SET slug = slug WHERE parent_id IS NOT NULL AND COALESCE(age_group, '') <> '';
