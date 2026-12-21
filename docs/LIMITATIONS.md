# Limitations

- Single Kafka broker and one supported outbox dispatcher instance. Host failure and multi-broker failover remain untested.
- The rolling detector supplements immediate rules with a bounded in-memory event-time window. It warms up after a processor restart. Evaluation remains synthetic.
- Redis uses current-reading caching. A separate summary cache and summary query optimization experiment remain open.
- Replay covers the selected vehicle, with recorded workflow and notification evidence and a bounded history window.
- The demo has no remote deployment or TLS configuration. The account console manages users and roles. Changes require an active session and are audited.
- OpenTelemetry spans cover the instrumented boundaries and use head sampling. The demo lacks a durable trace backend and n8n internal spans.
- Kafka retains seven days. Elasticsearch backfills from MongoDB and MySQL beyond this window. Telemetry beyond MongoDB's 30-day retention requires a separate archive. Projection repair adds missing records and does not prune extraneous records.
- A prior notification receipt shows a wall-clock inversion. Replay preserves raw timestamps and follows causal workflow order. The Windows host clock remains unsynchronized. [Clock review](CLOCKS.md)
- The console supports manual scenarios and a reproducible seed. Full start/pause/rate controls and a destructive reset workflow are incomplete.
