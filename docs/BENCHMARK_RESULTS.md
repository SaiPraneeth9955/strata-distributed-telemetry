# Local synthetic benchmark results

The [engineering review](REVIEW.md#repeat-benchmarks) contains the later runs. The measurements below document the original baseline and batching experiment.

All values below come from the running Strata stack on the 16 GB Windows laptop through Docker Desktop and WSL2. The generator supplies normal historical Boreal readings so routine storage is measured without incident churn. Every stage waits for the durable business count to equal intake and for the raw and processed groups to drain. The Search profile was stopped during the optimized measurement.

| Stage | Accepted and durably processed | Offered events/s | End-to-end drained events/s | Request p50 / p95 / p99 | Peak sampled business lag |
| --- | ---: | ---: | ---: | --- | ---: |
| Before business batching | 10,000 | 600 | 80.1 | 22.6 / 28.3 / 45.3 ms | 8,960 |
| After business batching | 10,000 | 600 | 451.1 | 15.1 / 23.5 / 26.0 ms | 60 |
| Higher-rate optimized run | 50,000 | 1,800 | 1,255.1 | 15.1 / 609.0 / 1,252.4 ms | 3,943 |
| Largest optimized run | 100,000 | 1,500 | 1,403.6 | 16.3 / 26.0 / 1,161.4 ms | 1,300 |

The 10,000-event baseline drained 108.3 seconds after the last intake acknowledgement. The batched run drained 5.6 seconds after the final acknowledgement. These are single local trials under the same offered workload. Run order and background activity varied.

The 50,000-reading burst incurred 28 throttle responses, completed intake in 28.2 seconds, and drained 11.7 seconds after the final acknowledgement. Request percentiles include client retry delays. The increase in p95 and p99 marks the cost of overload handling. Observed throughput covers this local synthetic configuration.

The 100,000-reading trial incurred 30 throttle responses and completed in 71.2 seconds, including 4.6 seconds of drain after the last acknowledgement. The 1,500 events/s offered rate was sustained through intake for about 67 seconds. This measures a finite run on one laptop.

- [10,000 baseline raw results](../benchmarks/results/benchmark-baseline-10000-600.json)
- [10,000 optimized raw results](../benchmarks/results/benchmark-10000-600.json)
- [50,000 optimized raw results](../benchmarks/results/benchmark-50000-1800.json)
- [100,000 optimized raw results](../benchmarks/results/benchmark-100000-1500.json)

## Query latency

Across 40 measured HTTP samples per route, search p50/p95/p99 was 22.4/29.4/32.0 ms and fleet list p50/p95/p99 was 18.2/29.9/31.9 ms. The [query sample file](../benchmarks/results/query-latency.json) includes all four routes and raw timings.

For the same latest-reading record, 150 Redis and 150 MongoDB point reads gave p50 values of 0.170 ms and 0.517 ms respectively. MySQL used a backward index scan for the tenant-scoped open-incident query. MongoDB used the compound vehicle/time/sequence index for historical results. The [query plans and read timings](evidence/storage-query-plans.json) include the executed statements and inspection output.
