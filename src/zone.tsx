import { DISPLAY_ZONES, getDisplayZone, normalizeZone, setDisplayZone, zoneLabel } from "./shared/time.ts";

const KEY = "deadlock.zone";

function deviceZone(): string | null {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return z === "Asia/Calcutta" ? "Asia/Kolkata" : normalizeZone(z);
  } catch {
    return null;
  }
}

/** Picks the zone to show dates in: the saved choice, else this device's zone, else IST. */
export function initDisplayZone(): void {
  setDisplayZone(localStorage.getItem(KEY) ?? deviceZone() ?? "Asia/Kolkata");
}

export function ZonePicker({ onChange, className = "" }: { onChange: (zone: string) => void; className?: string }) {
  const current = getDisplayZone();
  const device = deviceZone();
  const options = [...DISPLAY_ZONES];
  for (const z of [current, device]) {
    if (z && !options.some(([o]) => o === z)) options.unshift([z, zoneLabel(z), `${zoneLabel(z)} (${z})`]);
  }
  return (
    <label className={`zone-picker ${className}`} title="Show every date in this time zone">
      <span className="ico" aria-hidden>
        ◷
      </span>
      <select
        aria-label="Time zone"
        value={current}
        onChange={(e) => {
          setDisplayZone(e.target.value);
          localStorage.setItem(KEY, e.target.value);
          onChange(e.target.value);
        }}
      >
        {options.map(([z, , name]) => (
          <option key={z} value={z}>
            {name}
            {z === device ? " · this device" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
