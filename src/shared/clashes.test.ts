import { describe, expect, it } from "vitest";
import { findClashes } from "./clashes.ts";
import { toUtc } from "./time.ts";
import type { Deadline, DeadlineKind, Status } from "./types.ts";

let n = 0;
function d(
  kind: DeadlineKind,
  local: string,
  tz: string | null,
  hackathon?: { id: string; name: string; status?: Status },
): Deadline {
  const at = toUtc(local, tz);
  return {
    id: `d${n++}`,
    hackathon_id: hackathon?.id ?? null,
    hackathon_name: hackathon?.name ?? null,
    hackathon_status: hackathon?.status ?? (hackathon ? "interested" : null),
    kind,
    label: `${kind} ${local}`,
    local_datetime: local,
    timezone: tz,
    at_utc: at ? at.toISOString() : null,
    source_text: null,
    confidence: "high",
  };
}

const unwrapped = { id: "h1", name: "Unwrapped" };
const twilio = { id: "h2", name: "Twilio" };
const winter = { id: "h3", name: "Winter Hacks" };

describe("clash rules", () => {
  it("rule 1: same IST day is high", () => {
    const clashes = findClashes([
      d("submission", "2026-12-14T23:59", "America/Los_Angeles", unwrapped), // 15 Dec 1:29 PM IST
      d("personal", "2026-12-15T18:00", "Asia/Kolkata"),
    ]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0].severity).toBe("high");
    expect(clashes[0].rule).toBe("same_day");
  });

  it("rule 2: within 48h on different days is medium, once", () => {
    const clashes = findClashes([
      d("submission", "2026-12-14T23:59", "America/Los_Angeles", unwrapped),
      d("registration", "2026-12-16T20:00", "Asia/Kolkata", twilio),
    ]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0].rule).toBe("too_close");
  });

  it("no clash when far apart, or within one hackathon", () => {
    expect(
      findClashes([
        d("submission", "2026-12-14T23:59", "America/Los_Angeles", unwrapped),
        d("submission", "2027-01-25T17:00", "America/Los_Angeles", twilio),
        d("registration", "2026-12-14T12:00", "America/Los_Angeles", unwrapped),
      ]),
    ).toHaveLength(0);
  });

  it("rule 3: SSIP due 20 Dec sits inside Winter Hacks 17-20 Dec", () => {
    const clashes = findClashes([
      d("event_start", "2026-12-17T09:00", "Asia/Kolkata", winter),
      d("event_end", "2026-12-20T18:00", "Asia/Kolkata", winter),
      d("personal", "2026-12-20T23:59", "Asia/Kolkata"),
    ]);
    expect(clashes.map((c) => c.rule)).toEqual(["inside_event"]);
    expect(clashes[0].b).toBe("Winter Hacks");
  });

  it("rule 4: overlapping events are low", () => {
    const clashes = findClashes([
      d("event_start", "2026-12-17T09:00", "Asia/Kolkata", winter),
      d("event_end", "2026-12-20T18:00", "Asia/Kolkata", winter),
      d("event_start", "2026-12-19T09:00", "Asia/Kolkata", twilio),
      d("event_end", "2026-12-22T18:00", "Asia/Kolkata", twilio),
    ]);
    expect(clashes).toHaveLength(1);
    expect(clashes[0]).toMatchObject({ severity: "low", rule: "overlapping_events", gap_hours: 33 });
  });

  it("skips dropped/submitted hackathons and unknown zones", () => {
    expect(
      findClashes([
        d("submission", "2026-12-14T23:59", "America/Los_Angeles", { ...unwrapped, status: "submitted" }),
        d("personal", "2026-12-15T18:00", "Asia/Kolkata"),
        d("personal", "2026-12-15T19:00", null),
      ]),
    ).toHaveLength(0);
  });
});
