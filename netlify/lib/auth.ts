import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import type { Context } from "@netlify/functions";
import { num, type Config } from "./config.ts";
import { q } from "./db.ts";
import { HttpError } from "./http.ts";

/* ---------- passwords (scrypt) ---------- */

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };

function scrypt(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scryptCb(password, salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const { N, r, p, keylen } = SCRYPT;
  const key = await scrypt(password, salt, keylen, { N, r, p });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algo, N, r, p, salt, hash] = stored.split("$");
  if (algo !== "scrypt" || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const key = await scrypt(password, Buffer.from(salt, "base64"), expected.length, {
    N: Number(N),
    r: Number(r),
    p: Number(p),
  });
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/* ---------- sessions (HttpOnly cookie, hashed in the database) ---------- */

// Netlify Functions read and write cookies through context.cookies (the raw
// Cookie header isn't passed to the function).
const COOKIE = "dl_session";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export async function createSession(ctx: Context, userId: string, config: Config): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const days = num(config, "session_days");
  await q("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, NOW() + make_interval(days => $3))", [
    sha(token),
    userId,
    days,
  ]);
  // Housekeeping: drop this user's expired sessions.
  await q("DELETE FROM sessions WHERE user_id = $1 AND expires_at < NOW()", [userId]);
  ctx.cookies.set({
    name: COOKIE,
    value: token,
    path: "/",
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    expires: new Date(Date.now() + days * 86_400_000),
  });
}

export async function endSession(ctx: Context): Promise<void> {
  const token = ctx.cookies.get(COOKIE);
  if (token) await q("DELETE FROM sessions WHERE token_hash = $1", [sha(token)]);
  ctx.cookies.delete({ name: COOKIE, path: "/" });
}

export interface User {
  id: string;
  email: string;
}

export async function sessionUser(ctx: Context): Promise<User | null> {
  const token = ctx.cookies.get(COOKIE);
  if (!token) return null;
  const rows = await q<User>(
    `SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [sha(token)],
  );
  return rows[0] ?? null;
}

export async function requireUser(ctx: Context): Promise<User> {
  const user = await sessionUser(ctx);
  if (!user) throw new HttpError(401, "Please sign in first.", { signIn: true });
  return user;
}

/* ---------- rate limits ---------- */

export async function assertAuthAllowed(
  kind: "login" | "signup",
  ip: string,
  config: Config,
  email?: string,
): Promise<void> {
  if (kind === "login") {
    const [r] = await q<{ for_email: string; for_ip: string }>(
      `SELECT COUNT(*) FILTER (WHERE email = $3) AS for_email, COUNT(*) AS for_ip
       FROM auth_attempts
       WHERE ip_hash = $1 AND kind = 'login' AND NOT ok AND created_at > NOW() - make_interval(mins => $2)`,
      [ip, num(config, "login_window_minutes"), email ?? ""],
    );
    if (
      Number(r.for_email) >= num(config, "login_max_failures") ||
      Number(r.for_ip) >= num(config, "login_max_failures_ip")
    ) {
      throw new HttpError(429, "Too many wrong attempts. Wait a few minutes and try again.");
    }
  } else {
    const [r] = await q<{ n: string }>(
      `SELECT COUNT(*) AS n FROM auth_attempts
       WHERE ip_hash = $1 AND kind = 'signup' AND ok AND created_at > NOW() - INTERVAL '1 day'`,
      [ip],
    );
    if (Number(r.n) >= num(config, "signup_per_ip_daily")) {
      throw new HttpError(429, "Too many new accounts from here today. Try again tomorrow.");
    }
  }
}

export async function logAttempt(kind: "login" | "signup", ip: string, ok: boolean, email?: string): Promise<void> {
  await q("INSERT INTO auth_attempts (ip_hash, kind, ok, email) VALUES ($1, $2, $3, $4)", [ip, kind, ok, email ?? null]);
}
