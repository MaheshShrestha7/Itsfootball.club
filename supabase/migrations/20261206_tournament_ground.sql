-- ==============================================================================
-- Tournaments linked to a ground in the grounds directory (2026-12-07)
--
--   tournaments.ground_id   the ground the cup is played at, picked with the same "Ground guide"
--                           search as fixtures. The free-text venue stays what screens show; the link
--                           adds "Getting there" (directions, parking, council wet-weather) to the
--                           public cup page, and new cup games are linked to the same ground.
--
-- Run after 20261109_grounds.sql. Safe to run again.
-- ==============================================================================

ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS ground_id UUID REFERENCES grounds(id) ON DELETE SET NULL;
