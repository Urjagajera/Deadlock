import { formatInTimeZone, fromZonedTime } from "date-fns-tz";

export const IST = "Asia/Kolkata";
export const LOCAL_DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

// Abbreviations pages use, mapped to IANA zones. The model is asked for IANA
// names already; this catches the cases where it copies the abbreviation.
const ZONE_ALIASES: Record<string, string> = {
  PT: "America/Los_Angeles",
  PST: "America/Los_Angeles",
  PDT: "America/Los_Angeles",
  PACIFIC: "America/Los_Angeles",
  MT: "America/Denver",
  MST: "America/Denver",
  MDT: "America/Denver",
  CT: "America/Chicago",
  CST: "America/Chicago",
  CDT: "America/Chicago",
  ET: "America/New_York",
  EST: "America/New_York",
  EDT: "America/New_York",
  EASTERN: "America/New_York",
  IST: "Asia/Kolkata",
  UTC: "UTC",
  GMT: "UTC",
  Z: "UTC",
  BST: "Europe/London",
  CET: "Europe/Berlin",
  CEST: "Europe/Berlin",
  SGT: "Asia/Singapore",
  JST: "Asia/Tokyo",
  // Anywhere on Earth = UTC-12. IANA's Etc/ zones have inverted signs.
  AOE: "Etc/GMT+12",
  "ANYWHERE ON EARTH": "Etc/GMT+12",
};

function isValidZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Returns a usable IANA zone, or null when the zone is missing or unknown. */
export function normalizeZone(tz: string | null | undefined): string | null {
  if (!tz) return null;
  const trimmed = tz.trim();
  if (!trimmed) return null;
  const alias = ZONE_ALIASES[trimmed.toUpperCase()];
  if (alias) return alias;
  return isValidZone(trimmed) ? trimmed : null;
}

/** Converts a wall-clock time in a zone to a UTC instant. Null when the zone is unknown. */
export function toUtc(localDatetime: string, tz: string | null | undefined): Date | null {
  if (!LOCAL_DATETIME_RE.test(localDatetime)) {
    throw new Error(`Bad local datetime: ${localDatetime}`);
  }
  const zone = normalizeZone(tz);
  if (!zone) return null;
  return fromZonedTime(`${localDatetime}:00`, zone);
}

/* ---------- the zone dates are shown in ---------- */

// Zones offered in the picker, with the short label shown next to times.
export const DISPLAY_ZONES: [zone: string, label: string, name: string][] = [
  ["Asia/Kolkata", "IST", "India (IST)"],
  ["America/Los_Angeles", "PT", "US Pacific (PT)"],
  ["America/Denver", "MT", "US Mountain (MT)"],
  ["America/Chicago", "CT", "US Central (CT)"],
  ["America/New_York", "ET", "US Eastern (ET)"],
  ["America/Sao_Paulo", "BRT", "Brazil (BRT)"],
  ["Europe/London", "UK", "UK (GMT/BST)"],
  ["Europe/Berlin", "CET", "Central Europe (CET)"],
  ["Africa/Lagos", "WAT", "West Africa (WAT)"],
  ["Africa/Nairobi", "EAT", "East Africa (EAT)"],
  ["Asia/Dubai", "GST", "Gulf (GST)"],
  ["Asia/Karachi", "PKT", "Pakistan (PKT)"],
  ["Asia/Dhaka", "BST", "Bangladesh (BST)"],
  ["Asia/Singapore", "SGT", "Singapore (SGT)"],
  ["Asia/Tokyo", "JST", "Japan (JST)"],
  ["Australia/Sydney", "AET", "Sydney (AET)"],
  ["UTC", "UTC", "UTC"],
];

let displayZone = IST;

/** Every date on screen is shown in this zone. Defaults to IST. */
export function getDisplayZone(): string {
  return displayZone;
}

export function setDisplayZone(zone: string): void {
  displayZone = normalizeZone(zone) ?? IST;
}

/** Short label for the shown zone: "IST", "PT", or the city for anything else. */
export function zoneLabel(zone = displayZone): string {
  const known = DISPLAY_ZONES.find(([z]) => z === zone);
  if (known) return known[1];
  return zone.split("/").pop()!.replace(/_/g, " ");
}

const DISPLAY = "EEE d MMM, h:mm a";

/** "Tue 15 Dec, 1:29 PM" in the shown zone. */
export function formatShown(at: Date | string): string {
  return formatInTimeZone(new Date(at), displayZone, DISPLAY);
}

/** Shows a zone-less local time exactly as written, without converting it. */
export function formatAsWritten(localDatetime: string): string {
  return formatInTimeZone(new Date(`${localDatetime}:00Z`), "UTC", DISPLAY);
}

/** 12:00 AM to 6:59 AM in the shown zone: the deadlines people read as the wrong day. */
export function isNight(at: Date | string): boolean {
  const hour = Number(formatInTimeZone(new Date(at), displayZone, "H"));
  return hour < 7;
}

/** Calendar day in the shown zone, "2026-12-15". */
export function dayKey(at: Date | string): string {
  return formatInTimeZone(new Date(at), displayZone, "yyyy-MM-dd");
}

export function formatDay(at: Date | string): string {
  return formatInTimeZone(new Date(at), displayZone, "EEE d MMM");
}

/** Clock time in the shown zone, "1:29 PM". */
export function formatClock(at: Date | string): string {
  return formatInTimeZone(new Date(at), displayZone, "h:mm a");
}
