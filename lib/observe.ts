import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type Anthropic from "@anthropic-ai/sdk";

/* Observability: one JSON line per event on stdout/stderr, tied together by a request ID.
   Events: http_request (every API request), llm_call (every Claude call), speech_call (every
   speech-server call), error (every error we turn into a response). Field reference: docs/observability.md.

   Never log prompts, transcripts, model output or audio here: log sizes, codes and timings instead. */

type Level = "info" | "warn" | "error";

/* ---------- Request context ---------- */

interface RequestCtx { requestId: string; route: string }
// AsyncLocalStorage carries the request ID through every await in the request, so any log() call
// made while handling it picks the ID up without it being passed through function arguments.
const reqCtx = new AsyncLocalStorage<RequestCtx>();

/** The current request's ID, or undefined outside a request. */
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

export function log(level: Level, evt: string, fields: Record<string, unknown> = {}): void {
  const c = reqCtx.getStore();
  const line = JSON.stringify({ ts: new Date().toISOString(), level, evt, request_id: c?.requestId, route: c?.route, ...fields });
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

/* ---------- Claude calls ---------- */

export interface LLMCall { attempts: number; startedAt: number; ttftMs?: number }
const llmCtx = new AsyncLocalStorage<LLMCall>();

/** Passed to the Anthropic client as its fetch: counts HTTP attempts per call, so SDK retries
 *  (2 by default, on 429/5xx/connection errors) show up in the logs instead of hiding in latency. */
export const countingFetch = (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
  const call = llmCtx.getStore();
  if (call) call.attempts++;
  return fetch(input, init);
};

/** Run one Claude call with its own attempt counter and timer. */
export function trackLLMCall<T>(fn: (call: LLMCall) => Promise<T>): Promise<T> {
  const call: LLMCall = { attempts: 0, startedAt: performance.now() };
  return llmCtx.run(call, () => fn(call));
}

// USD per million tokens. A copy of Anthropic's published prices: check https://www.anthropic.com/pricing
// when you change models, and treat cost_usd as an estimate to steer by, not the bill.
// A model missing here logs cost_usd: null.
const PRICES: Record<string, { input: number; output: number; cacheRead: number; cacheWrite: number }> = {
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  "claude-sonnet-5": { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  "claude-opus-4-8": { input: 5, output: 25, cacheRead: 0.5, cacheWrite: 6.25 },
};

export function logLLMCall(call: LLMCall, f: {
  modelRequested: string; effort: string; maxTokens: number;
  msg?: Anthropic.Beta.BetaMessage; anthropicRequestId?: string | null;
  error?: { code: string; status: number; message: string };
}): void {
  const u = f.msg?.usage;
  const input = u?.input_tokens ?? 0;
  const cacheRead = u?.cache_read_input_tokens ?? 0;
  const cacheWrite = u?.cache_creation_input_tokens ?? 0;
  const output = u?.output_tokens ?? 0;
  const model = f.msg?.model;
  const p = model ? PRICES[model] : undefined;
  const cost = p ? (input * p.input + cacheRead * p.cacheRead + cacheWrite * p.cacheWrite + output * p.output) / 1e6 : null;
  const stop = f.msg?.stop_reason ?? null;
  const fallback = !!model && model !== f.modelRequested;   // the server-side fallback answered
  const retried = call.attempts > 1;
  // Warn on calls that "worked" but are worth a look: cut off, declined, answered by the fallback, or retried.
  const level: Level = f.error ? levelFor(f.error.status) : stop === "max_tokens" || stop === "refusal" || fallback || retried ? "warn" : "info";
  log(level, "llm_call", {
    outcome: f.error ? "error" : "ok",
    error_code: f.error?.code,
    error_message: f.error ? clip(f.error.message) : undefined,
    model_requested: f.modelRequested,
    model,
    fallback,
    effort: f.effort,
    max_tokens: f.maxTokens,
    stop_reason: stop,
    attempts: call.attempts,
    latency_ms: ms(call.startedAt),
    ttft_ms: call.ttftMs,
    input_tokens: input,
    cache_read: cacheRead,
    cache_write: cacheWrite,
    total_input: input + cacheRead + cacheWrite,
    output_tokens: output,
    cost_usd: cost === null ? null : Number(cost.toFixed(6)),
    anthropic_request_id: f.anthropicRequestId ?? undefined,
  });
}

/** Mark the first streamed token of a call (time to first token, what users feel as "it's thinking"). */
export function markFirstToken(call: LLMCall): void { if (call.ttftMs === undefined) call.ttftMs = ms(call.startedAt); }

/* ---------- Speech server calls ---------- */

export function logSpeechCall(f: { path: string; startedAt: number; status: number; code?: string; message?: string }): void {
  const ok = !f.code;
  log(ok ? "info" : "warn", "speech_call", {
    path: f.path, status: f.status, latency_ms: ms(f.startedAt), outcome: ok ? "ok" : "error",
    error_code: f.code, error_message: f.message ? clip(f.message) : undefined,
  });
}
