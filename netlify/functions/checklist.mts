import type { Config } from "@netlify/functions";
import * as z from "zod/v4";
import { boardForEdit, loadBoard } from "../lib/board.ts";
import { q } from "../lib/db.ts";
import { body, boardIdFrom, handle, HttpError, json, uuid } from "../lib/http.ts";

const Create = z.object({ hackathonId: z.string(), text: z.string().min(1).max(300) });
const Patch = z.object({ done: z.boolean() });

// POST   /api/checklist      (X-Board-Id)  add an item to a hackathon
// PATCH  /api/checklist/:id  (X-Board-Id)  tick or untick
// DELETE /api/checklist/:id  (X-Board-Id)
export default handle(async (req, ctx) => {
  const boardId = boardIdFrom(req);
  const board = await boardForEdit(ctx, boardId);

  if (req.method === "POST" && !ctx.params.id) {
    const input = await body(req, Create);
    const rows = await q(
      `INSERT INTO checklist_items (hackathon_id, text, position)
       SELECT h.id, $3, COALESCE((SELECT MAX(position) + 1 FROM checklist_items WHERE hackathon_id = h.id), 0)
       FROM hackathons h WHERE h.id = $1 AND h.board_id = $2
       RETURNING id`,
      [uuid(input.hackathonId, "hackathon id"), boardId, input.text],
    );
    if (!rows[0]) throw new HttpError(404, "Hackathon not found on this board");
    return json(await loadBoard(board, true), 201);
  }

  const id = uuid(ctx.params.id, "item id");
  const owned = `hackathon_id IN (SELECT id FROM hackathons WHERE board_id = $2)`;
  let rows: unknown[];
  if (req.method === "PATCH") {
    const input = await body(req, Patch);
    rows = await q(`UPDATE checklist_items SET done = $3 WHERE id = $1 AND ${owned} RETURNING id`, [
      id,
      boardId,
      input.done,
    ]);
  } else if (req.method === "DELETE") {
    rows = await q(`DELETE FROM checklist_items WHERE id = $1 AND ${owned} RETURNING id`, [id, boardId]);
  } else {
    throw new HttpError(405, "Method not allowed");
  }
  if (!rows[0]) throw new HttpError(404, "Item not found on this board");
  return json(await loadBoard(board, true));
});

export const config: Config = { path: ["/api/checklist", "/api/checklist/:id"] };
