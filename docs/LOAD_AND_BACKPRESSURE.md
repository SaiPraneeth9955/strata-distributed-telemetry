# Load and backpressure

Intake accepts at most 100 readings per request, enforces a 256 kB body limit, limits per-process in-flight publications, and rate-limits the HTTP ingress. A 429 or 503 triggers bounded client backoff in the benchmark. Retries preserve event IDs.

The Python group polls up to 64 events at a time, waits for broker acknowledgements, then commits next offsets. The business group consumes up to three partitions concurrently. It batches routine history and inbox writes while handing potential incident creators to the auditable individual transaction. Search also projects bounded chunks of 64 using the Elasticsearch Bulk API. All groups preserve their own offsets independently.

The first 10,000-reading attempt on Kafka 4.1.1 exceeded a three-minute drain deadline. Broker logs showed coordinator histogram errors followed by repeated assignment and commit timeouts. Kafka 4.1.2 contains the published fix. After the patch, the individual business write path still accumulated material processed-topic lag. The paired benchmark retains the same 10,000-reading stimulus before and after batching. [Kafka 4.1.2 release notes](https://downloads.apache.org/kafka/4.1.2/RELEASE_NOTES.html)

The 50,000-reading attempt before request retry handling hit HTTP 429. Intake rejected excess requests without requiring an unbounded API queue. The updated harness records retry responses and does not count rejected submissions as accepted.
