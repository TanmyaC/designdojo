"""Design Dojo speech server.

Two open-source models behind a tiny HTTP API, called only by the Next.js server:
  POST /tts  text -> WAV          Kokoro-82M (Apache-2.0)
  POST /stt  WAV  -> text         faster-whisper / Whisper (MIT)
Every route except /health needs the X-Speech-Key header to match SPEECH_API_KEY.

Each model runs one job at a time and has a short waiting line with a cap (see ModelQueue). When the line is
full the server answers 503 at once, and the app switches that person to text instead of making them wait.
SPEECH_MODELS chooses which models this process serves, so the same image can later run as two services.
"""
import io
import json
import logging
import os
import re
import threading
import time
from contextlib import asynccontextmanager, contextmanager
from contextvars import ContextVar

import numpy as np
import soundfile as sf
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

log = logging.getLogger("speech")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

API_KEY = os.environ.get("SPEECH_API_KEY", "")
WHISPER_MODEL = os.environ.get("WHISPER_MODEL", "small.en")
DEFAULT_VOICE = os.environ.get("KOKORO_DEFAULT_VOICE", "af_heart")
MAX_TEXT = 2000
MAX_AUDIO_BYTES = 10 * 1024 * 1024
SAMPLE_RATE = 24000

# American English Kokoro voices (lang_code "a"), best-rated first.
VOICES = [
    {"id": "af_heart", "label": "Heart (female)"},
    {"id": "af_bella", "label": "Bella (female)"},
    {"id": "af_nicole", "label": "Nicole (female, soft)"},
    {"id": "af_sarah", "label": "Sarah (female)"},
    {"id": "am_michael", "label": "Michael (male)"},
    {"id": "am_fenrir", "label": "Fenrir (male)"},
    {"id": "am_puck", "label": "Puck (male)"},
    {"id": "am_echo", "label": "Echo (male)"},
    {"id": "am_eric", "label": "Eric (male)"},
    {"id": "am_liam", "label": "Liam (male)"},
]
VOICE_IDS = {v["id"] for v in VOICES}

# Words Whisper should expect in a system design interview.
VOCAB = ("System design interview. Redis, Kafka, Cassandra, DynamoDB, Postgres, MySQL, S3, CDN, gRPC, REST, WebSocket, "
         "sharding, partitioning, replication, quorum, idempotency, QPS, p99, SLO, SLA, CAP theorem, consistent hashing, "
         "load balancer, cache invalidation, write-ahead log, CRDT, pub/sub, rate limiter, back-of-the-envelope, "
         "read path, write path, hot path, fan-out, hot keys, single point of failure, leader election, failover.")


def _device():
    want = os.environ.get("WHISPER_DEVICE", "auto")
    if want != "auto":
        return want
    try:
        import ctranslate2
        return "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
    except Exception:
        return "cpu"


DEVICE = _device()
COMPUTE = os.environ.get("WHISPER_COMPUTE_TYPE") or ("float16" if DEVICE == "cuda" else "int8")

# Which models this process loads and serves: "stt,tts" (default, one service does both), "stt" or "tts".
# Running two containers of the same image, one with SPEECH_MODELS=stt and one with SPEECH_MODELS=tts,
# gives transcription and Alex's voice their own CPU or GPU, so a backlog in one can't slow the other.
SERVES = {m.strip() for m in os.environ.get("SPEECH_MODELS", "stt,tts").split(",") if m.strip() in ("stt", "tts")} or {"stt", "tts"}


