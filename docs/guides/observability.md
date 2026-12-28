# Server observability

The server can export OpenTelemetry metrics directly to Grafana Cloud over OTLP/HTTP. Export is disabled unless all three connection settings are present:

- `GRAFANA_CLOUD_OTLP_ENDPOINT` is the full metrics endpoint ending in `/v1/metrics`.
- `GRAFANA_CLOUD_INSTANCE_ID` is the OTLP instance ID from the Grafana Cloud stack.
- `GRAFANA_CLOUD_API_TOKEN` is an access policy token with `metrics:write`.

For the [production server](../../ops/production/README.md), store these values in `/opt/battle/runtime.env` (mode `0600`). Docker Compose reads the file as raw `KEY=value` lines. Apply changes during a maintenance window because recreating the container ends active rooms.

The exporter authenticates with HTTP Basic authentication derived from the configured instance ID and access policy token. It sends metrics every 30 seconds and flushes on graceful shutdown. The service name defaults to `arcadia-eternity-server` and can be changed with `GRAFANA_CLOUD_SERVICE_NAME`.

The exported metrics are:

| Metric                                         | Kind      | Meaning                                                           |
| ---------------------------------------------- | --------- | ----------------------------------------------------------------- |
| `arcadia_http_server_requests_total`           | Counter   | Completed HTTP requests by method, matched route, and status code |
| `arcadia_http_server_request_duration_seconds` | Histogram | HTTP request duration by method, matched route, and status code   |
| `arcadia_rooms`                                | Gauge     | Current rooms                                                     |
| `arcadia_online_players`                       | Gauge     | Current connected players                                         |
| `arcadia_session_capacity_usage`               | Gauge     | Fraction of the in-memory session limit in use (0–1)              |
| `arcadia_disconnected_sessions`                | Gauge     | In-memory sessions without a connected socket                     |
| `arcadia_session_capacity_rejections_total`    | Counter   | Session requests rejected when no slot could be freed             |
| `arcadia_session_evictions_total`              | Counter   | Idle SQL-backed sessions released to make room for new ones       |
| `arcadia_active_battles`                       | Gauge     | Current active battles                                            |
| `arcadia_queued_battles`                       | Gauge     | Private or matched battles waiting for a worker                   |
| `arcadia_matchmaking_players`                  | Gauge     | Prepared players still waiting for a match                        |
| `arcadia_matchmaking_duration_seconds`         | Histogram | Matchmaking time by phase, `waiting` or `launch`                  |
| `arcadia_process_resident_memory_bytes`        | Gauge     | Node.js resident memory                                           |
| `arcadia_process_heap_used_bytes`              | Gauge     | Node.js heap in use                                               |
| `arcadia_process_uptime_seconds`               | Gauge     | Process uptime                                                    |

Route labels use Express route patterns, so dynamic IDs and player data are not exported as metric labels. Unmatched requests share one `unmatched` route label.

The first `arcadia_matchmaking_players` sample marks the change in queue accounting for each server. Earlier `arcadia_queued_battles` samples also counted matchmaking entries, including both seats of a pair already in the worker queue. Review alerts that use data from before the change.

The `waiting` phase measures each matched player's time from admission through selection. The `launch` phase measures each pair from selection through startup or rollback, including any worker queue wait. Up to four selected pairs launch concurrently. The worker queue timeout starts when a battle enters that queue.

The [Arcadia Server Overview dashboard](../../monitoring/grafana/arcadia-server-overview.yaml) queries the `grafanacloud-prom` data source. The server exports metrics only. Docker checks `/health` separately.

## Knockout turn diagnostics

For server-hosted battles with simultaneous switch and skill selection, the server writes JSON lines to stdout after a knockout. Filter the container logs by the event name and group by `battleId` and `afterTurn`. The prompt also includes the `engineBattleId` from battle messages.

```sh
docker compose logs --no-log-prefix --since 24h battle | grep '"event":"knockout-action"'
```

- `prompt` opens the choice for the turn following `afterTurn`.
- `request` records the seat, elapsed milliseconds and submission result. A `retry` acknowledges an earlier request. Only `accepted` adds a new choice. A late packet for the last closed window can appear after its resolution.
- `resolution` matches accepted skill instances to observed attempts. Check `missing` first. The turn ended without a corresponding skill use or failure. For `failed`, `beforeTurn` distinguishes rejection during replacement from failure during execution. A `used` skill can still miss or have its damage replaced. An `interrupted` turn ended with the battle or room before a matching attempt.
- The event list includes timeouts, switches, rage changes and damage outcomes. It retains 48 entries and counts omissions in `dropped`. After the first 12 requests per prompt only new acceptances are logged. Instance and request identifiers are hashed. Match them within a battle. Player names, credentials and teams are omitted.
