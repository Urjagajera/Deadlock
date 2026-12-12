-- Demo board, readable at /s/demo without using AI credits.
-- The board id is random (generated here), so the public repo never leaks its edit key.
-- "Winter Hacks" and "Global API Challenge" are made-up sample events.

INSERT INTO boards (share_slug, title) VALUES ('demo', 'Demo: my December hackathons');

WITH h AS (
  INSERT INTO hackathons (board_id, source_url, name, organizer, source_timezone, team_size_max,
                          eligibility, status, extracted)
  SELECT id, 'https://www.netlify.com/unwrapped/', 'Netlify Unwrapped, Week 2', 'Netlify',
         'America/Los_Angeles', 2,
         'Solo or teams of 2, aged 18+. The app must be new, built on or after 1 Dec.',
         'building', '{"seed": true}'::jsonb
  FROM boards WHERE share_slug = 'demo'
  RETURNING id, board_id
), d AS (
  INSERT INTO deadlines (board_id, hackathon_id, kind, label, local_datetime, timezone, at_utc, source_text, confidence)
  SELECT board_id, id, 'submission', 'Submission deadline', '2026-12-14T23:59', 'America/Los_Angeles',
         '2026-12-15T07:59:00Z', 'Dec 14, 11:59 PM PT', 'high' FROM h
)
INSERT INTO checklist_items (hackathon_id, text, position)
SELECT id, t.text, t.pos FROM h,
  (VALUES ('Live site URL on Netlify', 0),
          ('Uses AI Gateway or Netlify Database in a core feature', 1),
          ('Site stays live and free through 31 Dec', 2),
          ('Submit the form at netlify.com/unwrapped/submit', 3)) AS t(text, pos);

WITH h AS (
  INSERT INTO hackathons (board_id, name, organizer, source_timezone, team_size_max, status, extracted)
  SELECT id, 'Winter Hacks (sample)', 'Sample organizer', 'Asia/Kolkata', 4, 'registered', '{"seed": true}'::jsonb
  FROM boards WHERE share_slug = 'demo'
  RETURNING id, board_id
)
INSERT INTO deadlines (board_id, hackathon_id, kind, label, local_datetime, timezone, at_utc, source_text, confidence)
SELECT board_id, id, v.kind, v.label, v.local, 'Asia/Kolkata', v.at::timestamptz, v.src, 'high'
FROM h, (VALUES
  ('event_start', 'Hacking starts', '2026-12-17T09:00', '2026-12-17T03:30:00Z', '17 Dec, 9:00 AM IST'),
  ('event_end',   'Hacking ends',   '2026-12-20T18:00', '2026-12-20T12:30:00Z', '20 Dec, 6:00 PM IST')
) AS v(kind, label, local, at, src);

WITH h AS (
  INSERT INTO hackathons (board_id, name, organizer, source_timezone, team_size_max, status, extracted)
  SELECT id, 'Global API Challenge (sample)', 'Sample organizer', 'America/Los_Angeles', 4, 'interested', '{"seed": true}'::jsonb
  FROM boards WHERE share_slug = 'demo'
  RETURNING id, board_id
), d AS (
  INSERT INTO deadlines (board_id, hackathon_id, kind, label, local_datetime, timezone, at_utc, source_text, confidence)
  SELECT board_id, id, v.kind, v.label, v.local, 'America/Los_Angeles', v.at::timestamptz, v.src, 'high'
  FROM h, (VALUES
    ('registration', 'Registration closes', '2027-01-22T12:00', '2027-01-22T20:00:00Z', 'Jan 22, 12:00 PM PT'),
    ('submission',   'Submission deadline', '2027-01-25T17:00', '2027-01-26T01:00:00Z', 'Jan 25, 5:00 PM PT')
  ) AS v(kind, label, local, at, src)
)
INSERT INTO checklist_items (hackathon_id, text, position)
SELECT id, t.text, t.pos FROM h,
  (VALUES ('Public repo with licence', 0),
          ('Demo video under 3 minutes', 1),
          ('Project description', 2)) AS t(text, pos);

INSERT INTO deadlines (board_id, kind, label, local_datetime, timezone, at_utc, confidence)
SELECT id, 'personal', 'SSIP proposal due', '2026-12-20T23:59', 'Asia/Kolkata', '2026-12-20T18:29:00Z', 'high'
FROM boards WHERE share_slug = 'demo';
