import { findClashes } from "../../src/shared/clashes.ts";
import type { ExtractedHackathon } from "../../src/shared/extractSchema.ts";
import { LOCAL_DATETIME_RE, normalizeZone, toUtc } from "../../src/shared/time.ts";
import type { BoardView, Change, ChecklistItem, Deadline, Hackathon } from "../../src/shared/types.ts";
import type { Context } from "@netlify/functions";
import { sessionUser } from "./auth.ts";
import { q, tx } from "./db.ts";
import { HttpError } from "./http.ts";

interface BoardRow {
  id: string;
  share_slug: string;
  title: string;
}

export async function boardBySlug(slug: string): Promise<BoardRow> {
  const rows = await q<BoardRow>("SELECT id, share_slug, title FROM boards WHERE share_slug = $1", [slug]);
  if (!rows[0]) throw new HttpError(404, "Board not found");
  return rows[0];
}

export async function boardById(id: string): Promise<BoardRow & { user_id: string | null }> {
  const rows = await q<BoardRow & { user_id: string | null }>(
    "SELECT id, share_slug, title, user_id FROM boards WHERE id = $1",
    [id],
  );
  if (!rows[0]) throw new HttpError(404, "Board not found");
  return rows[0];
}

/**
 * The board, if this request may open and edit it. A guest board (no owner)
 * opens with its link, as before. A board that belongs to an account also
 * needs that account's session, so a leaked link alone can't edit it.
 */
export async function boardForEdit(ctx: Context, id: string): Promise<BoardRow> {
  const board = await boardById(id);
  if (board.user_id) {
    const user = await sessionUser(ctx);
    if (!user) throw new HttpError(401, "This board belongs to an account. Sign in to open it.", { signIn: true });
    if (user.id !== board.user_id) throw new HttpError(403, "This board belongs to a different account.");
  }
  return board;
}

function iso(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  return v instanceof Date ? v.toISOString() : new Date(String(v)).toISOString();
}

function sortKey(d: Deadline): number {
  return Date.parse(d.at_utc ?? `${d.local_datetime}:00Z`);
}

/** Full board: hackathons with checklists, deadlines sorted by time, and clashes. */
export async function loadBoard(board: BoardRow, includeId: boolean): Promise<BoardView> {
  const [hackRows, deadlineRows, checklistRows, changeRows] = await Promise.all([
    q(
      `SELECT id, source_url, name, organizer, source_timezone, team_size_max, eligibility,
              prizes, status, created_at, last_checked_at, last_changed_at
       FROM hackathons WHERE board_id = $1 ORDER BY created_at`,
      [board.id],
    ),
    q(
      `SELECT d.id, d.hackathon_id, h.name AS hackathon_name, h.status AS hackathon_status,
              d.kind, d.label, d.local_datetime, d.timezone, d.at_utc, d.source_text, d.confidence
       FROM deadlines d LEFT JOIN hackathons h ON h.id = d.hackathon_id
       WHERE d.board_id = $1`,
      [board.id],
    ),
    q<ChecklistItem>(
      `SELECT c.id, c.hackathon_id, c.text, c.done, c.position
       FROM checklist_items c JOIN hackathons h ON h.id = c.hackathon_id
       WHERE h.board_id = $1 ORDER BY c.position, c.text`,
      [board.id],
    ),
    q(
      `SELECT c.id, c.hackathon_id, h.name AS hackathon_name, c.summary, c.created_at
       FROM changes c LEFT JOIN hackathons h ON h.id = c.hackathon_id
       WHERE c.board_id = $1 AND c.created_at > NOW() - INTERVAL '30 days'
       ORDER BY c.created_at DESC LIMIT 30`,
      [board.id],
    ),
  ]);

  const deadlines: Deadline[] = deadlineRows
    .map((r) => ({ ...r, at_utc: iso(r.at_utc) }) as Deadline)
    .sort((a, b) => sortKey(a) - sortKey(b));

  const hackathons: Hackathon[] = hackRows.map((h) => ({
    ...h,
    created_at: iso(h.created_at)!,
    last_checked_at: iso(h.last_checked_at),
    last_changed_at: iso(h.last_changed_at),
    checklist: checklistRows.filter((c) => c.hackathon_id === h.id),
  }));
  const changes: Change[] = changeRows.map((c) => ({ ...c, created_at: iso(c.created_at)! }));

  return {
    board: includeId
      ? { id: board.id, share_slug: board.share_slug, title: board.title }
      : { share_slug: board.share_slug, title: board.title },
    hackathons,
    deadlines,
    clashes: findClashes(deadlines),
    changes,
  };
}

/** Saves one extracted hackathon with its deadlines and checklist in a single transaction. */
export async function saveHackathon(
  boardId: string,
  sourceUrl: string | null,
  ex: ExtractedHackathon,
  pageFingerprint: string | null = null,
): Promise<string> {
  const pageZone = normalizeZone(ex.timezone);
  const teamSize =
    typeof ex.team_size_max === "number" && ex.team_size_max > 0 && ex.team_size_max < 100
      ? Math.round(ex.team_size_max)
      : null;

  return tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO hackathons
         (board_id, source_url, name, organizer, source_timezone, team_size_max,
          eligibility, prizes, extracted, page_fingerprint, last_checked_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, CASE WHEN $10::text IS NULL THEN NULL ELSE NOW() END)
       RETURNING id`,
      [
        boardId,
        sourceUrl,
        ex.name.slice(0, 200) || "Untitled hackathon",
        ex.organizer,
        pageZone,
        teamSize,
        ex.eligibility,
        ex.prizes,
        JSON.stringify(ex),
        pageFingerprint,
      ],
    );
    const hackathonId: string = rows[0].id;

    for (const d of ex.dates) {
      if (!LOCAL_DATETIME_RE.test(d.local_datetime)) continue; // model broke the format; skip it
      const zone = normalizeZone(d.timezone) ?? pageZone;
      const at = toUtc(d.local_datetime, zone);
      await c.query(
        `INSERT INTO deadlines
           (board_id, hackathon_id, kind, label, local_datetime, timezone, at_utc, source_text, confidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          boardId,
          hackathonId,
          d.kind,
          d.label.slice(0, 200),
          d.local_datetime,
          zone,
          at,
          d.source_text.slice(0, 500),
          zone ? d.confidence : "low",
        ],
      );
    }

    const items = ex.submission_requirements.slice(0, 30);
    for (let i = 0; i < items.length; i++) {
      await c.query(
        "INSERT INTO checklist_items (hackathon_id, text, position) VALUES ($1, $2, $3)",
        [hackathonId, items[i].slice(0, 300), i],
      );
    }
    return hackathonId;
  });
}
