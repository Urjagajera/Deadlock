import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, savedBoard } from "../api.ts";
import { ThemeToggle } from "../ThemeToggle.tsx";
import { useMe } from "../auth.tsx";

export function Landing() {
  const navigate = useNavigate();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = useMe();
  const existing = me?.boardId ?? savedBoard.get();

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
      <div className="landing-top">
        {me?.user ? (
          <Link className="pill-link" to="/account">
            {me.user.email}
          </Link>
        ) : (
          <>
            <Link className="pill-link" to="/signin">
              Sign in
            </Link>
            <Link className="pill-link solid" to="/signup">
              Create account
            </Link>
          </>
        )}
        <ThemeToggle className="ghost small theme-toggle" />
      </div>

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
          No account needed: a guest board's link is its key, so keep it private. Create an account to lock your
          board to your sign-in and open it on any device.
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
      <PrivacyNote />
    </div>
  );
}

export function PrivacyNote() {
  return (
    <p className="privacy muted small">
      <strong>Privacy:</strong> accounts are optional. We store the hackathon links you add and what's read from
      them, your board's dates and checklists, and a salted hash of your IP address (only to cap usage and stop
      password guessing). If you create an account we also store your email and a scrypt hash of your password
      (never the password itself), plus a sign-in cookie; your email isn't shared or used for anything else, and
      you can delete the account any time. Pages are read by Claude through Netlify AI Gateway. A guest board
      can be edited by anyone with its link; an account board only by you. Anyone with the share link can view a
      board. Saved pages are re-checked daily for changes.
    </p>
  );
}
