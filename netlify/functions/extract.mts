import type { Config as FnConfig } from "@netlify/functions";
import * as z from "zod/v4";
import { Extracted, type ExtractedHackathon } from "../../src/shared/extractSchema.ts";
import { boardForEdit, loadBoard, saveHackathon } from "../lib/board.ts";
import { getConfig, num } from "../lib/config.ts";
import { q } from "../lib/db.ts";
import { extractHackathon } from "../lib/extract.ts";
import { fetchPageText } from "../lib/fetchPage.ts";
import { body, boardIdFrom, handle, HttpError, ipHash, json } from "../lib/http.ts";
import { assertCanCallAi, logAiCall } from "../lib/limits.ts";
import { fetchLimits, fingerprint } from "../lib/recheck.ts";
import { urlKey } from "../../src/shared/url.ts";

const Input = z.union([
  z.object({ url: z.string().min(1).max(2000) }),
  z.object({ text: z.string().min(1).max(200_000) }),
]);

async function cached(url: string, hours: number): Promise<ExtractedHackathon | null> {
  const rows = await q<{ result: unknown }>(
    "SELECT result FROM extract_cache WHERE url = $1 AND created_at > NOW() - make_interval(hours => $2)",
    [url, hours],
  );
  if (!rows[0]) return null;
  const parsed = Extracted.safeParse(rows[0].result);
  return parsed.success ? parsed.data : null;
}

async function assertNotOnBoard(boardId: string, url: string): Promise<void> {
  const key = urlKey(url);
  if (!key) return;
  const rows = await q<{ id: string; name: string; source_url: string }>(
    "SELECT id, name, source_url FROM hackathons WHERE board_id = $1 AND source_url IS NOT NULL",
    [boardId],
  );
  const match = rows.find((r) => urlKey(r.source_url) === key);
  if (match) {
    throw new HttpError(409, `"${match.name}" is already on your board. Opened it for you; use Re-check now to refresh it.`, {
      duplicateOf: match.id,
    });
  }
}

// POST /api/extract  (X-Board-Id)  { url } or { text }
export default handle(async (req, ctx) => {
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
  const boardId = boardIdFrom(req);
  const board = await boardForEdit(ctx, boardId);
  const input = await body(req, Input);
  const config = await getConfig();
  const maxChars = num(config, "page_max_chars");

  let sourceUrl: string | null = null;
  let extracted: ExtractedHackathon | null = null;
  let pageFingerprint: string | null = null;
  let pageText: string;

  if ("url" in input) {
    // Already on this board? Say so instead of reading it again (and spending an AI call).
    await assertNotOnBoard(boardId, input.url);
    const page = await fetchPageText(input.url, fetchLimits(config));
    if (page.url !== input.url) await assertNotOnBoard(boardId, page.url); // after redirects
    sourceUrl = page.url;
    pageText = page.text;
    pageFingerprint = fingerprint(pageText);
    extracted = await cached(sourceUrl, num(config, "cache_hours"));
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
    const ip = ipHash(ctx);
    await assertCanCallAi(config, { boardId, ip });
    await logAiCall(boardId, ip, "add");
    extracted = await extractHackathon(pageText, sourceUrl ?? "pasted text", config);
    if (sourceUrl) {
      await q(
        `INSERT INTO extract_cache (url, result) VALUES ($1, $2)
         ON CONFLICT (url) DO UPDATE SET result = EXCLUDED.result, created_at = NOW()`,
        [sourceUrl, JSON.stringify(extracted)],
      );
    }
  }

  const hackathonId = await saveHackathon(boardId, sourceUrl, extracted, pageFingerprint);
  return json({ hackathonId, view: await loadBoard(board, true) }, 201);
});

export const config: FnConfig = { path: "/api/extract" };
