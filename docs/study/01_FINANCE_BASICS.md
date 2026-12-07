# 01 Finance basics, in plain English

Who this is for: a student who has not studied markets. Every term is defined the first time it appears.
Each entry has: what it is, the formula, a worked example, and how QuantLens uses it.

## Where the example numbers come from

All "real" numbers are for **RELIANCE.NS** (Reliance Industries on the NSE) and come from recorded
QuantLens responses saved in `client/test/fixtures/`:

- `stock_trend.json` (technical indicators, last session 2026-12-04)
- `options.json` (option prices and Greeks)
- `agents_run.json` (market-risk and fundamentals agent output)
- `bench_trend.json` (the NIFTY 50 index)

Numbers marked **(derived)** are my own arithmetic on those values, so you can check them by hand.
Numbers marked **(toy)** are invented small numbers used only to show a formula. They are not market data.
These are recorded test responses, not a live feed. I did not re-run the live service for this file.

---

## 1. Market basics

**Stock (share).** A small slice of ownership in a company. If you own a share of Reliance, you own a tiny part of it.

**Index.** A single number that tracks a basket of stocks, to show how a market is doing. **NIFTY 50** is the index of 50 large companies on India's National Stock Exchange (NSE).
- Example: the NIFTY 50 closed at 25,698.9 on 2026-12-04 (`bench_trend.json`, field `price`).
- QuantLens: it is the default **benchmark** (the thing a stock is compared against), ticker `^NSEI`.

**Ticker and ".NS".** A ticker is a short code for a stock. Yahoo Finance (the data source, through the `yfinance` library) adds `.NS` to mean "listed on the NSE". So `RELIANCE.NS` = Reliance on the NSE. `^NSEI` is the NIFTY 50 index.
- QuantLens: the server checks the ticker matches `^[A-Z0-9.^=-]{1,30}$` before use (`server/app.js`, `parseAnalysisInput`).

**OHLCV.** The five numbers recorded for each trading day: **O**pen (first price), **H**igh (highest), **L**ow (lowest), **C**lose (last price), **V**olume (number of shares traded).
- Example: latest volume was 16,641,669 shares (`stock_trend.json`, `volume.latest`). I do not quote the day's Open/High/Low because they are not in the fixtures I read.
- QuantLens: all indicators are built from these. Closes are **adjusted** (`auto_adjust=True` in `analytics/data.py`), meaning past prices are corrected for splits and dividends so they are comparable.

**Session.** One trading day. "20 sessions" is about one month.

---

## 2. Returns and volatility

**Return.** How much the price changed, as a fraction.
- Formula: `return = (price_now - price_before) / price_before`
- Example (derived): `roc5` = -0.029654 (`stock_trend.json`), i.e. down 2.97% over 5 sessions. The close 5 sessions ago was therefore about 1341.60 / (1 - 0.029654) = 1382.6.
- QuantLens: "momentum" `roc5`/`roc10` in `analytics/indicators.py`. The benchmark's *label* uses the *future* 5-session return (see file 04).

**Log return.** The natural log of the price ratio: `ln(price_now / price_before)`. It is used because log returns add up across days and behave nicely in statistics.
- Example (derived): ln(1 - 0.029654) = -0.0301, close to the simple return -0.0297. For small moves they are nearly the same.
- QuantLens: `analytics/historical_volatility.py` computes volatility from daily log returns.

**Volatility.** How much a price jumps around. Technically, the standard deviation of returns (a measure of typical spread). Higher = riskier and more expensive options.
- **Historical volatility**: measured from past prices. QuantLens uses 126 sessions (`HV_WINDOW_SESSIONS` in `analytics/app.py`).
- **Implied volatility**: the volatility that makes the Black-Scholes price equal a *market* option price. It reflects what the market expects. QuantLens has an `/impliedvol` route and an options-chain route, but its main option prices use *historical* volatility, not implied.
- Example: historical volatility used = 0.25034 (25.03%) (`options.json`, `assumptions.volatility`, window 126 sessions).

