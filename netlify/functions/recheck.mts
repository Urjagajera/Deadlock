import type { Config as FnConfig } from "@netlify/functions";
import { boardForEdit, loadBoard } from "../lib/board.ts";
import { getConfig } from "../lib/config.ts";
import { q } from "../lib/db.ts";
import { boardIdFrom, handle, HttpError, ipHash, json, uuid } from "../lib/http.ts";
import { recheckHackathon } from "../lib/recheck.ts";

// POST /api/hackathons/:id/recheck  (X-Board-Id)
// Fetches the hackathon's page again; the AI runs only if its dates/rules changed.
export default handle(async (req, ctx) => {
  if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
  const boardId = boardIdFrom(req);
  const board = await boardForEdit(ctx, boardId);
  const id = uuid(ctx.params.id, "hackathon id");

  const rows = await q(
    `SELECT id, board_id, source_url, name, page_fingerprint FROM hackathons
     WHERE id = $1 AND board_id = $2`,
    [id, boardId],
  );
  const h = rows[0];
  if (!h) throw new HttpError(404, "Hackathon not found on this board");
  if (!h.source_url) throw new HttpError(400, "This one was added from pasted text, so there's no page to re-check.");

  const result = await recheckHackathon(h, await getConfig(), { manual: true, ip: ipHash(ctx) });
  return json({ result, view: await loadBoard(board, true) });
});

export const config: FnConfig = { path: "/api/hackathons/:id/recheck" };
