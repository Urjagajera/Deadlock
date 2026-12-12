import { useState, type FormEvent } from "react";
import { formatAsWritten, formatShown, formatDay, isNight, dayKey, zoneLabel } from "./shared/time.ts";
import { STATUSES, type Clash, type Deadline, type Hackathon, type Status } from "./shared/types.ts";
import type { Readiness } from "./shared/readiness.ts";

export const ZONES = [
  ["Asia/Kolkata", "IST"],
  ["America/Los_Angeles", "PT"],
  ["America/New_York", "ET"],
  ["UTC", "UTC"],
  ["Etc/GMT+12", "AoE"],
  ["Europe/London", "UK"],
  ["Europe/Berlin", "CET"],
  ["Asia/Singapore", "SGT"],
] as const;

const KIND_LABEL: Record<string, string> = {
  registration: "Registration",
  submission: "Submission",
  judging: "Judging",
  results: "Results",
  event_start: "Event starts",
  event_end: "Event ends",
  personal: "Mine",
};

export function countdown(atUtc: string, now = Date.now()): string {
  const ms = Date.parse(atUtc) - now;
  const abs = Math.abs(ms);
  if (abs < 60_000) return ms >= 0 ? "in under a minute" : "just now";
  const days = Math.floor(abs / 86_400_000);
  const hours = Math.floor((abs % 86_400_000) / 3_600_000);
  const mins = Math.floor((abs % 3_600_000) / 60_000);
  const text = days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  return ms >= 0 ? `in ${text}` : `${text} ago`;
}

/* ---------- Clashes ---------- */

