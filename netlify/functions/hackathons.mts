import type { Config } from "@netlify/functions";
import * as z from "zod/v4";
import { STATUSES } from "../../src/shared/types.ts";
import { boardForEdit, loadBoard } from "../lib/board.ts";
import { q } from "../lib/db.ts";
import { body, boardIdFrom, handle, HttpError, json, uuid } from "../lib/http.ts";

const Patch = z
  .object({
    status: z.enum(STATUSES),
    name: z.string().min(1).max(200),
    organizer: z.string().max(200).nullable(),
    team_size_max: z.number().int().min(1).max(99).nullable(),
    eligibility: z.string().max(1000).nullable(),
    prizes: z.string().max(1000).nullable(),
  })
  .partial();

// PATCH  /api/hackathons/:id  (X-Board-Id)  edit status or any extracted field
// DELETE /api/hackathons/:id  (X-Board-Id)
export default handle(async (req, ctx) => {
  const boardId = boardIdFrom(req);
  const id = uuid(ctx.params.id, "hackathon id");
  const board = await boardForEdit(ctx, boardId);

  if (req.method === "PATCH") {
    const patch = await body(req, Patch);
    const fields = Object.entries(patch).filter(([, v]) => v !== undefined);
    if (!fields.length) throw new HttpError(400, "Nothing to change");
    // Column names come from the zod schema keys above, never from the client.
    const sets = fields.map(([k], i) => `${k} = $${i + 3}`).join(", ");
    const rows = await q(
      `UPDATE hackathons SET ${sets} WHERE id = $1 AND board_id = $2 RETURNING id`,
      [id, boardId, ...fields.map(([, v]) => v)],
    );
    if (!rows[0]) throw new HttpError(404, "Hackathon not found on this board");
  } else if (req.method === "DELETE") {
    const rows = await q("DELETE FROM hackathons WHERE id = $1 AND board_id = $2 RETURNING id", [
      id,
      boardId,
    ]);
    if (!rows[0]) throw new HttpError(404, "Hackathon not found on this board");
  } else {
    throw new HttpError(405, "Method not allowed");
  }
  return json(await loadBoard(board, true));
});

export const config: Config = { path: "/api/hackathons/:id" };
