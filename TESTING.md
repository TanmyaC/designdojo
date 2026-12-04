# Testing Design Dojo

How to check a change before you open a pull request: the offline checks first, then the checks that call the Claude API, then replaying a recorded interview to measure prompt caching.

Design Dojo has no unit test suite. LLM replies vary from run to run, so the checks below focus on what can be pinned down: types, the build, the question catalog, the shape of the prompts, and measured cost and caching from real calls.

## Contents

- [Quick reference](#quick-reference)
- [Offline checks](#offline-checks)
- [Checks that call the API](#checks-that-call-the-api)
- [Replaying a recorded interview](#replaying-a-recorded-interview)
- [Reading the report](#reading-the-report)
- [Before you merge](#before-you-merge)

## Quick reference

| Command | Calls Claude? | Checks |
|---|---|---|
| `npm run lint` | No | Types (`tsc --noEmit`) |
| `npm run build` | No | The question catalog, then a production build |
| `npm run questions:check` | No | Every file in `questions/` |
| `npm run check:cache` | No | The cached prompt layouts stay stable from turn to turn |
| `npm run replay -- <file> --dry-run` | No | Which turns a recorded interview contains, and request sizes |
| `npm run replay -- <file>` | Yes | Replays a recorded interview to measure caching |
| `npm run llm:report` | No | Summarises the call log: cost, latency, cache hit rate, outcomes |

The only CI job is **Question catalog** (`.github/workflows/questions.yml`). It runs `npm run questions:check`, and only when files in `questions/` or the catalog code change. Run the rest yourself.

## Offline checks

These need no API key and cost nothing. Run all of them before every pull request:

```bash
npm run lint
```

```bash
npm run check:cache
```

```bash
npm run build
```

### `npm run check:cache`

Prompt caching only works while everything before a cache breakpoint stays byte-for-byte the same from one call to the next (see [Prompt caching](README.md#prompt-caching)). This check builds the requests for two consecutive turns of a sample interview, and for two Sam deep dives and two follow-ups, then compares them. It fails when:

- the cached part of one call is not an exact prefix of the next call;
- a request has more than 4 cache breakpoints;
- a 1-hour breakpoint comes after a 5-minute one;
- `PROMPT_CACHE=off` changes the content or leaves a cache marker behind.

A passing run looks like this:

```
ok   turn: 6 blocks reusable, 3 breakpoints
ok   sam deep: 3 blocks reusable, 3 breakpoints
ok   sam follow: 6 blocks reusable, 4 breakpoints
ok   turn with PROMPT_CACHE=off: same content, no markers
ok   sam deep with PROMPT_CACHE=off: same content, no markers
ok   sam follow with PROMPT_CACHE=off: same content, no markers

All cached layouts keep a stable prefix.
```

A failure names the first block that differs, for example `prefix differs at system[1]`. That usually means something that changes every turn (a time, a counter, a growing list) has moved into a cached block. Move it to the last message.

Run this after any change to `lib/prompts.ts`.

## Checks that call the API

These need `ANTHROPIC_API_KEY` in `.env.local` (for the app) or exported in your shell (for scripts), and they cost real credits: a few cents per short interview.

Every Claude call writes one `llm_call` line to the server console, and in development to `logs/llm.jsonl`. The line holds token counts, timing, outcome and estimated cost, never prompt or reply text. `logs/` is gitignored. To start a fresh log, move the old one aside:

```bash
mv logs/llm.jsonl logs/llm-$(date +%Y%m%d-%H%M).jsonl
```

### A manual interview

Run `npm run dev`, then try the flows your change touches:

- **Interview:** start an interview and answer a few turns, including one hint.
- **Debrief:** end the interview and get the debrief.
- **Sam:** open the model solution, run one deep dive and two follow-ups. Check that Sam's answers refer to the model solution and your interview.
- **Cost readout:** check that History and the session page show a cost, for example `$0.14 · 92% cached`.

Then run `npm run llm:report` and check the cache and reliability sections.

### Caching on vs off

`PROMPT_CACHE=off` sends every prompt exactly as built, minus its cache markers. A run with it and a run without it measure caching and nothing else. The setting is read once at startup, so restart between runs:

```bash
PROMPT_CACHE=off npm run dev
```

```bash
npm run dev
```

Typing the same interview twice is slow and never quite identical, so replaying a recorded interview is usually better.

## Replaying a recorded interview

`npm run replay` sends a recorded interview's turns to Claude again, outside the app, so you can compare caching on and off without retyping anything. The script is `scripts/replay-interview.ts`.

### How it works

For each of the candidate's turns, the script rebuilds what the room page sent at that moment: the transcript up to that point plus the candidate's message. It sends that with the app's own code (`turnRequest` and `askJSON`), so every call is logged like a normal turn.

Alex's earlier replies come from the recording, not from this run. The replies generated during the replay are thrown away; only their token counts and timing are kept. That way the cache-on and cache-off runs send identical prompts turn by turn, and any difference comes from caching alone. If each run used its own new replies, the two conversations would drift apart and the numbers couldn't be compared.

### 1. Get a recording

Sessions live only in your browser. There are two ways to get one out.

**Export history (exact).** In the app, go to *Settings → Export history*. You get `designdojo-history-YYYY-MM-DD.json` with every session: transcript with timestamps, hidden spec, level, style, facts and board. The replay uses the most recent session with candidate turns; add `--session <id>` to pick another.

**A pasted transcript (quick).** Copy the conversation from a session page and save it as a text file in `logs/`, which keeps it out of Git. On macOS:

```bash
cat > logs/my-interview.txt
```

Paste the transcript, press Enter, then press Ctrl+D. Don't use `pbpaste` right after copying a command from these docs: the clipboard then holds the command, not the transcript.

The file must look the way the session page shows the conversation:

```
Design a URL shortener
Alex
Let's design a URL shortener. Where would you like to start?
Who uses it, and how many links are created a day?
Alex
About 100 million new links a day. What else would you like to know?
Then writes are about 1,200 a second.
Moved to high-level · 06:40
Alex
Good. Walk me through the write path.
```

- The first line is the question.
- `Alex` on its own line means the next line is Alex's reply.
- Any other line is the candidate's answer. Consecutive lines are joined into one answer.
- `Moved to <phase> · mm:ss`, `Candidate asked for a hint` and `Candidate's diagram: …` lines are app events, replayed as recorded.

A pasted transcript has no hidden spec, level, style or board, so the script uses placeholders: the question as the spec, Senior level, Neutral style, no board. Both runs use the same placeholders, so the comparison stays fair, but each turn is a few hundred tokens smaller than in the real interview. Use an export when the absolute numbers matter.

### 2. Check what it found

A dry run makes no API calls:

```bash
npm run replay -- logs/my-interview.txt --dry-run
```

For the example file above, it prints:

```
Replaying "Design a URL shortener": 2 candidate turns, model claude-sonnet-5-5, caching ON (dry run).
Logged as session replay-design-a-url-shortener-cache-on.

turn  1  1 earlier entries  ~  3,999 tokens (rough: chars/4)  3 breakpoints  "Who uses it, and how many links are created a day?…"
turn  2  3 earlier entries  ~  4,054 tokens (rough: chars/4)  3 breakpoints  "Then writes are about 1,200 a second.…"
```

Alex's last reply has no answer after it, so it isn't a turn of its own. Check that the number of candidate turns matches the interview. If it's wrong, the pasted text is probably laid out differently from the format above.

### 3. Run it both ways

The script doesn't read `.env.local`, so export your key first:

```bash
export ANTHROPIC_API_KEY=sk-ant-...
```

Run with caching on first:

```bash
npm run replay -- logs/my-interview.txt
```

Then with caching off:

```bash
PROMPT_CACHE=off npm run replay -- logs/my-interview.txt
```

Each run prints one line per turn with its input, cache write, cache read and output tokens and its estimated cost, then a total. The two runs are logged as separate sessions, `<id>-cache-on` and `<id>-cache-off`.

Then compare them:

```bash
npm run llm:report
```

### Options

| Option | Does |
|---|---|
| `--session <id>` | Picks a session from an export; the default is the most recent one with candidate turns |
| `--turns <n>` | Replays only the first n candidate turns |
| `--delay <sec>` | Waits between turns, to mimic real pauses; 5-minute cache entries expire after 300 s |
| `--dry-run` | Lists the turns and rough request sizes without calling the API |

The replay uses `CLAUDE_MODEL` like the app, and writes to `LLM_LOG_FILE` or `logs/llm.jsonl`.

### Things to know

- **Run caching on first, or wait an hour.** The live interview and any earlier replay leave 1-hour cache entries behind. If they're still warm, turn 1 of a cache-on run reads instead of writing and looks cheaper than it really is. A cache-off run sends no markers, so its order doesn't matter.
- **A replay is faster than real typing.** Every turn lands well inside the 5-minute cache window, so the hit rate can be higher than in a live interview with long pauses. Use `--delay` to test pauses.
- **Images aren't stored in the transcript.** A turn where the candidate attached a diagram is replayed as text only.
- **Hint turns** are replayed with the same hidden instruction the app sends when the hint button is pressed.
- **Some per-turn state wasn't saved.** Facts, probed competencies and the board are only stored at the end of the interview, so an export replays their final values on every turn. Phase and elapsed time are rebuilt from the recorded events and timestamps. All of these sit in the uncached part of the prompt, so they don't affect the comparison.
- **Missing credentials** stop the run at turn 1 with exit code 1. The failed call is still logged, with outcome `error`.

## Reading the report

`npm run llm:report` reads `logs/llm.jsonl`, or a file you name: `npm run llm:report -- logs/old.jsonl`. It has four sections.

- **COST:** total spend, the number of interviews (one per session id, so each replay run counts as one) and cost by route. Replayed turns show as `turn:replay`.
- **WAITING TIME ON /api/turn:** time to first token and total time, p50 and p90.
- **CACHE:** the share of input read from cache, grouped by prompt version. Cache-off runs are labelled `(cache off)`. Within each group, rows are bucketed by *transcript entries* before the turn. Each turn adds about two entries (the candidate's message and Alex's reply), so `1-3` is roughly turns 1–2, `4-9` turns 3–5 and `10-19` turns 6–10. Prompt versions starting `string-` come from the old single-string prompts, from before caching.
- **RELIABILITY:** outcome counts per route (`ok`, `salvaged`, `invalid_json`, `refused`, `truncated`, `rate_limited`, `cancelled`, `error`), and how often a refusal fell back to another model.

What a healthy comparison looks like, from a measured 10-turn replay on Sonnet 5.5:

| | Caching on | Caching off |
|---|---|---|
| Input read from cache, turns 1–2 | ~46% (turn 1 writes the cache) | 0% |
| Input read from cache, turn 3 on | ~90% | 0% |
| Cost of the 10 turns | ~$0.06 | $0.14 |
| Time to first token, p50 | ~0.9 s | ~0.9 s |

Warning signs:

- **Cache-on turns read 0% after turn 1.** Something early in the prompt changes every turn. The report prints a warning; run `npm run check:cache` to find the block.
- **`salvaged` or `invalid_json` outcomes.** Alex's reply didn't come back as clean JSON. A few are recovered automatically; more than one or two in an interview means the prompt's reply instructions need attention.
- **Fallbacks above 0%.** A safety classifier declined requests and another model answered them. Fallback calls are priced and cached separately.
- **A model with no price.** The report counts calls whose model is missing from `lib/usage.ts`. Add its prices there.

## Before you merge

- [ ] `npm run lint`, `npm run check:cache` and `npm run build` pass.
- [ ] If you changed a prompt: `npm run check:cache` passes, and one live interview or replay shows the cache hit rate you expect.
- [ ] If you changed Sam: one deep dive and two follow-ups work, and Sam's answers refer to the model solution.
- [ ] If you changed cost or logging: `npm run llm:report` runs on a fresh log, and History shows the cost.
- [ ] No `logs/` files or exported histories are committed.
