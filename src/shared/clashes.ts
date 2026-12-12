import { formatDay, dayKey, zoneLabel } from "./time.ts";
import type { Clash, Deadline, Severity } from "./types.ts";

const CLASH_KINDS = new Set(["registration", "submission", "personal"]);
const INACTIVE = new Set(["dropped", "submitted"]);
const HOUR = 3_600_000;

function active(d: Deadline): boolean {
  return d.at_utc !== null && !(d.hackathon_status && INACTIVE.has(d.hackathon_status));
}

function name(d: Deadline): string {
  return d.hackathon_name ? `${d.hackathon_name}: ${d.label}` : d.label;
}

interface EventWindow {
  hackathonId: string;
  hackathonName: string;
  start: Date;
  end: Date;
  startDay: string;
  endDay: string;
}

/** One window per hackathon, from its earliest event_start to its latest event_end. */
function eventWindows(deadlines: Deadline[]): EventWindow[] {
  const byHackathon = new Map<string, { name: string; starts: Date[]; ends: Date[] }>();
  for (const d of deadlines) {
    if (!active(d) || !d.hackathon_id) continue;
    if (d.kind !== "event_start" && d.kind !== "event_end") continue;
    const entry = byHackathon.get(d.hackathon_id) ?? {
      name: d.hackathon_name ?? "Event",
      starts: [],
      ends: [],
    };
    (d.kind === "event_start" ? entry.starts : entry.ends).push(new Date(d.at_utc!));
    byHackathon.set(d.hackathon_id, entry);
  }
  const windows: EventWindow[] = [];
  for (const [hackathonId, e] of byHackathon) {
    if (!e.starts.length || !e.ends.length) continue;
    const start = new Date(Math.min(...e.starts.map(Number)));
    const end = new Date(Math.max(...e.ends.map(Number)));
    if (end < start) continue;
    windows.push({
      hackathonId,
      hackathonName: e.name,
      start,
      end,
      startDay: dayKey(start),
      endDay: dayKey(end),
    });
  }
  return windows;
}

const RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

export function findClashes(deadlines: Deadline[]): Clash[] {
  const clashes: Clash[] = [];
  const points = deadlines.filter((d) => active(d) && CLASH_KINDS.has(d.kind));

  // Rules 1 and 2: same day in the shown zone (high), else within 48 hours (medium).
  // Two dates of the same hackathon are not a clash with each other.
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i];
      const b = points[j];
      if (a.hackathon_id && a.hackathon_id === b.hackathon_id) continue;
      const gap = Math.abs(Date.parse(a.at_utc!) - Date.parse(b.at_utc!)) / HOUR;
      const gapHours = Math.round(gap);
      if (dayKey(a.at_utc!) === dayKey(b.at_utc!)) {
        clashes.push({
          severity: "high",
          rule: "same_day",
          a: name(a),
          b: name(b),
          gap_hours: gapHours,
          message: `Both due on ${formatDay(a.at_utc!)} (${zoneLabel()}), ${gapHours}h apart`,
        });
      } else if (gap <= 48) {
        clashes.push({
          severity: "medium",
          rule: "too_close",
          a: name(a),
          b: name(b),
          gap_hours: gapHours,
          message: `Only ${gapHours}h apart`,
        });
      }
    }
  }

  const windows = eventWindows(deadlines);

  // Rule 3: a deadline falls on a day inside another hackathon's event window.
  for (const d of points) {
    const day = dayKey(d.at_utc!);
    for (const w of windows) {
      if (w.hackathonId === d.hackathon_id) continue;
      if (day >= w.startDay && day <= w.endDay) {
        clashes.push({
          severity: "medium",
          rule: "inside_event",
          a: name(d),
          b: w.hackathonName,
          gap_hours: null,
          message: `Due during ${w.hackathonName} (${formatDay(w.start)} to ${formatDay(w.end)})`,
        });
      }
    }
  }

  // Rule 4: two event windows overlap.
  for (let i = 0; i < windows.length; i++) {
    for (let j = i + 1; j < windows.length; j++) {
      const a = windows[i];
      const b = windows[j];
      if (a.start <= b.end && b.start <= a.end) {
        const overlap = (Math.min(+a.end, +b.end) - Math.max(+a.start, +b.start)) / HOUR;
        clashes.push({
          severity: "low",
          rule: "overlapping_events",
          a: a.hackathonName,
          b: b.hackathonName,
          gap_hours: Math.round(overlap),
          message: `Events overlap by ${Math.round(overlap)}h`,
        });
      }
    }
  }

  return clashes.sort((x, y) => RANK[x.severity] - RANK[y.severity]);
}