def _env_int(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


# TIMING LOGS: how to read them and when to scale
#
# Every speech job writes one line to stdout (`docker compose logs speech`), whatever happened to it:
#
#   job stt ok      wait_ms=40   run_ms=2310 ahead=0 audio_s=8.4 rtf=0.27
#   job tts ok      wait_ms=950  run_ms=610  ahead=1 audio_s=3.1 rtf=0.20 chars=58 voice=af_heart
#   job stt busy    wait_ms=0    run_ms=0    ahead=5
#   job tts expired wait_ms=9000 run_ms=0    ahead=3
#   job stt error   wait_ms=12   run_ms=80   ahead=0
#
#   outcome  ok: done. busy: refused because the line was full (the person was switched to text).
#            expired: waited past the app's deadline, so it was dropped without running. error: the model failed.
#   wait_ms  time spent waiting for the model.  This is the number that tells you whether you need more capacity.
#   run_ms   time the model took for this job.  This is the cost of one job on this hardware.
#   ahead    jobs already running or waiting when this one arrived.
#   audio_s  seconds of audio heard (stt) or produced (tts).
#   rtf      real-time factor = run time / audio length. 0.25 means 4x faster than real time. Lower is better.
#   request_id  the app's X-Request-Id (when sent), the same ID as in the app's logs and the person's "Ref:".
#
# What to look at:
#   1. wait_ms is the queue. Mostly 0 means the model is idle most of the time and there is room for more users.
#      If the slowest 1 in 20 jobs (p95) waits more than about 1 s for stt or 0.5 s for tts, people will notice:
#      add capacity (a bigger machine, SPEECH_MODELS split into two services, more copies, or a GPU).
#   2. run_ms and rtf are the hardware. They should stay flat as users grow. If they rise together with wait_ms,
#      stt and tts are fighting over the same CPU cores: split them into two services.
#   3. Any busy or expired lines mean someone lost voice. A few in a burst is the system protecting itself;
#      a steady trickle means the cap or the machine is too small.
#   4. Capacity, roughly: busy share of one model = sum(run_ms) / elapsed time. Keep it under about 0.6;
#      above that the waiting line grows quickly. Users one model can serve ~= 0.6 x 60,000 / (run_ms x jobs per
#      user per minute). Example: stt run_ms 2,500 and 2 answers a minute -> about 7 people talking at once.
#
# Quick numbers from the logs (p95 wait for stt over the last 1,000 jobs):
#   docker compose logs --no-log-prefix speech | grep 'job stt ok' | tail -1000 \
#     | sed -E 's/.*wait_ms=([0-9]+).*/\1/' | sort -n | awk '{a[NR]=$1} END {print "p95 wait_ms:", a[int((NR-1)*0.95)+1]}'
# Count refusals:  docker compose logs speech | grep -cE 'job (stt|tts) (busy|expired)'
# Live counters without the logs: GET /health returns waiting, running and per-outcome totals for each model.


# The X-Request-Id of the request being handled. Set by the request_log middleware; read by the job log
# below, so a job line can be matched to the app's log lines for the same request.
REQUEST_ID: ContextVar[str] = ContextVar("request_id", default="")


class ModelQueue:
    """One model, one job at a time, and a capped waiting line in front of it.

    A model uses the whole CPU or GPU for each job, so running two jobs at once only makes both slower.
    Jobs therefore take turns. To keep turns from piling up:
      - at most `max_waiting` jobs may wait; one more is refused at once with 503 "busy" (fail fast),
      - a job whose deadline passes while it waits is dropped with 503 "expired" without running, because the
        app has already given up on it. The app sends its deadline in the X-Deadline-Ms header.
    Size the cap from the wait you'll accept: max_waiting ~= acceptable wait / run time of one job.
    """

    def __init__(self, name: str, max_waiting: int):
        self.name, self.max_waiting = name, max_waiting
        self._run = threading.Lock()      # held while the model works
        self._count = threading.Lock()    # guards the counters below
        self.waiting = 0
        self.totals = {"ok": 0, "busy": 0, "expired": 0, "error": 0}

    def _log(self, outcome: str, wait: float, run: float, ahead: int, extra: dict):
        with self._count:
            self.totals[outcome] += 1
        audio = extra.pop("audio_s", None)
        if audio:   # seconds of audio heard or produced, and how fast the model was compared with real time
            extra = {"audio_s": f"{audio:.1f}", "rtf": f"{run / audio:.2f}", **extra}
        rid = REQUEST_ID.get()
        if rid:
            extra["request_id"] = rid
        fields = " ".join(f"{k}={v}" for k, v in extra.items())
        log.info("job %s %-7s wait_ms=%-4d run_ms=%-4d ahead=%d %s", self.name, outcome, wait * 1000, run * 1000, ahead, fields)

    @contextmanager
    def turn(self, deadline: float | None):
        """Wait for the model, then run the body. The body may add fields for the timing log to the yielded dict."""
        arrived = time.monotonic()
        with self._count:
            ahead = self.waiting + (1 if self._run.locked() else 0)
            full = self.waiting >= self.max_waiting
            if not full:
                self.waiting += 1
        if full:
            self._log("busy", 0, 0, ahead, {})
            raise HTTPException(status_code=503, detail={"code": "busy", "message": f"The {self.name} queue is full"})
        try:
            got = self._run.acquire(timeout=-1 if deadline is None else max(0.0, deadline - time.monotonic()))
        finally:
            with self._count:
                self.waiting -= 1
        started = time.monotonic()
        if not got:
            self._log("expired", started - arrived, 0, ahead, {})
            raise HTTPException(status_code=503, detail={"code": "expired", "message": "Waited past the deadline"})
        extra: dict = {}
        try:
            yield extra
        except Exception:
            self._log("error", started - arrived, time.monotonic() - started, ahead, extra)
            raise
        finally:
            self._run.release()
        self._log("ok", started - arrived, time.monotonic() - started, ahead, extra)

    def snapshot(self) -> dict:
        with self._count:
            return {"running": self._run.locked(), "waiting": self.waiting, "max_waiting": self.max_waiting, **self.totals}


# Defaults suit a 4-core CPU: about 4 x 2.5 s (stt) and 6 x 1 s (tts) of waiting at most before refusing.
QUEUES = {
    "stt": ModelQueue("stt", _env_int("STT_MAX_WAITING", 4)),
    "tts": ModelQueue("tts", _env_int("TTS_MAX_WAITING", 6)),
}


def deadline_from(header: str) -> float | None:
    """X-Deadline-Ms: how long the caller will wait for this answer, counted from now."""
    try:
        ms = float(header)
    except (TypeError, ValueError):
        return None
    return time.monotonic() + ms / 1000 if ms > 0 else None


def require_model(name: str):
    if name not in SERVES:
        raise HTTPException(status_code=404, detail=f"This server doesn't serve {name} (SPEECH_MODELS={','.join(sorted(SERVES))})")


# Models are loaded once, at start-up, and kept in memory.
_tts, _stt = None, None


def load_models():
    global _tts, _stt
    if "tts" in SERVES:
        t0 = time.time()
        from kokoro import KPipeline
        _tts = KPipeline(lang_code="a", device="cuda" if DEVICE == "cuda" else "cpu")  # weights: hexgrad/Kokoro-82M
        _tts.load_voice(DEFAULT_VOICE)
        log.info("Kokoro ready in %.1fs", time.time() - t0)
    if "stt" in SERVES:
        t0 = time.time()
        from faster_whisper import WhisperModel
        _stt = WhisperModel(WHISPER_MODEL, device=DEVICE, compute_type=COMPUTE)
        log.info("Whisper %s ready on %s/%s in %.1fs", WHISPER_MODEL, DEVICE, COMPUTE, time.time() - t0)


@asynccontextmanager
async def lifespan(_app):
    if not API_KEY:
        log.warning("SPEECH_API_KEY is not set: the API is open. Set it for anything but local testing.")
    load_models()
    yield


app = FastAPI(title="Design Dojo speech server", docs_url=None, redoc_url=None, lifespan=lifespan)


@app.middleware("http")
async def request_log(request: Request, call_next):
    """One JSON line per request, carrying the X-Request-Id the Next.js server sends,
    so a request can be followed across both services by searching for that ID."""
    rid = re.sub(r"[^A-Za-z0-9._-]", "", request.headers.get("x-request-id", ""))[:64]
    REQUEST_ID.set(rid)   # set before call_next, so the handler (and its job log line) inherits it
    t0 = time.time()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        return response
    finally:
        # 503 is the queue refusing on purpose (busy or expired): a warning, not a failure.
        level = logging.WARNING if status == 503 else logging.ERROR if status >= 500 else logging.INFO
        log.log(level, json.dumps({
            "type": "speech_request", "request_id": rid, "method": request.method, "path": request.url.path,
            "status": status, "latency_ms": round((time.time() - t0) * 1000),
        }))


def require_key(x_speech_key: str = Header(default="")):
    if API_KEY and x_speech_key != API_KEY:
        raise HTTPException(status_code=401, detail="Missing or wrong X-Speech-Key")


@app.get("/health")
def health():
    ready = ("tts" not in SERVES or _tts is not None) and ("stt" not in SERVES or _stt is not None)
    return {"ok": ready, "serves": sorted(SERVES), "tts": "kokoro-82m", "stt": WHISPER_MODEL, "device": DEVICE, "compute": COMPUTE,
            "queues": {name: QUEUES[name].snapshot() for name in sorted(SERVES)}}


@app.get("/voices", dependencies=[Depends(require_key)])
def voices():
    require_model("tts")
    return {"default": DEFAULT_VOICE, "voices": VOICES}


class TTSRequest(BaseModel):
    text: str = Field(min_length=1, max_length=MAX_TEXT)
    voice: str | None = None
    speed: float = Field(default=1.0, ge=0.6, le=1.6)


@app.post("/tts", dependencies=[Depends(require_key)])
def tts(req: TTSRequest, x_deadline_ms: str = Header(default="")):
    require_model("tts")
    voice = req.voice if req.voice in VOICE_IDS else DEFAULT_VOICE
    text = re.sub(r"\s+", " ", req.text).strip()
    chunks = []
    with QUEUES["tts"].turn(deadline_from(x_deadline_ms)) as job:
        for result in _tts(text, voice=voice, speed=req.speed, split_pattern=r"\n+"):
            audio = result.audio
            if audio is not None:
                chunks.append(audio.detach().cpu().numpy() if hasattr(audio, "detach") else np.asarray(audio))
        seconds = sum(len(c) for c in chunks) / SAMPLE_RATE
        job.update(audio_s=seconds, chars=len(text), voice=voice)
    if not chunks:
        raise HTTPException(status_code=422, detail="Nothing to say")
    wav = np.concatenate(chunks).astype(np.float32)
    buf = io.BytesIO()
    sf.write(buf, wav, SAMPLE_RATE, format="WAV", subtype="PCM_16")
    return Response(content=buf.getvalue(), media_type="audio/wav")


def read_wav_16k(data: bytes) -> np.ndarray:
    """WAV (or FLAC/OGG) bytes -> mono float32 at 16 kHz, the format Whisper expects.
    Decoding here avoids faster-whisper's PyAV decoder, whose arguments break across PyAV releases."""
    try:
        audio, sr = sf.read(io.BytesIO(data), dtype="float32", always_2d=True)
    except Exception:
        raise HTTPException(status_code=415, detail="Send WAV audio (16 kHz mono preferred)")
    audio = audio.mean(axis=1)
    if sr != 16000:
        from math import gcd
        from scipy.signal import resample_poly
        g = gcd(sr, 16000)
        audio = resample_poly(audio, 16000 // g, sr // g).astype(np.float32)
    return audio


@app.post("/stt", dependencies=[Depends(require_key)])
def stt(audio: UploadFile = File(...), prompt: str = Form(default=""), x_deadline_ms: str = Header(default="")):
    require_model("stt")
    data = audio.file.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="Audio too large")
    if not data:
        raise HTTPException(status_code=400, detail="Empty audio")
    samples = read_wav_16k(data)   # decode before queueing: bad audio is refused without waiting for the model
    hint = (VOCAB + " " + prompt[:300]).strip()
    with QUEUES["stt"].turn(deadline_from(x_deadline_ms)) as job:
        # transcribe() returns a lazy generator: the model does its work while the segments are read, inside the turn.
        segments, info = _stt.transcribe(samples, language="en", beam_size=5, vad_filter=True,
                                         initial_prompt=hint, condition_on_previous_text=False)
        text = " ".join(s.text.strip() for s in segments).strip()
        job.update(audio_s=info.duration, chars=len(text))
    return {"text": text, "duration": round(info.duration, 2)}
