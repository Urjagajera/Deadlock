import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, ApiError, savedBoard } from "../api.ts";
import { formatShown, getDisplayZone, zoneLabel } from "../shared/time.ts";
import { findClashes } from "../shared/clashes.ts";
import { readiness } from "../shared/readiness.ts";
import { ZonePicker } from "../zone.tsx";
import { ThemeToggle } from "../ThemeToggle.tsx";
import { useMe } from "../auth.tsx";
import { WeekView } from "../WeekView.tsx";
import { ChangeFeed, downloadIcs, YearCard } from "../extras.tsx";
import { PrivacyNote } from "./Landing.tsx";
import { ClashList, countdown, HackathonCards, HackathonPanel, PersonalForm, Timeline } from "../components.tsx";
import type { BoardView, Deadline, Status } from "../shared/types.ts";

const loadingLines = () => [
  "Reading the rules…",
  "Finding every date…",
  `Converting to ${zoneLabel()}…`,
  "Checking for clashes…",
];

function AddBox({
  onAdd,
  paused,
}: {
  onAdd: (input: { url: string } | { text: string }) => Promise<boolean>;
  paused: boolean;
}) {
  const [mode, setMode] = useState<"url" | "text">("url");
  const [value, setValue] = useState("");

  if (paused) {
    return (
      <div className="card notice">
        Adding new hackathons is paused for now to keep the site free. The demo board and your saved
        deadlines still work.
      </div>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.trim()) return;
    const ok = await onAdd(mode === "url" ? { url: value.trim() } : { text: value });
    if (ok) setValue("");
  }

  return (
    <form className="addbox" onSubmit={submit}>
      {mode === "url" ? (
        <div className="add-row">
          <input
            type="url"
            placeholder="Paste a hackathon link"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Hackathon link"
          />
          <button className="primary">Read the rules</button>
        </div>
      ) : (
        <>
          <textarea
            placeholder="Paste the rules page text: dates, time zone, eligibility, what to submit"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            rows={6}
          />
          <button className="primary">Read this text</button>
        </>
      )}
      <button
        type="button"
        className="link small"
        onClick={() => {
          setMode(mode === "url" ? "text" : "url");
          setValue("");
        }}
      >
        {mode === "url" ? "Page needs JavaScript? Paste its text instead" : "Paste a link instead"}
      </button>
    </form>
  );
}

