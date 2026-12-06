"""Section 10.2 Black-Scholes reference check, computed from the real implementation (nothing hand-typed
except the published reference values being compared against).

    python evaluation/reference_check.py   ->  results/black_scholes_reference.md / .json
"""
import json
import math

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "analytics"))
import blackscholes as bs  # noqa: E402
from common import RESULTS  # noqa: E402
from montecarlo import mc_european

# (label, S, K, T, r, sigma, q, reference call, reference put, source)
CASES = [
    ("Hull: S=42,K=40,T=0.5,r=10%,s=20%", 42, 40, 0.5, 0.10, 0.20, 0.0, 4.7594, 0.8086, "Hull, Options, Futures and Other Derivatives (worked example)"),
    ("ATM 1y: S=K=100,T=1,r=5%,s=20%", 100, 100, 1.0, 0.05, 0.20, 0.0, 10.4506, 5.5735, "standard textbook values"),
    ("ATM 3m: S=K=100,T=0.25,r=5%,s=20%", 100, 100, 0.25, 0.05, 0.20, 0.0, 4.6150, 3.3728, "hand calculation, 4-dp"),
]


def main():
    rows = []
    for label, S, K, T, r, s, q, rc, rp, src in CASES:
        c, p = bs.black_scholes_call(S, K, T, r, s, q), bs.black_scholes_put(S, K, T, r, s, q)
        parity = abs((c - p) - (S * math.exp(-q * T) - K * math.exp(-r * T)))
        mc = mc_european(S, K, T, r, s, "call", q, n_paths=400_000, seed=42)
        iv = bs.implied_volatility(c, S, K, T, r, "call", q)
        rows.append({"case": label, "call": round(c, 4), "call_ref": rc, "call_abs_err": round(abs(c - rc), 4),
                     "put": round(p, 4), "put_ref": rp, "put_abs_err": round(abs(p - rp), 4),
                     "parity_residual": parity, "mc_call": round(mc["price"], 4), "mc_se": round(mc["std_error"], 4),
                     "mc_within_3se": abs(mc["price"] - c) < 3 * mc["std_error"], "iv_round_trip": round(iv, 8),
                     "pass": abs(c - rc) < 5e-4 and abs(p - rp) < 5e-4 and parity < 1e-9, "source": src})
    (RESULTS / "black_scholes_reference.json").write_text(json.dumps(rows, indent=1), encoding="utf-8")
    md = ["| Case | Call | Ref | Put | Ref | Parity residual | MC call (SE) | IV round-trip | Pass |", "|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        md.append(f"| {r['case']} | {r['call']} | {r['call_ref']} | {r['put']} | {r['put_ref']} | {r['parity_residual']:.1e} | "
                  f"{r['mc_call']} ({r['mc_se']}) | {r['iv_round_trip']} | {'yes' if r['pass'] else 'NO'} |")
    (RESULTS / "black_scholes_reference.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    print("\n".join(md))


if __name__ == "__main__":
    main()
