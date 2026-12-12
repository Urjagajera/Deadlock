CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  share_slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL DEFAULT 'My hackathons',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE hackathons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  source_url TEXT,
  name TEXT NOT NULL,
  organizer TEXT,
  source_timezone TEXT,
  team_size_max INTEGER,
  eligibility TEXT,
  prizes TEXT,
  extracted JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'interested'
    CHECK (status IN ('interested','registered','building','submitted','dropped')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- at_utc is NULL when the page gave no time zone ("zone unknown"):
-- local_datetime keeps the time as written, and clash checks skip the row.
CREATE TABLE deadlines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  hackathon_id UUID REFERENCES hackathons(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN
    ('registration','submission','judging','results','event_start','event_end','personal')),
  label TEXT NOT NULL,
  local_datetime TEXT NOT NULL,
  timezone TEXT,
  at_utc TIMESTAMPTZ,
  source_text TEXT,
  confidence TEXT CHECK (confidence IN ('high','medium','low'))
);

CREATE TABLE checklist_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hackathon_id UUID NOT NULL REFERENCES hackathons(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX deadlines_board_time_idx ON deadlines (board_id, at_utc);
CREATE INDEX hackathons_board_idx ON hackathons (board_id);
CREATE INDEX checklist_hackathon_idx ON checklist_items (hackathon_id);

-- Overrides for netlify/lib/config.ts. Empty by default: a row here wins over
-- the env var and the built-in default, and takes effect without a redeploy.
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- One row per model call, for rate limits (per board, per IP, global per day).
CREATE TABLE extract_log (
  id BIGSERIAL PRIMARY KEY,
  board_id UUID,
  ip_hash TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX extract_log_time_idx ON extract_log (created_at);

-- Cache of model output by URL, so the same link within 24h costs nothing.
CREATE TABLE extract_cache (
  url TEXT PRIMARY KEY,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
