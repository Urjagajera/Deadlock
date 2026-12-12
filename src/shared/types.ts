export const DATE_KINDS = [
  "registration",
  "submission",
  "judging",
  "results",
  "event_start",
  "event_end",
] as const;
export type DateKind = (typeof DATE_KINDS)[number];
export type DeadlineKind = DateKind | "personal";

export const STATUSES = ["interested", "registered", "building", "submitted", "dropped"] as const;
export type Status = (typeof STATUSES)[number];

export type Confidence = "high" | "medium" | "low";

export interface Deadline {
  id: string;
  hackathon_id: string | null;
  hackathon_name: string | null;
  hackathon_status: Status | null;
  kind: DeadlineKind;
  label: string;
  local_datetime: string;
  timezone: string | null;
  at_utc: string | null;
  source_text: string | null;
  confidence: Confidence | null;
}

export interface ChecklistItem {
  id: string;
  hackathon_id: string;
  text: string;
  done: boolean;
  position: number;
}

export interface Hackathon {
  id: string;
  source_url: string | null;
  name: string;
  organizer: string | null;
  source_timezone: string | null;
  team_size_max: number | null;
  eligibility: string | null;
  prizes: string | null;
  status: Status;
  created_at: string;
  last_checked_at: string | null;
  last_changed_at: string | null;
  checklist: ChecklistItem[];
}

export interface Change {
  id: string;
  hackathon_id: string | null;
  hackathon_name: string | null;
  summary: string;
  created_at: string;
}

export type Severity = "high" | "medium" | "low";
export type ClashRule = "same_day" | "too_close" | "inside_event" | "overlapping_events";

export interface Clash {
  severity: Severity;
  rule: ClashRule;
  a: string;
  b: string;
  gap_hours: number | null;
  message: string;
}

export interface BoardView {
  board: { id?: string; share_slug: string; title: string };
  hackathons: Hackathon[];
  deadlines: Deadline[];
  clashes: Clash[];
  changes: Change[];
}
