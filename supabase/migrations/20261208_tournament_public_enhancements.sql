-- ==============================================================================
-- Migration: Tournament public view enhancements
-- Date: 2026-12-08
--
--   * tournaments.notice_message / notice_kind / notice_updated_at:
--       Pinned matchday announcement banner shown on the public tournament page
--       and Clubhouse TV board (weather delays, pitch swaps, presentation times).
--   * tournaments.rules_info:
--       Structured matchday rules & practical info (substitutions, knockout draws,
--       offside, kit clashes, canteen/BBQ, parking, extra competition rules).
--   * media_gallery.tournament_id:
--       Direct link from gallery photos to a tournament for the public Photos tab.
--       Deleting the tournament keeps the photos and clears the link.
--
-- Safe to run more than once.
-- ==============================================================================

ALTER TABLE tournaments
  ADD COLUMN IF NOT EXISTS notice_message TEXT,
  ADD COLUMN IF NOT EXISTS notice_kind VARCHAR(20),
  ADD COLUMN IF NOT EXISTS notice_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rules_info JSONB;

ALTER TABLE media_gallery
  ADD COLUMN IF NOT EXISTS tournament_id UUID REFERENCES tournaments(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_media_gallery_tournament
  ON media_gallery (tournament_id)
  WHERE tournament_id IS NOT NULL;
