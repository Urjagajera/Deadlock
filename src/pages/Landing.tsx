import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, savedBoard } from "../api.ts";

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
    <main className="page narrow landing">
      <p className="eyebrow">Hackathon deadline radar</p>
      <h1 className="wordmark">
        Dead<span>lock</span>
      </h1>
      <p className="lede">
        Paste any hackathon link. Deadlock reads the rules page and shows every deadline in{" "}
        <strong>IST</strong>, with clashes flagged before they lock you in.
      </p>

      <form className="add-row big" onSubmit={start}>
        <input
          type="url"
          placeholder="https://… hackathon rules page"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          aria-label="Hackathon link"
        />
        <button className="primary" disabled={busy}>
          {busy ? "Opening…" : url.trim() ? "Read the rules" : "Start a board"}
        </button>
      </form>
      {error && <p className="error">{error}</p>}

      <div className="landing-links">
        {existing && <Link to={`/b/${existing}`}>Open my board →</Link>}
        <Link to="/s/demo">Try the demo board →</Link>
      </div>

      <section className="example">
        <div className="example-time mono">Tue 15 Dec, 1:29 PM IST</div>
        <div className="source">“Dec 14, 11:59 PM PT”</div>
        <p>PT midnight is lunchtime in India. Deadlock does the maths so you don't misread the day.</p>
      </section>

      <footer className="foot">
        No sign-in: your board's link is its key, so keep it private. Share the read-only link instead.
      </footer>
    </main>
  );
}
