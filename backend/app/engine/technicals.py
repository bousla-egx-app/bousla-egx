"""TradingView-style technical summary.

Each oscillator and moving average votes buy / sell / neutral using standard thresholds.
The summary is the share of votes, exactly like the well-known gauge: it is a mechanical
reading of the indicators, not a recommendation.
"""
from __future__ import annotations

BUY, SELL, NEUTRAL = "شراء", "بيع", "محايد"


def _vote(cond_buy: bool, cond_sell: bool) -> str:
    return BUY if cond_buy else SELL if cond_sell else NEUTRAL


def summarize(ind: dict, price: float) -> dict:
    osc: list[dict] = []
    ma: list[dict] = []

    rsi_v = ind.get("rsi")
    if rsi_v is not None:
        osc.append({"name": "RSI (14)", "value": rsi_v, "action": _vote(rsi_v < 30, rsi_v > 70)})

    st = ind.get("stochastic") or {}
    if st.get("k") is not None:
        osc.append({"name": "Stochastic %K", "value": st["k"], "action": _vote(st["k"] < 20, st["k"] > 80)})

    md = ind.get("macd") or {}
    if md.get("macd") is not None:
        osc.append({"name": "MACD (12,26,9)", "value": md["macd"],
                    "action": _vote(md["hist"] > 0 and md["prevHist"] <= 0 or md["hist"] > 0, md["hist"] < 0)})

    wr = ind.get("williamsR")
    if wr is not None:
        osc.append({"name": "Williams %R", "value": wr, "action": _vote(wr < -80, wr > -20)})

    cc = ind.get("cci20")
    if cc is not None:
        osc.append({"name": "CCI (20)", "value": cc, "action": _vote(cc < -100, cc > 100)})

    adx = ind.get("adx14") or {}
    if adx.get("adx") is not None:
        strong = adx["adx"] >= 20
        osc.append({"name": "ADX (14)", "value": adx["adx"],
                    "action": _vote(strong and adx["plusDI"] > adx["minusDI"], strong and adx["minusDI"] > adx["plusDI"])})

    mom = ind.get("r1w")
    if mom is not None:
        osc.append({"name": "Momentum (5 أيام)", "value": mom, "action": _vote(mom > 0, mom < 0)})

    for label, key in (("MA 10", "ma10"), ("MA 20", "ma20"), ("MA 50", "ma50"),
                       ("MA 100", "ma100"), ("MA 200", "ma200"), ("EMA 20", "ema20")):
        v = ind.get(key)
        if v is not None:
            ma.append({"name": label, "value": v, "action": _vote(price > v, price < v)})

    votes = [x["action"] for x in osc + ma]
    buys, sells = votes.count(BUY), votes.count(SELL)
    neutrals = votes.count(NEUTRAL)
    counted = buys + sells
    score = round((buys - sells) / counted * 100, 1) if counted else 0.0
    if score >= 50:
        label = "شراء قوي"
    elif score >= 15:
        label = "شراء"
    elif score > -15:
        label = "محايد"
    elif score > -50:
        label = "بيع"
    else:
        label = "بيع قوي"
    return {"score": score, "label": label, "buy": buys, "sell": sells, "neutral": neutrals,
            "oscillators": osc, "movingAverages": ma, "counted": counted}
