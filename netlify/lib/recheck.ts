import { createHash } from "node:crypto";
import { diffDates, signalLines, type NewDate, type OldDate } from "../../src/shared/recheck.ts";
import { LOCAL_DATETIME_RE, normalizeZone, toUtc } from "../../src/shared/time.ts";
import { num, type Config } from "./config.ts";
import { q, tx } from "./db.ts";
import { extractHackathon } from "./extract.ts";
import { fetchPageText } from "./fetchPage.ts";
import { assertCanCallAi, logAiCall } from "./limits.ts";

export function fingerprint(pageText: string): string {
  return createHash("sha256").update(signalLines(pageText).join("\n")).digest("hex");
}

export function fetchLimits(config: Config) {
  return {
    timeoutMs: num(config, "fetch_timeout_ms"),
    maxBytes: num(config, "fetch_max_bytes"),
    maxRedirects: num(config, "fetch_max_redirects"),
    maxChars: num(config, "page_max_chars"),
  };
}

interface HackathonRow {
  id: string;
  board_id: string;
  source_url: string;
  name: string;
  page_fingerprint: string | null;
}

export type RecheckResult =
  | { status: "unchanged" }
  | { status: "changed"; notes: string[] }
  | { status: "skipped"; reason: string };

/**
 * Fetches a saved hackathon's page again. Fetching is cheap; the AI is called
 * only when the page's date/rule lines changed. Then the saved dates are
 * updated (never ones the user fixed by hand) and each change is logged.
 */
export async function recheckHackathon(
  h: HackathonRow,
  config: Config,
  opts: { manual: boolean; ip: string | null },
): Promise<RecheckResult> {
  const page = await fetchPageText(h.source_url, fetchLimits(config));
  const fp = fingerprint(page.text);

  const markChecked = () =>
    q("UPDATE hackathons SET last_checked_at = NOW(), page_fingerprint = $2 WHERE id = $1", [h.id, fp]);

  if (fp === h.page_fingerprint) {
    await markChecked();
    return { status: "unchanged" };
  }
  // Saved before fingerprints existed: on an automatic run, just remember it.
  if (h.page_fingerprint === null && !opts.manual) {
    await markChecked();
    return { status: "unchanged" };
  }
  if (page.text.length < num(config, "page_min_chars")) {
    return { status: "skipped", reason: "The page came back almost empty, so nothing was changed." };
  }

  await assertCanCallAi(config, { boardId: h.board_id, ip: opts.manual ? opts.ip : null });
  await logAiCall(h.board_id, opts.ip, "recheck");
  const ex = await extractHackathon(page.text, h.source_url, config);
  const pageZone = normalizeZone(ex.timezone);

  const fresh: NewDate[] = ex.dates
    .filter((d) => LOCAL_DATETIME_RE.test(d.local_datetime))
    .map((d) => {
      const zone = normalizeZone(d.timezone) ?? pageZone;
      const at = toUtc(d.local_datetime, zone);
      return {
        kind: d.kind,
        label: d.label.slice(0, 200),
        local_datetime: d.local_datetime,
        timezone: zone,
        at_utc: at ? at.toISOString() : null,
        source_text: d.source_text.slice(0, 500),
        confidence: zone ? d.confidence : "low",
      };
    });

  return tx<RecheckResult>(async (c) => {
    const { rows: oldRows } = await c.query(
      `SELECT id, kind, label, local_datetime, timezone, at_utc, edited
       FROM deadlines WHERE hackathon_id = $1 AND kind <> 'personal'`,
      [h.id],
    );
    const old: OldDate[] = oldRows.map((r) => ({
      ...r,
      at_utc: r.at_utc ? new Date(r.at_utc).toISOString() : null,
    }));
    const diff = diffDates(old, fresh);

    for (const u of diff.updates) {
      const r = u.row;
      await c.query(
        `UPDATE deadlines SET kind = $2, label = $3, local_datetime = $4, timezone = $5, at_utc = $6,
                source_text = $7, confidence = $8 WHERE id = $1`,
        [u.id, r.kind, r.label, r.local_datetime, r.timezone, r.at_utc, r.source_text, r.confidence],
      );
    }
    for (const r of diff.inserts) {
      await c.query(
        `INSERT INTO deadlines (board_id, hackathon_id, kind, label, local_datetime, timezone, at_utc, source_text, confidence)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [h.board_id, h.id, r.kind, r.label, r.local_datetime, r.timezone, r.at_utc, r.source_text, r.confidence],
      );
    }
    if (diff.deletes.length) {
      await c.query("DELETE FROM deadlines WHERE id = ANY($1::uuid[])", [diff.deletes]);
    }

    // Rule changes worth telling the user about.
    const notes = [...diff.notes];
    const { rows: cur } = await c.query(
      "SELECT team_size_max, eligibility, prizes FROM hackathons WHERE id = $1",
      [h.id],
    );
    const teamSize =
      typeof ex.team_size_max === "number" && ex.team_size_max > 0 && ex.team_size_max < 100
        ? Math.round(ex.team_size_max)
        : null;
    if (teamSize !== null && cur[0]?.team_size_max !== teamSize) {
      notes.push(`Max team size is now ${teamSize}.`);
    }
    if (ex.prizes && ex.prizes !== cur[0]?.prizes) notes.push("Prizes were updated.");
    if (ex.eligibility && ex.eligibility !== cur[0]?.eligibility) notes.push("Eligibility rules were updated.");

    // New submission requirements become checklist items; existing ones keep their ticks.
    const { rows: items } = await c.query(
      "SELECT text, position FROM checklist_items WHERE hackathon_id = $1",
      [h.id],
    );
    const have = new Set(items.map((i) => i.text.toLowerCase().trim()));
    let pos = items.reduce((m, i) => Math.max(m, i.position), -1) + 1;
    for (const req of ex.submission_requirements.slice(0, 30)) {
      if (have.has(req.toLowerCase().trim())) continue;
      await c.query("INSERT INTO checklist_items (hackathon_id, text, position) VALUES ($1, $2, $3)", [
        h.id,
        req.slice(0, 300),
        pos++,
      ]);
      notes.push(`New requirement: ${req}`);
    }

    await c.query(
      `UPDATE hackathons SET
         team_size_max = COALESCE($2, team_size_max),
         eligibility = COALESCE($3, eligibility),
         prizes = COALESCE($4, prizes),
         source_timezone = COALESCE($5, source_timezone),
         extracted = $6,
         page_fingerprint = $7,
         last_checked_at = NOW(),
         last_changed_at = CASE WHEN $8 THEN NOW() ELSE last_changed_at END
       WHERE id = $1`,
      [h.id, teamSize, ex.eligibility, ex.prizes, pageZone, JSON.stringify(ex), fp, notes.length > 0],
    );
    for (const note of notes) {
      await c.query("INSERT INTO changes (board_id, hackathon_id, summary) VALUES ($1, $2, $3)", [
        h.board_id,
        h.id,
        note,
      ]);
    }
    await c.query(
      `INSERT INTO extract_cache (url, result) VALUES ($1, $2)
       ON CONFLICT (url) DO UPDATE SET result = EXCLUDED.result, created_at = NOW()`,
      [h.source_url, JSON.stringify(ex)],
    );
    return notes.length ? { status: "changed", notes } : { status: "unchanged" };
  });
}
