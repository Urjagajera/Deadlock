import { num, type Config } from "./config.ts";
import { q } from "./db.ts";
import { HttpError } from "./http.ts";

/**
 * Throws if an AI call is not allowed right now. New links check every limit;
 * re-checks only the site-wide daily and monthly caps (they have no visitor IP).
 */
export async function assertCanCallAi(
  config: Config,
  who: { boardId: string; ip: string | null },
): Promise<void> {
  if (config.extraction_paused === "true") {
    throw new HttpError(503, "Reading pages is paused right now. Saved boards and the demo still work.", {
      paused: true,
    });
  }
  const [counts] = await q<{ board: string; ip: string; today: string; month: string }>(
    `SELECT
       COUNT(*) FILTER (WHERE board_id = $1 AND created_at > NOW() - INTERVAL '1 day') AS board,
       COUNT(*) FILTER (WHERE ip_hash = $2  AND created_at > NOW() - INTERVAL '1 day') AS ip,
       COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '1 day')                   AS today,
       COUNT(*)                                                                         AS month
     FROM extract_log WHERE created_at >= date_trunc('month', NOW())`,
    [who.boardId, who.ip ?? ""],
  );
  if (
    Number(counts.board) >= num(config, "per_board_daily") ||
    (who.ip && Number(counts.ip) >= num(config, "per_ip_daily"))
  ) {
    throw new HttpError(429, "That's the limit for today. Try again tomorrow.");
  }
  if (Number(counts.today) >= num(config, "daily_extract_cap")) {
    throw new HttpError(503, "Deadlock has hit its daily reading limit. Try again tomorrow.");
  }
  if (Number(counts.month) >= num(config, "monthly_extract_cap")) {
    throw new HttpError(503, "Deadlock has hit its free monthly reading limit. Saved boards still work.", {
      paused: true,
    });
  }
}

export async function logAiCall(boardId: string, ip: string | null, reason: "add" | "recheck"): Promise<void> {
  await q("INSERT INTO extract_log (board_id, ip_hash, reason) VALUES ($1, $2, $3)", [boardId, ip, reason]);
}
