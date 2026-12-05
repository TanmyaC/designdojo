# Observability: field reference

The overview is in the README, under [Observability](../README.md#observability). This page lists every field and
gives commands for reading the logs.

The app writes one JSON line per event: `http_request`, `speech_call` and `error` come from
[`lib/observe.ts`](../lib/observe.ts), and `llm_call` comes from [`lib/usage.ts`](../lib/usage.ts). Every line
has these fields:

| Field | Meaning |
|---|---|
| `type` | The event type |
| `ts` | When it happened (ISO 8601, UTC) |
| `level` | `info`, `warn` or `error`. `error` lines go to stderr, the rest to stdout. |
| `request_id` | This app's ID for the API request. All lines from one request share it. Absent outside a request, e.g. in `npm run replay`. |

## `http_request`

| Field | Meaning |
|---|---|
| `route` | The API path, e.g. `/api/turn` |
| `method`, `status` | HTTP method and response status |
| `latency_ms` | Time until the response started. For streamed replies (`/api/sam`) that is the first byte, not the end. |

Level: `error` for 5xx, `warn` for 4xx except 499, `info` otherwise.

## `llm_call`

| Field | Meaning |
|---|---|
| `route`, `call` | Which route made the call (`start`, `turn`, `debrief`, `solution`, `sam`), and which step: `model` or `compare` for `solution`, `deep` or `follow` for `sam`. These are short names, not the paths in `http_request`. |
| `session_id`, `turn_index` | Which interview, and which turn of it |
| `prompt_version` | A hash of the fixed prompt text, to compare prompt changes |
| `prompt_cache` | `false` when the server ran with `PROMPT_CACHE=off` |
| `model_requested`, `model_served` | The model asked for, and the model that answered. They differ when the server-side fallback answered. |
| `effort`, `max_tokens` | What the call asked for |
| `input_tokens`, `cache_creation_input_tokens`, `cache_read_input_tokens`, `output_tokens` | From the API's `usage`. Output includes thinking tokens. |
| `cache_write_1h_tokens` | The part of the cache write that used the 1-hour lifetime |
| `ttft_ms`, `total_ms` | Time to the first token, and the total time |
| `stop_reason`, `refusal_category` | Why the reply ended; the category when Claude declined |
| `outcome` | `ok`, `salvaged`, `invalid_json`, `refused`, `truncated`, `rate_limited`, `cancelled` or `error` |
| `attempts` | HTTP attempts, counting the SDK's automatic retries (up to 2, after 429, 5xx and connection errors) |
| `anthropic_request_id` | Anthropic's ID for the call, for their support |
| `cost_usd` | Estimated from list prices in `lib/usage.ts`. `null` for a model missing from the table. |

Level: `error` for `error` and `invalid_json`; `info` for `ok` and `cancelled` unless the call was retried;
`warn` otherwise.

## `speech_call`

| Field | Meaning |
|---|---|
| `service` | `stt` (transcription) or `tts` (Alex's voice): which speech service was called. They may be separate servers (`SPEECH_STT_URL`, `SPEECH_TTS_URL`). |
| `path` | Speech server path: `/health`, `/voices`, `/stt` or `/tts` |
| `status` | The speech server's HTTP status; `0` if it could not be reached |
| `latency_ms` | For `/tts`, the time until audio starts arriving |
| `outcome`, `error_code`, `error_message` | `ok`, or `error` with one of: `busy` (the model's waiting line was full), `expired` (the job waited past its deadline), `cancelled` (the browser stopped waiting), `timeout`, `unreachable`, `bad_key`, `speech_input` or `upstream` |

Level: `info` for `ok` and `cancelled`, `warn` otherwise. `busy` and `expired` are the queue protecting itself: the
person was switched to text. A few in a burst is expected; a steady trickle means the speech server needs more
capacity (see the timing-log notes above `ModelQueue` in `speech-server/app.py`).

## `error`

One line whenever the server turns an error into an error response: `code` (the same code the browser gets),
`status` and `message`, cut to 300 characters. The model's reply is never included, even when the error is
about it.

## `speech_request` (speech server)

Written by `speech-server/app.py`, one line per request it receives: `request_id` (from the app's
`X-Request-Id`), `method`, `path`, `status` and `latency_ms`. Python's logger prints the time and level in front of
the JSON. A `503` (busy, expired or still starting) is logged as a warning.

Each speech job also writes a timing line, ending in `request_id=…` when the request had one:

```
job tts ok      wait_ms=989  run_ms=1000 ahead=1 audio_s=1.0 rtf=1.00 chars=11 voice=af_heart request_id=3f2a9c1e-…
```

`wait_ms` is time spent waiting for the model and `run_ms` the model's own time, so when a `speech_call` is slow,
this line says whether to add capacity (high `wait_ms`) or faster hardware (high `run_ms`).

## Reading the logs with `jq`

In development the app appends every line to `logs/app.jsonl` (change it with `LOG_FILE`, or set `LOG_FILE=off`).
The file keeps growing across restarts until you delete it. To see the same data as graphs, use the local dashboard
([`observability/README.md`](../observability/README.md)).

Everything about one request (paste the 8 characters after "Ref:"):

```bash
grep 3f2a9c1e logs/app.jsonl
```

Every warning and error:

```bash
grep -E '"level":"(warn|error)"' logs/app.jsonl | jq -c '{ts, type, route, request_id, code, outcome, error_code, status}'
```

Server errors per route:

```bash
grep '"type":"http_request"' logs/app.jsonl | jq -s 'map(select(.status >= 500)) | group_by(.route) | map({route: .[0].route, errors: length})'
```

Claude calls that were retried:

```bash
grep '"type":"llm_call"' logs/app.jsonl | jq -c 'select(.attempts > 1) | {ts, route, attempts, total_ms, request_id}'
```

Speech server failures:

```bash
grep '"type":"speech_call"' logs/app.jsonl | jq -c 'select(.outcome == "error") | {ts, service, path, status, error_code}'
```

For cost, cache hit rate and time to first token, use `npm run llm:report` instead; see the README's
[Cost](../README.md#cost) section.
