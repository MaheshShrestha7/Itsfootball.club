-- ==============================================================================
-- Events linked to a ground in the grounds directory (2026-12-07)
--
--   events.ground_id   the ground a training session, trial, social or outside cup is at, picked with
--                      the same "Ground guide" search as fixtures. The free-text location stays what
--                      screens show; the link adds the ground name link and "Getting there"
--                      (directions, parking, council wet-weather) to the public event page.
--
-- Run after 20261109_grounds.sql. Safe to run again.
-- ==============================================================================

ALTER TABLE events ADD COLUMN IF NOT EXISTS ground_id UUID REFERENCES grounds(id) ON DELETE SET NULL;
