# Observability

The server writes one JSON line per event to stdout (stderr for `level: "error"`). The code lives in
[`lib/observe.ts`](../lib/observe.ts). Every line from the same API request shares a `request_id`, so you can
follow one request through the route, its Claude call and its speech-server calls.

## What gets logged

| `evt` | When | Key fields |
|---|---|---|
| `http_request` | Once per API request | `method`, `status`, `latency_ms` |
| `llm_call` | Once per Claude call | tokens, `cost_usd`, `stop_reason`, `attempts`, `model`, `fallback`, `ttft_ms` |
| `speech_call` | Once per call to the speech server | `path`, `status`, `latency_ms`, `outcome`, `error_code` |
| `error` | Whenever an error becomes an error response | `code`, `status`, `message` |
| `llm_salvaged` | `/api/turn` recovered a reply from malformed JSON | `recovered` |

Every line also has `ts`, `level` (`info`, `warn` or `error`), `request_id` and `route` (the API path).

**Not logged, on purpose:** prompts, transcripts, model replies and audio. Those contain the candidate's words.
Free-text messages are cut to 300 characters.

### `llm_call` fields

| Field | Meaning |
|---|---|
| `outcome`, `error_code`, `error_message` | `ok`, or `error` with the app's error code (`rate_limited`, `upstream`, `invalid_json`, `truncated`, `refused`, …) |
| `model_requested`, `model`, `fallback` | The model asked for, the model that answered, and whether they differ (the server-side refusal fallback answered) |
| `effort`, `max_tokens` | What the call asked for |
| `stop_reason` | `end_turn` is normal; `max_tokens` means the reply was cut off; `refusal` means Claude declined |
| `attempts` | HTTP attempts, counting the SDK's automatic retries (by default up to 2, on 429/5xx/connection errors). Above 1 means hidden latency, and every attempt that reached the model may have cost tokens. |
| `latency_ms`, `ttft_ms` | Total time, and time to the first token (streamed routes only) |
| `input_tokens`, `cache_read`, `cache_write`, `total_input`, `output_tokens` | From the API's `usage`. Output includes thinking tokens. |
| `cost_usd` | An estimate from the price table in `lib/observe.ts`. `null` for a model not in the table. Check it against the Anthropic Console. |
| `anthropic_request_id` | Anthropic's ID for the call; quote it to Anthropic support |

A call that "worked" but deserves a look (cut off, declined, answered by the fallback, or retried) logs at `warn`.

## Request IDs

- Each request gets a random UUID. A caller's own `X-Request-Id` is reused only if it is 8–64 characters
  of letters, digits, `.`, `_` or `-`.
- The ID goes back to the browser in the `X-Request-Id` response header. Error messages show its first
  8 characters as `(Ref: 3f2a9c1e)`, so a user can quote it.
- The server sends it to the speech server as `X-Request-Id`, which logs it in its `speech_request` lines.

To find everything about a reported error, search the logs for the ref:

```bash
grep 3f2a9c1e logs/app.log
```

## Reading the logs locally

Save the output to a file while you run the app:

```bash
mkdir -p logs && npm run dev 2>&1 | tee -a logs/app.log
```

Then query it with `jq`. Total estimated spend:

```bash
grep '"evt":"llm_call"' logs/app.log | jq -s 'map(.cost_usd // 0) | add'
```

Calls per route, with p95 latency (rough):

```bash
grep '"evt":"llm_call"' logs/app.log | jq -s 'group_by(.route) | map({route: .[0].route, calls: length, p95_ms: (map(.latency_ms) | sort | .[(length * 0.95 | floor)])})'
```

Every error and warning:

```bash
grep -E '"level":"(warn|error)"' logs/app.log | jq -c '{ts, evt, route, request_id, code, error_code, status}'
```

## Things to know

- **Streamed routes report `200` early.** `/api/sam` sends its headers before Claude finishes, so its
  `http_request` line shows `status: 200` and the time to the first byte even if the stream later fails.
  The `llm_call` line has the real outcome and duration.
- **4xx is not 5xx.** `401` (access code), `400` and `499` (the user cancelled) are not server failures.
  Count only `5xx` toward an error rate.
- **`invalid_json` on `/api/turn` is often recovered.** The `llm_call` line says `error`, then an
  `llm_salvaged` line says whether a reply was recovered. A rising salvage count means the prompt or model
  is drifting away from clean JSON.
