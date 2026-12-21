# Resource usage

The host preflight found Node 24, Docker 29.10.2, Compose 5.8.1 and Ubuntu 24.04 through WSL2. WSL reported about 7.4 GiB RAM allocated to the VM. Image downloads were staged. Kafka, Elasticsearch and Neo4j have explicit memory settings, and each service has a Compose memory limit.

An early seven-container snapshot during the coordinator failure totaled approximately 1,440 MiB of container memory. Kafka reported 432.1 MiB, MySQL 493.3 MiB, MongoDB 266.1 MiB, the API 177.4 MiB, the processor 47.43 MiB, Redis 10.68 MiB and the web server 13.32 MiB. These are local snapshots of container working sets. They exclude Docker Desktop and host processes.

With all 14 containers running, the sampled aggregate working set was 3,798.39 MiB. Elasticsearch accounted for 996.6 MiB, Neo4j for 666.2 MiB, and n8n for 280.8 MiB. See the [full profile snapshot](evidence/full-docker-stats.txt) and [container states](evidence/full-compose.txt).
