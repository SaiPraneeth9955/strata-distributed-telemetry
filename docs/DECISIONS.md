# Engineering decisions

1. Choose Kafka for durable replay and several independent consumers. Use a single broker and explicit at-least-once semantics for this laptop.
2. Keep incident state and audit history transactional in MySQL. Carry a revision with every mutating request.
3. Store timestamped telemetry independently in MongoDB. Cache only derived current state in Redis.
4. Keep search, graph, automation and monitoring optional. Status probes distinguish unavailable integrations from usable ones.
5. Route live invalidations via SSE. The browser uses REST for all mutations and authoritative refetches.
6. Use deterministic anomaly rules and documented source timestamps. Replay consumes already-recorded evidence.
