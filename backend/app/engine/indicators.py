"""Technical indicators in pure Python (no TA-Lib, no numpy).

Input everywhere: bars oldest -> newest, each a dict with open, high, low, close, volume.
Every function returns None when there is not enough history instead of inventing a value.
"""
from __future__ import annotations

import math
from statistics import pstdev
from typing import Sequence


def sma(values: Sequence[float], period: int) -> float | None:
    if len(values) < period or period <= 0:
        return None
    return sum(values[-period:]) / period


def ema_series(values: Sequence[float], period: int) -> list[float]:
    if len(values) < period or period <= 0:
        return []
    k = 2.0 / (period + 1)
    seed = sum(values[:period]) / period
    out = [seed]
    for v in values[period:]:
        out.append(v * k + out[-1] * (1 - k))
    return out


def ema(values: Sequence[float], period: int) -> float | None:
    s = ema_series(values, period)
    return s[-1] if s else None


def rsi(closes: Sequence[float], period: int = 14) -> float | None:
    """Wilder's RSI. Needs at least period + 1 closes."""
    if len(closes) < period + 1:
        return None
    gains, losses = [], []
    for i in range(1, len(closes)):
        d = closes[i] - closes[i - 1]
        gains.append(max(d, 0.0))
        losses.append(max(-d, 0.0))
    avg_gain = sum(gains[:period]) / period
    avg_loss = sum(losses[:period]) / period
    for i in range(period, len(gains)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
    if avg_loss == 0:
        return 100.0 if avg_gain > 0 else 50.0
    rs = avg_gain / avg_loss
    return 100.0 - 100.0 / (1.0 + rs)


def macd(closes: Sequence[float], fast: int = 12, slow: int = 26, signal: int = 9) -> dict | None:
    fast_s, slow_s = ema_series(closes, fast), ema_series(closes, slow)
    if not fast_s or not slow_s:
        return None
    # align the two EMAs on their last common points
    n = min(len(fast_s), len(slow_s))
    line = [f - s for f, s in zip(fast_s[-n:], slow_s[-n:])]
    sig = ema_series(line, signal)
    if not sig:
        return None
    hist = line[-1] - sig[-1]
    prev_hist = line[-2] - sig[-2] if len(line) > 1 and len(sig) > 1 else hist
    return {"macd": round(line[-1], 4), "signal": round(sig[-1], 4), "hist": round(hist, 4),
            "prevHist": round(prev_hist, 4)}


def bollinger(closes: Sequence[float], period: int = 20, mult: float = 2.0) -> dict | None:
    if len(closes) < period:
        return None
    window = closes[-period:]
    mid = sum(window) / period
    sd = pstdev(window) if len(window) > 1 else 0.0
    upper, lower = mid + mult * sd, mid - mult * sd
    width = (upper - lower) / mid * 100 if mid else None
    pct_b = (closes[-1] - lower) / (upper - lower) if upper > lower else 0.5
    return {"upper": round(upper, 3), "mid": round(mid, 3), "lower": round(lower, 3),
            "bandwidth": round(width, 2) if width is not None else None, "percentB": round(pct_b, 3)}


def stochastic(bars: Sequence[dict], period: int = 14, smooth: int = 3) -> dict | None:
    if len(bars) < period + smooth:
        return None
    ks: list[float] = []
    for i in range(len(bars) - smooth, len(bars)):
        window = bars[i - period + 1:i + 1]
        hi = max(float(b["high"]) for b in window)
        lo = min(float(b["low"]) for b in window)
        ks.append(50.0 if hi == lo else (float(bars[i]["close"]) - lo) / (hi - lo) * 100)
    return {"k": round(ks[-1], 2), "d": round(sum(ks) / len(ks), 2)}


def atr(bars: Sequence[dict], period: int = 14) -> float | None:
    if len(bars) < period + 1:
        return None
    trs = []
    for i in range(1, len(bars)):
        h, l, pc = float(bars[i]["high"]), float(bars[i]["low"]), float(bars[i - 1]["close"])
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    # Wilder smoothing
    a = sum(trs[:period]) / period
    for tr in trs[period:]:
        a = (a * (period - 1) + tr) / period
    return round(a, 3)


def adx(bars: Sequence[dict], period: int = 14) -> dict | None:
    if len(bars) < period * 2:
        return None
    plus_dm, minus_dm, trs = [], [], []
    for i in range(1, len(bars)):
        up = float(bars[i]["high"]) - float(bars[i - 1]["high"])
        dn = float(bars[i - 1]["low"]) - float(bars[i]["low"])
        plus_dm.append(up if up > dn and up > 0 else 0.0)
        minus_dm.append(dn if dn > up and dn > 0 else 0.0)
        h, l, pc = float(bars[i]["high"]), float(bars[i]["low"]), float(bars[i - 1]["close"])
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))

    def smooth(seq: list[float]) -> list[float]:
        s = sum(seq[:period])
        out = [s]
        for v in seq[period:]:
            s = s - s / period + v
            out.append(s)
        return out

    tr_s, p_s, m_s = smooth(trs), smooth(plus_dm), smooth(minus_dm)
    dx = []
    for tr, p, m in zip(tr_s, p_s, m_s):
        if tr == 0:
            dx.append(0.0)
            continue
        pdi, mdi = 100 * p / tr, 100 * m / tr
        dx.append(100 * abs(pdi - mdi) / (pdi + mdi) if (pdi + mdi) else 0.0)
    if len(dx) < period:
        return None
    a = sum(dx[:period]) / period
    for v in dx[period:]:
        a = (a * (period - 1) + v) / period
    tr_last = tr_s[-1]
    pdi = 100 * p_s[-1] / tr_last if tr_last else 0.0
    mdi = 100 * m_s[-1] / tr_last if tr_last else 0.0
    return {"adx": round(a, 2), "plusDI": round(pdi, 2), "minusDI": round(mdi, 2)}


