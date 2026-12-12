import type { Context, Config as FnConfig } from "@netlify/functions";
import * as z from "zod/v4";
import {
  assertAuthAllowed,
  createSession,
  endSession,
  hashPassword,
  logAttempt,
  requireUser,
  sessionUser,
  verifyPassword,
} from "../lib/auth.ts";
import { getConfig, num, type Config } from "../lib/config.ts";
import { q } from "../lib/db.ts";
import { body, handle, HttpError, ipHash, json, randomSlug } from "../lib/http.ts";

const Email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address.")).pipe(z.string().max(254));
const Password = z.string().max(200);
const Credentials = z.object({
  email: Email,
  password: Password,
  // The guest board on this device, so it can move into the account.
  boardId: z.string().uuid().optional(),
});

function checkLength(password: string, config: Config) {
  const min = num(config, "password_min_length");
  if (password.length < min) throw new HttpError(400, `Use a password of at least ${min} characters.`);
}

/** The account's board: its own, or the guest board from this device, or a new one. */
async function boardFor(userId: string, guestBoardId?: string): Promise<string> {
  const own = await q<{ id: string }>(
    "SELECT id FROM boards WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1",
    [userId],
  );
  if (own[0]) return own[0].id;
  if (guestBoardId) {
    const claimed = await q<{ id: string }>(
      "UPDATE boards SET user_id = $1 WHERE id = $2 AND user_id IS NULL RETURNING id",
      [userId, guestBoardId],
    );
    if (claimed[0]) return claimed[0].id;
  }
  const created = await q<{ id: string }>(
    "INSERT INTO boards (share_slug, user_id) VALUES ($1, $2) RETURNING id",
    [randomSlug(), userId],
  );
  return created[0].id;
}

async function me(ctx: Context) {
  const user = await sessionUser(ctx);
  if (!user) return { user: null, boardId: null };
  const rows = await q<{ id: string }>(
    "SELECT id FROM boards WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1",
    [user.id],
  );
  return { user: { email: user.email }, boardId: rows[0]?.id ?? null };
}

// POST   /api/auth/signup    { email, password, boardId? }
// POST   /api/auth/login     { email, password, boardId? }
// POST   /api/auth/logout
// GET    /api/auth/me        -> { user: { email } | null, boardId }
// POST   /api/auth/password  { current, next }
// DELETE /api/auth/me        { password }  deletes the account and its boards
export default handle(async (req, ctx) => {
  const action = new URL(req.url).pathname.replace(/\/+$/, "").split("/").pop();
  const config = await getConfig();
  const ip = ipHash(ctx);

  if (action === "me" && req.method === "GET") {
    return json(await me(ctx));
  }

  if (action === "signup" && req.method === "POST") {
    const input = await body(req, Credentials);
    checkLength(input.password, config);
    await assertAuthAllowed("signup", ip, config);
    const hash = await hashPassword(input.password);
    const rows = await q<{ id: string }>(
      "INSERT INTO users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id",
      [input.email, hash],
    );
    if (!rows[0]) throw new HttpError(409, "An account with that email already exists. Sign in instead.");
    await logAttempt("signup", ip, true, input.email);
    const boardId = await boardFor(rows[0].id, input.boardId);
    await createSession(ctx, rows[0].id, config);
    return json({ user: { email: input.email }, boardId }, 201);
  }

  if (action === "login" && req.method === "POST") {
    const input = await body(req, Credentials);
    await assertAuthAllowed("login", ip, config, input.email);
    const rows = await q<{ id: string; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE email = $1",
      [input.email],
    );
    // Same work whether or not the email exists, so timing doesn't reveal accounts.
    const ok = rows[0]
      ? await verifyPassword(input.password, rows[0].password_hash)
      : (await hashPassword(input.password), false);
    await logAttempt("login", ip, ok, input.email);
    if (!ok) throw new HttpError(401, "Wrong email or password.");
    const boardId = await boardFor(rows[0].id, input.boardId);
    await createSession(ctx, rows[0].id, config);
    return json({ user: { email: input.email }, boardId });
  }

  if (action === "logout" && req.method === "POST") {
    await endSession(ctx);
    return json({ ok: true });
  }

  if (action === "password" && req.method === "POST") {
    const user = await requireUser(ctx);
    const input = await body(req, z.object({ current: Password, next: Password }));
    checkLength(input.next, config);
    const [row] = await q<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [user.id]);
    if (!(await verifyPassword(input.current, row.password_hash))) {
      throw new HttpError(401, "Your current password is wrong.");
    }
    await q("UPDATE users SET password_hash = $2 WHERE id = $1", [user.id, await hashPassword(input.next)]);
    // Sign out every other device; keep this one signed in with a fresh session.
    await q("DELETE FROM sessions WHERE user_id = $1", [user.id]);
    await createSession(ctx, user.id, config);
    return json({ ok: true });
  }

  if (action === "me" && req.method === "DELETE") {
    const user = await requireUser(ctx);
    const input = await body(req, z.object({ password: Password }));
    const [row] = await q<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [user.id]);
    if (!(await verifyPassword(input.password, row.password_hash))) {
      throw new HttpError(401, "That password is wrong.");
    }
    await q("DELETE FROM users WHERE id = $1", [user.id]); // boards and sessions cascade
    await endSession(ctx);
    return json({ ok: true });
  }

  throw new HttpError(404, "Not found");
});

export const config: FnConfig = {
  path: ["/api/auth/signup", "/api/auth/login", "/api/auth/logout", "/api/auth/me", "/api/auth/password"],
};
