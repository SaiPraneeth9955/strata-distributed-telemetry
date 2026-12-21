# API

The locally generated OpenAPI surface is at [Swagger UI](http://127.0.0.1:8080/api/docs).

| Method and route under /api | Purpose |
| --- | --- |
| POST /auth/login, /auth/refresh, /auth/logout | Access token and rotating cookie session |
| GET /auth/me, /facilities, /operators | Identity and tenant metadata |
| GET /fleet, /fleet/:vehicle, /fleet/:vehicle/history, /summary | Registry, latest reading and bounded history |
| GET /incidents, /incidents/:id, /incidents/:id/replay | Queue, evidence and read-only reconstruction |
| PATCH /incidents/:id | Compare revision then assign, acknowledge, escalate, resolve, reopen or note |
| POST /ingest/:org | Service-authenticated telemetry batch, HTTP 202 after Kafka acknowledgement |
| POST /simulation | Role-restricted single-vehicle demonstration |
| GET /events, /dependencies/:vehicle | Optional indexed search and shared dependencies |
| GET /health, /live/stream, /ready, /live | Operational probes and live invalidations |

A stale incident revision returns 409. A tenant mismatch on an incident or vehicle returns 404. Access token authentication is required for all console data. Swagger describes the route surface. Detailed response schemas are still incomplete.
