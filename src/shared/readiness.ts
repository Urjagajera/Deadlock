import type { Deadline, Hackathon } from "./types.ts";

export type ReadinessState = "submitted" | "dropped" | "passed" | "behind" | "on-track" | "no-checklist";

export interface Readiness {
  state: ReadinessState;
  /** Share of checklist items ticked, 0 to 100. */
  percent: number;
  /** Hours until this hackathon's next submission (or other) deadline; null if none ahead. */
  hoursLeft: number | null;
  /** "70% ready · 2d left", "Behind: 20% done, 18h left", ... */
  label: string;
}

// Behind when little is done close to the deadline.
const BEHIND = [
  { withinHours: 24, belowPercent: 100 },
  { withinHours: 72, belowPercent: 50 },
];

function left(hours: number): string {
  return hours >= 48 ? `${Math.floor(hours / 24)}d left` : `${Math.max(1, Math.floor(hours))}h left`;
}

export function readiness(h: Hackathon, deadlines: Deadline[], now = Date.now()): Readiness {
  const total = h.checklist.length;
  const done = h.checklist.filter((c) => c.done).length;
  const percent = total ? Math.round((done / total) * 100) : 0;

  const mine = deadlines.filter((d) => d.hackathon_id === h.id && d.at_utc);
  const future = mine.filter((d) => Date.parse(d.at_utc!) > now);
  // Prefer the submission deadline; fall back to whatever comes next.
  const target =
    future.find((d) => d.kind === "submission") ?? future.sort((a, b) => Date.parse(a.at_utc!) - Date.parse(b.at_utc!))[0];
  const hoursLeft = target ? (Date.parse(target.at_utc!) - now) / 3_600_000 : null;

  if (h.status === "submitted") return { state: "submitted", percent, hoursLeft, label: "Submitted ✓" };
  if (h.status === "dropped") return { state: "dropped", percent, hoursLeft, label: "Dropped" };
  if (hoursLeft === null) {
    const hadSubmission = mine.some((d) => d.kind === "submission");
    return { state: "passed", percent, hoursLeft, label: hadSubmission ? "Deadline passed" : "No dates ahead" };
  }
  if (!total) return { state: "no-checklist", percent, hoursLeft, label: left(hoursLeft) };

  const behind = BEHIND.some((r) => hoursLeft <= r.withinHours && percent < r.belowPercent);
  return behind
    ? { state: "behind", percent, hoursLeft, label: `Behind: ${percent}% done, ${left(hoursLeft)}` }
    : { state: "on-track", percent, hoursLeft, label: `${percent}% ready · ${left(hoursLeft)}` };
}
