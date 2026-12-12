import type { BoardView } from "./shared/types.ts";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public needText = false,
    public paused = false,
    public signIn = false,
    /** Set when the link is already on the board: that hackathon's id. */
    public duplicateOf: string | null = null,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit & { boardId?: string } = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (init.boardId) headers["x-board-id"] = init.boardId;
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers });
  } catch {
    throw new ApiError("You seem to be offline.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data.error ?? `Request failed (${res.status})`,
      res.status,
      !!data.needText,
      !!data.paused,
      !!data.signIn,
      typeof data.duplicateOf === "string" ? data.duplicateOf : null,
    );
  }
  return data as T;
}

const send = (method: string, boardId: string, data?: unknown) => ({
  method,
  boardId,
  body: data === undefined ? undefined : JSON.stringify(data),
});

export const api = {
  createBoard: () => call<{ id: string; share_slug: string }>("/api/boards", { method: "POST" }),
  board: (id: string) => call<BoardView>(`/api/boards/${id}`),
  share: (slug: string) => call<BoardView>(`/api/share/${slug}`),
  status: () => call<{ extractionPaused: boolean }>("/api/status"),

  extract: (boardId: string, input: { url: string } | { text: string }) =>
    call<{ hackathonId: string; view: BoardView }>("/api/extract", send("POST", boardId, input)),

  patchHackathon: (boardId: string, id: string, patch: Record<string, unknown>) =>
    call<BoardView>(`/api/hackathons/${id}`, send("PATCH", boardId, patch)),
  recheck: (boardId: string, id: string) =>
    call<{ result: { status: "unchanged" | "changed" | "skipped"; notes?: string[]; reason?: string }; view: BoardView }>(
      `/api/hackathons/${id}/recheck`,
      send("POST", boardId),
    ),
  deleteHackathon: (boardId: string, id: string) =>
    call<BoardView>(`/api/hackathons/${id}`, send("DELETE", boardId)),

  addPersonal: (boardId: string, input: { label: string; local_datetime: string; timezone: string }) =>
    call<BoardView>("/api/deadlines", send("POST", boardId, input)),
  patchDeadline: (
    boardId: string,
    id: string,
    input: { local_datetime: string; timezone: string | null; label?: string },
  ) => call<BoardView>(`/api/deadlines/${id}`, send("PATCH", boardId, input)),
  deleteDeadline: (boardId: string, id: string) =>
    call<BoardView>(`/api/deadlines/${id}`, send("DELETE", boardId)),

  addChecklist: (boardId: string, hackathonId: string, text: string) =>
    call<BoardView>("/api/checklist", send("POST", boardId, { hackathonId, text })),
  tick: (boardId: string, id: string, done: boolean) =>
    call<BoardView>(`/api/checklist/${id}`, send("PATCH", boardId, { done })),
  deleteChecklist: (boardId: string, id: string) =>
    call<BoardView>(`/api/checklist/${id}`, send("DELETE", boardId)),

  me: () => call<Me>("/api/auth/me"),
  signup: (email: string, password: string, boardId?: string) =>
    call<Me>("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, password, boardId }) }),
  login: (email: string, password: string, boardId?: string) =>
    call<Me>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password, boardId }) }),
  logout: () => call<{ ok: true }>("/api/auth/logout", { method: "POST" }),
  changePassword: (current: string, next: string) =>
    call<{ ok: true }>("/api/auth/password", { method: "POST", body: JSON.stringify({ current, next }) }),
  deleteAccount: (password: string) =>
    call<{ ok: true }>("/api/auth/me", { method: "DELETE", body: JSON.stringify({ password }) }),
};

export interface Me {
  user: { email: string } | null;
  boardId: string | null;
}

const KEY = "deadlock.boardId";
export const savedBoard = {
  get: () => localStorage.getItem(KEY),
  set: (id: string) => localStorage.setItem(KEY, id),
  clear: () => localStorage.removeItem(KEY),
};
