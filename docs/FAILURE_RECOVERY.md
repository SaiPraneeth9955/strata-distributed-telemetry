# Failure recovery

```mermaid
flowchart LR
  Failure[Downstream failure] --> Retry[Bounded retry without advancing offset]
  Retry --> Restore[Dependency recovers]
  Restore --> Reprocess[Process original event ID]
  Reprocess --> Commit[Commit only after durable effects]
```

| Scenario | Expected behavior | Evidence |
| --- | --- | --- |
| Duplicate and out-of-order readings | One history record per ID, latest state remains the newest evidence | [Core integration](evidence/api-integration.json) |
| Concurrent incident resolution | HTTP 200 and 409, one resolution audit entry | [Core integration](evidence/api-integration.json) |
| Replay | Identical inputs produce identical reconstruction without mutations | [Core integration](evidence/api-integration.json) |
| n8n stopped during escalation | Worker retries and delivery resumes once | [Automation retry](evidence/automation-retry.json) |
| Redis stopped and restarted | MongoDB serves the same reading and Redis reconstructs the key | [Core recovery](evidence/core-recovery.json) |
| Malformed Kafka envelope and processor restart | DLQ offset span increases by one and readable history survives restart | [Core recovery](evidence/core-recovery.json) |
| MySQL audit insertion deliberately fails | Request returns 500 and the incident revision, audit count and outbox probe stay unchanged | [Atomicity test](evidence/audit-atomicity.json) |
| Elasticsearch unavailable | Search returns 503, core history continues, indexer retries and one document appears after restart | [Search recovery](evidence/search-recovery.json) |
| Broker coordinator outage during load | Groups resume after restarting on the patched broker image | [Benchmark and backpressure](LOAD_AND_BACKPRESSURE.md) |

The Kafka coordinator failure was an observed runtime failure rather than a controlled isolation test. The evidence confirms the patched run recovered and drained. A failover-capable broker cluster, host shutdown and exhaustion of retention were outside the exercised envelope.
