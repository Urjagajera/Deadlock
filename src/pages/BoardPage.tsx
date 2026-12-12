import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, ApiError, savedBoard } from "../api.ts";
import { formatIst } from "../shared/time.ts";
import { ClashList, countdown, HackathonCards, HackathonPanel, PersonalForm, Timeline } from "../components.tsx";
import type { BoardView, Deadline, Status } from "../shared/types.ts";

const LOADING_LINES = ["Reading the rules…", "Finding every date…", "Converting to IST…", "Checking for clashes…"];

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
  const autoAdded = useRef(false);

  useEffect(() => {
    setView(null);
    const load = editable ? api.board(boardId!) : api.share(slug!);
    load
      .then((v) => {
        setView(v);
        if (editable) savedBoard.set(boardId!);
      })
      .catch((e: Error) => setLoadError(e.message));
    if (editable) api.status().then((s) => setPaused(s.extractionPaused)).catch(() => {});
  }, [boardId, slug, editable]);

  useEffect(() => {
    if (!extracting) return;
    const t = setInterval(() => setLineIdx((i) => (i + 1) % LOADING_LINES.length), 1800);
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

  if (loadError) {
    return (
      <main className="page narrow">
        <h1>Board not found</h1>
        <p className="muted">{loadError}</p>
        <Link to="/">Back to Deadlock</Link>
      </main>
    );
  }
  if (!view) return <main className="page narrow muted">Loading board…</main>;

  const open = view.hackathons.find((h) => h.id === openId);
  const shareUrl = `${location.origin}/s/${view.board.share_slug}`;
  const nextUp = view.deadlines.find(
    (d) => d.at_utc && Date.parse(d.at_utc) > Date.now() && d.hackathon_status !== "dropped" && d.hackathon_status !== "submitted",
  );

  return (
    <main className="page">
      <header className="board-head">
        <Link to="/" className="wordmark small">
          Dead<span>lock</span>
        </Link>
        <div className="board-title">
          <h1>{view.board.title}</h1>
          {!editable && <span className="badge">Read-only</span>}
        </div>
        {editable && (
          <button
            className="ghost"
            onClick={() => {
              navigator.clipboard.writeText(shareUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? "Copied" : "Copy share link"}
          </button>
        )}
      </header>

      {editable && <AddBox onAdd={add} paused={paused} />}
      {extracting && (
        <div className="card loading" role="status">
          <span className="spinner" /> {LOADING_LINES[lineIdx]}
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
          <div className="next-time mono">{formatIst(nextUp.at_utc!)} IST</div>
          <div>
            <strong>{nextUp.hackathon_name ? `${nextUp.hackathon_name}: ` : ""}{nextUp.label}</strong>{" "}
            <span className="muted">{countdown(nextUp.at_utc!)}</span>
          </div>
        </section>
      )}

      <HackathonCards hackathons={view.hackathons} deadlines={view.deadlines} onOpen={setOpenId} />

      <div className="board-grid">
        <Timeline
          deadlines={view.deadlines}
          editable={editable}
          onOpen={setOpenId}
          onSave={async (d: Deadline, local, tz) => {
            await run(() => api.patchDeadline(boardId!, d.id, { local_datetime: local, timezone: tz }));
          }}
          onDelete={(d) => void run(() => api.deleteDeadline(boardId!, d.id))}
        />
        <div className="side">
          <ClashList clashes={view.clashes} />
          {editable && (
            <PersonalForm
              onAdd={async (input) => {
                await run(() => api.addPersonal(boardId!, input));
              }}
            />
          )}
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
        />
      )}
    </main>
  );
}
