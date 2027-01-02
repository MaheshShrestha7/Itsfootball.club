// Columns sent to Supabase for each synced table (generated from lib/supabase/types.ts).
// Client-only fields (e.g. member passwords / magic tokens) are intentionally NOT listed so they
// are never written to the database.
export const TABLE_COLUMNS: Record<string, string[]> = {
  clubs: ['id', 'owner_id', 'slug', 'name', 'short_name', 'motto', 'founded_year', 'logo_url', 'banner_url', 'slider_images', 'hero_pinned_items', 'primary_color', 'secondary_color', 'accent_color', 'stadium_name', 'stadium_address', 'stadium_lat', 'stadium_lng', 'stadium_capacity', 'stadium_pitch_type', 'stadium_parking_info', 'contact_email', 'contact_phone', 'custom_domain', 'previous_slugs', 'current_season_id', 'config', 'app_icons', 'junior_includes_u18', 'welfare_officer_name', 'welfare_officer_email', 'welfare_officer_phone', 'about_story', 'is_active', 'created_at', 'updated_at'],
  club_members: ['id', 'club_id', 'user_id', 'first_name', 'last_name', 'full_name', 'email', 'phone', 'role', 'roles', 'player_position', 'secondary_positions', 'jersey_number', 'photo_url', 'date_of_birth', 'nationality', 'preferred_foot', 'height_cm', 'weight_kg', 'status', 'membership_status', 'applied_at', 'reviewed_at', 'reviewed_by', 'rejection_reason', 'application_notes', 'emergency_contact', 'qr_code_token', 'membership_tier', 'membership_expires_at', 'is_executive', 'executive_title', 'executive_bio', 'executive_order', 'executive_season', 'guardian_name', 'guardian_email', 'guardian_phone', 'photo_consent', 'safeguarding_check_type', 'safeguarding_check_date', 'safeguarding_check_expiry_date', 'fee_waived_at', 'fee_waived_by', 'fee_waiver_reason', 'created_at', 'updated_at'],
  player_stats: ['id', 'club_id', 'member_id', 'season', 'appearances', 'minutes_played', 'goals', 'assists', 'clean_sheets', 'yellow_cards', 'red_cards', 'motm_awards'],
  matches: ['id', 'club_id', 'title', 'match_type', 'competition', 'season', 'opponent_name', 'opponent_short_name', 'home_team_name', 'away_team_name', 'home_team_logo', 'away_team_logo', 'is_club_home', 'match_date', 'match_time', 'venue', 'match_flyer_url', 'description', 'status', 'featured_on_hero', 'door_qr_checkin_enabled', 'checkin_count', 'home_score', 'away_score', 'current_minute', 'is_paused', 'added_time', 'period', 'home_formation', 'away_formation', 'home_lineup_coords', 'away_lineup_coords', 'period_started_at', 'match_format', 'half_minutes', 'is_audited', 'audited_at', 'alerts_muted', 'tournament_id', 'tournament_stage', 'tournament_group', 'tournament_round', 'tournament_match_number', 'home_team_source', 'away_team_source', 'home_penalty_score', 'away_penalty_score', 'winner_side', 'next_match_id', 'next_match_slot', 'team_id', 'ground_id', 'pitch_label', 'meet_time', 'kit', 'bench_member_ids', 'event_id', 'opponent_club_id', 'opponent_team_id', 'created_at'],
  match_events: ['id', 'match_id', 'club_id', 'minute', 'added_minute', 'event_type', 'team_side', 'player_name', 'assist_player_name', 'detail_text', 'logged_via', 'created_at'],
  events: ['id', 'club_id', 'title', 'description', 'category', 'season', 'start_time', 'end_time', 'location', 'max_capacity', 'rsvp_count', 'is_public', 'door_qr_checkin_enabled', 'ticket_price_cents', 'ticket_member_price_cents', 'flyer_url', 'completed_at', 'completed_by_name', 'cup_finish', 'cup_winner', 'writeup_note', 'cup_format', 'created_at',
    // Migration 20261207: only sent once the app has seen the column (useEventGroundReady)
    'ground_id',
    // Sent once training by team is on (migration 20261213, useFamilyTeams)
    'team_id'],
  sponsors: ['id', 'club_id', 'event_id', 'name', 'logo_url', 'website_url', 'tier', 'label', 'size_scale', 'display_order', 'is_active', 'contact_name', 'contact_email', 'contact_phone', 'package_value', 'package_status', 'season', 'ends_on', 'link_sent_at', 'pending_logo_url', 'pending_website_url', 'pending_sent_at', 'package_id'],
  news_articles: ['id', 'club_id', 'title', 'slug', 'summary', 'content', 'cover_image_url', 'video_embed_url', 'author_name', 'tags', 'is_featured', 'published_at'],
  media_gallery: ['id', 'club_id', 'title', 'media_type', 'media_url', 'thumbnail_url', 'album_name', 'is_album_cover', 'event_id', 'created_at'],
  member_clubscore_profiles: ['id', 'club_id', 'member_id', 'season', 'total_points', 'weekly_points', 'monthly_points', 'current_streak', 'highest_streak', 'tier', 'badges', 'last_activity_date', 'streak_updated_at', 'created_at', 'updated_at'],
  gamification_activity_log: ['id', 'club_id', 'member_id', 'event_type', 'points_awarded', 'multiplier', 'final_points', 'description', 'reference_id', 'created_by', 'created_at'],
  clubscore_rules: ['id', 'club_id', 'points_training_checkin', 'points_social_checkin', 'points_match_appearance', 'points_goal_forward', 'points_goal_midfielder', 'points_goal_defender', 'points_assist', 'points_clean_sheet_gk_def', 'points_motm', 'points_yellow_card_penalty', 'points_red_card_penalty', 'streak_multiplier_3w', 'streak_multiplier_5w', 'streak_multiplier_10w', 'is_active'],
  player_availabilities: ['id', 'club_id', 'match_id', 'event_id', 'member_id', 'status', 'note', 'response_token', 'responded_at', 'created_at', 'updated_at'],
  draft_lineups: ['id', 'club_id', 'match_id', 'format', 'formation', 'lineup_coords', 'bench_member_ids', 'tactical_notes', 'is_published', 'published_at', 'created_at', 'updated_at'],
  club_seasons: ['id', 'club_id', 'name', 'start_date', 'end_date', 'is_current', 'status', 'notes', 'created_at', 'updated_at'],
  member_messages: ['id', 'club_id', 'member_id', 'sender_type', 'sender_name', 'sender_email', 'subject', 'category', 'content', 'is_read', 'created_at'],
  club_teams: ['id', 'club_id', 'name', 'short_name', 'slug', 'team_type', 'age_group', 'gender', 'is_junior', 'hide_public_scores', 'match_format', 'half_minutes', 'open_to_friendlies', 'color', 'logo_url', 'description', 'sort_order', 'is_default', 'is_active', 'created_at', 'updated_at'],
  club_team_members: ['id', 'club_id', 'team_id', 'member_id', 'team_role', 'jersey_number', 'is_active', 'created_at'],
  internal_teams: ['id', 'club_id', 'name', 'short_name', 'color', 'logo_url', 'cover_url', 'captain_id', 'coach_name', 'player_ids', 'created_at', 'updated_at'],
  tournaments: ['id', 'club_id', 'name', 'slug', 'season', 'format', 'status', 'points_win', 'points_draw', 'points_loss', 'group_count', 'teams_advancing_per_group', 'has_third_place_match', 'start_date', 'end_date', 'venue', 'description', 'banner_url', 'created_at', 'updated_at',
    // Migration 20261180: only sent once the app has seen the columns (useHostedTournamentsReady)
    'parent_id', 'age_group', 'is_junior', 'match_minutes', 'pitches', 'day_end_time', 'entry_fee_cents', 'entry_deadline', 'max_squad', 'team_info', 'event_id',
    // Migration 20261181: only sent once the app has seen the column (useTieBreakersReady)
    'tie_breakers',
    // Migration 20261185: only set once the app has seen the column (useKnockoutStartReady)
    'knockout_started_at',
    // Migration 20261194: only sent once the app has seen the columns (useTournamentLengthReady)
    'half_minutes', 'ko_half_minutes', 'final_half_minutes', 'ko_match_minutes', 'ko_break_minutes',
    // Migration 20261198: only sent once the app has seen the columns (useTournamentPrizesReady)
    'prizes', 'organiser_name', 'organiser_phone', 'organiser_email',
    // Migration 20261201: pin tournament to homepage top slider
    'pin_to_home_slider',
    // Migration 20261206: only sent once the app has seen the column (useTournamentGroundReady)
    'ground_id',
    // Migration 20261208: matchday notice and rules & matchday info
    'notice_message', 'notice_kind', 'notice_updated_at', 'rules_info'],
  tournament_participants: ['id', 'tournament_id', 'team_type', 'internal_team_id', 'name', 'short_name', 'logo_url', 'color', 'seed', 'group', 'secondary_color', 'manager_name', 'coach_name'],
  gate_scans: ['id', 'club_id', 'scan_type', 'token', 'member_id', 'member_name', 'event_id', 'event_title', 'match_id', 'match_title', 'valid', 'scanned_at'],
  contact_inquiries: ['id', 'club_id', 'sender_name', 'sender_email', 'sender_phone', 'inquiry_type', 'message', 'status', 'details', 'team_id', 'match_id', 'created_at'],
};
