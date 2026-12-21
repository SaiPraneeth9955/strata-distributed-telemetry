# Schema evolution

Telemetry v1 and v2 share one topic and required field set. V2 can carry the optional firmware field; missing firmware is accepted. Consumers accept previously recorded v1 after deploying v2. Unsupported versions, out-of-range fields and timezone-free Python timestamps are rejected. Direct broker input that fails Python validation is sent to the DLQ before the original offset commits.

Test matrix: supported v1, supported v2 with and without firmware, unsupported v3, invalid numeric range, invalid coordinates, and timezone absence. Future incompatible versions need a fresh contract and staged consumer-first migration. Replay can retain older contracts as long as normalization remains backward compatible.
