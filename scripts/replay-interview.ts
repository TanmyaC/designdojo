/* Replays a recorded interview against the Claude API, turn by turn, to measure prompt caching.

   Run it twice, once with caching off and once with it on, then compare with `npm run llm:report`:
     PROMPT_CACHE=off npm run replay -- <file>
     npm run replay -- <file>

   <file> is either
     - the JSON from Settings → Export history (add `--session <id>` to pick one; default: the latest
       session with candidate turns), which has everything the app sent: hidden spec, level, timestamps; or
     - a transcript copied from the session page as plain text: a title line, then "Alex" before each of
       Alex's replies, the candidate's answers, and event lines such as "Moved to high-level · 08:29".
       The hidden spec, level, style and board aren't in that text, so placeholders are used.

   Every turn sends what the room page sent: the transcript up to that point plus the candidate's
   message. Alex's earlier replies come from the recording, not from this run, so the cache-on and
   cache-off runs send identical prompts and differ only in caching. New replies are discarded.

   Options:
     --session <id>   which exported session to replay
     --turns <n>      replay only the first n candidate turns
     --delay <sec>    wait between turns, to mimic real gaps (5-minute cache entries expire after 300 s)
     --dry-run        print the turns and request sizes without calling the API

   Needs ANTHROPIC_API_KEY (or an `ant auth login` profile) in the shell; `.env.local` isn't read here.
   Uses CLAUDE_MODEL like the app. Writes the usual llm_call lines to logs/llm.jsonl. */
import { readFileSync } from "node:fs";
import { askJSON, PROMPT_CACHE, MODEL, withoutCacheMarkers } from "../lib/claude";
import { turnRequest } from "../lib/prompts";
import { boardToText } from "../lib/board";
import { PHASES } from "../lib/constants";
import type { PromptSession, Session, Turn } from "../lib/types";
import { addUsage, fmtUsage, type UsageSummary } from "../lib/usage-shared";

// The exact text the room page sends when the candidate presses "Ask for a hint" (app/room/page.tsx).
const HINT_EVENT = "Candidate asked for a hint";
const HINT_MESSAGE = "[The candidate pressed 'Ask for a hint'. Give the smallest useful nudge as a question, not an answer.]";

/* ---------- arguments ---------- */
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const file = args.find((a, i) => !a.startsWith("--") && !(i > 0 && ["--session", "--turns", "--delay"].includes(args[i - 1])));
const dryRun = args.includes("--dry-run");
const maxTurns = Number(flag("--turns")) || Infinity;
const delaySec = Number(flag("--delay")) || 0;
if (!file) { console.error("Usage: npm run replay -- <export.json | transcript.txt> [--session <id>] [--turns <n>] [--delay <sec>] [--dry-run]"); process.exit(1); }

/* ---------- loading a recording ---------- */
interface Recording {
  id: string; question: string; transcript: Turn[]; startedAt: number | null;
  base: Omit<PromptSession, "transcript" | "phase" | "hints" | "elapsedMin">;
}

function fromExport(raw: { sessions?: Session[] }): Recording {
  const sessions = (raw.sessions || []).filter((s) => s.transcript?.some((t) => t.who === "me"));
  const wanted = flag("--session");
  const s = wanted ? sessions.find((x) => x.id === wanted) : sessions.sort((a, b) => Number(b.createdAt) - Number(a.createdAt))[0];
  if (!s) throw new Error(wanted ? `No session ${wanted} with candidate turns in this export.` : "No session with candidate turns in this export.");
  return {
    id: s.id, question: s.question || String(s.spec?.question || ""), transcript: s.transcript, startedAt: s.startedAt,
    // Facts, probed competencies and the board were only saved at the end of the interview, so the final
    // values stand in for every turn. They sit in the uncached part of the prompt, and both runs use the same.
    base: {
      id: s.id, question: s.question, level: s.level, duration: s.duration, spec: s.spec, facts: s.facts, probed: s.probed,
      historyBrief: "", style: s.style, rubric: s.rubric, board: boardToText(s.board), estimates: s.estimates, followups: [],
    },
  };
}

