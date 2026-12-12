import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, savedBoard, type Me } from "./api.ts";
import { ThemeToggle } from "./ThemeToggle.tsx";

/** Who is signed in. Loads once per page. */
export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    api.me().then(setMe).catch(() => setMe({ user: null, boardId: null }));
  }, []);
  return me;
}

function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="auth-wrap">
      <ThemeToggle className="ghost small theme-toggle landing-theme" />
      <div className="auth-card">
        <Link to="/" className="logo dark">
          Dead<span>lock</span>
        </Link>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

/* ---------- Sign in / Create account ---------- */

export function AuthPage({ mode }: { mode: "signin" | "signup" }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signup = mode === "signup";
  const guestBoard = savedBoard.get() ?? undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = signup ? await api.signup(email, password, guestBoard) : await api.login(email, password, guestBoard);
      if (res.boardId) savedBoard.set(res.boardId);
      const next = params.get("next");
      navigate(next && next.startsWith("/") && !next.startsWith("//") ? next : `/b/${res.boardId}`);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthShell title={signup ? "Create your account" : "Welcome back"}>
      <p className="muted small">
        {signup
          ? "Keep your board on every device. Your current board on this device moves into the account."
          : "Sign in to open your board on this device."}
      </p>
      <form className="auth-form" onSubmit={submit}>
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={signup ? "new-password" : "current-password"}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="error">{error}</p>}
        <button disabled={busy}>{busy ? "One moment…" : signup ? "Create account" : "Sign in"}</button>
      </form>
      <p className="small">
        {signup ? (
          <>
            Already have an account? <Link to={`/signin${location.search}`}>Sign in</Link>
          </>
        ) : (
          <>
            New here? <Link to={`/signup${location.search}`}>Create an account</Link>
          </>
        )}
      </p>
      <p className="muted small">
        No account needed to try it: <Link to="/">start a guest board</Link>.
        {signup && " There's no email reset yet, so keep your password somewhere safe."}
      </p>
    </AuthShell>
  );
}

/* ---------- Account settings ---------- */

export function AccountPage() {
  const navigate = useNavigate();
  const me = useMe();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [del, setDel] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (me && !me.user) {
    return (
      <AuthShell title="Account">
        <p>You're not signed in.</p>
        <Link to="/signin?next=/account">Sign in</Link>
      </AuthShell>
    );
  }

  async function act(fn: () => Promise<unknown>, done: string) {
    setMsg(null);
    setError(null);
    try {
      await fn();
      setMsg(done);
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    }
  }

  return (
    <AuthShell title="Your account">
      <p className="muted small">Signed in as {me?.user?.email ?? "…"}</p>
      <div className="auth-actions">
        {me?.boardId && <Link to={`/b/${me.boardId}`}>Open my board →</Link>}
        <button
          className="ghost small"
          onClick={async () => {
            await api.logout().catch(() => {});
            savedBoard.clear();
            navigate("/");
          }}
        >
          Sign out
        </button>
      </div>

      <form
        className="auth-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => api.changePassword(current, next), "Password changed. Other devices were signed out.")) {
            setCurrent("");
            setNext("");
          }
        }}
      >
        <h3>Change password</h3>
        <label>
          Current password
          <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label>
          New password
          <input type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <button>Change password</button>
      </form>

      <form
        className="auth-form danger-zone"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!confirm("Delete your account and your board for good? This can't be undone.")) return;
          if (await act(() => api.deleteAccount(del), "Account deleted.")) {
            savedBoard.clear();
            navigate("/");
          }
        }}
      >
        <h3>Delete account</h3>
        <p className="muted small">Removes your account, your board and everything on it.</p>
        <label>
          Password
          <input type="password" autoComplete="current-password" required value={del} onChange={(e) => setDel(e.target.value)} />
        </label>
        <button className="danger">Delete my account</button>
      </form>

      {msg && <p className="small">{msg}</p>}
      {error && <p className="error">{error}</p>}
    </AuthShell>
  );
}
