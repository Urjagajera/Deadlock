import type { Config as FnConfig } from "@netlify/functions";
import { getConfig, num } from "../lib/config.ts";
import { q } from "../lib/db.ts";
import { HttpError } from "../lib/http.ts";
import { recheckHackathon } from "../lib/recheck.ts";

// Runs on a schedule. Re-checks the pages of saved hackathons that still have
// something coming up, oldest check first, a small batch at a time. Fetching a
// page costs almost nothing; the AI is called only for pages whose dates or
// rules actually changed, and those calls count against the daily/monthly caps.
export default async () => {
  const config = await getConfig();
  if (config.recheck_enabled !== "true") return;

  const due = await q(
    `SELECT h.id, h.board_id, h.source_url, h.name, h.page_fingerprint
     FROM hackathons h
     WHERE h.source_url IS NOT NULL
       AND h.status NOT IN ('submitted', 'dropped')
       AND (h.last_checked_at IS NULL OR h.last_checked_at < NOW() - make_interval(hours => $1))
       AND EXISTS (SELECT 1 FROM deadlines d WHERE d.hackathon_id = h.id AND d.at_utc > NOW())
     ORDER BY h.last_checked_at NULLS FIRST
     LIMIT $2`,
    [num(config, "recheck_hours"), num(config, "recheck_batch")],
  );

  const summary = { checked: 0, changed: 0, failed: 0 };
  for (const h of due) {
    try {
      const result = await recheckHackathon(h, config, { manual: false, ip: null });
      summary.checked++;
      if (result.status === "changed") summary.changed++;
    } catch (err) {
      summary.failed++;
      // Out of AI budget: stop for today; the rest wait for the next run.
      if (err instanceof HttpError && (err.status === 429 || err.status === 503)) break;
      console.error(`Re-check failed for ${h.id}`, err);
      // Don't retry a broken page every run.
      await q("UPDATE hackathons SET last_checked_at = NOW() WHERE id = $1", [h.id]);
    }
  }
  console.log("Re-check run", summary);
};

// Netlify needs the schedule written here. It runs every 6 hours; each page is
// only re-checked once it's older than recheck_hours (24 by default).
export const config: FnConfig = { schedule: "0 */6 * * *" };
