# Local log dashboard

A Grafana dashboard of Design Dojo's logs, running on your machine with Docker Compose. It shows request rate,
errors and latency, Claude cost and cache use, voice capacity, and every line for one request ID. What each log
line contains is in [`docs/observability.md`](../docs/observability.md).

For local use only: nothing here has a login, and every port is bound to `127.0.0.1`.

## Start and stop

From the repository root (needs Docker; on macOS, Docker Desktop):

```bash
npm run obs:up
```

```bash
npm run dev
```

Open http://localhost:3001. The *Design Dojo* dashboard is the home page. Use the app and the panels fill in within
a few seconds. Data only appears once the app has written lines, so an empty dashboard right after starting is
normal.

```bash
npm run obs:down
```

`obs:down` stops the containers and keeps the stored logs. To delete them too:

```bash
docker compose -f observability/docker-compose.yml down -v
```

| Address | What |
|---|---|
| http://localhost:3001 | Grafana: the dashboard, and *Explore* for your own queries |
| http://localhost:12345 | Alloy's UI: the pipeline as a graph, and each step's health |
| http://localhost:3100 | Loki's API (Grafana talks to it; you rarely need to) |

## How a log line gets to the dashboard

```
app (lib/observe.ts, lib/usage.ts) ──► logs/app.jsonl ───────┐
                                                             ├──► Alloy ──► Loki ──► Grafana
speech server container ──► Docker's log of its output ──────┘   (read,     (store)  (query, draw)
                                                                  label)
```

1. **The app** writes each event as one JSON line to its console and appends it to `logs/app.jsonl`
   (`emit()` in `lib/observe.ts`). The file is opened in append mode, so restarts add to it and never clear it.
2. **Alloy** ([`alloy/config.alloy`](alloy/config.alloy)) is the collector. It follows the end of `logs/app.jsonl`
   and the output of every container whose Docker Compose service name starts with `speech`. It reads each line's
   `type` and `level`, attaches them as labels, and sends the line to Loki. It records how far it has read, so
   restarting Alloy or the app doesn't send lines twice, and lines written while the stack was down are sent when
   it comes back.
3. **Loki** ([`loki/config.yaml`](loki/config.yaml)) stores the lines, indexed by their labels only, and deletes
   them after 14 days.
4. **Grafana** runs the dashboard's queries against Loki every 30 seconds and draws the results. Its data source and
   dashboard are loaded from [`grafana/`](grafana/) at startup ("provisioning"), so nothing is configured by hand.

The dashboard computes its numbers from the log lines at the moment you look. Nothing is pre-aggregated, so a new
panel works on old lines too.

## Labels: why so few

Loki keeps one *stream* per distinct combination of labels and indexes only the labels, not the text. Queries are
fast when the labels narrow things down, and slow and expensive when there are millions of tiny streams. So only
fields with a small, fixed set of values are labels:

| Label | Values | Set by |
|---|---|---|
| `service` | `app`, `speech` | Alloy, by source |
| `type` | `http_request`, `llm_call`, `speech_call`, `error`; `speech_request`, `speech_job` | the line's `type` field; `speech_job` for the speech server's `job …` timing lines |
| `level` | `info`, `warn`, `error` | the line's `level`; for the speech server, Python's level renamed to match |
| `model`, `outcome` | `stt`, `tts`; `ok`, `busy`, `expired`, `error` | speech `job` lines only |
| `container` | `speech`, `speech-tts` | the Compose service name |

Loki adds `service_name` itself (a copy of `service`). `request_id`, `route`, `session_id`, token counts and the
rest stay inside the line: a label per request ID would create a new stream for every request. Queries read them
when they need them, with `| json`.

## Reading the queries (LogQL)

Every panel's query is visible in Grafana: open the panel's menu, then *Edit*. They are built the same way, so
reading a few teaches the rest. Try them in *Explore* (compass icon, left menu).

**1. Choose streams by label.** Always first, and as narrow as you can:

```
{service="app", type="http_request"}
```

**2. Filter and parse.** `|=` keeps lines containing text; `| json` turns JSON fields into values you can filter on:

```
{service="app", type="http_request"} | json route, status | status >= 500
```

`| json route, status` extracts only those two fields. Plain `| json` extracts all of them, which works but makes
Loki do more work.

**3. Count lines.** `count_over_time(... [1m])` counts the lines in each one-minute window; `sum by (route)` adds the
streams together, one series per route:

```
sum by (route) (count_over_time({service="app", type="http_request", level="error"} | json route [1m]))
```

For `http_request`, `level="error"` means a 5xx, so this filter runs on the label and Loki skips the other lines.