def williams_r(bars: Sequence[dict], period: int = 14) -> float | None:
    if len(bars) < period:
        return None
    window = bars[-period:]
    hi = max(float(b["high"]) for b in window)
    lo = min(float(b["low"]) for b in window)
    if hi == lo:
        return -50.0
    return round((hi - float(bars[-1]["close"])) / (hi - lo) * -100, 2)


def cci(bars: Sequence[dict], period: int = 20) -> float | None:
    if len(bars) < period:
        return None
    tp = [(float(b["high"]) + float(b["low"]) + float(b["close"])) / 3 for b in bars]
    window = tp[-period:]
    ma = sum(window) / period
    md = sum(abs(x - ma) for x in window) / period
    if md == 0:
        return 0.0
    return round((tp[-1] - ma) / (0.015 * md), 2)


def obv(bars: Sequence[dict]) -> list[float]:
    out = [0.0]
    for i in range(1, len(bars)):
        v = float(bars[i].get("volume") or 0)
        prev_close, close = float(bars[i - 1]["close"]), float(bars[i]["close"])
        out.append(out[-1] + (v if close > prev_close else -v if close < prev_close else 0))
    return out


def _pct_change(closes: Sequence[float], back: int) -> float | None:
    if len(closes) <= back or closes[-back - 1] == 0:
        return None
    return round((closes[-1] / closes[-back - 1] - 1) * 100, 2)


def _return_for_days(closes: Sequence[float], days: int) -> float | None:
    """Approximate calendar windows using ~21 trading days a month."""
    return _pct_change(closes, min(len(closes) - 1, round(days / 365 * 252)))


def compute_indicators(bars: Sequence[dict]) -> dict:
    """Everything the API and the chart need, computed from real bars only."""
    closes = [float(b["close"]) for b in bars]
    highs = [float(b["high"]) for b in bars]
    lows = [float(b["low"]) for b in bars]
    vols = [float(b.get("volume") or 0) for b in bars]
    avg_vol = sma(vols, 20)
    last_vol = vols[-1] if vols else 0.0
    spike = (last_vol / avg_vol) if avg_vol else None
    r = rsi(closes, 14)
    window = closes[-252:] if len(closes) >= 60 else closes
    high52, low52 = max(window), min(window)
    rets = [closes[i] / closes[i - 1] - 1 for i in range(max(1, len(closes) - 21), len(closes)) if closes[i - 1]]
    vol20 = pstdev(rets) * math.sqrt(252) * 100 if len(rets) > 2 else None
    boll = bollinger(closes)
    obv_s = obv(bars)
    return {
        "rsi": round(r, 2) if r is not None else None,
        "ma20": _r(sma(closes, 20)),
        "ma50": _r(sma(closes, 50)),
        "ma100": _r(sma(closes, 100)),
        "ma200": _r(sma(closes, 200)),
        "ema20": _r(ema(closes, 20)),
        "avgVolume20": round(avg_vol, 0) if avg_vol is not None else None,
        "volumeSpikeRatio": round(spike, 2) if spike is not None else None,
        "support": _r(min(lows[-20:])) if lows else None,
        "resistance": _r(max(highs[-20:])) if highs else None,
        "high52": _r(high52), "low52": _r(low52),
        "rangePos52": round((closes[-1] - low52) / (high52 - low52) * 100, 1) if high52 > low52 else None,
        "macd": macd(closes), "bollinger": boll,
        "stochastic": stochastic(bars), "atr14": atr(bars, 14), "adx14": adx(bars, 14),
        "williamsR": williams_r(bars), "cci20": cci(bars),
        "obvTrend": _r(obv_s[-1] - obv_s[-21]) if len(obv_s) > 21 else None,
        "volatility20": round(vol20, 1) if vol20 is not None else None,
        "r1w": _return_for_days(closes, 7), "r1m": _return_for_days(closes, 30),
        "r3m": _return_for_days(closes, 91), "r6m": _return_for_days(closes, 182),
        "r1y": _pct_change(closes, min(len(closes) - 1, 252)) if len(closes) > 60 else None,
        "history30": [round(c, 3) for c in closes[-30:]],
        "barCount": len(bars),
        "firstBarDate": bars[0]["date"] if bars else None,
        "lastBarDate": bars[-1]["date"] if bars else None,
    }


def _r(v: float | None) -> float | None:
    return round(v, 3) if v is not None else None