**Annualising with sqrt(252).** Daily volatility is scaled to a yearly figure. A year has about 252 trading days; volatility grows with the *square root* of time.
- Formula: `annual_vol = daily_std x sqrt(252)`, and sqrt(252) is about 15.87.
- Example (derived): 25.03% a year means a daily std of 0.2503 / 15.87 = 1.58%.
- QuantLens: sample standard deviation (divide by n-1) of log returns, times sqrt(252) (`historical_volatility.py`).

---

## 3. Technical indicators (read from price history)

**SMA (simple moving average).** The plain average of the last N closes. Smooths noise.
- Formula: `SMA = (sum of last N closes) / N`
- Toy example: closes 10, 11, 12, 13, 14 -> SMA(5) = 60/5 = 12 (toy).
- Real: SMA50 = 1,264.61 (`stock_trend.json`). The close 1,341.60 is above it by (1341.60-1264.61)/1264.61 = 6.09% (derived), so `priceVsSma50` = "above".
- QuantLens: the first vote of the Confidence Outlook.

**EMA (exponential moving average).** Like an SMA but newer days count more. Weight `k = 2/(N+1)`; `EMA_today = price x k + EMA_yesterday x (1-k)`.
- Toy example: N=9 -> k = 0.2. If yesterday's EMA is 100 and today's price is 110, EMA = 110x0.2 + 100x0.8 = 102 (toy).
- QuantLens: the first EMA value is seeded with a plain SMA (TA-Lib convention, via `pandas_ta`), from `analytics/indicators.py`.

**RSI (relative strength index).** A 0-100 gauge of recent momentum. Above ~70 is called "overbought" (rose a lot, maybe tired); below ~30 "oversold".
- Formula: `RSI = 100 - 100/(1+RS)`, where `RS` = average gain / average loss over 14 sessions (Wilder smoothing, a type of running average).
- Example (derived): RSI 54.11 means RS = 54.11/(100-54.11) = 1.18, so average gains were about 1.18x average losses.
- QuantLens: second vote. >=55 bullish, <=45 bearish, otherwise neutral, so 54.11 is **Neutral** (`confidence.py`; `rsiSignal` = "Neutral" in the fixture).

**MACD (moving average convergence divergence).** A trend/momentum tool built from two EMAs.
- **MACD line** = EMA(12) - EMA(26). Real: 25.4146.
- **Signal line** = EMA(9) of the MACD line. Real: 33.0026.
- **Histogram** = MACD line - signal. Real (derived): 25.4146 - 33.0026 = -7.588 (matches `macdHistogram`).
- Meaning: histogram below zero = momentum is fading (bearish).
- QuantLens: third vote, by the sign of the histogram (`macdMomentum` = "Bearish").

**Bollinger bands and %B.** A band around the 20-day average, 2 standard deviations (typical spread) wide each side. Price near the top = stretched up; near the bottom = stretched down.
- Formulas: `middle = SMA20`; `upper/lower = middle +/- 2 x std20`; `%B = (price - lower)/(upper - lower)`.
- Real: lower 1,308.55, upper 1,399.76, middle 1,354.15.
- Example (derived): %B = (1341.60-1308.55)/(1399.76-1308.55) = 33.05/91.21 = 0.362 (fixture: 0.3623). 0 = at the lower band, 1 = at the upper. Bandwidth = (upper-lower)/middle = 0.0673.
- QuantLens: reported only, not a vote. It uses the population std (divide by n).

**Support and resistance.** A *support* is a price floor where falls have tended to stop; *resistance* is a ceiling where rises have tended to stop. These are rules of thumb, not guarantees.
- QuantLens: support = lowest Low and resistance = highest High of the last 20 sessions.
- Real: support 1,295.00, resistance 1,401.70. Distance (derived): to support (1341.60-1295)/1341.60 = 3.47%; to resistance (1401.70-1341.60)/1341.60 = 4.48% (fixture: 3.47, 4.48).

**Volume ratio.** Today's volume divided by the average of the last 20 sessions. Real: 16,641,669 / 16,775,902 = 0.992 ("in line with average").

---

## 4. Options

**Option.** A contract giving the right (not the duty) to trade a stock at a fixed price on or before a date.
- **Call**: the right to *buy*. Gains if the price rises.
- **Put**: the right to *sell*. Gains if the price falls.
- **Strike (K)**: the fixed price. Example: 1,350 (`options.json`, `inputs.strike`).
- **Expiry**: the end date. QuantLens uses a number of days (30 in this example).
- **Premium**: the price of the option itself (paid up front).

