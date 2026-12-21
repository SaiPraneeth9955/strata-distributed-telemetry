# Event contracts

The central topic manifest lives at `packages/contracts/topics.json`. The NestJS ingestion route validates batches and adds registered tenant metadata and ingestion time. The Python boundary validates the complete envelope independently. Readings include event ID, correlation ID, observed and ingested times, sequence, sensor ID, model measurements, component state, and floor position. Processing adds normalized timestamps, anomalies and processing time.

Kafka topics carry raw telemetry, processed telemetry, dead letters, incident creation and incident updates. The DLQ stores source topic, partition, offset and validation issue paths/types. It omits the raw rejected value. Incident events carry the source correlation ID and an outbox event ID. Payload schema versions are independent of topic versions. See [Schema evolution](SCHEMA_EVOLUTION.md).
