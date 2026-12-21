# Engineering review

Strata continues the previously verified fleet and incident workflow. The review adds tenant-scoped account management, session and live-stream revocation, a periodic heartbeat projection, sustained rolling motor warnings, distributed traces, and source-backed projection restoration. The prior [acceptance audit](FINAL_ENGINEERING_AUDIT.md) and [benchmark results](BENCHMARK_RESULTS.md) provide the baseline.

## Verification

| Capability | Observed |
| --- | --- |
| NestJS and MySQL | Account creation, last-administrator protection, cross-tenant denial, role changes, password reset, session revocation, and concurrent incident resolution |
| Kafka and FastAPI | Kafka interruption and resume, batched durable writes, duplicate and out-of-order handling, and 17 Python rule and schema cases |
| MongoDB and Redis | Historical reads, unchanged replay evidence, current-reading projection, and periodically refreshed tenant heartbeat snapshots |
| Elasticsearch | A ten-day-old durable fixture was indexed in an isolated review index and produced zero new documents on a second pass |
| Neo4j | A missing synthetic charging-bus relationship was restored from the MySQL registry |
| n8n | A committed escalation survived broker interruption and a repeated outbox dispatch retained one delivery receipt |
| OpenTelemetry | One collected trace contained publish, Python normalization, incident persistence, outbox, workflow request and receipt spans |
| Browser | Reviewed the overview, fleet, incident queue and detail, replay, dependencies, search, system health, simulation and account screens |

The production build and lint passed. The executed suites reported two simulator unit tests, 17 Python tests, seven focused Node live tests, 13 core integration checks, four Redis and processor recovery checks, the audit rollback probe, and 15 Chromium tests. The expanded axe checks reported zero violations on ten audited views. npm audit and pip-audit reported zero known vulnerabilities in the inspected dependency environments.

[Live security results](evidence/review/security.txt) · [API integration](evidence/review/api-integration.json) · [Projection tests](evidence/review/projections.txt) · [Kafka and traced workflow](evidence/review/outbox-traces.txt) · [Duplicate receipts](evidence/review/notification-dedup.txt) · [Browser review](evidence/review/browser.txt) · [Updated walkthrough](../artifacts/review/strata-walkthrough.webm)

## Repeat benchmarks

| Readings | Offered/s | Durably processed | Drained in | p95 request | Peak sampled business lag |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10,000 | 600 | 10,000 | 22.229 s | 23.3 ms | 0 |
| 100,000 | 1,500 | 100,000 | 71.276 s | 26.5 ms | 21,316 |

The prior batched runs finished in 22.168 seconds and 71.246 seconds. The pre-batching 10,000-reading baseline was 124.853 seconds. This review reproduced both durable counts and total drain times. The 100,000-reading peak sampled business lag increased from 1,300 to 21,316. That regression is visible despite similar total drain time. There were 22 HTTP throttle responses and zero duplicate deliveries counted in the review's 100,000-reading run. Search was paused during both timed runs. The full, idle stack sampled at 3,870 MiB across 15 containers before the runs.

[10,000 raw samples](../benchmarks/results/benchmark-10000-600-review.json) · [100,000 raw samples](../benchmarks/results/benchmark-100000-1500-review.json) · [Container sample](evidence/review/full-docker-stats.txt)

## Remaining limits

The Windows host reports an unsynchronized clock. A standard resync request returned access denied. Receipt timestamps remain intact, and the replay uses causal ordering when wall time reverses. The rolling detector's bounded windows warm up again after a processor restart. Trace collection uses local sampled spans without a persistent trace store. Search backfill covers surviving source records, with a 30-day MongoDB TTL. Production-scale, multi-broker and screen-reader validation remain open. [Clock investigation](CLOCKS.md) · [Operational limits](LIMITATIONS.md)
