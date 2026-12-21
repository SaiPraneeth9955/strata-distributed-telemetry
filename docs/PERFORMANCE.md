# Performance

Measure the policy boundary and downstream completion separately. The load harness sends bounded batches with configurable offered rate and concurrency. It captures request percentiles, accepted count, durably processed count, sampled Kafka lag and drain time. Stop other producers during the run so process-local counter differences are attributable to the benchmark tenant. Snapshot Docker statistics independently because memory and CPU sampling have different scopes.

Run `node benchmarks/ingestion.mjs` for 10,000 readings at 600 offered events/s. Set STRATA_BENCH_COUNT and STRATA_BENCH_RATE to reproduce larger stages. Use `docker compose exec -T api node dist/apps/api/src/storage-evidence.js` for the executable query and latest-reading comparison.

The frontend loads the Three.js scene only when 3D mode is selected. The previous initial JavaScript output was 1,293.53 kB before compression. The subsequent build split it into an 808.01 kB initial chunk and a 497.79 kB lazy scene. This is a build-output comparison. Browser transfer and render performance were outside that measurement.

See [benchmark results](BENCHMARK_RESULTS.md) for observed latencies and [load and backpressure](LOAD_AND_BACKPRESSURE.md) for the overload findings.
