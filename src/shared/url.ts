/**
 * A comparable form of a page link: lower-case host, no "www.", no #hash,
 * no tracking parameters, no trailing slash. Two links that open the same
 * page should give the same key. Returns null for anything that isn't a URL.
 */
export function urlKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const params = [...u.searchParams.entries()]
    .filter(([k]) => !/^(utm_|ref$|ref_|fbclid$|gclid$|mc_)/i.test(k))
    .sort(([a], [b]) => a.localeCompare(b));
  const query = params.length ? `?${new URLSearchParams(params).toString()}` : "";
  const path = u.pathname.replace(/\/+$/, "") || "/";
  return `${host}${u.port ? `:${u.port}` : ""}${path}${query}`;
}
