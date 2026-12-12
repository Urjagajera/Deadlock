import { lookup } from "node:dns/promises";
import net from "node:net";
import { HttpError } from "./http.ts";

export interface FetchLimits {
  timeoutMs: number;
  maxBytes: number;
  maxRedirects: number;
  maxChars: number;
}

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;
}

function inRange(ip: string, cidr: string): boolean {
  const [base, bits] = cidr.split("/");
  const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(base) & mask);
}

const BLOCKED_V4 = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/3",
];

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) return BLOCKED_V4.some((r) => inRange(ip, r));
  const v6 = ip.toLowerCase();
  const mapped = v6.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateAddress(mapped[1]);
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb")
  );
}

/** Only public http(s) hosts on default ports. Checked again after every redirect. */
async function assertPublicUrl(url: URL): Promise<void> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new HttpError(400, "Only http and https links are supported");
  }
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new HttpError(400, "That link uses a port we don't fetch");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".internal")) {
    throw new HttpError(400, "That link points to a private address");
  }
  let addresses: { address: string }[];
  try {
    addresses = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  } catch {
    throw new HttpError(400, "Couldn't find that website");
  }
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new HttpError(400, "That link points to a private address");
  }
  // Note: fetch() resolves DNS again, so a host that changes its answer in
  // between (DNS rebinding) is not fully covered. Fine for a hackathon app.
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  hellip: "…",
};

export function htmlToText(html: string, maxChars: number): { title: string | null; text: string } {
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim() ?? null;
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|nav|noscript|svg|template|iframe|head)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article|\/dt|\/dd)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, e) => ENTITIES[e.toLowerCase()] ?? m)
    .replace(/[ \t\f\v\r]+/g, " ")
    .replace(/ *\n[\n ]*/g, "\n")
    .trim();
  return { title, text: text.slice(0, maxChars) };
}

export async function fetchPageText(
  raw: string,
  limits: FetchLimits,
): Promise<{ url: string; text: string }> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new HttpError(400, "That doesn't look like a link");
  }

  const seconds = Math.round(limits.timeoutMs / 1000);
  for (let hop = 0; hop <= limits.maxRedirects; hop++) {
    await assertPublicUrl(url);
    let res: Response;
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(limits.timeoutMs),
        headers: {
          "user-agent": "DeadlockBot/0.1 (hackathon deadline reader)",
          accept: "text/html,text/plain;q=0.9",
        },
      });
    } catch {
      throw new HttpError(502, `Couldn't load that page in ${seconds} seconds. Paste its text instead.`, {
        needText: true,
      });
    }
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) break;
      url = new URL(location, url);
      continue;
    }
    if (!res.ok) {
      throw new HttpError(502, `That page answered with ${res.status}. Paste its text instead.`, {
        needText: true,
      });
    }
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("html") && !type.includes("text/plain")) {
      throw new HttpError(415, "That link isn't a web page. Paste its text instead.", {
        needText: true,
      });
    }
    const body = await readCapped(res, limits.maxBytes);
    const { title, text } = type.includes("html")
      ? htmlToText(body, limits.maxChars)
      : { title: null, text: body.slice(0, limits.maxChars) };
    return { url: url.toString(), text: title ? `${title}\n\n${text}` : text };
  }
  throw new HttpError(502, "Too many redirects. Paste the page text instead.", { needText: true });
}
