import { createHash, randomBytes } from "node:crypto";
import type { Context } from "@netlify/functions";
import * as z from "zod/v4";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra: Record<string, unknown> = {},
  ) {
    super(message);
  }
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

/** Wraps a handler so thrown HttpErrors become JSON responses and anything else a 500. */
export function handle(fn: (req: Request, ctx: Context) => Promise<Response>) {
  return async (req: Request, ctx: Context): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message, ...err.extra }, err.status);
      // Plain text, so it shows up in Netlify's function logs.
      console.error(err instanceof Error ? `${err.name}: ${err.message}\n${err.stack ?? ""}` : String(err));
      return json({ error: "Something went wrong on our side. Try again." }, 500);
    }
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function uuid(value: string | null | undefined, what = "id"): string {
  if (!value || !UUID_RE.test(value)) throw new HttpError(400, `Invalid ${what}`);
  return value.toLowerCase();
}

/** The board id is the edit key; every write sends it in X-Board-Id. */
export function boardIdFrom(req: Request): string {
  return uuid(req.headers.get("x-board-id"), "board id");
}

export async function body<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Body must be JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request");
  }
  return parsed.data;
}

export function ipHash(ctx: Context): string {
  const salt = process.env.IP_HASH_SALT ?? "deadlock";
  return createHash("sha256").update(`${salt}:${ctx.ip ?? "unknown"}`).digest("hex").slice(0, 32);
}

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";
export function randomSlug(length = 10): string {
  const bytes = randomBytes(length);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}
