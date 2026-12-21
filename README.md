# Strata

Strata is a distributed fleet operations console for a fictional industrial facility. It ingests synthetic vehicle telemetry, detects explainable anomalies in a separate processor, and produces an auditable incident queue. Operators monitor heartbeat status and reconstruct incidents from persisted telemetry, lifecycle changes, and local notification deliveries. Administrators manage users and roles within one tenant.

![Operations overview](artifacts/review/overview.png)

[51-second walkthrough](artifacts/review/strata-walkthrough.webm) · [Incident replay](artifacts/review/replay.png) · [Administration](artifacts/review/accounts.png) · [Engineering review](docs/REVIEW.md)

## Start the console

Requires Node.js 24 and Docker Compose. The Windows commands use Ubuntu-24.04 through WSL2. On Linux, omit the `wsl -d Ubuntu-24.04 --` prefix.

```powershell
node scripts/setup.mjs
wsl -d Ubuntu-24.04 -- docker compose up -d --build --wait
node scripts/seed.mjs
```

Open [Strata](http://127.0.0.1:8080). Use `engineer@atlas.test` and `StrataDemo!2026`. Local administrator and read-only accounts use `admin@atlas.test` and `viewer@atlas.test`. The Boreal organization has the same role aliases at `@boreal.test`. The initial password comes from the generated `.env` when the database is first seeded.

Open the incident queue, select a drive motor incident and open replay. Scrub to an abnormal reading and compare the observation, ingestion and processing timestamps. Return to the incident to assign it and record its resolution. With the optional graph profile enabled, inspect the shared Bulk Storage charging bus.

```powershell
wsl -d Ubuntu-24.04 -- docker compose -f compose.yaml -f compose.profiles.yaml --profile graph up -d --build
wsl -d Ubuntu-24.04 -- docker compose -f compose.yaml -f compose.profiles.yaml --profile full down
```

Use the same two Compose files with `--profile search`, `--profile automation`, `--profile observability`, or `--profile full`. The shutdown command preserves named volumes. See the [demo guide](docs/DEMO_GUIDE.md) for the staged workflow.

## Architecture

```mermaid
flowchart LR
  Sim[Synthetic simulator] --> API[NestJS API]
  Web[React console] <-->|REST and SSE| API
  API --> Raw[Kafka raw telemetry]
  Raw --> Py[FastAPI processor]
  Py --> Processed[Kafka processed telemetry]
  Py --> DLQ[Kafka dead letters]
  Processed --> API
  API --> SQL[(MySQL incidents and outbox)]
  API --> Mongo[(MongoDB telemetry history)]
  API --> Cache[(Redis latest reading)]
  SQL -->|Outbox dispatcher| Bus[Kafka incident events]
  Bus --> Index[(Elasticsearch projection)]
  Processed --> Index
  SQL --> Graph[(Neo4j registry projection)]
  Bus --> N8N[n8n local workflow]
  N8N -->|Authenticated callback| API
  Mongo -->|Historical backfill| Index
  SQL -->|Outbox backfill| Index
  API -->|OTLP| Collector[Optional trace collector]
  Py -->|OTLP| Collector
```

MySQL owns accounts, sessions, assignments, revisions, and audit history. MongoDB retains time-ordered telemetry and the heartbeat projection. Kafka consumers acknowledge after downstream work, and durable IDs protect business effects when delivery repeats. Redis serves refreshable latest-reading state. Elasticsearch and Neo4j are rebuildable projections.

## Verification

```powershell
npm ci
npx playwright install chromium
wsl -d Ubuntu-24.04 -- docker compose -f compose.yaml -f compose.profiles.yaml --profile graph --profile search up -d --wait
./scripts/verify.ps1
node tests/failure.mjs
node benchmarks/ingestion.mjs
```

Use [live API documentation](http://127.0.0.1:8080/api/docs), [verification evidence](docs/VERIFICATION.md), [benchmark results](docs/BENCHMARK_RESULTS.md), [failure and recovery evidence](docs/FAILURE_RECOVERY.md), and the [final engineering audit](docs/FINAL_ENGINEERING_AUDIT.md). The [limitations](docs/LIMITATIONS.md) explain the current scope and remaining acceptance gaps.

The reviewed local run durably processed all 100,000 synthetic readings in 71.276 seconds. The original and repeat trials, including the higher peak consumer lag observed in the review, are in the [engineering review](docs/REVIEW.md). Recovery checks verified Redis reconstruction, audit rollback, Kafka and outbox restart recovery, Neo4j restoration, Elasticsearch backfill, and repeated n8n deliveries.
