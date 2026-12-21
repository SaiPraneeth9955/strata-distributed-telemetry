# Event time and workflow order

Each simulated reading supplies `observedAt`. The API adds `ingestedAt` from its process UTC clock, and the Python worker records `processedAt` from its container's UTC clock. MySQL records incident creation, outbox insertion and notification receipt with `UTC_TIMESTAMP(3)` or the equivalent UTC database defaults. These timestamps describe distinct events. Durations within one process use monotonic clocks where possible.

The earlier trace recorded a receipt at 16:54:36.217Z for an incident created at 16:54:37.494Z. Both timestamps came from MySQL, and the notification could only be requested after the source incident transaction committed. The 1.277-second inversion is therefore an invalid wall-clock duration. The original [trace](evidence/traces.json) is preserved.

The reviewed callback verifies that the receipt references a notification-bearing outbox event in the same tenant, for the same incident and channel. Replay positions a receipt at or after its recorded causal predecessor and labels a wall-clock disagreement. It retains and displays the raw receipt timestamp. The database continues to record raw receipt UTC. Workflow order no longer depends solely on wall-clock ordering.

Windows Time reported an unsynchronized local CMOS clock and a pending configured peer. The standard resync request returned access denied (0x80070005). The [clock sample](evidence/review/clock-sample.json) records the present state, which does not establish the exact cause of the historical step. Repairing host synchronization still needs administrator access. Cross-service duration calculations should be checked after synchronization.
