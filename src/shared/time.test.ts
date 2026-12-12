import { describe, expect, it } from "vitest";
import { formatAsWritten, formatIst, isNightIst, normalizeZone, toUtc } from "./time.ts";

describe("IST conversion (test table from the build plan)", () => {
  it("Dec 14, 11:59 PM PT -> Tue 15 Dec, 1:29 PM IST", () => {
    const at = toUtc("2026-12-14T23:59", "America/Los_Angeles")!;
    expect(at.toISOString()).toBe("2026-12-15T07:59:00.000Z");
    expect(formatIst(at)).toBe("Tue 15 Dec, 1:29 PM");
    expect(isNightIst(at)).toBe(false);
  });

  it("Jan 25, 5:00 PM PT -> Tue 26 Jan, 6:30 AM IST, night badge", () => {
    const at = toUtc("2027-01-25T17:00", "PT")!;
    expect(formatIst(at)).toBe("Tue 26 Jan, 6:30 AM");
    expect(isNightIst(at)).toBe(true);
  });

  it("Jan 22, 12:00 PM PT -> Sat 23 Jan, 1:30 AM IST, night badge", () => {
    const at = toUtc("2027-01-22T12:00", "America/Los_Angeles")!;
    expect(formatIst(at)).toBe("Sat 23 Jan, 1:30 AM");
    expect(isNightIst(at)).toBe(true);
  });

  it("Dec 20, no time, no zone -> not converted, shown as written", () => {
    expect(toUtc("2026-12-20T23:59", null)).toBeNull();
    expect(formatAsWritten("2026-12-20T23:59")).toBe("Sun 20 Dec, 11:59 PM");
  });
});

describe("zones", () => {
  it("handles daylight saving (PT is UTC-7 in summer)", () => {
    expect(toUtc("2026-07-01T12:00", "America/Los_Angeles")!.toISOString()).toBe(
      "2026-07-01T19:00:00.000Z",
    );
  });

  it("maps AoE to UTC-12", () => {
    expect(normalizeZone("AoE")).toBe("Etc/GMT+12");
    expect(toUtc("2026-12-14T23:59", "AoE")!.toISOString()).toBe("2026-12-15T11:59:00.000Z");
  });

  it("maps abbreviations and rejects junk", () => {
    expect(normalizeZone("EST")).toBe("America/New_York");
    expect(normalizeZone("IST")).toBe("Asia/Kolkata");
    expect(normalizeZone("Europe/Paris")).toBe("Europe/Paris");
    expect(normalizeZone("Mars/Olympus")).toBeNull();
    expect(normalizeZone("")).toBeNull();
  });

  it("rejects malformed local times", () => {
    expect(() => toUtc("Dec 14", "UTC")).toThrow();
  });
});
