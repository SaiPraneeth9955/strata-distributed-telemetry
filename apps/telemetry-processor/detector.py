from collections import OrderedDict, deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from statistics import median
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator


class Position(BaseModel):
    model_config = ConfigDict(extra="forbid")
    x: float = Field(ge=0, le=100)
    z: float = Field(ge=0, le=100)


class Reading(BaseModel):
    model_config = ConfigDict(extra="forbid")
    eventId: UUID
    schemaVersion: Literal[1, 2]
    org: str = Field(pattern=r"^[a-z][a-z0-9-]{0,23}$")
    vehicle: str = Field(pattern=r"^[A-Z]{3}-[0-9]{3}$")
    facility: str = Field(max_length=30)
    zone: str = Field(max_length=40)
    sensor: str = Field(max_length=40)
    sequence: int = Field(ge=0, le=9007199254740991)
    observedAt: datetime
    ingestedAt: datetime
    correlationId: str = Field(pattern=r"^[A-Za-z0-9_-]{1,80}$")
    battery: float = Field(ge=0, le=100)
    temperature: float = Field(ge=-40, le=180)
    speed: float = Field(ge=0, le=12)
    load: float = Field(ge=0, le=100)
    position: Position
    componentState: Literal["nominal", "degraded", "disconnected"]
    firmware: str | None = Field(default=None, max_length=60)

    @field_validator("observedAt", "ingestedAt")
    @classmethod
    def require_timezone(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            raise ValueError("timestamp requires a timezone")
        return value.astimezone(timezone.utc)


def iso(value: datetime) -> str:
    return value.isoformat(timespec="milliseconds").replace("+00:00", "Z")


def detect(reading: Reading) -> list[dict[str, str | float]]:
    anomalies: list[dict[str, str | float]] = []
    if reading.temperature >= 82:
        anomalies.append(dict(kind="thermal", severity="critical", component="drive motor",
                              observed=reading.temperature, threshold=82, reason="Drive motor overtemperature"))
    if reading.battery <= 18:
        anomalies.append(dict(kind="battery", severity="critical" if reading.battery <= 8 else "warning",
                              component="battery pack", observed=reading.battery, threshold=18,
                              reason="Traction battery below reserve"))
    if reading.componentState != "nominal":
        disconnected = reading.componentState == "disconnected"
        anomalies.append(dict(kind="link" if disconnected else "component",
                              severity="critical" if disconnected else "warning",
                              component="vehicle controller", observed=1, threshold=0,
                              reason="Vehicle controller disconnected" if disconnected else "Vehicle controller degraded"))
    return anomalies


def normalize(reading: Reading) -> dict:
    return {
        **reading.model_dump(mode="json", exclude_none=True),
        "observedAt": iso(reading.observedAt), "ingestedAt": iso(reading.ingestedAt),
        "processedAt": iso(datetime.now(timezone.utc)), "anomalies": detect(reading),
    }


@dataclass
class Window:
    samples: deque[tuple[float, float]] = field(default_factory=lambda: deque(maxlen=32))
    hot_since: float | None = None
    hot_samples: int = 0
    emitted_at: float | None = None


class RollingDetector:
    """Supplement immediate safety rules with event-time warnings."""

    def __init__(self, capacity: int = 4096):
        self.capacity = capacity
        self.windows: OrderedDict[tuple[str, str, str], Window] = OrderedDict()

    def evaluate(self, reading: Reading) -> list[dict[str, str | float]]:
        key = reading.org, reading.vehicle, reading.sensor
        at = reading.observedAt.timestamp()
        if abs((reading.ingestedAt-reading.observedAt).total_seconds()) > 120:
            return []
        window = self.windows.get(key)
        if window is None:
            window = Window()
            self.windows[key] = window
            if len(self.windows) > self.capacity:
                self.windows.popitem(last=False)
        self.windows.move_to_end(key)
        if window.samples and at <= window.samples[-1][0]:
            return []
        if window.samples and at - window.samples[-1][0] > 30:
            window.hot_since = None
            window.hot_samples = 0
        while window.samples and at - window.samples[0][0] > 120:
            window.samples.popleft()
        baseline = [temperature for _, temperature in window.samples if temperature < 72]
        window.samples.append((at, reading.temperature))
        if reading.temperature < 72:
            window.hot_since = None
            window.hot_samples = 0
            return []
        if window.hot_since is None:
            window.hot_since = at
        window.hot_samples += 1
        if window.emitted_at is not None and at-window.emitted_at < 600:
            return []
        if reading.temperature >= 82:
            return []
        sustained = window.hot_samples >= 3 and at-window.hot_since >= 20
        elevated = len(baseline) >= 4 and reading.temperature-median(baseline) >= 12
        if not (sustained and elevated):
            return []
        window.emitted_at = at
        return [{"kind": "thermal_trend", "severity": "warning", "component": "drive motor",
                 "observed": reading.temperature, "threshold": median(baseline)+12,
                 "reason": "Sustained motor temperature rise"}]
