import type { Config } from "@netlify/functions";
import * as z from "zod/v4";
import { LOCAL_DATETIME_RE, normalizeZone, toUtc } from "../../src/shared/time.ts";
import { boardForEdit, loadBoard } from "../lib/board.ts";
import { q } from "../lib/db.ts";
import { body, boardIdFrom, handle, HttpError, json, uuid } from "../lib/http.ts";

const LocalDatetime = z.string().regex(LOCAL_DATETIME_RE, "Use the form YYYY-MM-DDTHH:mm");

const Create = z.object({
  label: z.string().min(1).max(200),
  local_datetime: LocalDatetime,
  timezone: z.string().max(64).default("Asia/Kolkata"),
});

const Patch = z.object({
  label: z.string().min(1).max(200).optional(),
  local_datetime: LocalDatetime,
  timezone: z.string().max(64).nullable(),
});

function zoneOrFail(tz: string | null): string | null {
  if (tz === null || tz === "") return null;
  const zone = normalizeZone(tz);
  if (!zone) throw new HttpError(400, `Unknown time zone: ${tz}`);
  return zone;
}

// POST   /api/deadlines      (X-Board-Id)  add a personal commitment
// PATCH  /api/deadlines/:id  (X-Board-Id)  fix a date the AI got wrong
// DELETE /api/deadlines/:id  (X-Board-Id)
export default handle(async (req, ctx) => {
  const boardId = boardIdFrom(req);
  const board = await boardForEdit(ctx, boardId);

  if (req.method === "POST" && !ctx.params.id) {
    const input = await body(req, Create);
    const zone = zoneOrFail(input.timezone);
    await q(
      `INSERT INTO deadlines (board_id, kind, label, local_datetime, timezone, at_utc, confidence)
       VALUES ($1, 'personal', $2, $3, $4, $5, 'high')`,
      [boardId, input.label, input.local_datetime, zone, toUtc(input.local_datetime, zone)],
    );
    return json(await loadBoard(board, true), 201);
  }

  const id = uuid(ctx.params.id, "deadline id");
  if (req.method === "PATCH") {
    const input = await body(req, Patch);
    const zone = zoneOrFail(input.timezone);
    const rows = await q(
      `UPDATE deadlines
       SET local_datetime = $3, timezone = $4, at_utc = $5,
           label = COALESCE($6, label),
           edited = TRUE,
           confidence = CASE WHEN $4::text IS NULL THEN 'low' ELSE 'high' END
       WHERE id = $1 AND board_id = $2 RETURNING id`,
      [id, boardId, input.local_datetime, zone, toUtc(input.local_datetime, zone), input.label ?? null],
    );
    if (!rows[0]) throw new HttpError(404, "Deadline not found on this board");
  } else if (req.method === "DELETE") {
    const rows = await q("DELETE FROM deadlines WHERE id = $1 AND board_id = $2 RETURNING id", [
      id,
      boardId,
    ]);
    if (!rows[0]) throw new HttpError(404, "Deadline not found on this board");
  } else {
    throw new HttpError(405, "Method not allowed");
  }
  return json(await loadBoard(board, true));
});

export const config: Config = { path: ["/api/deadlines", "/api/deadlines/:id"] };