**Moneyness.** Compare the current price with the strike.
- **ITM** (in the money): exercising would pay now. **ATM** (at the money): price roughly equals strike. **OTM** (out of the money): exercising would not pay now.
- Example: spot 1,341.60 vs strike 1,350. The call is slightly **OTM**, the put slightly **ITM** (a call pays when spot > strike).

**Payoff and breakeven.**
- Payoff at expiry: call = max(S - K, 0); put = max(K - S, 0), where S is the price at expiry.
- Breakeven: call = K + premium paid; put = K - premium paid.
- Example (derived): call premium 37.03 -> breakeven 1,350 + 37.03 = 1,387.03 (matches `callBreakeven` 1387.0308 in `agents_run.json`, riskScenario). Put: 1,350 - 39.89 = 1,310.11 (fixture 1310.1058).
- Toy payoff: if the price ends at 1,400, the call pays 50, so profit = 50 - 37.03 = 12.97 (toy scenario, real premium).
- QuantLens: `server/agents/riskScenarioAgent.js`. Profit and loss = (scenario premium - entry premium) x quantity, where the entry premium is the *modelled* price, not a market quote.

**Risk-free rate (r).** The yearly return of a "safe" investment such as a government bond. It enters the option formula. In the UI it is an **assumption you type** (5% in the fixture, `options.json` `risk_free_rate` 0.05); the benchmark config uses 6.5% (`evaluation/config.json`).

**Black-Scholes.** A formula giving a "fair" option price from five inputs: spot S, strike K, time T (in years), volatility sigma, rate r (plus dividend yield q, which QuantLens sets to 0).
- Assumptions (all simplifications): price moves randomly and smoothly with *constant* volatility and rate; no jumps; no trading costs; the option can only be exercised at expiry (European style); returns are log-normal (a bell curve for log returns). Real markets break these (volatility changes, prices gap, Indian single-stock options are also not all European), so the price is *theoretical*.
- Formulas:
  - `d1 = [ln(S/K) + (r + sigma^2/2) x T] / (sigma x sqrt(T))`
  - `d2 = d1 - sigma x sqrt(T)`
  - `Call = S x N(d1) - K x e^(-rT) x N(d2)`; `Put = K x e^(-rT) x N(-d2) - S x N(-d1)`
  - `N(x)` is the chance a standard bell-curve value is below x; `e^(-rT)` discounts money back to today.
- Worked example (derived, hand-rounded), using `options.json`: S=1341.60, K=1350, r=0.05, sigma=0.25034, T=30/365=0.08219.
  - ln(S/K) = -0.00624; (r + sigma^2/2)T = 0.00668; top = 0.00044; sigma x sqrt(T) = 0.25034 x 0.28669 = 0.07177.
  - d1 = 0.0062, d2 = -0.0656. N(d1) = 0.5025, N(d2) about 0.474.
  - Call about 1341.60x0.5025 - 1350x0.9959x0.474 = 674.1 - 637.2 = about 37.0. The code returns **37.03**. (Hand rounding explains the small gap.)
- QuantLens: `analytics/blackscholes.py`. Time T = days/365 (calendar) while volatility is annualised with sqrt(252) (trading days). This mixed convention is deliberate and noted in the API (`options.json` `assumptions.time_convention`).

**The Greeks.** How the option price reacts to changes in each input. Real values for the call (`options.json`):

| Greek | Plain meaning | Real value (call) | Scale in QuantLens |
|---|---|---|---|
| **Delta** | price change for 1 rupee move in the stock | 0.5025 | per 1 rupee |
| **Gamma** | how fast Delta itself changes | 0.0041 | per 1 rupee, per rupee |
| **Vega** | price change for a volatility change | 153.44 (per 1.00 vol) = 1.534 per vol point | per 1.00 vol; `vega_per_vol_point` divides by 100 |
| **Theta** | price lost each day as expiry nears | -0.7275 per day | annual theta / 365 (calendar day) |
| **Rho** | price change for a rate change | 52.36 (per 1.00) = 0.5236 per rate point | per 1.00 rate; `rho_per_rate_point` divides by 100 |