export function ClashList({ clashes }: { clashes: Clash[] }) {
  if (!clashes.length) {
    return (
      <section className="card clashes" id="clashes">
        <h2>Clashes</h2>
        <p className="muted">No clashes. Every deadline has room to breathe.</p>
      </section>
    );
  }
  return (
    <section className="card clashes" id="clashes">
      <h2>
        Clashes <span className="count">{clashes.length}</span>
      </h2>
      <ul>
        {clashes.map((c, i) => (
          <li key={i} className={`clash sev-${c.severity}`}>
            <span className="dot" aria-label={`${c.severity} severity`} />
            <div>
              <div className="clash-items">
                <strong>{c.a}</strong> <span className="muted">×</span> <strong>{c.b}</strong>
              </div>
              <div className="muted small">{c.message}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- Timeline ---------- */

function DeadlineEditor({
  d,
  onSave,
  onCancel,
}: {
  d: Deadline;
  onSave: (local: string, tz: string | null) => Promise<void>;
  onCancel: () => void;
}) {
  const [local, setLocal] = useState(d.local_datetime);
  const [tz, setTz] = useState(d.timezone ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="editor"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onSave(local, tz || null).finally(() => setBusy(false));
      }}
    >
      <input type="datetime-local" value={local} onChange={(e) => setLocal(e.target.value)} required />
      <select value={tz} onChange={(e) => setTz(e.target.value)} aria-label="Time zone">
        <option value="">Zone unknown</option>
        {ZONES.map(([value, label]) => (
          <option key={value} value={value}>
            {label} ({value})
          </option>
        ))}
        {d.timezone && !ZONES.some(([v]) => v === d.timezone) && <option value={d.timezone}>{d.timezone}</option>}
      </select>
      <button className="primary small" disabled={busy}>
        Save
      </button>
      <button type="button" className="ghost small" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}

function DeadlineRow({
  d,
  editable,
  onOpen,
  onSave,
  onDelete,
}: {
  d: Deadline;
  editable: boolean;
  onOpen: (hackathonId: string) => void;
  onSave: (d: Deadline, local: string, tz: string | null) => Promise<void>;
  onDelete: (d: Deadline) => void;
}) {
  const [editing, setEditing] = useState(false);
  const known = d.at_utc !== null;
  const past = known && Date.parse(d.at_utc!) < Date.now();
  const inactive = d.hackathon_status === "dropped" || d.hackathon_status === "submitted";
  const night = known && isNight(d.at_utc!);

  return (
    <li className={`row kind-${d.kind} ${past ? "past" : ""} ${inactive ? "inactive" : ""}`}>
      <div className="when">
        <div className="time mono">
          {known ? formatShown(d.at_utc!).split(", ")[1] : formatAsWritten(d.local_datetime).split(", ")[1]}
        </div>
        {known && !past && <div className="countdown">{countdown(d.at_utc!)}</div>}
      </div>
      <div className="what">
        <div className="title-line">
          <span className={`kind-tag k-${d.kind}`}>{KIND_LABEL[d.kind]}</span>
          <span className="label">{d.label}</span>
          {d.hackathon_id && (
            <button className="link hack-name" onClick={() => onOpen(d.hackathon_id!)}>
              {d.hackathon_name}
            </button>
          )}
        </div>
        <div className="badges">
          {night && <span className="badge night">Night deadline</span>}
          {!known && <span className="badge unknown">Zone unknown, shown as written</span>}
          {d.confidence === "low" && <span className="badge low">Low confidence</span>}
          {d.confidence === "medium" && <span className="badge medium">Year guessed</span>}
          {d.hackathon_status === "submitted" && <span className="badge done">Submitted</span>}
        </div>
        {d.source_text && <div className="source">“{d.source_text}”</div>}
        {editing && (
          <DeadlineEditor
            d={d}
            onCancel={() => setEditing(false)}
            onSave={async (local, tz) => {
              await onSave(d, local, tz);
              setEditing(false);
            }}
          />
        )}
      </div>
      {editable && !editing && (
        <div className="row-actions">
          <button className="ghost small" onClick={() => setEditing(true)}>
            Fix
          </button>
          {d.kind === "personal" && (
            <button className="ghost small" onClick={() => onDelete(d)} aria-label="Delete">
              ✕
            </button>
          )}
        </div>
      )}
    </li>
  );
}

export function Timeline(props: {
  deadlines: Deadline[];
  editable: boolean;
  onOpen: (hackathonId: string) => void;
  onSave: (d: Deadline, local: string, tz: string | null) => Promise<void>;
  onDelete: (d: Deadline) => void;
}) {
  const [showPast, setShowPast] = useState(false);
  const cutoff = Date.now() - 86_400_000;
  const isPast = (d: Deadline) => d.at_utc !== null && Date.parse(d.at_utc) < cutoff;
  const past = props.deadlines.filter(isPast);
  const shown = showPast ? props.deadlines : props.deadlines.filter((d) => !isPast(d));

  // Group by day in the shown zone; zone-unknown dates group by the day as written.
  const groups: { key: string; label: string; items: Deadline[] }[] = [];
  for (const d of shown) {
    const key = d.at_utc ? dayKey(d.at_utc) : d.local_datetime.slice(0, 10);
    const label = d.at_utc ? formatDay(d.at_utc) : formatAsWritten(d.local_datetime).split(", ")[0];
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(d);
    else groups.push({ key, label, items: [d] });
  }

  return (
    <section className="card timeline">
      <div className="card-head">
        <h2>Timeline</h2>
        <span className="muted small">All times in {zoneLabel()}</span>
      </div>
      {past.length > 0 && (
        <button className="link small" onClick={() => setShowPast(!showPast)}>
          {showPast ? "Hide" : "Show"} {past.length} past deadline{past.length === 1 ? "" : "s"}
        </button>
      )}
      {!groups.length && <p className="muted">No deadlines yet. Paste a hackathon link above.</p>}
      {groups.map((g) => (
        <div key={g.key} className="day">
          <h3 className="day-label">{g.label}</h3>
          <ul>
            {g.items.map((d) => (
              <DeadlineRow key={d.id} d={d} {...props} />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/* ---------- Personal commitments ---------- */

export function PersonalForm({
  onAdd,
}: {
  onAdd: (input: { label: string; local_datetime: string; timezone: string }) => Promise<void>;
}) {
  const [label, setLabel] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("23:59");
  const [tz, setTz] = useState("Asia/Kolkata");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await onAdd({ label, local_datetime: `${date}T${time || "23:59"}`, timezone: tz });
      setLabel("");
      setDate("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card" id="personal">
      <h2>Add my own commitment</h2>
      <form className="personal" onSubmit={submit}>
        <input placeholder="e.g. SSIP proposal due" value={label} onChange={(e) => setLabel(e.target.value)} required />
        <div className="personal-when">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required aria-label="Date" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" />
          <select value={tz} onChange={(e) => setTz(e.target.value)} aria-label="Time zone">
            {ZONES.map(([value, short]) => (
              <option key={value} value={value}>
                {short}
              </option>
            ))}
          </select>
        </div>
        <p className="muted small">No time? It defaults to 11:59 PM.</p>
        <button className="primary" disabled={busy}>
          {busy ? "Adding…" : "Add"}
        </button>
      </form>
    </section>
  );
}

/* ---------- Hackathons ---------- */

function nextDeadline(h: Hackathon, deadlines: Deadline[]): Deadline | undefined {
  const now = Date.now();
  return deadlines.find(
    (d) => d.hackathon_id === h.id && d.at_utc && Date.parse(d.at_utc) > now && d.kind !== "results",
  );
}

export function HackathonCards({
  hackathons,
  deadlines,
  onOpen,
  readinessOf,
}: {
  hackathons: Hackathon[];
  deadlines: Deadline[];
  onOpen: (id: string) => void;
  readinessOf: (h: Hackathon) => Readiness;
}) {
  if (!hackathons.length) return null;
  return (
    <section className="hack-grid">
      {hackathons.map((h) => {
        const next = nextDeadline(h, deadlines);
        const done = h.checklist.filter((c) => c.done).length;
        const ready = readinessOf(h);
        return (
          <button key={h.id} className={`hack-card status-${h.status}`} onClick={() => onOpen(h.id)}>
            <div className="hack-card-top">
              <span>
                <span className={`status-pill s-${h.status}`}>{h.status}</span>{" "}
                {h.last_changed_at && Date.now() - Date.parse(h.last_changed_at) < 3 * 86_400_000 && (
                  <span className="status-pill updated">Updated</span>
                )}
              </span>
              {h.checklist.length > 0 && (
                <span className="muted small">
                  {done}/{h.checklist.length} done
                </span>
              )}
            </div>
            <div className="hack-card-name">{h.name}</div>
            <div className="muted small">
              {next ? `${next.label}: ${formatShown(next.at_utc!)} ${zoneLabel()}` : "No upcoming deadline"}
            </div>
            {h.checklist.length > 0 && (
              <div className={`progress r-${ready.state}`}>
                <span style={{ width: `${(done / h.checklist.length) * 100}%` }} />
              </div>
            )}
            <div className={`readiness r-${ready.state}`}>{ready.label}</div>
          </button>
        );
      })}
    </section>
  );
}

export function HackathonPanel({
  h,
  editable,
  onClose,
  onStatus,
  onTick,
  onAddItem,
  onDeleteItem,
  onDelete,
  onRecheck,
}: {
  h: Hackathon;
  editable: boolean;
  onClose: () => void;
  onStatus: (s: Status) => void;
  onTick: (id: string, done: boolean) => void;
  onAddItem: (text: string) => Promise<void>;
  onDeleteItem: (id: string) => void;
  onDelete: () => void;
  onRecheck: () => Promise<string>;
}) {
  const [item, setItem] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState<string | null>(null);
  const facts: [string, string | number | null][] = [
    ["Organizer", h.organizer],
    ["Max team size", h.team_size_max],
    ["Time zone on page", h.source_timezone],
    ["Eligibility", h.eligibility],
    ["Prizes", h.prizes],
  ];

  return (
    <div className="panel-backdrop" onClick={onClose}>
      <aside className="panel" onClick={(e) => e.stopPropagation()} aria-label={h.name}>
        <button className="ghost close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <h2>{h.name}</h2>
        {h.source_url && (
          <a className="small" href={h.source_url} target="_blank" rel="noreferrer noopener">
            Rules page ↗
          </a>
        )}

        <label className="status-select">
          Status
          <select value={h.status} disabled={!editable} onChange={(e) => onStatus(e.target.value as Status)}>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>

        <dl className="facts">
          {facts.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v ?? <span className="muted">Not on the page</span>}</dd>
            </div>
          ))}
        </dl>

        {h.source_url && (
          <div className="recheck">
            <div className="small muted">
              {h.last_checked_at ? `Page checked ${countdown(h.last_checked_at)}` : "Not re-checked yet"}
              {" · re-checked daily"}
            </div>
            {editable && (
              <button
                className="ghost small"
                disabled={checking}
                onClick={async () => {
                  setChecking(true);
                  setCheckMsg(null);
                  setCheckMsg(await onRecheck());
                  setChecking(false);
                }}
              >
                {checking ? "Checking the page…" : "Re-check now"}
              </button>
            )}
            {checkMsg && <div className="small">{checkMsg}</div>}
          </div>
        )}

        <h3>Submission checklist</h3>
        {!h.checklist.length && <p className="muted small">The page didn't list what to submit.</p>}
        <ul className="checklist">
          {h.checklist.map((c) => (
            <li key={c.id}>
              <label>
                <input
                  type="checkbox"
                  checked={c.done}
                  disabled={!editable}
                  onChange={(e) => onTick(c.id, e.target.checked)}
                />
                <span className={c.done ? "done" : ""}>{c.text}</span>
              </label>
              {editable && (
                <button className="ghost small" onClick={() => onDeleteItem(c.id)} aria-label="Remove item">
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
        {editable && (
          <form
            className="add-row"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!item.trim()) return;
              await onAddItem(item.trim());
              setItem("");
            }}
          >
            <input placeholder="Add an item" value={item} onChange={(e) => setItem(e.target.value)} />
            <button className="ghost">Add</button>
          </form>
        )}

        {editable && (
          <button
            className="danger"
            onClick={() => {
              if (confirm(`Remove ${h.name} and its deadlines from this board?`)) onDelete();
            }}
          >
            Remove hackathon
          </button>
        )}
      </aside>
    </div>
  );
}
