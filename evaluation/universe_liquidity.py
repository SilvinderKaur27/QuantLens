"""Descriptive only: mean daily traded value (close x volume) per ticker over the dev period.
It does NOT define the universe (the universe was fixed beforehand; see config.json selectionRule)."""
import pandas as pd

from common import RESULTS, load_config, load_prices

cfg = load_config()
s, e = cfg["splits"]["dev"]["start"], cfg["splits"]["dev"]["end"]
rows = []
for t in cfg["universe"]["tickers"]:
    d = load_prices(cfg, t).loc[s:e]
    rows.append({"ticker": t, "mean_daily_traded_value_inr_cr": round(float((d["Close"] * d["Volume"]).mean() / 1e7), 1),
                 "sessions": len(d)})
df = pd.DataFrame(rows).sort_values("mean_daily_traded_value_inr_cr", ascending=False)
df.to_csv(RESULTS / "universe_liquidity.csv", index=False)
print(df.to_string(index=False))