(Put values in the same file: Delta -0.4975, Theta -0.5433 per day, Rho -58.14, same Gamma and Vega.)

- Delta example (derived): if the stock rises 1 rupee, the call gains about 0.50 rupee. A 5% rise is 67.08 rupees: Delta alone predicts +33.7. Gamma adds the curve: 0.5 x 0.004143 x 67.08^2 = +9.3. Total about 37.03 + 33.7 + 9.3 = 80.0, versus the model's exact scenario price **79.55** (`options.json` scenarios, +5%). Close, and the gap is the higher-order terms.
- Theta example: -0.7275 per day means, other things equal, about 0.73 rupees of the 37.03 premium melts each calendar day.
- Vega example (derived): volatility from 25.03% to 26.03% (one point) adds about 1.53 to the call.
- QuantLens also adds a Monte Carlo price (simulating 100,000 random price paths, `analytics/montecarlo.py`) as a cross-check on Black-Scholes.

---

## 5. Market-relative measures

**Beta.** How strongly a stock moves with the market. Beta 1 = moves like the index; above 1 = amplifies it.
- Formula: `beta = covariance(stock, market) / variance(market)`, from the last 60 daily returns.
- Real: beta = 1.1439 vs `^NSEI` (`agents_run.json` marketRisk). Meaning (derived): a 1% market move has gone with about a 1.14% stock move.

**Correlation.** How closely two series move together, from -1 to +1. Real: 0.5785 (same file). They link: beta = correlation x (stock vol / market vol) = 0.5785 x 1.9773 = 1.1439 (derived, using the fixture's `volatilityRatio` 1.9773, stock vol 0.3150, benchmark vol 0.1593).

---

## 6. Company-health numbers (fundamentals)

QuantLens reads a *latest snapshot* from yfinance (not point-in-time history), in `analytics/fundamentals.py`. A missing value is shown as unavailable, not guessed. Real values (`agents_run.json`, fundamental agent):

| Term | Meaning | Formula | Real value |
|---|---|---|---|
| **P/E** (price to earnings) | rupees you pay per rupee of yearly profit | price / earnings per share | 22.11 |
| **P/B** (price to book) | price vs the company's accounting net worth | price / book value per share | 1.92 |
| **ROE** (return on equity) | profit earned on owners' money | net income / equity | 0.0894 (8.9%) |
| **ROCE** (return on capital employed) | profit earned on all capital in use | EBIT / (total assets - current liabilities) | 0.0899 (9.0%) |
| **Debt/equity** | borrowing relative to owners' money | total debt / equity | 0.4403 |
| **Margins** | share of sales kept as profit (gross, operating, net) | profit / revenue | gross 25.6%, operating 11.5%, net 7.6% |
| **Free cash flow (FCF)** | cash left after running costs and investment | operating cash flow - capital spending | trend "rising" |

(EBIT = earnings before interest and tax.) Growth: revenue +9.6%, earnings +16.0%.

- How QuantLens reads them (generic rules, **not adjusted for sector**; `server/agents/fundamentalAgent.js`): P/E below 15 low, above 30 high; P/B below 1.5 low, above 4 high; ROE and ROCE below 0.08 weak, 0.15 or more strong; debt/equity below 0.5 low, above 1.5 high; net margin below 5% weak, 15% or more strong; growth below 0 weak, 10% or more strong.
- Example (derived): ROE 0.0894 is between 0.08 and 0.15, so "moderate". Debt/equity 0.44 is below 0.5, so "low".
- Caution: a rule that works for a software firm may mislead for a bank or a refiner, and these are snapshots, so they must not be used in a historical test (this is why fundamentals are not in the benchmark).

---

## 7. How these become the Confidence Outlook (preview)

Three of the above vote: price vs SMA50, RSI, and the MACD histogram. For RELIANCE.NS: price above SMA50 (bullish), RSI 54.1 (neutral), histogram -7.59 (bearish). One vote each gives the label **Neutral**. The full rule and why the score is 100 are explained in `02_EVERY_PAGE.md`.

## What I did not do here

- I did not re-run the live service; the numbers are from recorded fixtures dated 2026-12-04.
- I did not verify the rule thresholds against any finance textbook; they are QuantLens's own settings, read from code.
