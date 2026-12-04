-- ==============================================================================
-- Migration: one sponsor list for every age group of a tournament
-- Date: 2026-12-04
--
-- Each age group is its own tournament row (parent_id points at the first one). Until now a sponsor
-- belonged to one age group, so the host added it again in each. From now on the admin saves sponsors
-- on the first age group, and age_group_ids says where each one shows:
--   NULL            every age group, including ones added later
--   {id, id, ...}   only these age groups (tournament ids)
-- Older rows on another age group (tournament_id = that age group, age_group_ids NULL) keep showing
-- in that age group only; editing one moves it onto the first age group.
--
-- So nothing changes on the live pages, sponsors already on the first age group of a tournament that
-- has other age groups are set to show in the first age group only (as they do today). This runs once,
-- when the column is added, so running the file again never touches sponsors set to "All age groups".
--
-- Until this runs the admin keeps one list per age group, as before.
--
-- Safe to run more than once.
-- ==============================================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'tournament_sponsors' AND column_name = 'age_group_ids'
    ) THEN
        ALTER TABLE tournament_sponsors ADD COLUMN age_group_ids UUID[];

        UPDATE tournament_sponsors s
        SET age_group_ids = ARRAY[s.tournament_id]
        WHERE s.age_group_ids IS NULL
          AND EXISTS (SELECT 1 FROM tournaments kid WHERE kid.parent_id = s.tournament_id);
    END IF;
END $$;

-- An empty list would hide the sponsor everywhere: the admin form asks for at least one age group
ALTER TABLE tournament_sponsors DROP CONSTRAINT IF EXISTS tournament_sponsors_age_groups_not_empty;
ALTER TABLE tournament_sponsors ADD CONSTRAINT tournament_sponsors_age_groups_not_empty
    CHECK (age_group_ids IS NULL OR cardinality(age_group_ids) > 0);
