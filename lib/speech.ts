import "server-only";

/* Client for the self-hosted speech server (speech-server/). Only the Next.js server talks to it.
   Transcription (stt) and Alex's voice (tts) each have their own address, so they can later run as separate
   services, on separate machines, without code changes:
     SPEECH_STT_URL, SPEECH_TTS_URL   where each one lives; both default to SPEECH_URL (one server does both).
   SPEECH_API_KEY is sent as X-Speech-Key. */
export type SpeechService = "stt" | "tts";

export function speechBase(service: SpeechService): string {
  const own = service === "stt" ? process.env.SPEECH_STT_URL : process.env.SPEECH_TTS_URL;
  return (own || process.env.SPEECH_URL || "").replace(/\/$/, "");
}
export function speechConfigured(): boolean { return !!speechBase("stt") && !!speechBase("tts"); }

export class SpeechError extends Error { constructor(public code: string, message: string, public status = 502) { super(message); } }

/* The speech server drops a job that is still waiting when its deadline passes. Give it a deadline slightly
   shorter than our own timeout, so a job we're about to abandon is never started. */
const DEADLINE_MARGIN_MS = 1000;

export async function speechFetch(service: SpeechService, path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  if (!speechConfigured()) throw new SpeechError("speech_unavailable", "SPEECH_URL is not set on the server", 503);
  const timeoutMs = init.timeoutMs ?? 30000;
  const headers = new Headers(init.headers);
  if (process.env.SPEECH_API_KEY) headers.set("X-Speech-Key", process.env.SPEECH_API_KEY);
  headers.set("X-Deadline-Ms", String(Math.max(500, timeoutMs - DEADLINE_MARGIN_MS)));
  // Stop waiting when either our timeout passes or the browser that asked goes away (init.signal).
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = init.signal ? AbortSignal.any([timeout, init.signal]) : timeout;
  let r: Response;
  try {
    r = await fetch(speechBase(service) + path, { ...init, headers, signal });
  } catch {
    if (init.signal?.aborted) throw new SpeechError("cancelled", "The browser stopped waiting", 499);
    throw new SpeechError("speech_unavailable", timeout.aborted ? "The speech server took too long to answer" : `Couldn't reach the ${service} speech server`, 503);
  }
  if (r.status === 401) throw new SpeechError("speech_unavailable", "The speech server rejected SPEECH_API_KEY", 503);
  if (!r.ok) {
    const detail = await r.text().catch(() => "");
    // 503 busy/expired: the model's waiting line was full, or the job waited too long. Voice falls back to text.
    if (r.status === 503 && /"code"\s*:\s*"(busy|expired)"/.test(detail)) throw new SpeechError("speech_busy", `The ${service} speech server is busy`, 503);
    const input = r.status === 413 || r.status === 415 || r.status === 422;
    throw new SpeechError(input ? "speech_input" : "speech_unavailable", `Speech server returned ${r.status}: ${detail.slice(0, 200)}`, input ? 400 : 502);
  }
  return r;
}

export function speechErrorResponse(e: unknown): Response {
  const err = e instanceof SpeechError ? e : new SpeechError("speech_unavailable", String((e as Error)?.message || e));
  return Response.json({ error: { code: err.code, message: err.message } }, { status: err.status });
}
