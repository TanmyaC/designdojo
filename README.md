<div align="center">

<img src="docs/logo.svg" width="88" alt="Design Dojo logo">

# Design Dojo

**Practice system design interviews the way they're actually asked.**

An AI interviewer scopes the problem with you, watches your whiteboard, pushes on the weak spots, and grades you on four competencies. Then a principal engineer shows you the model answer. You can do it all out loud.

![Next.js 16](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Claude Sonnet 5.5](https://img.shields.io/badge/Claude-Sonnet_5.5-D97757)
![Voice: self-hosted](https://img.shields.io/badge/voice-self--hosted-1F8A5B)
![No sign-up](https://img.shields.io/badge/accounts-none_needed-2D5BE3)

<img src="docs/screenshots/room.png" alt="The interview room: a whiteboard with a URL shortener design, Alex's comment pinned to the ID allocator, and the conversation with Alex, listening for a spoken answer" width="100%">

</div>

## Contents

- [What it is](#what-it-is)
- [Features](#features)
- [How an interview runs](#how-an-interview-runs)
- [Screenshots](#screenshots)
- [Quick start](#quick-start)
- [Voice interviews](#voice-interviews)
- [Question catalog](#question-catalog)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [Cost](#cost)
- [Observability](#observability)
- [Deploying](#deploying)
- [Scripts](#scripts)
- [Testing](#testing)
- [Acknowledgements](#acknowledgements)

## What it is

Design Dojo is a mock interview room for system design, for mid, senior and staff engineers.

- **Alex**, a senior engineer, runs the interview. The question starts deliberately vague, Alex answers only what you ask, sees what you draw, and probes the weakest part of your design. At the end, Alex steps out of character and writes an honest, evidence-based debrief.
- **Sam**, a principal engineer, then designs the model solution independently from the agreed scope, compares it with yours, and answers your follow-up questions.

There are no accounts. Your history, settings and custom questions stay in your browser.

## Features

**Interview room**
- A whiteboard with boxes, databases, arrows with labels, text, sticky notes, a pen and an eraser, plus undo/redo, zoom and keyboard shortcuts.
- Alex sees the board as structured text with every message, and can pin a comment to the box being questioned.
- *Agreed requirements* fill in by themselves as Alex answers your scoping questions; *Estimates* is your scratchpad, and Alex reads it too.
- A phase clock with a time budget (scope, design, deep dive, wrap-up) that warns when you run over.
- Ask for a hint, or attach a diagram image.

**Voice interviews** ([details](#voice-interviews))
- Alex speaks every reply, and you answer out loud, hands-free: when Alex finishes, the mic opens, and a short pause sends your answer.
- Skip Alex mid-sentence, pause the mic, or type at any time. Typing pauses auto-send, so nothing is sent from under you.
- Runs on your own speech server with open-source models. Without one, the room works as text.

**Debrief**
- A verdict for your level (Strong Hire to No Hire) and a 1–4 rating for each competency: *Storage*, *Distributed systems & scalability*, *Observability & reliability*, and *Problem scoping, collaboration & feedback*.
- Green and red flags quoting your own words, what a strong candidate would have added, critical misses, the moments that mattered, how you used your time, and the top three things to practise next.
- The problem Alex had in mind, revealed: the real scale, the crux, and how close your scoping got.

**Model solution**
- Designed from the agreed scope without looking at your answer, then compared with it area by area: *matches*, *also valid*, *flawed* or *wrong*.
- Drawn architecture and sequence diagrams, storage and data model, scaling and failure handling, observability, trade-offs, and how each requirement is met.
- A deep dive on any section, plus **Ask Sam**: a spoken 45-minute rehearsal script, a side-by-side table, or an 8-question quiz. Download it all as Markdown.

**Questions**
- A catalog of Markdown files in this repo, each with a hidden spec (scale, crux, curveballs) that only Alex ever sees. A check runs on every push.
- **Let Alex choose** picks a question that targets your weakest competency and avoids the ones you did recently.
- Add your own question, with your own private notes for Alex.

**History and settings**
- A history of every interview with its verdict, ratings, trends and recurring gaps. Reopen any debrief or solution.
- End an interview now and get the debrief later, or end with the debrief straight away.
- Interviewer style (*Supportive*, *Neutral*, *Tough*), rubric flavour (*four competencies*, *big-tech loop*, *startup generalist*), voice options, light and dark themes, and export/import of all your data.

## How an interview runs

| | Phase | Time (50 min) | What happens |
|---|---|---|---|
| 1 | **Scope it** | 8 min | The prompt is vague on purpose. Ask about users, features and scale; the estimates are yours to make. |
| 2 | **Sketch the design** | 15 min | Lay out components and data flow on the board, or describe it out loud. Alex sees the board. |
| 3 | **Go deep** | 20 min | Alex picks the weakest part of your design and pushes on failures, hot spots and trade-offs, with a curveball or two. |
| 4 | **Wrap up** | 7 min | What you'd improve with more time, and your questions for Alex. |
| → | **Debrief and model solution** | 1–3 min | A verdict with evidence, then the model answer and how yours compares. |

The budget scales with the 45, 50 or 60-minute length you pick.

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/landing.png" alt="Landing page"><br><sub><b>Landing.</b> Start an interview or bring your own question.</sub></td>
    <td width="50%" valign="top"><img src="docs/screenshots/new-interview.png" alt="Choosing a question"><br><sub><b>New interview.</b> The question catalog, Let Alex choose, level and length.</sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/debrief.png" alt="Debrief"><br><sub><b>Debrief.</b> A verdict and a competency scorecard that quotes your own answers.</sub></td>
    <td width="50%" valign="top"><img src="docs/screenshots/solution.png" alt="Model solution"><br><sub><b>Model solution.</b> A drawn architecture, components and APIs, then the comparison with yours.</sub></td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/history.png" alt="History"><br><sub><b>History.</b> Ratings over time, recurring gaps, every session.</sub></td>
    <td width="50%" valign="top"><img src="docs/screenshots/settings.png" alt="Voice settings"><br><sub><b>Settings.</b> Voice on or off, Alex's voice with a preview, speed and pause length.</sub></td>
  </tr>
</table>

## Quick start

You need **Node.js 20.9 or newer** and an **Anthropic API key**. Create the key at [platform.claude.com](https://platform.claude.com) under *Settings → API Keys*; the API is pay-as-you-go, separate from a claude.ai subscription.

```bash
git clone https://github.com/TanmyaC/designdojo.git
```

```bash
cd designdojo && npm install
```

```bash
cp .env.example .env.local
```

Set `ANTHROPIC_API_KEY=sk-ant-…` in `.env.local`, then:

```bash
npm run dev
```

Open http://localhost:3000 and start an interview.

> **No key handy?** For local testing you can sign in with the `ant` CLI (`ant auth login`) instead; the Anthropic SDK picks the sign-in up when `ANTHROPIC_API_KEY` isn't set. A deployed site needs a key.

## Voice interviews

Speech runs on a small server you host, using open-source models, so there's no third-party voice service and no per-use cost. The browser never talks to it directly: the Next.js server sits in between and adds a shared secret.

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js server
    participant S as Speech server
    participant C as Claude API
    Note over B: Alex's reply arrives
    B->>N: POST /api/speech/tts (one sentence at a time)
    N->>S: Kokoro: text to speech
    S-->>B: WAV, played while the next sentence is fetched
    Note over B: Mic opens. Silero detects when you speak
    B->>N: POST /api/speech/stt (each phrase as you pause)
    N->>S: Whisper: speech to text
    S-->>B: text, shown live in your draft
    Note over B: A 3 s pause ends your turn
    B->>N: POST /api/turn (your answer, plus the board)
    N->>C: Alex's next turn
    C-->>B: reply, and the loop repeats
```

| Piece | Model | License |
|---|---|---|
| Alex's voice | [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | Apache-2.0 |
| Your answers | [Whisper](https://github.com/openai/whisper), via [faster-whisper](https://github.com/SYSTRAN/faster-whisper) | MIT |
| When you've stopped talking | [Silero VAD](https://github.com/snakers4/silero-vad), via [vad-web](https://github.com/ricky0123/vad) | MIT (vad-web: ISC) |

**Set it up**

```bash
cd speech-server && SPEECH_API_KEY=pick-a-long-random-string docker compose up -d --build
```

Then add the same key to `.env.local`, and restart `npm run dev`:

```
SPEECH_URL=http://127.0.0.1:8001
SPEECH_API_KEY=pick-a-long-random-string
```

The first start downloads about 0.8 GB of models. Voice is on by default in the interview room; *Settings → Voice* switches it off, picks Alex's voice (with a preview), sets the speaking speed, and sets the pause that sends your answer (2, 3 or 5 s).

**What to expect on a 4-core CPU** (measured with the default models, no GPU)

| Step | Result |
|---|---|
| Alex's voice | 3–4× faster than real time; the first sentence is ready in under a second |
| Transcribing a 7–10 s answer | 2–3 s, mostly while you're still talking |
| Answer sent after you stop | about 3 s, with the default pause |
| Memory / image / models | about 3 GB RAM, a 3 GB image, 0.8 GB of models |

Whisper is primed with system-design vocabulary, so words like *Redis*, *Cassandra*, *p99* and *read path* come through correctly. Audio is processed in memory and never stored; the interview keeps only the text. Deployment, model choices and troubleshooting: [`speech-server/README.md`](speech-server/README.md).

## Question catalog

Every question is one Markdown file in [`questions/`](questions/), written against [`questions/_TEMPLATE.md`](questions/_TEMPLATE.md). The top is what candidates see; the hidden spec goes only to Alex, on the server.

```markdown
---
title: Design a URL shortener
category: Storage
difficulty: Easy
summary: Create short links, redirect fast, and count clicks at very high read volume.
focus: [storage, scoping]
---

## Opening

Let's design a URL shortener, something like bit.ly. Where would you like to start?

## Hidden spec

### Scale
- 100M new links per day
- Reads to writes 100:1

### Crux
- Unique ID generation: counter ranges, hashing with collision checks, or a pre-generated key pool

### Curveballs
- The ID allocator is down for ten minutes
```

| Field | Seen by | |
|---|---|---|
| `title`, `category`, `difficulty`, `summary` | Candidate | Required |
| `featured`, `levels`, `tags` | Candidate (home page, filters, search) | Optional |
| `focus` | *Let Alex choose*: the 1–2 competencies the question tests hardest | Recommended |
| `## Opening` | Candidate, as Alex's first line | Optional |
| `## Hidden spec` | Alex only; never sent to the browser | Recommended |

To add a question, create it from the template:

```bash
npm run question:new -- "Design a web crawler"
```

Fill in `questions/web-crawler.md`, then validate the catalog:

```bash
npm run questions:check
```

Commit and push. The check also runs before every `npm run build`, and the **Question catalog** GitHub Action runs it on every push and pull request, so a broken question can't reach the site. The 12 built-in questions double as examples. Full rules: [`questions/README.md`](questions/README.md).

## Configuration

All settings are server-side environment variables, in `.env.local` locally or in your host's settings.

| Variable | Required | Purpose |
|---|---|---|
| `ANTHROPIC_API_KEY` | Yes, unless signed in with `ant auth login` | Calls Claude. Never sent to the browser. |
| `CLAUDE_MODEL` | No | Defaults to `claude-sonnet-5-5`. Set `claude-opus-5-5` for Opus. |
| `ACCESS_CODE` | No | Visitors must enter this code before Alex will talk to them. Recommended for any public deployment. |
| `SPEECH_URL` | No | URL of the speech server, e.g. `http://127.0.0.1:8001`. Leave unset for text-only interviews. |
| `SPEECH_API_KEY` | With `SPEECH_URL` | The shared secret the speech server was started with. |
| `SPEECH_STT_URL`, `SPEECH_TTS_URL` | No | Separate addresses for transcription and Alex's voice, when they run as two services. Each defaults to `SPEECH_URL`. |
| `LLM_LOG_FILE` | No | Where to write the Claude call log ([Cost](#cost)). Defaults to `logs/llm.jsonl` in development and is off in production unless set. |
| `LOG_FILE` | No | Where to append every log line for the [local dashboard](observability/README.md). Defaults to `logs/app.jsonl` in development and is off in production unless set. `off` turns it off. |
| `PROMPT_CACHE` | No | Set to `off` to send every prompt without its cache markers. The prompt content stays the same, so it's only useful for measuring what caching saves, or as an off switch. |

What the server logs, and how to read it, is in [Observability](#observability).

## Architecture

```mermaid
flowchart LR
    subgraph Browser
        ui["Pages: landing, new interview,<br/>room, session, history, settings"]
        ls[("localStorage<br/>sessions, settings, questions")]
        ui <--> ls
    end
    subgraph Next["Next.js server"]
        api["API routes<br/>start · turn · debrief · solution · sam"]
        cat["Question catalog<br/>questions/*.md"]
        sp["Speech proxy<br/>status · tts · stt"]
    end
    ui -- "session context per request" --> api
    cat -- "hidden spec" --> api
    api --> claude[("Claude API")]
    ui --> sp --> speech[("Speech server")]
```

The browser holds all state and sends the relevant part of a session with each request; the server builds the prompt and calls Claude. **Nothing is stored server-side**, apart from the optional call log of token counts and timings described under [Cost](#cost), which holds no interview text.

| Route | Does | Claude effort |
|---|---|---|
| `POST /api/start` | Builds the hidden spec (from the catalog, your notes, or *Let Alex choose*) and Alex's opening | medium |
| `POST /api/turn` | One interviewer turn; Alex sees the board and may pin a comment | low (speed matters) |
| `POST /api/debrief` | Verdict and competency scorecard | high |
| `POST /api/solution` | Model solution (`step: "model"`), then the comparison (`step: "cmp"`) | high / medium |
| `POST /api/sam` | Streams deep dives and follow-up answers | medium |
| `/api/speech/*` | Status, text to speech, speech to text (proxied to the speech server) | — |

Every Claude call streams under the hood, so long generations don't time out. If a safety classifier declines a request, it's retried on a fallback model within the same call. Model replies are normalized before rendering, so an unexpected shape can't break a page. Interview turns and Sam's answers use [prompt caching](#prompt-caching). Every request, Claude call and speech call is logged with a shared request ID ([Observability](#observability)).

```
app/                    Pages and API routes
  room/                 Interview room: whiteboard, conversation, phase clock, voice
  session/[id]/         Debrief, model solution, transcript and board
  api/                  start, turn, debrief, solution, sam, speech/{status,tts,stt}
components/             Whiteboard, voice hook (useVoice), shared UI
lib/
  prompts.ts            Prompt builders (text in prompt-text.json)
  claude.ts             Anthropic SDK client: streaming, JSON parsing, errors, fallbacks, call timing
  usage.ts              Price table, cost per call, the llm_call log (usage-shared.ts: totals for the UI)
  observe.ts            Request IDs and the http_request, speech_call and error log lines
  speech.ts             Server-side client for the speech server: per-service addresses, deadlines, busy handling
  catalog*.{ts,mjs}     Reads and validates the question catalog
  voice.ts              Browser voice: playback, voice detection, transcription
  store.ts              localStorage persistence
questions/              Question catalog (one Markdown file per question)
speech-server/          Self-hosted speech service (FastAPI, Kokoro, faster-whisper, Docker)
scripts/                Catalog check, question scaffold, voice-model asset copy,
                        cache layout check, call-log report
```

## Cost

Every interview uses your Anthropic API credits. Measured on Sonnet 5.5, without prompt caching, one interview with 10 turns, a debrief and a model solution cost **about $0.49**:

| Step | Cost | Share |
|---|---|---|
| Model solution (Sam) | $0.196 | 40% (almost all output tokens) |
| 10 interview turns | $0.159 | 32% |
| Debrief | $0.059 | 12% |
| Comparison (Sam) | $0.054 | 11% |
| Hidden spec and opening | $0.024 | 5% |

Prompt caching (below) more than halves the cost of the turns. Longer interviews cost more, and Opus 5.5 costs twice as much per token as Sonnet 5.5. Check your own numbers with the tools below, and set a monthly spend limit on platform.claude.com while you test. Ending an interview without a debrief spends nothing further.

Voice adds no API cost; it runs on your own speech server.

### Seeing what an interview costs

- **In the app:** History has a *Cost (est.)* column, and each session page shows the same figure under its title, for example `$0.14 · 92% cached`. The figure adds up every Claude call for that interview: start, turns, debrief, model solution and Sam. It is an estimate from list prices in `lib/usage.ts`; your invoice is the real number. Interviews from before this feature show "—".
- **Call log:** the server writes one JSON line per Claude call (`"type":"llm_call"`) to its console, and in development to `logs/llm.jsonl`. Each line has the route, session id, turn number, model requested and served, effort, the four token counts, time to first token, total time, outcome (`ok`, `salvaged`, `invalid_json`, `refused`, `truncated`, `rate_limited`, `cancelled` or `error`) and estimated cost. It holds numbers and labels only, never prompt or reply text.
- **Report:** `npm run llm:report` reads the log and prints cost per interview, cost by route and token type, time to first token on `/api/turn` (p50 and p90), cache hit rate by turn, and outcome counts. It warns about any interview that never read from the cache. Its cache table groups calls by *transcript entries* before the turn; each turn adds about two (the candidate's message and Alex's reply), so `1-3` is roughly turns 1–2, `4-9` turns 3–5 and `10-19` turns 6–10. Pass a path to read another log: `npm run llm:report -- logs/old.jsonl`.

### Prompt caching

Each turn would otherwise resend Alex's ~3.5k tokens of instructions, the hidden spec and the whole transcript at full price. `/api/turn` and `/api/sam` now send their prompt in order of how often each part changes, with cache breakpoints between the parts (`lib/prompts.ts`, `turnRequest`, `deepRequest` and `followRequest`):

**Interview turns (`/api/turn`):**

| Part | Changes | Cache |
|---|---|---|
| Alex's fixed instructions | never | 1 hour; shared by every interview |
| Style, level, length and hidden spec | once per interview | 1 hour |
| Earlier turns, as real user and assistant messages | grows by one exchange per turn | 5 minutes, on the newest turn |
| Canon facts, time, hints, phase, the new message, the board | every turn | not cached |

**Sam (`/api/sam`), after the interview:**

| Part | Used by | Cache |
|---|---|---|
| Sam's fixed instructions | deep dives and follow-ups | 1 hour |
| Question, level, agreed scope and canon facts | deep dives and follow-ups | 1 hour |
| Model solution | deep dives and follow-ups | 1 hour (on deep dives; covered by the next block on follow-ups) |
| Follow-up instructions, comparison, debrief and transcript | follow-ups | 1 hour |
| Earlier follow-up questions and answers | follow-ups | 5 minutes, on the newest one |
| The new deep-dive topic or follow-up question | | not cached |

A cache read costs 5% of the normal input price on Sonnet 5.5, so from the second call on, most of each call's input is cheap. Writing an entry costs more than a normal read: 1.25× the input price for 5 minutes, 2× for 1 hour. The 5-minute entry renews on every turn; after a longer pause only the transcript is written again, because the 1-hour entries survive.

**Measured results.** Replaying the same 10-turn interview with caching on and off (`npm run replay`, below):

- From turn 3 on, about 90% of each turn's input was read from the cache. Turns 1–2 averaged 46%, because turn 1 writes the cache.
- The 10 turns cost about $0.06 with caching and $0.14 without. Input cost fell about 70%; output costs the same either way. Longer interviews save more.
- Time to first token stayed about 0.9 s either way. At around 5–6k input tokens per turn, reading the prompt is already fast, so caching saves money here but no noticeable time.
- Sam's follow-up context is about 17k tokens. The second follow-up read almost all of it from the cache. Because that context is cached for 1 hour (a 2× write), caching only starts saving money on Sam from the third follow-up; [issue #4](https://github.com/TanmyaC/designdojo/issues/4) tracks moving it to 5 minutes.

Caching only works while everything before a breakpoint stays byte-for-byte the same. Keep these rules when you edit a prompt:

- Put anything that changes every turn in the last message, never in the system blocks.
- Never rewrite or re-trim earlier turns; only append.
- Keep one model and one effort level per route.

`npm run check:cache` builds two consecutive turns of a sample interview, and two consecutive Sam deep dives and follow-ups, and fails if their cached parts differ. It makes no API calls. Run it after any prompt change. It also checks that `PROMPT_CACHE=off` sends the same content with no cache markers.

**Turning caching off.** `PROMPT_CACHE=off` sends every prompt exactly as built, minus its cache markers. Use it to measure what caching saves, or as an off switch if caching ever misbehaves. Every log line records whether caching was on.

To measure the saving, run the same interview twice and compare them with `npm run llm:report`, which labels the cache-off run:

1. Start the server with caching off, `PROMPT_CACHE=off npm run dev`, and do the interview.
2. Restart with `npm run dev`, which turns caching back on, and repeat the same interview.

The setting is read once when the server starts, so restart it between the two runs.

**Or replay an interview you already did.** `npm run replay` sends a recorded interview's turns to Claude again, without the app, so you don't have to retype it. The input can be either of these:
- the JSON from *Settings → Export history*, which is exact: hidden spec, level and timestamps included;
- a transcript copied from a session page as plain text. That has no hidden spec, level or board, so the script uses placeholders. It must start with the question as its title, with each of Alex's replies on the line after a line reading `Alex`, exactly as the session page shows it.

Save a copied transcript in `logs/` (gitignored, so it stays private). On macOS, run `cat > logs/my-interview.txt`, paste the transcript, press Enter, then Ctrl+D.

```bash
export ANTHROPIC_API_KEY=sk-ant-...   # the script doesn't read .env.local
npm run replay -- logs/my-interview.txt --dry-run          # check the turns it found, no API calls
npm run replay -- logs/my-interview.txt                    # caching on
PROMPT_CACHE=off npm run replay -- logs/my-interview.txt   # caching off
npm run llm:report
```

Each turn reuses Alex's recorded replies, not new ones, so both runs send identical prompts and the comparison measures caching alone. `--turns <n>` limits the run, and `--delay <sec>` waits between turns to mimic real pauses. A replay runs faster than a real interview, so every turn stays inside the 5-minute cache window. Run caching on first, or an hour after the live interview, so the original interview's 1-hour cache doesn't make turn 1 look cheaper.

## Observability

The server writes one JSON line per event to its console: every API request, every Claude call, every call to the speech server and every error. All lines from the same API request share a `request_id`, so you can follow one request from the browser, through the route, to Claude and the speech server. The lines hold numbers, codes and labels only, never prompts, transcripts, replies or audio.

### What gets logged

| `type` | Written by | One line per | Key fields |
|---|---|---|---|
| `http_request` | `lib/observe.ts` | API request | `route`, `method`, `status`, `latency_ms` |
| `llm_call` | `lib/usage.ts` | Claude call | token counts including cache reads and writes, `cost_usd`, `outcome`, `stop_reason`, `model_requested` and `model_served`, `attempts`, `ttft_ms`, `total_ms` |
| `speech_call` | `lib/observe.ts` | call to the speech server | `service` (`stt` or `tts`), `path`, `status`, `latency_ms`, `outcome`, `error_code` |
| `error` | `lib/observe.ts` | error the server turns into an error response | `code`, `status`, `message` (at most 300 characters) |
| `speech_request` | `speech-server/app.py` | request the speech server receives | `path`, `status`, `latency_ms` |
| `job …` (timing line) | `speech-server/app.py` | speech job | `wait_ms` (queue), `run_ms` (model), `ahead`, `rtf`, and `request_id=…` |

Every line from the app also has `ts`, `level` (`info`, `warn` or `error`) and `request_id`. Error lines go to stderr, everything else to stdout. The speech server prints its own time and level in front of each line; its `speech_request` lines are JSON with a `request_id` field, and its `job` lines end with `request_id=…`. Its logs are separate from the app's (`docker compose logs speech`). In development, the app also appends every line to `logs/app.jsonl` (set by `LOG_FILE`), which the [dashboard](#dashboard) reads, and its `llm_call` lines to `logs/llm.jsonl`, which `npm run llm:report` reads ([Cost](#cost)). Both files keep growing across restarts until you delete them.

A few fields are worth knowing about:

- **`attempts`** counts the Claude SDK's automatic retries (up to 2, after rate limits, server errors and dropped connections). Above 1 means the user waited longer than one call takes, and retried calls may have used tokens.
- **`model_served`** differs from `model_requested` when the server-side fallback answered because Claude declined.
- **`level: "warn"`** on an `llm_call` marks a call that returned something but deserves a look: recovered from malformed JSON (`salvaged`), cut off (`truncated`), declined (`refused`), rate limited or retried.
- **`anthropic_request_id`** is Anthropic's own ID for the call. Quote it to Anthropic support.

### Following one request

1. Each API request gets a random ID. A caller's own `X-Request-Id` header is reused only if it is 8–64 letters, digits, `.`, `_` or `-`; anything else is replaced.
2. The server returns the ID in the `X-Request-Id` response header and sends it to the speech server.
3. Error messages in the app end with the ID's first 8 characters, for example `(Ref: 3f2a9c1e)`.
4. To see everything about that request, search the logs for those 8 characters:

```bash
grep 3f2a9c1e logs/app.jsonl
```

For a voice request, search the speech server's log too, from the `speech-server/` folder:

```bash
docker compose logs speech | grep 3f2a9c1e
```

Or paste the 8 characters into the `request_id` box at the top of the [dashboard](#dashboard): its *One request* panel shows the app's and the speech server's lines together.

### Which signal answers which question

| Question | Where to look |
|---|---|
| Is everything healthy right now? What has it cost today? | The [dashboard](#dashboard): request rate, server errors, latency, Claude spend and cache hit rate, voice capacity |
| Why did this person's request fail? | `grep` their Ref: the `error` line has the code, the `llm_call` or `speech_call` line shows what failed upstream |
| What does an interview cost, and is the cache working? | `npm run llm:report`, or the *Cost (est.)* column in History |
| Is Claude slow, or retrying? | `ttft_ms` and `total_ms` on `llm_call`; `attempts` above 1 |
| Did the fallback model answer? | `model_served` differs from `model_requested` |
| Is voice failing? | `speech_call` lines with `outcome: "error"`; `busy` or `expired` means the speech server is out of capacity |
| Why was voice slow? | `grep` the request ID in the speech server's log: its `job` line splits the time into `wait_ms` (waiting in line) and `run_ms` (the model) |
| Is the speech server keeping up right now? | `GET /health` on the speech server shows each model's running and waiting jobs and totals per outcome; when to add capacity is in [`speech-server/README.md`](speech-server/README.md#busy-servers-timing-logs-and-scaling) |
| Which routes return server errors? | `http_request` lines with `status` 500 or above |

[docs/observability.md](docs/observability.md) has the full field reference and ready-made `jq` commands.

### Dashboard

A Grafana dashboard of these logs runs on your machine with Docker:

```bash
npm run obs:up
```

Then open http://localhost:3001 and use the app as usual (`npm run dev`); panels fill in within a few seconds. `npm run obs:down` stops it and keeps the stored logs.

Three containers do the work, all configured in [`observability/`](observability/): **Alloy** reads `logs/app.jsonl` and the speech server's container logs and labels each line, **Loki** stores the lines for 14 days, and **Grafana** draws the dashboard. It has five rows:

- **Overview:** requests, the share that were server errors, p95 `/api/turn` latency, Claude spend and cache hit rate for the selected time range
- **Requests:** rate, 5xx and p50/p95 latency by route, and errors by code
- **Claude:** cost by route, tokens by type, cache hit rate over time, time to first token on `/api/turn`, outcomes, the model that answered, and retried calls
- **Voice:** speech calls by service and outcome, and from the speech server, queue wait (`wait_ms`), model time (`run_ms`) and refused jobs by model. Filled in only when the speech server runs in Docker on the same machine.
- **One request:** every line for the request ID you paste

[`observability/README.md`](observability/README.md) explains how the pieces fit together, how to write your own queries, and how to save changes to the dashboard. It is for local use only: nothing in it has a login.

### Known limits

- **Streamed replies report success early.** `/api/sam` sends its headers before Claude finishes, so its `http_request` line says `200` even if the stream fails later. Its `llm_call` line has the real outcome and duration.
- **Count only 5xx as server failures.** `401` (wrong access code), other `400`s and `499` (the user cancelled) are not. A `503` with code `speech_busy` is the speech queue turning people away on purpose: it is logged as a warning, but its `http_request` line still says `error`, because that person lost voice. Track it separately, as a capacity signal.
- **Scripts have no request ID.** `llm_call` lines from `npm run replay` are not part of an API request, so they have no `request_id`.
- **`cost_usd` is an estimate** from the list prices in `lib/usage.ts`. Your invoice on platform.claude.com is the real number.

### Not covered yet

- **Alerts.** The [dashboard](#dashboard) shows problems only to someone looking at it. Nothing notifies anyone when errors or spend rise.
- **A production log store.** The dashboard reads logs on your machine. In production, lines go to your host's log viewer, and nothing ships them to Loki yet.
- **Tracing.** The request ID links one request's lines together, but does not show where the time went inside the request.
- **The browser.** Errors in the page, and voice timing from the end of speech to Alex's first word, are not reported to the server.
- **Answer quality.** Nothing measures whether Alex's questions or the debriefs are good: there is no feedback button and no evaluation set.

## Deploying

- **The app:** any Node host works. On Vercel: import the repo, add the environment variables, deploy. API routes allow up to 300 s, since a debrief or model solution can take one to three minutes. Set `ACCESS_CODE` if the site is public.
- **Logs:** both servers write to their console, so in production the lines appear in your host's log viewer (on Vercel, the project's Logs tab). Search there for a user's Ref. `logs/app.jsonl` and `logs/llm.jsonl` are off in production unless you set `LOG_FILE` or `LLM_LOG_FILE`. See [Observability](#observability).
- **The speech server (optional):** run it on a VM behind HTTPS (for example with Caddy or nginx) with a long random `SPEECH_API_KEY`, and point `SPEECH_URL` at it. Browsers only allow the microphone on `https://` pages or `localhost`. See [`speech-server/README.md`](speech-server/README.md).

## Scripts

| Command | Does |
|---|---|
| `npm run dev` | Development server on http://localhost:3000 |
| `npm run build` | Validates the question catalog, then builds for production |
| `npm start` | Serves the production build |
| `npm run lint` | Type-checks the project (`tsc --noEmit`) |
| `npm run questions:check` | Validates every file in `questions/` |
| `npm run question:new -- "Design …"` | Creates a new question from the template |
| `npm run check:cache` | Checks the cached prompt layouts stay stable from turn to turn (no API calls) |
| `npm run replay -- <file>` | Replays a recorded interview against Claude to measure caching (see [Prompt caching](#prompt-caching)) |
| `npm run llm:report` | Summarises the Claude call log: cost, time to first token, cache hit rate, outcomes |
| `npm run obs:up` | Starts the local log dashboard on http://localhost:3001 (needs Docker; see [Dashboard](#dashboard)) |
| `npm run obs:down` | Stops it. The stored logs are kept. |

## Testing

[`TESTING.md`](TESTING.md) covers how to check a change: the offline checks (`npm run lint`, `npm run check:cache`, `npm run build`), a manual interview with the call log, and replaying a recorded interview with `npm run replay` to compare caching on and off. It ends with a checklist for pull requests.

## Acknowledgements

- Designed in [Claude Design](https://claude.ai) and built on the [Claude API](https://platform.claude.com).
- Voice by [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M), [Whisper](https://github.com/openai/whisper) / [faster-whisper](https://github.com/SYSTRAN/faster-whisper) and [Silero VAD](https://github.com/snakers4/silero-vad).
- Fonts: [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) and [IBM Plex](https://www.ibm.com/plex/).
