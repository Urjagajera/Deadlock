import { countdown } from "./components.tsx";
import { isNightIst } from "./shared/time.ts";
import type { Change, Deadline, Hackathon } from "./shared/types.ts";

/* ---------- What changed ---------- */

export function ChangeFeed({ changes, onOpen }: { changes: Change[]; onOpen: (id: string) => void }) {
  if (!changes.length) return null;
  return (
    <section className="card changes" id="changes">
      <div className="card-head">
        <h2>What changed</h2>
        <span className="muted small">Pages are re-checked daily</span>
      </div>
      <ul>
        {changes.slice(0, 8).map((c) => (
          <li key={c.id}>
            <span className="change-dot" aria-hidden />
            <div>
              <div className="small">{c.summary}</div>
              <div className="muted small">
                {c.hackathon_id ? (
                  <button className="link" onClick={() => onOpen(c.hackathon_id!)}>
                    {c.hackathon_name}
                  </button>
                ) : null}{" "}
                · {countdown(c.created_at)}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Your hackathon year ---------- */

export function YearCard({ hackathons, deadlines }: { hackathons: Hackathon[]; deadlines: Deadline[] }) {
  if (!hackathons.length) return null;
  const by = (s: string) => hackathons.filter((h) => h.status === s).length;
  const submitted = by("submitted");
  const active = hackathons.length - submitted - by("dropped");
  const nights = deadlines.filter((d) => d.at_utc && isNightIst(d.at_utc)).length;
  const ticks = hackathons.reduce((n, h) => n + h.checklist.filter((c) => c.done).length, 0);
  const tiles: [string, number][] = [
    ["Hackathons", hackathons.length],
    ["In progress", active],
    ["Submitted", submitted],
    ["Night deadlines", nights],
    ["Checklist ticks", ticks],
  ];
  return (
    <section className="card year">
      <h2>Your hackathon year</h2>
      <div className="year-grid">
        {tiles.map(([label, value]) => (
          <div key={label} className="year-tile">
            <div className="year-num">{value}</div>
            <div className="muted small">{label}</div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- Calendar export (.ics), built in the browser ---------- */

function icsDate(iso: string): string {
  return iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}
function icsText(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
}

export function downloadIcs(deadlines: Deadline[], title: string): number {
  const stamp = icsDate(new Date().toISOString());
  const events = deadlines
    .filter((d) => d.at_utc)
    .map((d) => {
      const start = icsDate(d.at_utc!);
      const end = icsDate(new Date(Date.parse(d.at_utc!) + 30 * 60_000).toISOString());
      const summary = d.hackathon_name ? `${d.hackathon_name}: ${d.label}` : d.label;
      return [
        "BEGIN:VEVENT",
        `UID:${d.id}@deadlock`,
        `DTSTAMP:${stamp}`,
        `DTSTART:${start}`,
        `DTEND:${end}`,
        `SUMMARY:${icsText(summary)}`,
        d.source_text ? `DESCRIPTION:${icsText(`Page says: ${d.source_text}`)}` : "",
        "BEGIN:VALARM",
        "TRIGGER:-PT24H",
        "ACTION:DISPLAY",
        `DESCRIPTION:${icsText(summary)} in 24 hours`,
        "END:VALARM",
        "END:VEVENT",
      ]
        .filter(Boolean)
        .join("\r\n");
    });
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Deadlock//EN", `X-WR-CALNAME:${icsText(title)}`, ...events, "END:VCALENDAR"].join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "deadlock-deadlines.ics";
  a.click();
  URL.revokeObjectURL(url);
  return events.length;
}
