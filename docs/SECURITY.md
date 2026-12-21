# Security

The console is bound to loopback. MySQL, MongoDB, Redis, Kafka, Neo4j, Elasticsearch and n8n use the project network with no directly published ports. Project-local secrets are generated in the ignored .env file. No external destinations or real credentials are needed.

Passwords are scrypt-derived with randomized salts. Access JWTs expire after ten minutes and protected requests check the live MySQL session. Refresh tokens are hashed, delivered in HttpOnly SameSite cookies, and rotated under a row lock within an eight-hour absolute session. Logout revokes that session. Changing an account role, disabling it or resetting its password revokes all its active sessions. Live streams check the session on each update cycle. Login, refresh and batch ingestion have request rate limits. TLS termination, proxy trust, managed identities, network segmentation and secret management remain deployment work.

Object lookups, account administration, history, SSE invalidations, graph traversal and search scope by tenant. Account management guards the last active administrator and writes an audit row for each change. The upgraded session table requires a fresh sign-in on existing installations. Ingest and notification callbacks use separate local service credentials. Notification receipts must refer to a matching tenant-owned workflow event.
