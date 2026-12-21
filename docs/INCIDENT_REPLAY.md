# Incident replay

The browser calls a read-only incident replay endpoint protected by the same tenant lookup as incident detail. MongoDB provides recorded samples starting 15 minutes before the source event. The endpoint carries forward lifecycle and delivered notification rows from MySQL, plus the source event's actual observation, ingestion and processing timestamps.

The workspace advances through recorded timestamps. It synchronizes chart position, sensor values and map or 3D location. Operators can scrub, select evidence, pause, restart, and change playback speed. Playback speed changes the interval between recorded frames. Reading a replay triggers no notifications or workflow mutations.

Once the post-incident window closes and the incident record and telemetry are unchanged, replay is repeatable. A still-open window can acquire new readings. Later lifecycle actions expand the evidence window. Retention expiry and the 2,000-sample response limit can reduce historical detail.
