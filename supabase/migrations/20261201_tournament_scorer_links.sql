-- Delegated matchday pitch scorer magic links for hosted tournaments.
-- Allows club admins (with tournaments edit access) to create time-limited, pitch-scoped
-- scoring links so referees or pitch marshalls can log goals and full-time scores without
-- needing full club admin access. Public scoring requests go strictly through the server
-- API (app/api/tournament-scorer/route.ts) using the service role.

CREATE TABLE IF NOT EXISTS public.tournament_scorer_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tournament_id uuid NOT NULL REFERENCES public.tournaments(id) ON DELETE CASCADE,
  club_id uuid NOT NULL REFERENCES public.clubs(id) ON DELETE CASCADE,
  pitch_label text,
  label text NOT NULL,
  scorer_key text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS tournament_scorer_links_tournament_idx
  ON public.tournament_scorer_links (tournament_id);

CREATE INDEX IF NOT EXISTS tournament_scorer_links_key_idx
  ON public.tournament_scorer_links (scorer_key);

ALTER TABLE public.tournament_scorer_links ENABLE ROW LEVEL SECURITY;

-- No direct anon reads or writes: all scorer actions go through the rate-limited server API.
-- Club admins manage links via /api/admin/tournament-scorers.

-- Optional flag allowing club admins to pin a tournament to the itsfootball.club homepage top news slider
ALTER TABLE public.tournaments
  ADD COLUMN IF NOT EXISTS pin_to_home_slider boolean NOT NULL DEFAULT false;
