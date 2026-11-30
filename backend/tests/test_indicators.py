import pytest

from app.engine.indicators import compute_indicators, rsi, sma
from tests.conftest import make_bars


def test_rsi_all_gains_is_100_and_all_losses_is_0():
    assert rsi([float(i) for i in range(1, 30)]) == 100.0
    assert rsi([float(i) for i in range(30, 1, -1)]) == pytest.approx(0.0)


def test_rsi_matches_wilder_reference():
    # Classic Wilder example series (14-period RSI for the last close is ~70.46).
    closes = [44.3389, 44.0902, 44.1497, 43.6124, 44.3278, 44.8264, 45.0955, 45.4245, 45.8433, 46.0826, 45.8931,
              46.0328, 45.6140, 46.2820, 46.2820]
    assert rsi(closes, 14) == pytest.approx(70.53, abs=0.1)


def test_rsi_needs_enough_data():
    assert rsi([1.0, 2.0, 3.0]) is None


def test_ma20_ma50_and_volume_spike():
    bars = make_bars(60, start=100, step=1, vol=1000)
    bars[-1]["volume"] = 4000
    ind = compute_indicators(bars)
    closes = [b["close"] for b in bars]
    assert ind["ma20"] == pytest.approx(sum(closes[-20:]) / 20)
    assert ind["ma50"] == pytest.approx(sum(closes[-50:]) / 50)
    avg = (19 * 1000 + 4000) / 20
    assert ind["avgVolume20"] == pytest.approx(avg)
    assert ind["volumeSpikeRatio"] == pytest.approx(4000 / avg, abs=0.01)


def test_support_resistance_and_history():
    bars = make_bars(60)
    ind = compute_indicators(bars)
    assert ind["support"] == min(b["low"] for b in bars[-20:])
    assert ind["resistance"] == max(b["high"] for b in bars[-20:])
    assert len(ind["history30"]) == 30 and ind["history30"][-1] == bars[-1]["close"]


def test_short_history_gives_none_not_crash():
    ind = compute_indicators(make_bars(30))
    assert ind["ma50"] is None and ind["ma20"] is not None
    assert sma([1, 2], 5) is None
