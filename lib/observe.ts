import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/* Observability: one JSON line per event on stdout (stderr for errors), tied together by a request ID.
   This file writes http_request, speech_call and error lines; lib/usage.ts writes llm_call lines and
   stamps them with the same request ID. Field reference: docs/observability.md.

   Never log prompts, transcripts, model output or audio: log sizes, codes and timings instead. */

export type Level = "info" | "warn" | "error";

/* ---------- Request context ---------- */

interface RequestCtx { requestId: string; route: string }
// AsyncLocalStorage carries the request ID through every await in the request, so any log() call
// made while handling it picks the ID up without it being passed through function arguments.
const reqCtx = new AsyncLocalStorage<RequestCtx>();

/** The current request's ID, or undefined outside a request (e.g. in scripts). */
export function requestId(): string | undefined { return reqCtx.getStore()?.requestId; }

// An ID sent by a caller is reused only if it looks like one; anything else is replaced, so a client
// can't inject arbitrary text (or megabytes) into the logs.
const ID_RE = /^[A-Za-z0-9._-]{8,64}$/;

const ms = (since: number) => Math.round(performance.now() - since);

/** Shorten free text before it goes into a log line. */
export function clip(s: unknown, n = 300): string {
  const t = String(s ?? "");
  return t.length > n ? t.slice(0, n) + "…" : t;
}

export function log(level: Level, type: string, fields: Record<string, unknown> = {}): void {
  const c = reqCtx.getStore();
  const line = JSON.stringify({ type, ts: new Date().toISOString(), level, request_id: c?.requestId, route: c?.route, ...fields });
  if (level === "error") console.error(line); else console.log(line);
}

/** 5xx is our failure, 499 is the user cancelling, other 4xx are client-side problems. */
export function levelFor(status: number): Level {
  return status >= 500 ? "error" : status === 499 ? "info" : status >= 400 ? "warn" : "info";
}

function withHeader(res: Response, name: string, value: string): Response {
  try { res.headers.set(name, value); return res; }
  catch { const copy = new Response(res.body, res); copy.headers.set(name, value); return copy; } // immutable headers
}

/** Wrap a route handler: assign a request ID, time the request, log one http_request line,
 *  and return the ID to the browser in the X-Request-Id header (shown to users as "Ref: …").
 *  For streamed responses, latency_ms is the time to the first byte; the llm_call line has the full duration. */
export async function withRequest(req: Request, fn: () => Promise<Response>): Promise<Response> {
  const incoming = req.headers.get("x-request-id");
  const id = incoming && ID_RE.test(incoming) ? incoming : crypto.randomUUID();
  const route = new URL(req.url).pathname;
  const startedAt = performance.now();
  return reqCtx.run({ requestId: id, route }, async () => {
    let res: Response;
    try {
      res = await fn();
    } catch (e) {
      log("error", "error", { code: "unhandled", status: 500, message: clip((e as Error)?.message ?? e) });
      res = Response.json({ error: { code: "unknown", message: "Unexpected server error" } }, { status: 500 });
    }
    log(levelFor(res.status), "http_request", { method: req.method, status: res.status, latency_ms: ms(startedAt) });
    return withHeader(res, "X-Request-Id", id);
  });
}

/* ---------- Claude retries ---------- */

interface AttemptCounter { attempts: number }
const llmCtx = new AsyncLocalStorage<AttemptCounter>();

/** Passed to the Anthropic client as its fetch: counts HTTP attempts per call, so SDK retries
 *  (2 by default, on 429/5xx/connection errors) show up in the logs instead of hiding in latency. */
export const countingFetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const c = llmCtx.getStore();
  if (c) c.attempts++;
  return fetch(input, init);
};

/** Run one Claude call with its own attempt counter; read counter.attempts when logging the call. */
export function countAttempts<T>(fn: (counter: AttemptCounter) => Promise<T>): Promise<T> {
  const counter: AttemptCounter = { attempts: 0 };
  return llmCtx.run(counter, () => fn(counter));
}

/* ---------- Speech server calls ---------- */

export function logSpeechCall(f: { service: string; path: string; startedAt: number; status: number; code?: string; message?: string }): void {
  const ok = !f.code;
  // A cancelled call is the browser giving up, not a speech failure.
  log(ok || f.code === "cancelled" ? "info" : "warn", "speech_call", {
    service: f.service, path: f.path, status: f.status, latency_ms: ms(f.startedAt), outcome: ok ? "ok" : "error",
    error_code: f.code, error_message: f.message ? clip(f.message) : undefined,
  });
}
