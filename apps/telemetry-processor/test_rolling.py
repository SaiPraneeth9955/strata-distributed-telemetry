from datetime import timedelta

from detector import Reading, RollingDetector
from test_detector import BASE


def sample(detector, seconds, temperature, *, org="atlas", delay=0):
    observed = BASE["observedAt"] + timedelta(seconds=seconds)
    return detector.evaluate(Reading.model_validate({
        **BASE, "org": org, "temperature": temperature,
        "observedAt": observed, "ingestedAt": observed + timedelta(seconds=delay)
    }))


def baseline(detector, start=0):
    for second in range(start, start + 40, 10):
        assert sample(detector, second, 52) == []


def test_sustained_trend_warns_and_cooldown_survives_condition_reset():
    detector = RollingDetector()
    baseline(detector)
    assert sample(detector, 40, 74) == []
    assert sample(detector, 50, 75) == []
    assert [row["kind"] for row in sample(detector, 60, 76)] == ["thermal_trend"]
    baseline(detector, 70)
    assert all(sample(detector, second, 76) == [] for second in (110, 120, 130))
    baseline(detector, 660)
    assert sample(detector, 700, 76) == []
    assert sample(detector, 710, 76) == []
    assert sample(detector, 720, 76)


def test_duplicate_out_of_order_and_delayed_samples_do_not_advance_window():
    detector = RollingDetector()
    baseline(detector)
    assert sample(detector, 40, 74) == []
    assert sample(detector, 40, 78) == []
    assert sample(detector, 38, 78) == []
    assert sample(detector, 50, 76, delay=121) == []
    assert sample(detector, 60, 76) == []
    assert sample(detector, 70, 76)


def test_gap_and_tenant_boundaries_clear_sustained_condition():
    detector = RollingDetector()
    baseline(detector)
    assert sample(detector, 40, 75) == []
    assert sample(detector, 50, 75, org="boreal") == []
    assert sample(detector, 80, 75) == []
    assert sample(detector, 90, 75) == []
    assert sample(detector, 100, 75)


def test_inactive_vehicle_windows_are_evicted():
    detector = RollingDetector(capacity=1)
    baseline(detector)
    assert sample(detector, 40, 75, org="boreal") == []
    assert sample(detector, 50, 75) == []
    assert list(detector.windows) == [("atlas", "AMR-001", "powertrain")]
