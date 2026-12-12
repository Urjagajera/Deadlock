import { describe, expect, it } from "vitest";
import { readiness } from "./readiness.ts";
import type { Deadline, Hackathon } from "./types.ts";

const NOW = Date.parse("2026-12-13T00:00:00Z");
const hours = (n: number) => new Date(NOW + n * 3_600_000).toISOString();

function hack(done: number, total: number, status: Hackathon["status"] = "building"): Hackathon {
  return {
    id: "h1",
    source_url: null,
    name: "Test",
    organizer: null,
    source_timezone: null,
    team_size_max: null,
    eligibility: null,
    prizes: null,
    status,
    created_at: hours(-100),
    last_checked_at: null,
    last_changed_at: null,
    checklist: Array.from({ length: total }, (_, i) => ({ id: `c${i}`, hackathon_id: "h1", text: `item ${i}`, done: i < done, position: i })),
  } as Hackathon;
}

const dl = (kind: string, inHours: number): Deadline =>
  ({ id: kind + inHours, hackathon_id: "h1", kind, label: kind, at_utc: hours(inHours), local_datetime: "", timezone: "UTC" }) as Deadline;

describe("readiness", () => {
  it("on track with plenty of time", () => {
    const r = readiness(hack(1, 4), [dl("submission", 24 * 5)], NOW);
    expect(r.state).toBe("on-track");
    expect(r.label).toBe("25% ready · 5d left");
  });

  it("behind: under 50% with 3 days left", () => {
    const r = readiness(hack(1, 4), [dl("submission", 60)], NOW);
    expect(r.state).toBe("behind");
    expect(r.label).toBe("Behind: 25% done, 2d left");
  });

  it("behind: anything unfinished in the last 24 hours", () => {
    expect(readiness(hack(3, 4), [dl("submission", 10)], NOW).label).toBe("Behind: 75% done, 10h left");
  });

  it("all done close to the deadline is on track", () => {
    expect(readiness(hack(4, 4), [dl("submission", 10)], NOW).state).toBe("on-track");
  });

  it("prefers the submission deadline over earlier dates", () => {
    const r = readiness(hack(0, 2), [dl("registration", 5), dl("submission", 24 * 10)], NOW);
    expect(r.label).toBe("0% ready · 10d left");
  });

  it("submitted, dropped, passed and no checklist", () => {
    expect(readiness(hack(0, 2, "submitted"), [dl("submission", 5)], NOW).label).toBe("Submitted ✓");
    expect(readiness(hack(0, 2, "dropped"), [], NOW).state).toBe("dropped");
    expect(readiness(hack(0, 2), [dl("submission", -5)], NOW).label).toBe("Deadline passed");
    expect(readiness(hack(0, 0), [dl("submission", 30)], NOW).label).toBe("30h left");
  });
});
