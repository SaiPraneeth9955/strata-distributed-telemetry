# Final engineering audit

For the subsequent release review and repeat measurements, see [Engineering review](REVIEW.md). This page records the earlier acceptance baseline.

**Scope.** The original acceptance gates and the enhancement directive cover a local distributed system with production-style behavior, visual evidence and reproducibility. Evidence is tied to synthetic data and this workstation.

| Severity | Finding | Correction and observed retest |
| --- | --- | --- |
| High | Kafka 4.1.1 group coordinator timed out after a negative histogram error under load | Pinned 4.1.2, restarted only the project broker with its volume intact, and verified resumed group processing |
| High | Initial npm audit flagged the MongoDB driver | Updated the driver to 7.10.1 or later within major version 7 and rebuilt the API |
| High | Python audit flagged Starlette, pytest, and the base image's pip | Upgraded FastAPI, pytest, and pip and locked the resolved processor dependencies |
| Major | Per-message business storage writes accumulated a backlog after Python drained | Introduced bounded MongoDB and MySQL batches for routine readings while retaining the transactional anomaly path |
| Major | Long generated workloads exhausted the linear battery model | Repeated a bounded discharge cycle while retaining deterministic inputs and boundary validation |
| Medium | A desktop brand link and then the workspace search control had visible-label mismatches | Matched accessible names to rendered text, preserved the mobile label for assistive technology, and reran Chromium and axe |
| Medium | The first 50,000-reading run encountered HTTP 429 | Kept request limits and added bounded benchmark retries keyed by original event IDs |
| Medium | Browser initial JavaScript included the entire Three.js scene | Deferred the scene until the operator selects 3D, reducing the measured initial bundle |
| Medium | The walkthrough receipt timestamp preceded incident creation by about 1.3 seconds | Kept recorded timestamps and added a chronology warning to the trace evidence. Stage delays crossing this edge are excluded. |

## Remaining scope

- Production deployment, full distributed tracing, multi-broker resilience, permanent audit-retention policy, full admin management, and exhaustive load and failure coverage remain outside the verified scope.
- Reconciliation provides a bounded comparison and Redis repair. Long-horizon search backfill and coordinated repair across all stores are incomplete.
- Root-cause evidence combines temporal co-occurrence and topology. Independent infrastructure sensor ground truth is missing.
- The console implements targeted demo injection and a configurable simulator CLI. Continuous simulation controls, saved preferences, and a completely automated demo reset are incomplete.
- The project uses persisted data for all operational counts and replay. Remaining analytical extensions include rolling anomaly baselines, dedicated health trends, and summaries cached separately from current readings.

See [verification](VERIFICATION.md) and [traceability](TRACEABILITY.md) for observed outcomes by capability.

## Acceptance gates

| Gate | Status | Direct evidence |
| --- | --- | --- |
| A and W — documented and isolated startup | Passed | [Fresh install](evidence/fresh-install.txt) and [volume restart](evidence/fresh-volume-restart.json) |
| B and C — sign-in, server roles and tenant isolation | Passed | [API integration](evidence/api-integration.json) |
| D through H — Kafka, Python, history, cache and durable incident | Passed | [API integration](evidence/api-integration.json) and [core recovery](evidence/core-recovery.json) |
| I, J and P — idempotency, conflict handling and durable audit | Passed | [API integration](evidence/api-integration.json) and [atomicity check](evidence/audit-atomicity.json) |
| K, L and M — Neo4j, Elasticsearch and n8n | Passed | [Integrated optional profiles](evidence/full-profiles.json), [root-cause fixture](evidence/root-cause.json) and [automation retry](evidence/automation-retry.json) |
| N, O and S — live UI, Three.js and browser controls | Passed | [Chromium results](evidence/browser-results.txt) and [3D screenshot](../artifacts/demo/facility-3d.png) |
| Q — interruption and recovery | Passed for exercised scenarios | [Failure evidence](FAILURE_RECOVERY.md) |
| R — benchmarks and raw results | Passed | [10,000, 50,000 and 100,000-reading results](BENCHMARK_RESULTS.md) |
| T — implementation-aligned documentation | Verified with stated gaps | [Traceability](TRACEABILITY.md) and [limitations](LIMITATIONS.md) |
| U — screenshots and operator walkthrough | Passed | [Browser evidence](TRACEABILITY.md) and [51-second recording](../artifacts/demo/strata-walkthrough.webm) |
| V — clean production build | Passed | [Fresh install build output](evidence/fresh-install.txt) |

The whole directive is partially complete. The implemented application and optional profiles are operational, and the remaining gaps are documented above.
