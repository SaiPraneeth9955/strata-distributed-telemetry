"""Deterministic synthetic rule evaluation, with labels declared before detection."""
import json
from datetime import datetime, timedelta, timezone
from statistics import mean
from uuid import UUID

from detector import Reading, detect


# Each series gives a category, observed values, and independently specified fault frames.
SCENARIOS = [
    ("nominal motor", "thermal", [47, 50, 52, 52, 51], set()),
    ("sustained thermal fault", "thermal", [55, 78, 87, 94, 95], {1, 2, 3, 4}),
    ("brief motor spike", "thermal", [51, 85, 50, 49, 52], set()),
    ("reserve degradation", "battery", [48, 29, 22, 16, 9], {2, 3, 4}),
    ("healthy battery", "battery", [80, 79, 74, 73, 71], set()),
    ("controller link loss", "link", ["nominal", "nominal", "disconnected", "disconnected", "nominal"], {2, 3}),
    ("controller deterioration", "component", ["nominal", "degraded", "degraded", "nominal", "nominal"], {1, 2}),
    ("below thermal threshold", "thermal", [50, 72, 76, 79, 79], {2, 3, 4}),
]


def evaluate() -> dict:
    base = datetime(2026, 1, 1, tzinfo=timezone.utc)
    step = timedelta(seconds=2)
    cases = []
    for scenario, (name, kind, samples, expected) in enumerate(SCENARIOS):
        predicted = set()
        for offset, sample in enumerate(samples):
            observed = base + step * offset
            field = {"thermal": "temperature", "battery": "battery",
                     "link": "componentState", "component": "componentState"}[kind]
            payload = {"eventId": UUID(int=scenario * 100 + offset), "schemaVersion": 1, "org": "atlas",
                       "vehicle": "AMR-001", "facility": "atlas-01", "zone": "Bulk Storage", "sensor": "powertrain",
                       "sequence": offset, "observedAt": observed, "ingestedAt": observed, "correlationId": "eval",
                       "battery": 75, "temperature": 48, "speed": 2, "load": 55, "position": {"x": 40, "z": 40},
                       "componentState": "nominal", field: sample}
            predictions = detect(Reading.model_validate(payload))
            if any(anomaly["kind"] == kind for anomaly in predictions):
                predicted.add(offset)
        matches = expected & predicted
        delay = ((min(matches) - min(expected)) * step).total_seconds() if matches else None
        cases.append({"scenario": name, "kind": kind, "truePositive": len(matches),
                      "falsePositive": len(predicted - expected), "falseNegative": len(expected - predicted),
                      "delaySeconds": delay, "frames": len(samples)})
    tp, fp, fn = (sum(case[key] for case in cases) for key in ("truePositive", "falsePositive", "falseNegative"))
    delays = [case["delaySeconds"] for case in cases if case["delaySeconds"] is not None]
    return {"workload": "labeled synthetic threshold evaluation", "truePositive": tp, "falsePositive": fp,
            "falseNegative": fn, "precision": tp / (tp + fp), "recall": tp / (tp + fn),
            "meanDetectedDelaySeconds": mean(delays), "cases": cases}


if __name__ == "__main__":
    print(json.dumps(evaluate(), indent=2))