export function BoardPage({ mode }: { mode: "edit" | "share" }) {
  const { boardId, slug } = useParams();
  const [params, setParams] = useSearchParams();
  const editable = mode === "edit";

  const [view, setView] = useState<BoardView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needText, setNeedText] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [lineIdx, setLineIdx] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<"week" | "list">("week");
  const autoAdded = useRef(false);
  const [needSignIn, setNeedSignIn] = useState(false);
  const me = useMe();
  // Changing it re-renders the board; every date reads the shown zone.
  const [zone, setZone] = useState(getDisplayZone());

  // Clashes depend on calendar days, so work them out in the shown zone.
  const clashes = useMemo(() => (view ? findClashes(view.deadlines) : []), [view, zone]);

  // The next deadline still to act on.
  const nextUp = useMemo(
    () =>
      view?.deadlines.find(
        (d) =>
          d.at_utc &&
          Date.parse(d.at_utc) > Date.now() &&
          d.hackathon_status !== "dropped" &&
          d.hackathon_status !== "submitted",
      ),
    [view],
  );

  // Countdown in the tab title, so it shows even in a background tab.
  useEffect(() => {
    if (!nextUp) {
      document.title = "Deadlock";
      return;
    }
    const tick = () => {
      const left = countdown(nextUp.at_utc!).replace(/^in /, "");
      document.title = Date.parse(nextUp.at_utc!) > Date.now() ? `⏰ ${left} · ${nextUp.label} · Deadlock` : "Deadlock";
    };
    tick();
    const t = setInterval(tick, 30_000);
    return () => {
      clearInterval(t);
      document.title = "Deadlock";
    };
  }, [nextUp]);

  useEffect(() => {
    setView(null);
    const load = editable ? api.board(boardId!) : api.share(slug!);
    load
      .then((v) => {
        setView(v);
        if (editable) savedBoard.set(boardId!);
      })
      .catch((e: ApiError) => {
        setNeedSignIn(!!e.signIn);
        setLoadError(e.message);
      });
    if (editable) api.status().then((s) => setPaused(s.extractionPaused)).catch(() => {});
  }, [boardId, slug, editable]);

  useEffect(() => {
    if (!extracting) return;
    const t = setInterval(() => setLineIdx((i) => (i + 1) % loadingLines().length), 1800);
    return () => clearInterval(t);
  }, [extracting]);

  // Runs a write, swaps in the fresh board it returns, and shows any error.
  const run = useCallback(async (fn: () => Promise<BoardView>): Promise<boolean> => {
    setError(null);
    try {
      setView(await fn());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }, []);

  const add = useCallback(
    async (input: { url: string } | { text: string }): Promise<boolean> => {
      setError(null);
      setNeedText(false);
      setExtracting(true);
      setLineIdx(0);
      try {
        const res = await api.extract(boardId!, input);
        setView(res.view);
        setOpenId(res.hackathonId);
        return true;
      } catch (e) {
        const err = e as ApiError;
        setError(err.message);
        setNeedText(err.needText);
        if (err.duplicateOf) {
          setOpenId(err.duplicateOf);
          return true; // clears the input; nothing new to add
        }
        if (err.paused) setPaused(true);
        return false;
      } finally {
        setExtracting(false);
      }
    },
    [boardId],
  );

  // A link pasted on the landing page arrives as ?add=…
  useEffect(() => {
    const url = params.get("add");
    if (!editable || !url || !view || autoAdded.current) return;
    autoAdded.current = true;
    setParams({}, { replace: true });
    void add({ url });
  }, [params, editable, view, add, setParams]);

  const sidebar = (
    <aside className="sidebar">
      <Link to="/" className="logo">
        Dead<span>lock</span>
      </Link>
      <div className="side-group">Board</div>
      <button className={`side-link ${viewMode === "week" ? "active" : ""}`} onClick={() => setViewMode("week")}>
        <span className="ico">▦</span> <span>Week</span>
      </button>
      <button className={`side-link ${viewMode === "list" ? "active" : ""}`} onClick={() => setViewMode("list")}>
        <span className="ico">☰</span> <span>All deadlines</span>
      </button>
      <a className="side-link" href="#clashes">
        <span className="ico">⚠</span> <span>Clashes</span>
      </a>
      {editable && (
        <a className="side-link" href="#personal">
          <span className="ico">＋</span> <span>My commitments</span>
        </a>
      )}
      <div className="side-group">Tools</div>
      {editable && view && (
        <button
          className="side-link"
          onClick={() => {
            navigator.clipboard.writeText(`${location.origin}/s/${view.board.share_slug}`);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          <span className="ico">⇪</span> <span>{copied ? "Link copied" : "Copy share link"}</span>
        </button>
      )}
      {view && (
        <button
          className="side-link"
          onClick={() => {
            const n = downloadIcs(view.deadlines, `Deadlock: ${view.board.title}`);
            if (!n) setError("No dates with a known time zone to export yet.");
          }}
        >
          <span className="ico">⇩</span> <span>Add to calendar (.ics)</span>
        </button>
      )}
      <Link className="side-link" to="/s/demo">
        <span className="ico">◎</span> <span>Demo board</span>
      </Link>
      <div className="spacer" />
      {me?.user ? (
        <Link className="side-link" to="/account" title={me.user.email}>
          <span className="ico">◉</span> <span className="txt-hide">Account</span>
        </Link>
      ) : (
        me && (
          <Link className="side-link" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>
            <span className="ico">→</span> <span className="txt-hide">Sign in</span>
          </Link>
        )
      )}
      <ZonePicker className="side-link" onChange={setZone} />
      <ThemeToggle className="side-link" />
      <Link className="side-link" to="/">
        <span className="ico">⌂</span> <span className="txt-hide">Home</span>
      </Link>
    </aside>
  );

  if (loadError) {
    return (
      <div className="shell">
        {sidebar}
        <main className="main">
          <h1>{needSignIn ? "Sign in to open this board" : "Board not found"}</h1>
          <p className="muted">{loadError}</p>
          {needSignIn ? (
            <Link className="pill-link solid" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>
              Sign in
            </Link>
          ) : (
            <Link to="/">Back to Deadlock</Link>
          )}
        </main>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="shell">
        {sidebar}
        <main className="main muted">Loading board…</main>
      </div>
    );
  }

  const open = view.hackathons.find((h) => h.id === openId);

  return (
    <div className="shell">
      {sidebar}
      <main className="main">
      {editable && (
        <div className="topbar">
          <AddBox onAdd={add} paused={paused} />
        </div>
      )}

      <div className="page-title">
        <div>
          <span className="eyebrow">
            {view.board.title}
            {!editable && " · read-only"}
          </span>
          <h1>Stay ahead of every deadline</h1>
        </div>
        <div className="pills" role="group" aria-label="View">
          <button aria-pressed={viewMode === "week"} onClick={() => setViewMode("week")}>
            Week
          </button>
          <button aria-pressed={viewMode === "list"} onClick={() => setViewMode("list")}>
            List
          </button>
        </div>
      </div>

      {extracting && (
        <div className="card loading" role="status">
          <span className="spinner" /> {loadingLines()[lineIdx]}
        </div>
      )}
      {error && (
        <div className="card error-card" role="alert">
          {error}
          {needText && <div className="small">Use “Paste its text instead” under the box above.</div>}
        </div>
      )}

      {nextUp && (
        <section className="next-up">
          <span className="eyebrow">Next deadline</span>
          <div className="next-time mono">{formatShown(nextUp.at_utc!)} {zoneLabel()}</div>
          <div>
            <strong>{nextUp.hackathon_name ? `${nextUp.hackathon_name}: ` : ""}{nextUp.label}</strong>{" "}
            <span className="muted">{countdown(nextUp.at_utc!)}</span>
          </div>
        </section>
      )}

      <HackathonCards
        hackathons={view.hackathons}
        deadlines={view.deadlines}
        onOpen={setOpenId}
        readinessOf={(h) => readiness(h, view.deadlines)}
      />

      {viewMode === "week" && <WeekView deadlines={view.deadlines} onOpen={setOpenId} />}

      <div className="board-grid">
        {viewMode === "list" ? (
          <Timeline
            deadlines={view.deadlines}
            editable={editable}
            onOpen={setOpenId}
            onSave={async (d: Deadline, local, tz) => {
              await run(() => api.patchDeadline(boardId!, d.id, { local_datetime: local, timezone: tz }));
            }}
            onDelete={(d) => void run(() => api.deleteDeadline(boardId!, d.id))}
          />
        ) : (
          <div className="card">
            <h2>{editable ? "Fix a date or remove a commitment" : "Where each date came from"}</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Switch to <button className="link" onClick={() => setViewMode("list")}>List</button> to see the exact
              words each date came from{editable ? " and fix any the AI got wrong" : ""}.
            </p>
          </div>
        )}
        <div className="side">
          <ChangeFeed changes={view.changes ?? []} onOpen={setOpenId} />
          <ClashList clashes={clashes} />
          {editable && (
            <PersonalForm
              onAdd={async (input) => {
                await run(() => api.addPersonal(boardId!, input));
              }}
            />
          )}
          <YearCard hackathons={view.hackathons} deadlines={view.deadlines} />
          <details className="card small">
            <summary>Privacy</summary>
            <PrivacyNote />
          </details>
          {!editable && (
            <p className="muted small">
              Want your own? <Link to="/">Start a board</Link>.
            </p>
          )}
        </div>
      </div>

      {open && (
        <HackathonPanel
          h={open}
          editable={editable}
          onClose={() => setOpenId(null)}
          onStatus={(s: Status) => void run(() => api.patchHackathon(boardId!, open.id, { status: s }))}
          onTick={(id, done) => void run(() => api.tick(boardId!, id, done))}
          onAddItem={async (text) => {
            await run(() => api.addChecklist(boardId!, open.id, text));
          }}
          onDeleteItem={(id) => void run(() => api.deleteChecklist(boardId!, id))}
          onDelete={() => {
            setOpenId(null);
            void run(() => api.deleteHackathon(boardId!, open.id));
          }}
          onRecheck={async () => {
            try {
              const res = await api.recheck(boardId!, open.id);
              setView(res.view);
              if (res.result.status === "changed") return `Updated: ${res.result.notes?.length ?? 0} change(s). See "What changed".`;
              if (res.result.status === "skipped") return res.result.reason ?? "Skipped.";
              return "No changes on the page.";
            } catch (e) {
              return (e as Error).message;
            }
          }}
        />
      )}
      </main>
    </div>
  );
}
