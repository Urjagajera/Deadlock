import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, savedBoard } from "../api.ts";
import { ThemeToggle } from "../ThemeToggle.tsx";

export function Landing() {
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const existing = savedBoard.get();

  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const id = existing ?? (await api.createBoard()).id;
      savedBoard.set(id);
      const params = url.trim() ? `?add=${encodeURIComponent(url.trim())}` : "";
      navigate(`/b/${id}${params}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="landing-wrap">
      <ThemeToggle className="ghost small theme-toggle landing-theme" />

      <section className="landing-hero">
        <p className="eyebrow">Hackathon deadline radar</p>
        <h1 className="wordmark">
          Dead<span>lock</span>
        </h1>
        <p className="lede">
          Paste any hackathon link. Deadlock reads the rules page and shows every deadline in <strong>IST</strong>,
          with clashes flagged before they lock you in.
        </p>

        <form className="add-row" onSubmit={start}>
          <input
            type="url"
            placeholder="https://… hackathon rules page"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label="Hackathon link"
          />
          <button disabled={busy}>{busy ? "Opening…" : url.trim() ? "Read the rules" : "Start a board"}</button>
        </form>
        {error && <p className="error">{error}</p>}

        <div className="landing-links">
          {existing && <Link to={`/b/${existing}`}>Open my board →</Link>}
          <Link to="/s/demo">Try the demo board →</Link>
        </div>

        <p className="foot">
          No sign-in: your board's link is its key, so keep it private. Share the read-only link instead.
        </p>
      </section>

      <section className="landing-side" aria-label="What Deadlock does">
        <div className="tile yellow">
          <div className="eyebrow" style={{ color: "inherit", opacity: 0.7 }}>
            “Dec 14, 11:59 PM PT”
          </div>
          <div className="big">Tue 15 Dec, 1:29 PM IST</div>
          <p>PT midnight is lunchtime in India. Every date is converted, with the original words kept beside it.</p>
        </div>
        <div className="tile blue">
          <div className="big">Clashes, flagged early</div>
          <p>Same-day deadlines, deadlines 48 hours apart, and a submission that lands in the middle of another event.</p>
        </div>
        <div className="tile pink">
          <div className="big">A checklist per hackathon</div>
          <p>Built from what the rules say you have to submit, so nothing is missing at 1 AM.</p>
        </div>
      </section>
    </div>
  );
}
