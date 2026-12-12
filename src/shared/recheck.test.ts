import { describe, expect, it } from "vitest";
import { diffDates, signalLines, type NewDate, type OldDate } from "./recheck.ts";

describe("signalLines", () => {
  it("keeps date and rule lines, drops the rest", () => {
    const lines = signalLines(
      "Welcome!\nSubmissions close Monday, Dec 14 at 11:59pm PT\nOur sponsors\nTeams of up to 2\nGrand prize $5,000",
    );
    expect(lines).toEqual([
      "grand prize $5,000",
      "submissions close monday, dec 14 at 11:59pm pt",
      "teams of up to 2",
    ]);
  });

  it("ignores counters that change on every visit", () => {
    const a = signalLines("Deadline Dec 14\nRegistration: 1,203 participants\n3 days left");
    const b = signalLines("Deadline Dec 14\nRegistration: 1,388 participants\n2 days left");
    expect(a).toEqual(b);
  });

  it("notices when a date changes", () => {
    expect(signalLines("Deadline Dec 14, 11:59 PM PT")).not.toEqual(signalLines("Deadline Dec 16, 11:59 PM PT"));
  });
});

const old = (over: Partial<OldDate>): OldDate => ({
  id: "o1",
  kind: "submission",
  label: "Submission deadline",
  local_datetime: "2026-12-14T23:59",
  timezone: "America/Los_Angeles",
  at_utc: "2026-12-15T07:59:00.000Z",
  edited: false,
  ...over,
});
const fresh = (over: Partial<NewDate>): NewDate => ({
  kind: "submission",
  label: "Submission deadline",
  local_datetime: "2026-12-14T23:59",
  timezone: "America/Los_Angeles",
  at_utc: "2026-12-15T07:59:00.000Z",
  source_text: "Dec 14, 11:59 PM PT",
  confidence: "high",
  ...over,
});

describe("diffDates", () => {
  it("no notes when nothing moved", () => {
    const d = diffDates([old({})], [fresh({})]);
    expect(d.notes).toEqual([]);
    expect(d.updates).toHaveLength(1);
  });

  it("reports a moved deadline in IST", () => {
    const d = diffDates([old({})], [fresh({ local_datetime: "2026-12-16T23:59", at_utc: "2026-12-17T07:59:00.000Z" })]);
    expect(d.notes).toEqual(["Submission deadline moved from Tue 15 Dec, 1:29 PM IST to Thu 17 Dec, 1:29 PM IST."]);
  });

  it("pairs a reworded label of the same kind", () => {
    const d = diffDates([old({})], [fresh({ label: "Final submissions due" })]);
    expect(d.inserts).toHaveLength(0);
    expect(d.deletes).toHaveLength(0);
  });

  it("adds new dates and removes ones that disappeared", () => {
    const d = diffDates(
      [old({}), old({ id: "o2", kind: "judging", label: "Judging" })],
      [fresh({}), fresh({ kind: "results", label: "Winners announced", at_utc: "2026-12-18T08:00:00.000Z", local_datetime: "2026-12-18T00:00" })],
    );
    expect(d.inserts.map((x) => x.label)).toEqual(["Winners announced"]);
    expect(d.deletes).toEqual(["o2"]);
  });

  it("never touches a date the user fixed", () => {
    const d = diffDates(
      [old({ edited: true }), old({ id: "o2", kind: "judging", label: "Judging", edited: true })],
      [fresh({ local_datetime: "2026-12-16T23:59", at_utc: "2026-12-17T07:59:00.000Z" })],
    );
    expect(d.updates).toHaveLength(0);
    expect(d.deletes).toHaveLength(0);
    expect(d.notes[0]).toContain("Kept your fix");
  });
});
