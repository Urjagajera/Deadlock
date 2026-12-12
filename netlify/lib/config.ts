import { q } from "./db.ts";

// Every tunable value lives here. Each one is read, in order, from:
//   1. the `settings` table (change with SQL, no redeploy needed)
//   2. an env var of the same name in upper case, e.g. EXTRACT_MODEL
//   3. the default below (the cheapest settings that keep the site free)
const DEFAULTS = {
  extraction_paused: "false",
  extract_model: "claude-haiku-5-5",
  extract_effort: "low", // low | medium | high | xhigh | max
  extract_thinking: "disabled", // disabled | default (leave the model's own setting)
  extract_max_tokens: "4000",
  per_board_daily: "10",
  per_ip_daily: "10",
  daily_extract_cap: "20",
  monthly_extract_cap: "150",
  cache_hours: "24",
  page_max_chars: "20000",
  page_min_chars: "500",
  fetch_timeout_ms: "10000",
  fetch_max_bytes: "2000000",
  fetch_max_redirects: "3",
  recheck_enabled: "true", // daily automatic re-check of saved hackathon pages
  recheck_hours: "24", // re-check a page once it is this old
  recheck_batch: "6", // most pages per scheduled run (a run must finish in ~30s)
  session_days: "30", // how long a sign-in lasts
  password_min_length: "8",
  // Many people can share one IP (college or office Wi-Fi), so limits are
  // per email where possible and generous per IP.
  login_max_failures: "10", // wrong passwords for one email from one IP, within the window
  login_max_failures_ip: "100", // wrong passwords from one IP across all emails, within the window
  login_window_minutes: "15",
  signup_per_ip_daily: "50",
} as const;

export type ConfigKey = keyof typeof DEFAULTS;
export type Config = Record<ConfigKey, string>;

let cache: { at: number; value: Config } | null = null;
const TTL_MS = 30_000;

export async function getConfig(): Promise<Config> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const rows = await q<{ key: string; value: string }>("SELECT key, value FROM settings");
  const fromDb = new Map(rows.map((r) => [r.key, r.value]));
  const value = {} as Config;
  for (const key of Object.keys(DEFAULTS) as ConfigKey[]) {
    value[key] = fromDb.get(key) ?? process.env[key.toUpperCase()] ?? DEFAULTS[key];
  }
  cache = { at: Date.now(), value };
  return value;
}

export function num(config: Config, key: ConfigKey): number {
  const n = Number(config[key]);
  return Number.isFinite(n) ? n : Number(DEFAULTS[key]);
}
