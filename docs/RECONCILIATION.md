# Reconciliation

Run `docker compose exec -T api node dist/apps/api/src/reconcile.js boreal` to compare registered vehicles with the cache's current reading and derived graph relationships. The check also compares the latest 100 sent outbox records older than ten seconds with search results. It reports unavailable optional profiles. The probe checks version and presence within its bounded window.

Add `--repair-cache` to restore selected Redis keys from MongoDB. Add `--demonstrate-cache-miss` with this repair flag to remove the derived latest-reading key for the dedicated Boreal demo asset BLR-001 and show before-and-after evidence. The repair compares the cache value and order marker before removal, then uses the standard stale-write guard. Authority records remain intact.

Neo4j merges the registry every 30 seconds. Run an explicit restore with `docker compose -f compose.yaml -f compose.profiles.yaml exec -T graph node worker.cjs rebuild-graph`. It repopulates missing projection records and relationships from MySQL without deleting graph data.

Use the search worker for a bounded, tenant-specific rebuild. The range is inclusive at the start and exclusive at the end. It selects telemetry by ingestion time and outbox records by creation time. Use a `strata-events-review-*` index to test recovery away from the live index.

```sh
docker compose -f compose.yaml -f compose.profiles.yaml exec -T indexer \
  node worker.cjs backfill boreal 2026-12-01T00:00:00Z 2026-12-21T00:00:00Z
```

The command creates missing documents with stable IDs and reports scanned and created counts. Repeating it does not duplicate documents. The recovery horizon is bounded by available MongoDB and MySQL source data. The CLI preserves existing index documents and repairs missing records. The [restoration tests](evidence/review/projections.txt) include a ten-day-old MongoDB fixture recovered to an isolated index without Kafka and a missing Neo4j relationship restored from SQL.

The Boreal demonstration restored all eight missing latest-reading entries and confirmed the original BLR-001 event ID. The separate Atlas pass checked 18 indexed outbox events and 32 Neo4j registry relationships with zero differences. The cache entries reported in that comparison had expired under the normal TTL. [Boreal repair evidence](evidence/reconciliation.json) and [Atlas projection evidence](evidence/reconciliation-atlas.json).
