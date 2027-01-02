-- ==============================================================================
-- Migration: Year in review (a club's year as a story at /{club}/2026)
--
-- The story is worked out from records the app already keeps. This table holds, per club and year:
--   * settings: the cards and photos the admin turned off, and the photos they picked.
--   * report / published_at: the copy visitors see. No copy = not published.
-- Visitors never read the table: published_year_review() gives out the published copy only, and nothing
-- for a club that is closed or hidden from public view (clubs.config.private).
-- The app hides the Publish button until this has run.
--
-- Only adds things, and is safe to run more than once.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS year_reviews (
    club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    year INTEGER NOT NULL CHECK (year BETWEEN 2000 AND 2099),
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    report JSONB,
    published_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (club_id, year),
    CONSTRAINT year_reviews_settings CHECK (jsonb_typeof(settings) = 'object' AND pg_column_size(settings) < 60000),
    CONSTRAINT year_reviews_report CHECK (
        (report IS NULL AND published_at IS NULL)
        OR (jsonb_typeof(report) = 'object' AND published_at IS NOT NULL AND pg_column_size(report) < 100000)
    )
);

ALTER TABLE year_reviews ENABLE ROW LEVEL SECURITY;

-- The News area ('content'): whoever publishes the club's stories publishes this one
DROP POLICY IF EXISTS "Content read" ON year_reviews;
CREATE POLICY "Content read" ON year_reviews FOR SELECT TO authenticated
    USING (has_club_perm(club_id, '{content}', 'view'));

DROP POLICY IF EXISTS "Content insert" ON year_reviews;
CREATE POLICY "Content insert" ON year_reviews FOR INSERT TO authenticated
    WITH CHECK (has_club_perm(club_id, '{content}', 'edit'));

DROP POLICY IF EXISTS "Content update" ON year_reviews;
CREATE POLICY "Content update" ON year_reviews FOR UPDATE TO authenticated
    USING (has_club_perm(club_id, '{content}', 'edit'))
    WITH CHECK (has_club_perm(club_id, '{content}', 'edit'));

REVOKE ALL ON year_reviews FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON year_reviews TO authenticated;

-- A club's published story for one year, or its latest one when no year is given
CREATE OR REPLACE FUNCTION published_year_review(p_club UUID, p_year INTEGER DEFAULT NULL)
RETURNS JSONB
AS $$
    SELECT jsonb_build_object('year', r.year, 'published_at', r.published_at, 'report', r.report)
      FROM year_reviews r
      JOIN clubs c ON c.id = r.club_id
     WHERE r.club_id = p_club
       AND (p_year IS NULL OR r.year = p_year)
       AND r.report IS NOT NULL
       AND c.is_active
       AND COALESCE(c.config ->> 'private', 'false') <> 'true'
     ORDER BY r.year DESC
     LIMIT 1;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION published_year_review(UUID, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION published_year_review(UUID, INTEGER) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
