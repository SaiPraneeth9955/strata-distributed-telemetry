# Architecture trade-offs

| Choice | Why it fits Strata | Simpler option and operating cost |
| --- | --- | --- |
| Kafka | Independent groups, retention and per-key partitioning | A transactional job table has lower operational cost for a single worker |
| Redis | Fast point reads for current snapshots | Direct indexed MongoDB reads simplify failure handling at modest load |
| Neo4j | Typed exploration and shared-dependency traversal | Relational joins suit fixed one-hop relationships and eliminate a projection |
| Elasticsearch | Full-text query and filtered event exploration | MySQL full-text search keeps a one-store operational footprint |
| MongoDB | TTL and indexing for evolving telemetry payloads | Relational time series simplify joins and transactional consistency |
| Separate Python process | Isolated validation and detection runtime | A modular monolith removes a network and release boundary |
| SSE | Fits server-to-browser invalidation | WebSockets fit true bidirectional messaging and add connection-state complexity |
| Revision checks | Detect stale operator edits across requests | Holding a lock across operator interactions is impractical |
| Asynchronous processing | Intake acknowledgment is independent of downstream work | Synchronous processing simplifies caller semantics where every step is fast |

The benchmark measures the implemented pipeline. The alternative designs in this table are qualitative comparisons.
