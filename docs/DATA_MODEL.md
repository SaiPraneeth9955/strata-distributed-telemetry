# Data model

| Owner | Records | Identity and lookup |
| --- | --- | --- |
| MySQL | Organizations, facilities, users, vehicles and sessions | Tenant-composite registry keys and globally unique demo email addresses |
| MySQL | Incidents, audit entries, inbox, outbox and notifications | Tenant-scoped incident IDs, unique source plus anomaly kind, outbox pending index, delivery IDs |
| MongoDB | Normalized readings with original identifiers and anomalies | Unique event ID, org/vehicle/timestamp/sequence ordering, org/ingestion index, 30-day TTL |
| Redis | Latest readings and ordering markers | Tenant plus vehicle key, 120-second TTL |
| Neo4j | Registry and dependency projection | Unique Vehicle and Asset identity by org and ID |
| Elasticsearch | Indexed workflow and processed telemetry events | Stable tenant-scoped event IDs, explicit property mappings |

```mermaid
flowchart LR
  SQL[MySQL registry] --> G[Neo4j shared assets]
  SQL[MySQL incidents and outbox] --> E[Elasticsearch event index]
  M[MongoDB history] --> R[Redis current reading]
  M --> Replay[Read-only replay]
  SQL --> Replay
```
