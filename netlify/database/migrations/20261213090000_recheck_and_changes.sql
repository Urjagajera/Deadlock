-- Re-checking hackathon pages for changes.

-- A cheap fingerprint of the page's date/rule lines. If it is unchanged, the
-- page is not sent to the AI again.
ALTER TABLE hackathons ADD COLUMN page_fingerprint TEXT;
ALTER TABLE hackathons ADD COLUMN last_checked_at TIMESTAMPTZ;
ALTER TABLE hackathons ADD COLUMN last_changed_at TIMESTAMPTZ;

-- A date the user fixed by hand is never overwritten by a re-check.
ALTER TABLE deadlines ADD COLUMN edited BOOLEAN NOT NULL DEFAULT FALSE;

-- What a re-check found, shown as a feed on the board.
CREATE TABLE changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  hackathon_id UUID REFERENCES hackathons(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX changes_board_time_idx ON changes (board_id, created_at DESC);
CREATE INDEX hackathons_recheck_idx ON hackathons (last_checked_at) WHERE source_url IS NOT NULL;

-- Which AI calls were re-checks, so they can be counted apart from new links.
ALTER TABLE extract_log ADD COLUMN reason TEXT NOT NULL DEFAULT 'add';