**4. Use a number from the line.** `| unwrap <field>` turns a field into the value for `sum_over_time`,
`quantile_over_time` and similar. `__error__=""` drops lines where the field was missing or not a number (such as
`cost_usd: null`):

```
sum by (route) (sum_over_time({service="app", type="llm_call"} | json route, cost_usd | unwrap cost_usd | __error__="" [1h]))
quantile_over_time(0.95, {service="app", type="http_request"} | json route, latency_ms | unwrap latency_ms | __error__="" [5m]) by (route)
```

`quantile_over_time` needs `by (...)`. Without it, every extracted field (including `request_id`) would split the
result into one series per request. `by ()` gives one series in total.

**5. Lines that aren't JSON.** The speech server's timing lines are plain text, so a regular expression pulls out
the number:

```
quantile_over_time(0.95, {service="speech", type="speech_job", outcome!="busy"} | regexp "wait_ms=(?P<wait_ms>\\d+)" | unwrap wait_ms [5m]) by (model)
```

Some details in the dashboard's queries:

- **`$__range` and `$__auto`** are filled in by Grafana: the whole selected time range (the *Overview* stats), or a
  window sized to the graph's width. Each time-series panel sets a minimum interval of 1 minute (*Query options*),
  because over a short range `$__auto` shrinks to about a second, and 10 requests in one second would show as 600
  a minute.
- **`| json svc="service"`** on `speech_call` renames the line's `service` field (`stt` or `tts`). Its name clashes
  with the `service` label, and Loki would otherwise rename it to `service_extracted`.
- **`$request_id`** is the text box at the top of the dashboard.

## Changing the dashboard

The dashboard is defined in [`grafana/dashboards/designdojo.json`](grafana/dashboards/designdojo.json). You can
change it in Grafana (add a panel, edit a query, move things) and click *Save*, but that copy only lives in
Grafana's own storage. To keep a change in the repository:

1. Open the dashboard's *Export* menu and export it as JSON. If Grafana offers more than one format, pick the
   classic dashboard JSON, which is the format of the file in the repository. Leave "export for sharing
   externally" off, so the data source stays `uid: loki`.
2. Replace the contents of `grafana/dashboards/designdojo.json` with it, and commit.

Grafana re-reads that folder every 30 seconds, so edits made to the file directly show up without a restart. A new
dashboard JSON file placed in the same folder appears in the *Design Dojo* folder.

## Troubleshooting

- **No data at all.** Is `logs/app.jsonl` growing while you use the app? If not, check that `LOG_FILE` isn't set
  to `off` and that you ran `npm run dev` (the file is off in production mode unless `LOG_FILE` is set). If it is
  growing, open http://localhost:12345 and check that `loki.source.file.app` and `loki.write.local` are healthy.
- **Some panels say "No data".** They need lines of that kind in the selected time range: *Retried calls* only
  shows retries; the *Voice* row needs the speech server.
- **The Voice row is empty but the app uses voice.** The speech server's own lines are read from Docker, so it must
  run with `docker compose up` from `speech-server/` on the same machine. Run directly with `uvicorn`, its lines go
  to its terminal and Alloy never sees them, though the app's `speech_call` panels still work.
- **`logs/` is owned by root (Linux).** Docker creates the folder when it doesn't exist, as root, and then the app
  can't write to it. `npm run obs:up` creates it first to avoid this; if it already happened, delete the folder
  and start again.
- **Port 3001 is taken.** Change the left side of `"127.0.0.1:3001:3000"` in `docker-compose.yml`.

## Disk use and restarts

- `logs/app.jsonl` keeps growing until you delete it. Deleting it while the app runs is fine: within 5 seconds the
  app starts a new file (lines written in those seconds are lost), Alloy reads the new file from the top, and Loki
  keeps what it already stored.
- Loki keeps lines for 14 days (`retention_period` in `loki/config.yaml`) in a Docker volume, which survives
  `obs:down` and restarts.
- A hard kill of the app (`kill -9`, power loss) can lose the last few lines that were still being written. A
  normal stop (Ctrl+C) doesn't.

## What changes in production

The same three pieces are used in production, set up differently:

- **Where lines come from.** A host like Vercel doesn't keep files, so lines are read from the console instead:
  a *log drain* sends them to Loki, or Alloy runs next to the app and reads its output. `LOG_FILE` stays off.
- **Where Loki stores them.** Object storage (S3, GCS) instead of a local disk, usually Grafana Cloud's hosted
  Loki, whose free tier covers a small app.
- **Access.** Grafana gets logins, and Loki is not reachable from the internet.
- **Alerts.** Grafana can alert on the same queries, for example a 5xx share above 5% for 10 minutes, or the day's
  spend above a limit. Nothing here sets that up yet.
