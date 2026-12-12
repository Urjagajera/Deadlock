import type { Config } from "@netlify/functions";
import { boardForEdit, loadBoard } from "../lib/board.ts";
import { q } from "../lib/db.ts";
import { handle, HttpError, json, randomSlug, uuid } from "../lib/http.ts";

// POST /api/boards       -> create a board, returns { id, share_slug }
// GET  /api/boards/:id   -> the full board (the id is the edit key)
export default handle(async (req, ctx) => {
  if (req.method === "POST" && !ctx.params.id) {
    const rows = await q<{ id: string; share_slug: string }>(
      "INSERT INTO boards (share_slug) VALUES ($1) RETURNING id, share_slug",
      [randomSlug()],
    );
    return json(rows[0], 201);
  }
  if (req.method === "GET" && ctx.params.id) {
    const board = await boardForEdit(ctx, uuid(ctx.params.id, "board id"));
    return json(await loadBoard(board, true));
  }
  throw new HttpError(405, "Method not allowed");
});

export const config: Config = {
  path: ["/api/boards", "/api/boards/:id"],
};
