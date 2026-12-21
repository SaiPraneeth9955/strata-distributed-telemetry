# System design

The write pipeline uses three partitions per topic on one KRaft broker. The producer key is org/vehicle, so a vehicle follows a single partition for a fixed partition count. Source observation timestamps can arrive out of order. MongoDB and Redis compare canonical timestamps, sequence numbers, and event IDs. Consumer concurrency is three across business partitions and one worker loop for the Python raw group.

Durable business writes use an inbox transaction and optimistic incident revisions. Cache availability is optional and SQLite or in-memory substitutes are absent. The workflow delivers at least once, with idempotent receiver writes, and relies on broker retention during downstream outages. The broker is a single point of failure. Multi-broker durability, independent consumer replicas, autoscaling and sustained capacity require separate verification.

Clients can retry with their original event IDs. API batch limits, broker timeouts and bounded worker queues keep memory bounded. Backpressure evidence and methodology are in [Load and backpressure](LOAD_AND_BACKPRESSURE.md). For a smaller deployment, a modular monolith, transactional queue, and a relational time series table could cover the core operational workflow.