function fromText(text: string): Recording {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const question = lines[0] && lines[0] !== "Alex" ? lines.shift()! : "System design interview";
  const transcript: Turn[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === "Alex") { transcript.push({ who: "alex", text: lines[++i] || "" }); continue; }
    if (/^Moved to .+ · \d+:\d\d$/.test(line) || line === HINT_EVENT || line.startsWith("Candidate's diagram:")) { transcript.push({ who: "event", text: line }); continue; }
    const last = transcript.at(-1);
    if (last?.who === "me") last.text += "\n" + line; else transcript.push({ who: "me", text: line });
  }
  const id = "replay-" + question.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return {
    id, question, transcript, startedAt: null,
    base: {
      id, question, level: "Senior", duration: 45, facts: [], probed: {}, historyBrief: "", style: "Neutral", rubric: "default",
      // Placeholder: the real hidden spec is only in the app's export. Both runs use the same one.
      spec: { question, note: "Replayed from a pasted transcript; the original hidden spec is not available." },
      followups: [],
    },
  };
}

const raw = readFileSync(file, "utf8");
const rec = file.endsWith(".json") ? fromExport(JSON.parse(raw)) : fromText(raw);

/* ---------- rebuilding each turn as the room page sent it ---------- */
interface ReplayTurn { n: number; message: string; session: PromptSession }
const phaseKey = (name: string) => PHASES.find((p) => p.name.toLowerCase() === name.toLowerCase())?.key;

const turns: ReplayTurn[] = [];
let phase = "scoping", hints = 0, lastClock = 0;
rec.transcript.forEach((t, i) => {
  if (t.who === "event") {
    const m = t.text.match(/^Moved to (.+) · (\d+):(\d\d)$/);
    if (m) { phase = phaseKey(m[1]) || phase; lastClock = Number(m[2]) + Number(m[3]) / 60; }
  }
  const isHint = t.who === "event" && t.text === HINT_EVENT;
  if (t.who !== "me" && !isHint) return;
  if (isHint) hints++;
  const n = turns.length + 1;
  // Elapsed minutes: from the turn's timestamp when the export has one, otherwise roughly a minute a turn.
  const elapsedMin = t.at && rec.startedAt ? (t.at - rec.startedAt) / 60000 : Math.max(lastClock, n);
  turns.push({
    n, message: isHint ? HINT_MESSAGE : t.text,
    session: { ...rec.base, transcript: rec.transcript.slice(0, i), phase, hints, elapsedMin },
  });
});
const run = turns.slice(0, maxTurns);
if (!run.length) { console.error("No candidate turns found to replay."); process.exit(1); }

/* ---------- replay ---------- */
const sessionId = `${rec.id}-cache-${PROMPT_CACHE ? "on" : "off"}`;
console.log(`Replaying "${rec.question}": ${run.length} candidate turns, model ${MODEL}, caching ${PROMPT_CACHE ? "ON" : "OFF"}${dryRun ? " (dry run)" : ""}.`);
console.log(`Logged as session ${sessionId}.\n`);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const k = (x: number) => x.toLocaleString("en-US").padStart(7);
let total: UsageSummary | undefined;

async function main() {
for (const t of run) {
  const req = turnRequest(t.session, t.message);
  const label = `turn ${String(t.n).padStart(2)}  ${t.session.transcript.length} earlier entries`;
  if (dryRun) {
    const chars = JSON.stringify(PROMPT_CACHE ? req : withoutCacheMarkers(req)).length;
    const marks = JSON.stringify(req).split('"cache_control"').length - 1;
    console.log(`${label}  ~${k(Math.round(chars / 4))} tokens (rough: chars/4)  ${PROMPT_CACHE ? marks : 0} breakpoints  "${t.message.slice(0, 50).replace(/\n/g, " ")}…"`);
    continue;
  }
  try {
    const { usage } = await askJSON(req, { effort: "low", maxTokens: 16000, meta: { route: "turn", call: "replay", sessionId, turnIndex: t.session.transcript.length } });
    total = addUsage(total, usage);
    if (usage) console.log(`${label}  input ${k(usage.input)}  cache write ${k(usage.cacheWrite)}  cache read ${k(usage.cacheRead)}  output ${k(usage.output)}  $${usage.costUSD.toFixed(4)}`);
  } catch (e) {
    const err = e as { code?: string; message?: string; usage?: UsageSummary };
    total = addUsage(total, err.usage);
    console.log(`${label}  failed: ${err.code || "error"} ${err.message || ""}`);
    // No credentials: stop, but let the log line for this call finish writing first.
    if (err.code === "server_key") { process.exitCode = 1; return; }
  }
  if (delaySec && t !== run.at(-1)) await sleep(delaySec * 1000);
}

}

main().then(() => {
if (!dryRun) {
  console.log(`\nTotal: ${fmtUsage(total)} over ${total?.calls ?? 0} calls (estimate from list prices).`);
  console.log(`Run the other mode with the same file, then compare both with: npm run llm:report`);
}
});
