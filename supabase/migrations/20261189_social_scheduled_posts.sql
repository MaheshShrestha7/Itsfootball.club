-- ==============================================================================
-- Migration: Scheduled social auto-posts (Admin > Social media, phase 3)
--
--   * social_scheduled_posts: pre-rendered JPEGs queued by the browser for
--     future-scheduled triggers (Matchday, Events, Birthdays) so the hourly
--     Cloudflare Worker cron (/api/cron/social) can publish them to the club's
--     connected Facebook Page and Instagram without needing a browser open.
--   * Deduplication still lives in social_post_marks (status = 'posting' / 'shared' /
--     'skipped' / 'failed'). Once the cron claims and publishes a scheduled row, it
--     deletes the row from social_scheduled_posts.
--
-- Safe to run more than once.
-- ==============================================================================

CREATE TABLE IF NOT EXISTS social_scheduled_posts (
    club_id UUID NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
    post_key TEXT NOT NULL CHECK (post_key ~ '^[a-z]{3,10}:[A-Za-z0-9-]{1,64}(:[0-9]{4})?$'),
    trigger TEXT NOT NULL CHECK (trigger IN ('fixture', 'team', 'kickoff', 'halftime', 'fulltime', 'motm', 'event', 'birthday', 'welcome')),
    publish_at TIMESTAMPTZ NOT NULL,
    caption TEXT NOT NULL CHECK (char_length(caption) <= 2200),
    image_url TEXT NOT NULL CHECK (char_length(image_url) <= 2000),
    story BOOLEAN NOT NULL DEFAULT false,
    content_hash TEXT NOT NULL CHECK (char_length(content_hash) <= 128),
    caption_edited BOOLEAN NOT NULL DEFAULT false,
    status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
    created_by_name TEXT CHECK (created_by_name IS NULL OR char_length(created_by_name) <= 120),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (club_id, post_key)
);

CREATE INDEX IF NOT EXISTS social_scheduled_posts_due
    ON social_scheduled_posts (publish_at)
    WHERE status = 'scheduled';

ALTER TABLE social_scheduled_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Content read" ON social_scheduled_posts;
CREATE POLICY "Content read" ON social_scheduled_posts
    FOR SELECT USING (has_club_perm(club_id, '{content}', 'view'));
DROP POLICY IF EXISTS "Content insert" ON social_scheduled_posts;
CREATE POLICY "Content insert" ON social_scheduled_posts
    FOR INSERT WITH CHECK (has_club_perm(club_id, '{content}', 'edit'));
DROP POLICY IF EXISTS "Content update" ON social_scheduled_posts;
CREATE POLICY "Content update" ON social_scheduled_posts
    FOR UPDATE USING (has_club_perm(club_id, '{content}', 'edit'))
    WITH CHECK (has_club_perm(club_id, '{content}', 'edit'));
DROP POLICY IF EXISTS "Content delete" ON social_scheduled_posts;
CREATE POLICY "Content delete" ON social_scheduled_posts
    FOR DELETE USING (has_club_perm(club_id, '{content}', 'edit'));
