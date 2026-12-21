from datetime import datetime, timezone
from uuid import UUID

import pytest
from pydantic import ValidationError

from detector import Reading, detect, normalize


BASE = {
    "eventId": UUID(int=19), "schemaVersion": 1, "org": "atlas", "vehicle": "AMR-001",
    "facility": "atlas-01", "zone": "North Receiving", "sensor": "powertrain", "sequence": 2,
    "observedAt": datetime(2026, 1, 1, tzinfo=timezone.utc),
    "ingestedAt": datetime(2026, 1, 1, tzinfo=timezone.utc), "correlationId": "evaluation",
    "battery": 61, "temperature": 51, "speed": 2, "load": 32,
    "position": {"x": 15.3, "z": 22}, "componentState": "nominal",
}


@pytest.mark.parametrize("changes,expected", [
    ({}, []), ({"temperature": 81.9}, []), ({"temperature": 82}, ["thermal"]),
    ({"battery": 11}, ["battery"]), ({"componentState": "disconnected"}, ["link"]),
    ({"componentState": "degraded", "battery": 8}, ["battery", "component"]),
    ({"schemaVersion": 2, "firmware": "v4"}, []), ({"schemaVersion": 2}, []),
])
def test_labeled_rules(changes, expected):
    reading = Reading.model_validate(BASE | changes)
    assert [item["kind"] for item in detect(reading)] == expected
    assert normalize(reading)["observedAt"] == "2026-01-01T00:00:00.000Z"


@pytest.mark.parametrize("changes", [
    {"schemaVersion": 3}, {"battery": 101}, {"position": {"x": 110, "z": 20}},
    {"observedAt": "2026-01-01T00:00:00"}, {"unrelated": 1},
])
def test_incompatible_reading_rejected(changes):
    with pytest.raises(ValidationError):
        Reading.model_validate(BASE | changes)
