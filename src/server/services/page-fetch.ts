import "server-only";
import { createHash } from "node:crypto";
import { extractText, getDocumentProxy } from "unpdf";
import type { PageResult } from "@/domain/sources/decide";
import { htmlToText, normalizeForMatch } from "@/domain/sources/page-text";

// Reads one official page or PDF as text for the daily source check.
// A site that refuses scripts is "blocked", not "changed": the check then leaves its schemes alone.

const BLOCKS_BOTS = new Set([401, 403, 405, 406, 429, 451]);
const MAX_BYTES = 20 * 1024 * 1024;
export const USER_AGENT = "PaatraSourceCheck/1.0 (+https://github.com/Abhiiiiijit/scholarship-finder)";

export function pageResult(text: string): PageResult {
  const normalized = normalizeForMatch(text);
  return { status: "ok", text, normalized, hash: createHash("sha256").update(normalized).digest("hex") };
}

// Government sites often time out or answer 502/503 for a minute: one retry, a few seconds later.
const TRANSIENT = new Set([500, 502, 503, 504]);
const RETRY_AFTER_MS = 5_000;

export async function fetchPage(
  url: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 30_000,
  retryAfterMs = RETRY_AFTER_MS,
): Promise<PageResult> {
  let res: Response | undefined;
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (attempt > 1) await sleep(retryAfterMs);
    try {
      res = await request(url, fetchImpl, timeoutMs);
    } catch (e) {
      if (attempt === 2) return { status: "error", reason: networkReason(e) };
      continue;
    }
    if (!TRANSIENT.has(res.status) || attempt === 2) break;
    await res.body?.cancel();
  }
  if (!res) return { status: "error", reason: "could not be reached" };
  if (BLOCKS_BOTS.has(res.status)) {
    await res.body?.cancel();
    return { status: "blocked", reason: `refuses automated reads (${res.status})` };
  }
  if (!res.ok) {
    await res.body?.cancel();
    return { status: "error", reason: `answered ${res.status}` };
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) return { status: "error", reason: "too large to read" };
  const type = res.headers.get("content-type") ?? "";
  const isPdf = type.includes("pdf") || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46);
  try {
    const text = isPdf ? await pdfText(bytes) : htmlToText(new TextDecoder().decode(bytes));
    // A page that renders in the browser (or a scanned PDF) has no text to compare.
    if (normalizeForMatch(text).length < 200) return { status: "error", reason: "no readable text (scanned or script-rendered)" };
    return pageResult(text);
  } catch {
    return { status: "error", reason: isPdf ? "PDF could not be read" : "page could not be read" };
  }
}

function request(url: string, fetchImpl: typeof fetch, timeoutMs: number) {
  return fetchImpl(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    headers: { "user-agent": USER_AGENT, accept: "text/html,application/pdf;q=0.9,*/*;q=0.5" },
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Node's fetch hides the real cause under `cause.code`; the admin needs it to know what to do (A04).
export function networkReason(e: unknown): string {
  if (e instanceof Error && e.name === "TimeoutError") return "timed out";
  const code = String((e as { cause?: { code?: unknown } })?.cause?.code ?? "");
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "could not be reached (site name not found)";
  if (/CERT|SIGNATURE|SSL|TLS/.test(code)) return "could not be reached (security certificate problem)";
  if (code === "ECONNREFUSED") return "could not be reached (connection refused)";
  if (code === "ECONNRESET" || code === "UND_ERR_SOCKET") return "could not be reached (connection dropped)";
  if (code === "ETIMEDOUT" || code === "UND_ERR_CONNECT_TIMEOUT") return "timed out";
  return "could not be reached";
}

async function pdfText(bytes: Uint8Array): Promise<string> {
  const pdf = await getDocumentProxy(bytes);
  const { text } = await extractText(pdf, { mergePages: true });
  return text;
}
