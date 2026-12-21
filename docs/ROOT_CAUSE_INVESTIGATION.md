# Root cause investigation

```mermaid
graph LR
  A[AMR-002] -->|Uses| C[Bulk Storage charging bus]
  B[AMR-007] -->|Uses| C
  D[AMR-012] -->|Uses| C
  C -->|Installed in| Z[Bulk Storage]
```

The graph worker derives facility, zone, charging bus, drive motor and thermal sensor relationships from the registry. The API traverses the selected vehicle's upstream dependencies and downstream affected vehicles. An explicit incident link anchors the query to that historical event; otherwise the selected vehicle's latest incident anchors it. Shared zone, correlation ID, incident kind and a two-minute co-occurrence window are used to show matching evidence. Incident observations with different correlation IDs are listed separately when they occur in the same time window.

The generator labels a shared synthetic signal across AMR-002, AMR-007 and AMR-012. A shared dependency is a candidate explanation. Root-cause ground truth would require independent instrumentation on facility equipment. The graph does not infer causation or simulate actual infrastructure control.

The executed comparison found AMR-007 and AMR-012 alongside AMR-002 and kept the simultaneously injected AMR-017 battery warning separate. [Labeled comparison result](evidence/root-cause.json).
