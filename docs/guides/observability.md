# Server observability

The server can export OpenTelemetry metrics directly to Grafana Cloud over OTLP/HTTP. Export is disabled unless all three connection settings are present:

- `GRAFANA_CLOUD_OTLP_ENDPOINT` is the full metrics endpoint ending in `/v1/metrics`.
- `GRAFANA_CLOUD_INSTANCE_ID` is the OTLP instance ID from the Grafana Cloud stack.
- `GRAFANA_CLOUD_API_TOKEN` is an access policy token with `metrics:write`.

Create the token and copy the endpoint and instance ID from the stack's OpenTelemetry connection details. Store the values as Fly secrets:

```sh
fly secrets set \
  GRAFANA_CLOUD_OTLP_ENDPOINT='https://<stack-otlp-host>/otlp/v1/metrics' \
  GRAFANA_CLOUD_INSTANCE_ID='<otlp-instance-id>' \
  GRAFANA_CLOUD_API_TOKEN='<access-policy-token>' \
  -a test-battle
```

The exporter authenticates with HTTP Basic authentication derived from the configured instance ID and access policy token. It sends metrics every 30 seconds and flushes on graceful shutdown. The service name defaults to `arcadia-eternity-server` and can be changed with `GRAFANA_CLOUD_SERVICE_NAME`.

The exported metrics are:

| Metric                                         | Kind      | Meaning                                                           |
| ---------------------------------------------- | --------- | ----------------------------------------------------------------- |
| `arcadia_http_server_requests_total`           | Counter   | Completed HTTP requests by method, matched route, and status code |
| `arcadia_http_server_request_duration_seconds` | Histogram | HTTP request duration by method, matched route, and status code   |
| `arcadia_rooms`                                | Gauge     | Current rooms                                                     |
| `arcadia_online_players`                       | Gauge     | Current connected players                                         |
| `arcadia_active_battles`                       | Gauge     | Current active battles                                            |
| `arcadia_queued_battles`                       | Gauge     | Current queued battles                                            |
| `arcadia_process_resident_memory_bytes`        | Gauge     | Node.js resident memory                                           |
| `arcadia_process_heap_used_bytes`              | Gauge     | Node.js heap in use                                               |
| `arcadia_process_uptime_seconds`               | Gauge     | Process uptime                                                    |

Route labels use Express route patterns, so dynamic IDs and player data are not exported as metric labels. Unmatched requests share one `unmatched` route label.

Use the Grafana Cloud Prometheus data source to query the ingested metrics in Explore or a dashboard. The application sends metrics only. Fly's `/health` check remains the process health check.
