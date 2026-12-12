import { formatAsWritten, formatShown, zoneLabel } from "./time.ts";

/* ---------- fingerprint ---------- */

const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const SIGNAL = new RegExp(
  [
    `\\b${MONTH}\\b`,
    "\\b\\d{1,2}[/.-]\\d{1,2}([/.-]\\d{2,4})?\\b", // 14/12, 12-14-2026
    "\\b\\d{4}-\\d{2}-\\d{2}\\b", // 2026-12-14
    "\\b\\d{1,2}(:\\d{2})?\\s?(am|pm)\\b", // 11:59 pm, 5pm
    "\\b\\d{1,2}:\\d{2}\\b", // 23:59
    "\\b(pt|pst|pdt|et|est|edt|utc|gmt|ist|cet|aoe)\\b",
    "\\b(deadlines?|due|closes?|opens?|submissions?|register\\w*|registration|eligib\\w*|teams?|members?|prize\\w*|judg\\w*|winners?|results?)\\b",
    "[$€£₹]\\s?\\d",
  ].join("|"),
  "i",
);

// Bits that change on every visit without the rules changing.
const NOISE = [
  /\b\d+\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)\s*(left|ago|remaining|to go)\b/gi,
  /\b\d[\d,]*\s*(participants?|registrants?|people|hackers|submissions|projects|views?)\b/gi,
];

/**
 * The lines of a page that talk about dates, deadlines, teams or prizes,
 * normalised and sorted. If these are unchanged the rules are unchanged, so
 * the page doesn't need to go to the AI again.
 */
export function signalLines(pageText: string): string[] {
  const lines = new Set<string>();
  for (const raw of pageText.split("\n")) {
    let line = raw.toLowerCase();
    for (const pattern of NOISE) line = line.replace(pattern, " ");
    line = line.replace(/\s+/g, " ").trim();
    if (line.length >= 3 && SIGNAL.test(line)) lines.add(line);
  }
  return [...lines].sort();
}

/* ---------- diff of extracted dates ---------- */

export interface OldDate {
  id: string;
  kind: string;
  label: string;
  local_datetime: string;
  timezone: string | null;
  at_utc: string | null;
  edited: boolean;
}

export interface NewDate {
  kind: string;
  label: string;
  local_datetime: string;
  timezone: string | null;
  at_utc: string | null;
  source_text: string;
  confidence: string;
}

export interface DateDiff {
  updates: { id: string; row: NewDate }[];
  inserts: NewDate[];
  deletes: string[];
  notes: string[];
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const keyOf = (d: { kind: string; label: string }) => `${d.kind}:${norm(d.label)}`;

function when(d: { at_utc: string | null; local_datetime: string }): string {
  return d.at_utc ? `${formatShown(d.at_utc)} ${zoneLabel()}` : `${formatAsWritten(d.local_datetime)} (zone unknown)`;
}

function sameTime(a: OldDate, b: NewDate): boolean {
  if (a.at_utc && b.at_utc) return Date.parse(a.at_utc) === Date.parse(b.at_utc);
  return a.at_utc === b.at_utc && a.local_datetime === b.local_datetime;
}

/**
 * Compares the dates saved for a hackathon with a fresh extraction.
 * Dates the user fixed by hand (edited) are never changed or removed.
 */
export function diffDates(oldDates: OldDate[], newDates: NewDate[]): DateDiff {
  const diff: DateDiff = { updates: [], inserts: [], deletes: [], notes: [] };
  const unusedOld = new Set(oldDates);
  const pairs: [OldDate, NewDate][] = [];
  const unmatchedNew: NewDate[] = [];

  // 1. Same kind and same label.
  for (const n of newDates) {
    const match = [...unusedOld].find((o) => keyOf(o) === keyOf(n));
    if (match) {
      unusedOld.delete(match);
      pairs.push([match, n]);
    } else {
      unmatchedNew.push(n);
    }
  }
  // 2. Label reworded: pair them when each side has exactly one left of that kind.
  for (const n of [...unmatchedNew]) {
    const oldOfKind = [...unusedOld].filter((o) => o.kind === n.kind);
    const newOfKind = unmatchedNew.filter((x) => x.kind === n.kind);
    if (oldOfKind.length === 1 && newOfKind.length === 1) {
      unusedOld.delete(oldOfKind[0]);
      unmatchedNew.splice(unmatchedNew.indexOf(n), 1);
      pairs.push([oldOfKind[0], n]);
    }
  }

  for (const [o, n] of pairs) {
    const moved = !sameTime(o, n);
    if (o.edited) {
      if (moved) diff.notes.push(`${n.label}: the page now says ${when(n)}. Kept your fix (${when(o)}).`);
      continue;
    }
    diff.updates.push({ id: o.id, row: n });
    if (moved) diff.notes.push(`${n.label} moved from ${when(o)} to ${when(n)}.`);
  }
  for (const n of unmatchedNew) {
    diff.inserts.push(n);
    diff.notes.push(`New date: ${n.label}, ${when(n)}.`);
  }
  for (const o of unusedOld) {
    if (o.edited) continue;
    diff.deletes.push(o.id);
    diff.notes.push(`${o.label} (${when(o)}) is no longer on the page.`);
  }
  return diff;
}
