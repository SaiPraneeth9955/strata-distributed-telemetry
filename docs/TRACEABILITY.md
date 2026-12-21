# Evidence index

- [Release review and repeat verification](REVIEW.md)
- [Current desktop and mobile screenshots](../artifacts/review/)
- [Current 51-second walkthrough](../artifacts/review/strata-walkthrough.webm)
- [Production and browser verification](VERIFICATION.md)
- [Benchmark JSON and methodology](BENCHMARK_RESULTS.md)
- [Failure recovery results](FAILURE_RECOVERY.md)
- [Resource use snapshots](RESOURCE_USAGE.md)
- [Acceptance coverage and remaining work](FINAL_ENGINEERING_AUDIT.md)
- [Workspace screenshot](../artifacts/demo/overview-1440.png)
- [Mobile screenshot](../artifacts/demo/overview-390.png)
- [Incident replay](../artifacts/demo/incident-replay.png)
- [Three-dimensional facility](../artifacts/demo/facility-3d.png)
- [Neo4j dependency comparison](../artifacts/demo/dependency-explorer.png)
- [Elasticsearch event search](../artifacts/demo/event-search.png)
- [Local n8n notification receipt](../artifacts/demo/notification-receipt.png)
- [51-second recorded walkthrough](../artifacts/demo/strata-walkthrough.webm)
- [Recorded event and incident traces](evidence/traces.json)

## Technology verification

| Role requirement | Source and responsibility | Executed evidence | Status and gap |
| --- | --- | --- | --- |
| Node.js, NestJS, TypeScript and REST | apps/api/src/main.ts and operations.ts implement intake, fleet and service diagnostics | API integration, production build, Swagger | Implemented and verified. Detailed OpenAPI DTO coverage remains incomplete. |
| Microservices and Python REST | apps/telemetry-processor/main.py and detector.py consume Kafka and expose processor health | Python rule fixtures and live core integration | Implemented and verified. Deployment uses one processor instance. |
| Event-driven Apache Kafka | apps/api/src/pipeline.ts and packages/contracts/topics.json own topics, offsets and retry semantics | Broker recovery, DLQ and load evidence | Implemented and verified within one local KRaft broker. |
| Docker and Linux | compose.yaml, compose.profiles.yaml and app Dockerfiles | WSL2, full-profile Compose, and [hosted CI](https://github.com/SaiPraneeth9955/strata-distributed-telemetry/actions) | The Compose deployment is verified locally. Production deployment remains open. |
| MySQL | infrastructure/mysql/001_initial.sql, apps/api/src/schema.ts and apps/api/src/incidents.ts | Concurrent resolution, durable audit, and additive upgrade on the existing volume | Implemented and verified. A standalone migration rollout system remains open. |
| MongoDB | apps/api/src/db.ts and pipeline.ts implement retention and history | Duplicate and out-of-order tests, saved query plan | Implemented and verified. |
| Redis | apps/api/src/db.ts and reconcile.ts implement latest-state reads and repair | Redis outage and reconstruction, cached read comparison | Implemented and verified for latest readings. Separate summary caching remains open. |
| Neo4j | apps/projection-worker/worker.cjs creates and queries the dependency projection | Full-profile evidence and restoration of a missing dependency from MySQL | Implemented and verified for shared assets. Independent root-cause confirmation remains outside scope. |
| Elasticsearch | The projection worker and API implement indexed event search and source-backed backfill | Live filtered search, tenant isolation, and a repeatable ten-day-old backfill | Backfill reaches beyond Kafka retention and is bounded by surviving source records. |
| React and Three.js | apps/web/src/fleet.tsx, facility.tsx, scene.tsx and incidents.tsx | Chromium, axe on ten views, and desktop, mobile, 3D and replay screenshots | Automated checks passed. Screen-reader validation remains open. |
| Authentication, JWT and RBAC | apps/api/src/auth.ts and protected operation controllers | Refresh rotation, revocation, role and tenant checks, protected live streams, and account management | Verified for local roles, including account lifecycle and last-administrator protection. |
| n8n | infrastructure/n8n/incident-notification.json and notification projection | Delivery receipt and retry evidence | Implemented and verified for local delivery. |
| OpenTelemetry | API, processor and workflow instrumentation with W3C propagation | One collected trace covering six stages through notification receipt | Verified for the instrumented boundaries. Durable trace storage remains open. |
| Git and engineering quality | Local commits, .github/workflows/verify.yaml, scripts and audits | Build, lint, automated tests and advisory scans | Local results are recorded in the [release review](REVIEW.md). |

## Incident lifecycle

```mermaid
stateDiagram-v2
  [*] --> OPEN
  OPEN --> ACKNOWLEDGED
  OPEN --> IN_PROGRESS: escalate
  ACKNOWLEDGED --> IN_PROGRESS
  OPEN --> RESOLVED
  ACKNOWLEDGED --> RESOLVED
  IN_PROGRESS --> RESOLVED
  RESOLVED --> REOPENED: administrator
  REOPENED --> ACKNOWLEDGED
  REOPENED --> IN_PROGRESS
  REOPENED --> RESOLVED
```
