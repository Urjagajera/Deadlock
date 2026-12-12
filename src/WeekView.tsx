import { useState } from "react";
import { countdown } from "./components.tsx";
import { formatAsWritten, formatIst, IST, isNightIst, istDayKey } from "./shared/time.ts";
import type { Deadline } from "./shared/types.ts";
import { formatInTimeZone } from "date-fns-tz";

const ICON: Record<string, string> = {
  submission: "↑",
  registration: "✎",
  personal: "★",
  event_start: "▶",
  event_end: "■",
  judging: "⚖",
  results: "✓",
};

const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// Calendar-day maths on "yyyy-MM-dd" keys, done in UTC so no zone can shift a day.
function fromKey(key: string): Date {
  return new Date(`${key}T00:00:00Z`);
}
function toKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function addDays(key: string, n: number): string {
  const d = fromKey(key);
  d.setUTCDate(d.getUTCDate() + n);
  return toKey(d);
}
function mondayOf(key: string): string {
  const dow = (fromKey(key).getUTCDay() + 6) % 7;
  return addDays(key, -dow);
}
function shortDate(key: string): string {
  const d = fromKey(key);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

function dayKeyOf(d: Deadline): string {
  return d.at_utc ? istDayKey(d.at_utc) : d.local_datetime.slice(0, 10);
}

const isActive = (d: Deadline) => d.hackathon_status !== "dropped" && d.hackathon_status !== "submitted";

export function WeekView({ deadlines, onOpen }: { deadlines: Deadline[]; onOpen: (hackathonId: string) => void }) {
  const todayKey = istDayKey(new Date());

  // Start on the week of the next upcoming deadline, so the view is never empty by default.
  const [weekStart, setWeekStart] = useState(() => {
    const next = deadlines.find((d) => d.at_utc && Date.parse(d.at_utc) > Date.now() && isActive(d));
    return mondayOf(next ? dayKeyOf(next) : todayKey);
  });

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const byDay = new Map<string, Deadline[]>();
  for (const d of deadlines) {
    const key = dayKeyOf(d);
    if (key < days[0] || key > days[6]) continue;
    byDay.set(key, [...(byDay.get(key) ?? []), d]);
  }
  const nowLabel = formatInTimeZone(new Date(), IST, "h:mm a");
  const count = days.reduce((n, k) => n + (byDay.get(k)?.length ?? 0), 0);

  return (
    <section className="card">
      <div className="card-head">
        <div className="week-nav">
          <span className="range-pill">
            {shortDate(days[0])} – {shortDate(days[6])}
          </span>
          <button className="icon" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Previous week">
            ‹
          </button>
          <button className="icon" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Next week">
            ›
          </button>
          <button className="ghost small" onClick={() => setWeekStart(mondayOf(todayKey))}>
            This week
          </button>
        </div>
        <span className="muted small">
          {count} item{count === 1 ? "" : "s"} · IST
        </span>
      </div>

      <div className="week-scroll">
        <div className="week">
          {days.map((key, i) => (
            <div key={key} className={`day-head ${key === todayKey ? "today" : ""} ${i >= 5 ? "weekend" : ""}`}>
              <div className="dow">{DOW[i]}</div>
              <div className="date">{shortDate(key)}</div>
            </div>
          ))}
          {days.map((key) => {
            const items = byDay.get(key) ?? [];
            const isToday = key === todayKey;
            const firstUpcoming = isToday
              ? items.findIndex((d) => d.at_utc && Date.parse(d.at_utc) > Date.now())
              : -1;
            return (
              <div key={key} className={`day-col ${items.length ? "" : "empty"}`}>
                {items.map((d, idx) => (
                  <div key={d.id} style={{ display: "contents" }}>
                    {isToday && idx === firstUpcoming && (
                      <div className="now-line">
                        <span>{nowLabel}</span>
                      </div>
                    )}
                    <EventCard d={d} onOpen={onOpen} />
                  </div>
                ))}
                {isToday && (firstUpcoming === -1 || !items.length) && (
                  <div className="now-line">
                    <span>{nowLabel}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function EventCard({ d, onOpen }: { d: Deadline; onOpen: (hackathonId: string) => void }) {
  const known = d.at_utc !== null;
  const time = known ? formatIst(d.at_utc!).split(", ")[1] : formatAsWritten(d.local_datetime).split(", ")[1];
  const upcoming = known && Date.parse(d.at_utc!) > Date.now();
  return (
    <button
      className={`ev k-${d.kind} ${isActive(d) ? "" : "inactive"}`}
      onClick={() => d.hackathon_id && onOpen(d.hackathon_id)}
      disabled={!d.hackathon_id}
    >
      <span className="ev-ico" aria-hidden>
        {ICON[d.kind]}
      </span>
      <span className="ev-title">{d.label}</span>
      {d.hackathon_name && <span className="ev-sub">{d.hackathon_name}</span>}
      <span className="ev-time">
        {time}
        {upcoming ? ` · ${countdown(d.at_utc!)}` : ""}
      </span>
      {known && isNightIst(d.at_utc!) && <span className="badge night">Night deadline</span>}
      {!known && <span className="badge unknown">Zone unknown</span>}
    </button>
  );
}
