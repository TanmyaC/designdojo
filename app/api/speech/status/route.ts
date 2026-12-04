import { checkAccess } from "@/lib/server";
import { withRequest } from "@/lib/observe";
import { speechConfigured, speechFetch, type SpeechService } from "@/lib/speech";

export const dynamic = "force-dynamic";

/* Is this service up, and does it serve the model we need? A server without "serves" (older build) does both. */
async function ready(service: SpeechService): Promise<boolean> {
  const h = await (await speechFetch(service, "/health", { timeoutMs: 4000 })).json();
  return !!h?.ok && (!Array.isArray(h.serves) || h.serves.includes(service));
}

/* Whether voice is available, and which voices Alex can use. Never errors: voice off is a valid answer.
   Transcription and Alex's voice may live on different servers (SPEECH_STT_URL, SPEECH_TTS_URL); both must be up. */
export async function GET(req: Request) {
  return withRequest(req, async () => {
    const denied = checkAccess(req); if (denied) return denied;
    if (!speechConfigured()) return Response.json({ enabled: false, reason: "not_configured", voices: [] });
    try {
      const [stt, tts] = await Promise.all([ready("stt"), ready("tts")]);
      if (!stt || !tts) return Response.json({ enabled: false, reason: "starting", voices: [] });
      const v = await (await speechFetch("tts", "/voices", { timeoutMs: 4000 })).json();
      return Response.json({ enabled: true, voices: v.voices || [], defaultVoice: v.default });
    } catch {
      return Response.json({ enabled: false, reason: "unreachable", voices: [] });
    }
  });
}
