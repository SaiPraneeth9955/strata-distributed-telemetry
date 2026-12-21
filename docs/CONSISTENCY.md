# Consistency

An incident transition locks one incident, verifies its revision, and writes its workflow state, audit entry, and outbox event in the same MySQL transaction. The dispatcher publishes and then marks completion. A crash between these steps can repeat the stable outbox ID. Elasticsearch documents and notification deliveries use that ID for duplicate suppression.

```mermaid
sequenceDiagram
  participant A as NestJS
  participant D as MySQL
  participant K as Kafka
  A->>D: Begin, compare version, update incident
  A->>D: Write audit and outbox, commit
  A->>K: Dispatch stable outbox ID
  K-->>A: Acknowledgement
  A->>D: Mark outbox sent
```

MongoDB history and MySQL business effects use separate commits. A crash after MongoDB insertion can leave history temporarily ahead. Retrying uses the same document and can finish the business transaction. Consumer offset commits happen after the relevant downstream work. These are at-least-once delivery semantics with idempotent writes within the documented retention and correlation rules.
