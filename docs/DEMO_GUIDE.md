# Three-minute demo

1. Sign in as engineer@atlas.test and inspect the facility. Select a vehicle marker to see its telemetry.
2. Open the incident queue. Select a Bulk Storage drive motor incident and open its replay. Scrub from healthy readings to the anomaly. Compare observed and processed timestamps.
3. Use the dependency explorer to select the Bulk Storage charging bus. Notice the three same-correlation anomalies and the other linked vehicles.
4. Return to the incident, assign it to an operator, acknowledge it, then resolve it with a reason. Review the audit and local delivery timeline.
5. Open Simulation and inject a duplicate or low-battery scenario for a separate vehicle. Consult System health for the business counter and Kafka lag.

Enable graph and automation for steps 3 and 4. Use the core profile to demonstrate the rest. A new project name and loopback port create independent demo volumes without affecting existing data. The initial seed uses stable event IDs. Set DEMO_RUN to a fresh label for new readings and a new correlated scenario.
