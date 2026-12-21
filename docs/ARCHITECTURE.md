# Architecture

The NestJS API validates telemetry and derives organization, facility, and zone from a registered vehicle. Kafka partitions on organization and vehicle. The Python processor normalizes readings, emits explicit rule findings, and sends invalid envelopes to a dead-letter topic. The business consumer writes MongoDB history and uses an independent MySQL transaction for durable incident effects.

The browser uses REST for snapshots and receives tenant-scoped SSE invalidations. MySQL-backed sessions enforce account revocation for REST and live updates. A periodic heartbeat sweep stores the latest signal and transitions independently of requests. Python rolling warnings use a bounded event-time baseline alongside the existing immediate rules. Replay reads persisted evidence and uses the outbox relationship to order notification receipts when wall clocks disagree.

Search and automation use independent Kafka consumer groups. The graph service reconciles Neo4j from MySQL on an interval and supports an explicit rebuild. Elasticsearch can be restored from retained MongoDB readings and MySQL outbox rows. Optional OpenTelemetry spans carry W3C context from intake through Kafka and Python to persistence, publications and notification delivery. Enable export with `STRATA_OTLP_TRACES_ENDPOINT=http://traces:4318/v1/traces` when launching the full profile. The configured sample rate defaults to 2%.

```mermaid
sequenceDiagram
  participant S as Simulator
  participant A as NestJS API
  participant K as Kafka
  participant P as Python processor
  participant M as MongoDB
  participant D as MySQL
  S->>A: POST registered vehicle batch
  A->>K: Publish raw board readings
  K-->>A: Broker acknowledgement
  A-->>S: HTTP 202
  K->>P: Raw event
  P->>K: Processed event, then raw offset commit
  K->>A: Processed event
  A->>M: Insert history by event ID
  A->>D: Transaction: inbox, incident, audit, outbox
  A->>K: Commit processed offset
```
