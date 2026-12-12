# Deadlock

Paste any hackathon link and see every deadline in IST, with clashes flagged before they lock you in.

Netlify Unwrapped Week 2 entry (work tools). Vite + React front end, Netlify Functions API,
Claude through Netlify AI Gateway for extraction, Netlify Database for storage.

## Layout

```
src/shared/        time zones, IST formatting, clash rules, extraction schema (+ unit tests)
src/pages/         Landing, BoardPage (edit at /b/:boardId, read-only at /s/:slug)
src/components.tsx timeline, clashes, personal form, hackathon cards and panel
netlify/functions/ API: boards, extract, hackathons, deadlines, checklist, share + status
netlify/lib/       db, http helpers, safe page fetch (SSRF guard), Claude extraction
netlify/database/migrations/  schema + demo board seed (/s/demo)
```

## Run locally

```
npm install
npm test
npm i -g netlify-cli
netlify link            # or: netlify init, to create the site
netlify database init   # choose SQL; migrations live in netlify/database/migrations
netlify dev
```

AI Gateway only switches on after the first production deploy (`netlify deploy --prod`).

## Accounts

Accounts are optional. Anyone can start a guest board, whose link is its edit key. Signing up (email and
password) moves the guest board on that device into the account. From then on the board opens and saves
only with that account's sign-in, on any device.

- Passwords are hashed with scrypt (Node's built-in crypto), each with its own salt.
- Sessions are random tokens in an HttpOnly, Secure, SameSite=Lax cookie. Only a SHA-256 hash of the token
  is stored, in `sessions`.
- Failed sign-ins and new sign-ups are rate-limited per hashed IP (`auth_attempts`).
- Changing the password signs out every other device. Deleting the account removes its boards.
- There is no email password reset, because that would need a paid email service.

## Configuration

Every tunable value is in [netlify/lib/config.ts](netlify/lib/config.ts). Each is read from the
`settings` table first (no redeploy needed), then an env var with the same name in upper case,
then the built-in default.

| Key | Default | What it does |
|---|---|---|
| `extraction_paused` | `false` | `true` swaps the add box for a notice |
| `extract_model` | `claude-haiku-5-5` | Model used to read pages (the cheapest) |
| `extract_effort` | `low` | `low` to `max`; higher costs more |
| `extract_thinking` | `disabled` | `default` leaves it to the model (needed for models that reject `disabled`) |
| `extract_max_tokens` | `4000` | Max output per call |
| `per_board_daily` / `per_ip_daily` | `10` / `10` | AI calls per board / per IP each day |
| `daily_extract_cap` / `monthly_extract_cap` | `20` / `150` | AI calls for the whole site |
| `cache_hours` | `24` | Reuse a saved result for the same URL |
| `page_max_chars` / `page_min_chars` | `20000` / `500` | Page text sent to the model / too short to read |
| `fetch_timeout_ms` / `fetch_max_bytes` / `fetch_max_redirects` | `10000` / `2000000` / `3` | Page fetch limits |
| `session_days` | `30` | How long a sign-in lasts |
| `password_min_length` | `8` | Shortest allowed password |
| `login_max_failures` / `login_window_minutes` | `10` / `15` | Wrong passwords for one email (from one IP) before a pause |
| `login_max_failures_ip` | `100` | Wrong passwords from one IP across all emails before a pause |
| `signup_per_ip_daily` | `50` | New accounts per IP per day (generous, since campus Wi-Fi shares one IP) |
| `recheck_enabled` | `true` | Re-check saved hackathon pages automatically (scheduled every 6 hours) |
| `recheck_hours` | `24` | How old a page check must be before it is re-checked |
| `recheck_batch` | `6` | Most pages per scheduled run |

Re-checks fetch the page and compare a fingerprint of its date and rule lines. The AI is called only when
those lines changed, and those calls count against the same daily and monthly caps. Dates you fixed by hand
are never overwritten; the change shows up in "What changed" instead.

```sql
-- set or change a value
INSERT INTO settings (key, value) VALUES ('extraction_paused', 'true')
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
-- go back to the env var / default
DELETE FROM settings WHERE key = 'extraction_paused';
```

Changes are picked up within 30 seconds.

## Staying free

Built for Netlify's free plan, which has no card and never bills: when its 300 monthly credits run
out, the sites pause instead. The only thing here that uses credits in a meaningful way is the AI
call, so the defaults keep it small:

- `claude-haiku-5-5` (the cheapest), thinking off, low effort, page text capped at 20k chars.
- Caps: 10 per board and 10 per IP a day, 20 a day and 150 a month for the whole site.
  Raising these, or switching to a bigger model, uses credits faster.
- The same URL within 24h reuses the saved result, and the demo board (`/s/demo`) uses no AI.

Check the usage page in the Netlify dashboard now and then until 31 Dec.
