import "server-only";
import { clip, levelFor, log, logSpeechCall, requestId } from "./observe";

/* Client for the self-hosted speech server (speech-server/). Only the Next.js server talks to it.
   Enabled when SPEECH_URL is set; SPEECH_API_KEY is sent as X-Speech-Key. */
export function speechConfigured(): boolean { return !!process.env.SPEECH_URL; }

export class SpeechError extends Error { constructor(public code: string, message: string, public status = 502) { super(message); } }

export async function speechFetch(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  if (!speechConfigured()) throw new SpeechError("speech_unavailable", "SPEECH_URL is not set on the server", 503);
  const base = process.env.SPEECH_URL!.replace(/\/$/, "");
  const headers = new Headers(init.headers);
  if (process.env.SPEECH_API_KEY) headers.set("X-Speech-Key", process.env.SPEECH_API_KEY);
  const rid = requestId();
  if (rid) headers.set("X-Request-Id", rid);   // the speech server logs it, so one ID spans both services
  const startedAt = performance.now();
  let r: Response;
  try {
    r = await fetch(base + path, { ...init, headers, signal: AbortSignal.timeout(init.timeoutMs ?? 30000) });
  } catch (e) {
    const timeout = (e as Error)?.name === "TimeoutError";
    logSpeechCall({ path, startedAt, status: 0, code: timeout ? "timeout" : "unreachable", message: (e as Error)?.message });
    throw new SpeechError("speech_unavailable", timeout ? "The speech server took too long to answer" : "Couldn't reach the speech server at SPEECH_URL", 503);
  }
  if (r.status === 401) {
    logSpeechCall({ path, startedAt, status: 401, code: "bad_key" });
    throw new SpeechError("speech_unavailable", "The speech server rejected SPEECH_API_KEY", 503);
  }
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    const input = r.status === 413 || r.status === 415 || r.status === 422;
    logSpeechCall({ path, startedAt, status: r.status, code: input ? "speech_input" : "upstream", message: detail });
    throw new SpeechError(input ? "speech_input" : "speech_unavailable", `Speech server returned ${r.status}: ${detail.slice(0, 200)}`, input ? 400 : 502);
  }
  // For /tts this is the time until audio starts arriving, not until it has all arrived.
  logSpeechCall({ path, startedAt, status: r.status });
  return r;
}

export function speechErrorResponse(e: unknown): Response {
  const err = e instanceof SpeechError ? e : new SpeechError("speech_unavailable", String((e as Error)?.message || e));
  log(levelFor(err.status), "error", { code: err.code, status: err.status, message: clip(err.message) });
  return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
}
