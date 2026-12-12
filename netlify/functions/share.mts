import type { Config } from "@netlify/functions";
import { boardBySlug, loadBoard } from "../lib/board.ts";
import { getConfig } from "../lib/config.ts";
import { handle, HttpError, json } from "../lib/http.ts";

// GET /api/share/:slug -> read-only board. Never includes the board id (the edit key).
// GET /api/status      -> { extractionPaused }
export default handle(async (req, ctx) => {
  if (req.method !== "GET") throw new HttpError(405, "Method not allowed");
  if (!ctx.params.slug) {
    return json({ extractionPaused: (await getConfig()).extraction_paused === "true" });
  }
  const slug = ctx.params.slug;
  if (!/^[a-z0-9-]{3,40}$/.test(slug)) throw new HttpError(404, "Board not found");
  return json(await loadBoard(await boardBySlug(slug), false));
});

export const config: Config = { path: ["/api/share/:slug", "/api/status"] };
