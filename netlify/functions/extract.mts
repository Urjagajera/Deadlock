import type { Config as FnConfig } from "@netlify/functions";
import * as z from "zod/v4";
import { Extracted, type ExtractedHackathon } from "../../src/shared/extractSchema.ts";
import { boardById, loadBoard, saveHackathon } from "../lib/board.ts";
import { getConfig, num, type Config } from "../lib/config.ts";
import { q } from "../lib/db.ts";
import { extractHackathon } from "../lib/extract.ts";
import { fetchPageText } from "../lib/fetchPage.ts";
import { body, boardIdFrom, handle, HttpError, ipHash, json } from "../lib/http.ts";

const Input = z.union([
  z.object({ url: z.string().min(1).max(2000) }),
  z.object({ text: z.string().min(1).max(200_000) }),
]);

// All limits come from config (settings table, then env vars, then defaults).
async function checkLimits(config: Config, boardId: string, ip: string): Promise<void> {
  if (config.extraction_paused === "true") {
    throw new HttpError(503, "Adding new hackathons is paused right now. The demo board still works.", {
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
    [boardId, ip],
  );
  if (
    Number(counts.board) >= num(config, "per_board_daily") ||
    Number(counts.ip) >= num(config, "per_ip_daily")
  ) {
    throw new HttpError(429, "That's the limit for today. Try again tomorrow.");
  }
  if (Number(counts.today) >= num(config, "daily_extract_cap")) {
    throw new HttpError(503, "Deadlock has hit its daily reading limit. Try again tomorrow.");
  }
  if (Number(counts.month) >= num(config, "monthly_extract_cap")) {
    throw new HttpError(503, "Deadlock has hit its free monthly reading limit. The demo board still works.", {
      paused: true,
    });
  }
}

async function cached(url: string, hours: number): Promise<ExtractedHackathon | null> {
  const rows = await q<{ result: unknown }>(
    "SELECT result FROM extract_cache WHERE url = $1 AND created_at > NOW() - make_interval(hours => $2)",
    [url, hours],
  );
  if (!rows[0]) return null;
  const parsed = Extracted.safeParse(rows[0].result);
  return parsed.success ? parsed.data : null;
}

// POST /api/extract  (X-Board-Id)  { url } or { text }
export default handle(async (req, ctx) => {
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
  const boardId = boardIdFrom(req);
  const board = await boardById(boardId);
  const input = await body(req, Input);
  const config = await getConfig();
  const maxChars = num(config, "page_max_chars");

  let sourceUrl: string | null = null;
  let extracted: ExtractedHackathon | null = null;
  let pageText: string;

  if ("url" in input) {
    const page = await fetchPageText(input.url, {
      timeoutMs: num(config, "fetch_timeout_ms"),
      maxBytes: num(config, "fetch_max_bytes"),
      maxRedirects: num(config, "fetch_max_redirects"),
      maxChars,
    });
    sourceUrl = page.url;
    extracted = await cached(sourceUrl, num(config, "cache_hours"));
    pageText = page.text;
    if (!extracted && pageText.length < num(config, "page_min_chars")) {
      throw new HttpError(
        422,
        "That page builds itself with JavaScript, so we got almost nothing. Paste its text instead.",
        { needText: true },
      );
    }
  } else {
    pageText = input.text.replace(/\s+\n/g, "\n").trim().slice(0, maxChars);
    if (pageText.length < 100) throw new HttpError(400, "Paste a bit more of the page: the dates and rules.");
  }

  if (!extracted) {
    await checkLimits(config, boardId, ipHash(ctx));
    await q("INSERT INTO extract_log (board_id, ip_hash) VALUES ($1, $2)", [boardId, ipHash(ctx)]);
    extracted = await extractHackathon(pageText, sourceUrl ?? "pasted text", config);
    if (sourceUrl) {
      await q(
        `INSERT INTO extract_cache (url, result) VALUES ($1, $2)
         ON CONFLICT (url) DO UPDATE SET result = EXCLUDED.result, created_at = NOW()`,
        [sourceUrl, JSON.stringify(extracted)],
      );
    }
  }

  const hackathonId = await saveHackathon(boardId, sourceUrl, extracted);
  return json({ hackathonId, view: await loadBoard(board, true) }, 201);
});

export const config: FnConfig = { path: "/api/extract" };
