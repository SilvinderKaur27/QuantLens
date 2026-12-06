import { useState } from "react";
import "./legacy.css";
import "./ql.css";
import { API_BASE, fetchJSON, percentToDecimal } from "./api";
import { parseInput } from "./lib/format.js";
import { describeError, SAFE } from "./lib/safeError.js";
import Header from "./components/Header.jsx";
import InputBar from "./components/InputBar.jsx";
import ConfidenceOutlook from "./components/ConfidenceOutlook.jsx";
import { Note } from "./components/ui.jsx";
import { Warn } from "./components/icons.jsx";

const DEFAULT_TICKER = "RELIANCE.NS";
const DEFAULT_MARKET_TICKER = "^NSEI";

function numberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatNumber(value, digits = 2) {
  const number = numberOrNull(value);
  return number === null
    ? "—"
    : number.toLocaleString("en-IN", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
}

function formatPrice(value) {
  const number = numberOrNull(value);
  return number === null
    ? "—"
    : number.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
}

function pick(object, keys) {
  for (const key of keys) {
    if (object?.[key] !== undefined && object[key] !== null) {
      return object[key];
    }
  }
  return null;
}

function unwrapTrend(raw) {
  return raw?.trend ?? raw?.data ?? raw ?? {};
}

function unwrapStock(raw) {
  return raw?.stock ?? raw?.data ?? raw ?? {};
}

function getLatestPrice(stock) {
  const direct = pick(stock, [
    "currentPrice",
    "current_price",
    "price",
    "latestPrice",
    "latest_price",
    "lastClose",
  ]);

  if (numberOrNull(direct) !== null) return numberOrNull(direct);

  const rows = getPriceRows(stock);
  const last = rows[rows.length - 1];

  return numberOrNull(
    pick(last, ["Close", "close", "price", "adjClose", "adj_close"])
  );
}

function getPriceRows(stock) {
  const candidate =
    stock?.history ??
    stock?.prices ??
    stock?.data ??
    stock?.results ??
    [];

  if (Array.isArray(candidate)) return candidate;
  if (Array.isArray(candidate?.history)) return candidate.history;
  if (Array.isArray(candidate?.prices)) return candidate.prices;

  return [];
}

function getIndicator(trend, keys) {
  return numberOrNull(pick(trend, keys));
}

function MetricCard({ label, value, note }) {
  return (
    <div className="metric-card">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value}</strong>
      {note && <span className="metric-note">{note}</span>}
    </div>
  );
}

function App() {
  const [values, setValues] = useState({
    ticker: DEFAULT_TICKER, marketTicker: DEFAULT_MARKET_TICKER, strike: "1400", days: "30", rate: "5",
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [page, setPage] = useState("analyze");
  const setValue = (key, value) => {
    setValues((v) => ({ ...v, [key]: value }));
    setFieldErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const [loading, setLoading] = useState(false);
  const [hasResults, setHasResults] = useState(false);
  const [data, setData] = useState(null);
  const [aiExplanation, setAiExplanation] = useState(null);
  const [aiFailed, setAiFailed] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);

  const [agentResults, setAgentResults] = useState(null);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentsFailed, setAgentsFailed] = useState(false);

  async function handleAnalyze(event) {
    event.preventDefault();
    setFailure(null);
    setAiFailed(false);
    setAiExplanation(null);

    const cleanTicker = values.ticker.trim().toUpperCase();
    const cleanMarketTicker = values.marketTicker.trim().toUpperCase();
    const strikeValue = parseInput(values.strike);
    const daysValue = parseInput(values.days);
    const ratePercent = parseInput(values.rate);

    const errs = {};
    if (!cleanTicker) errs.ticker = "Enter a stock ticker.";
    if (!cleanMarketTicker) errs.marketTicker = "Enter a benchmark ticker.";
    if (strikeValue === null || strikeValue <= 0) errs.strike = "Enter a strike above zero.";
    if (daysValue === null || daysValue <= 0) errs.days = "Enter days above zero.";
    if (ratePercent === null || ratePercent < -100 || ratePercent > 100) errs.rate = "Enter a rate from -100 to 100.";
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;

    setLoading(true);
    setHasResults(false);

    try {
      const encodedTicker = encodeURIComponent(cleanTicker);
      const encodedMarket = encodeURIComponent(cleanMarketTicker);

      const optionsQuery = new URLSearchParams({
        strike: String(strikeValue),
        days: String(daysValue),
        // Convert user-entered percentage to decimal: 5 -> 0.05
        rate: String(percentToDecimal(ratePercent)),
      });

      const [stockResponse, trendResponse, optionsResponse, marketResponse,
        stockOutlookResponse, marketOutlookResponse] =
        await Promise.all([
          fetchJSON(
            `${API_BASE}/api/stock/${encodedTicker}`
          ),
          fetchJSON(
            `${API_BASE}/api/trend/${encodedTicker}`
          ),
          fetchJSON(
            `${API_BASE}/api/options/${encodedTicker}?${optionsQuery.toString()}`
          ),
          fetchJSON(
            `${API_BASE}/api/trend/${encodedMarket}`
          ),
          // The outlook label/score is computed by the analytics service.
          fetchJSON(`${API_BASE}/api/outlook/${encodedTicker}`),
          fetchJSON(`${API_BASE}/api/outlook/${encodedMarket}`),
        ]);

      const stock = unwrapStock(stockResponse);
      const trend = unwrapTrend(trendResponse);
      const options = optionsResponse?.options ?? optionsResponse;
      const marketTrend = unwrapTrend(marketResponse);

      const result = {
        ticker: cleanTicker,
        marketTicker: cleanMarketTicker,
        stock,
        trend,
        options,
        marketTrend,
        stockOutlook: stockOutlookResponse?.outlook ?? null,
        marketOutlook: marketOutlookResponse?.outlook ?? null,
        stockUncertainty: stockOutlookResponse?.uncertainty ?? null,
        ratePercent,
        strike: strikeValue,
        days: daysValue,
      };

      setData(result);
      setHasResults(true);

      // Run the two implemented agents using the same analysis inputs.
      setAgentsLoading(true);
      setAgentsFailed(false);
      setAgentResults(null);

      try {
        const agentResponse = await fetchJSON(`${API_BASE}/api/agents/run`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ticker: cleanTicker,
            strike: strikeValue,
            days: daysValue,
            // The API expects a decimal: 5% becomes 0.05.
            rate: percentToDecimal(ratePercent),
          }),
        });

        setAgentResults(agentResponse);
      } catch (agentRequestError) {
        console.error("agents/run failed:", agentRequestError);
        setAgentsFailed(true);
      } finally {
        setAgentsLoading(false);
      }

      // The existing Express endpoint expects top-level ticker, trend,
      // and options, with options.scenarios as an array.
      setAiLoading(true);

      try {
        const explanationResponse = await fetchJSON(
          `${API_BASE}/api/explain`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              // The server recomputes every number; only inputs are sent.
              ticker: cleanTicker,
              strike: strikeValue,
              days: daysValue,
              rate: percentToDecimal(ratePercent),
              marketTicker: cleanMarketTicker,
            }),
          }
        );

        setAiExplanation(
          explanationResponse?.explanation ?? explanationResponse
        );
      } catch (aiRequestError) {
        console.error("explain failed:", aiRequestError);
        setAiFailed(true);
      } finally {
        setAiLoading(false);
      }
    } catch (requestError) {
      console.error("analysis failed:", requestError);
      const safe = describeError(requestError);
      setFailure(safe);
      if (safe.kind === "ticker") setFieldErrors({ ticker: SAFE.ticker.field });
    } finally {
      setLoading(false);
    }
  }

  const trend = data?.trend ?? {};
  const options = data?.options ?? {};
  const call = options?.call ?? {};
  const put = options?.put ?? {};
  const scenarios = Array.isArray(options?.scenarios)
    ? options.scenarios
    : [];

  const stockPrice =
    getLatestPrice(data?.stock ?? {}) ??
    getIndicator(trend, ["price", "currentPrice", "current_price", "close"]);

  const sma50 = getIndicator(trend, ["sma50", "sma_50", "SMA50", "sma"]);
  const rsi = getIndicator(trend, ["rsi", "rsi14", "rsi_14", "RSI"]);
  const macd = getIndicator(trend, ["macd", "macdLine", "macd_line"]);
  const macdSignalLine = getIndicator(trend, [
    "macdSignal",
    "macdSignalLine",
    "macd_signal_line",
    "signalLine",
    "signal_line",
  ]);
  const macdHistogram = getIndicator(trend, [
    "macdHistogram",
    "macd_histogram",
    "histogram",
    "macd_hist",
  ]);

  // API: assumptions.volatility is an annualised decimal (0.2503); the card shows percent.
  const volatilityDecimal = numberOrNull(options?.assumptions?.volatility);
  const volatility =
    volatilityDecimal !== null
      ? volatilityDecimal * 100
      : pick(options, ["volatility_percent", "volatility", "sigma"]);
  const volatilitySource = options?.assumptions?.volatility_source ?? null;

  const priceRows = getPriceRows(data?.stock ?? {}).slice(-5).reverse();

  return (
    <div className="ql">
      <div className="ql-page">
        <Header page={page} onNavigate={setPage} />

        <Note>Theoretical Black-Scholes values · Latest close, not a live quote · Fundamentals are a latest snapshot · News is headline and snippet only</Note>

        <InputBar values={values} onChange={setValue} onSubmit={handleAnalyze} loading={loading} errors={fieldErrors} />

        {failure && (
          <div className="fail" role="alert">
            <div className="fail-title"><Warn size={18} />{failure.title}</div>
            <p>{failure.body}</p>
            <button type="button" className="btn" onClick={handleAnalyze} disabled={loading}>Retry</button>
          </div>
        )}

        {loading && (
          <div className="loading-panel" role="status">
            <span className="spinner" />
            Fetching stock data, indicators, options, and market benchmark…
          </div>
        )}

      {hasResults && data && (
        <>
          <ConfidenceOutlook data={{ ...data, stockPrice }} />

          <section className="section-block">
            <div className="section-heading">
              <div>
                <p className="eyebrow">UNDERLYING ASSET</p>
                <h2>{data.ticker} overview</h2>
              </div>
              <span className="muted">Latest price from available data</span>
            </div>

            <div className="metric-grid">
              <MetricCard
                label="Latest stock price"
                value={formatPrice(stockPrice)}
              />
              <MetricCard
                label="SMA (50)"
                value={formatPrice(sma50)}
                note={
                  stockPrice !== null && sma50 !== null
                    ? stockPrice > sma50
                      ? "Price above SMA"
                      : stockPrice < sma50
                        ? "Price below SMA"
                        : "Price equals SMA"
                    : "Not returned by API"
                }
              />
              <MetricCard
                label="RSI (14)"
                value={formatNumber(rsi)}
                note={
                  rsi === null
                    ? "Not returned by API"
                    : rsi >= 70
                      ? "Traditional overbought zone"
                      : rsi <= 30
                        ? "Traditional oversold zone"
                        : "Between 30 and 70"
                }
              />
              <MetricCard
                label="MACD"
                value={formatNumber(macd, 4)}
              />
              <MetricCard
                label="MACD signal line"
                value={formatNumber(macdSignalLine, 4)}
              />
              <MetricCard
                label="MACD histogram"
                value={formatNumber(macdHistogram, 4)}
              />
            </div>

            <div className="panel data-panel">
              <div className="section-heading compact-heading">
                <h3>Recent price history</h3>
                <span className="muted">Latest five rows returned by API</span>
              </div>

              {priceRows.length > 0 ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Open</th>
                        <th>High</th>
                        <th>Low</th>
                        <th>Close</th>
                        <th>Volume</th>
                      </tr>
                    </thead>
                    <tbody>
                      {priceRows.map((row, index) => (
                        <tr key={`${row.Date ?? row.date ?? index}`}>
                          <td>
                            {String(
                              row.Date ??
                                row.date ??
                                row.timestamp ??
                                "—"
                            ).slice(0, 10)}
                          </td>
                          <td>
                            {formatPrice(pick(row, ["Open", "open"]))}
                          </td>
                          <td>
                            {formatPrice(pick(row, ["High", "high"]))}
                          </td>
                          <td>
                            {formatPrice(pick(row, ["Low", "low"]))}
                          </td>
                          <td>
                            {formatPrice(
                              pick(row, ["Close", "close", "price"])
                            )}
                          </td>
                          <td>
                            {formatNumber(
                              pick(row, ["Volume", "volume"]),
                              0
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">
                  The stock endpoint did not return a recognizable price-history
                  array. Other returned analysis is still displayed where
                  available.
                </p>
              )}
            </div>
          </section>

          <section className="section-block">
            <div className="section-heading">
              <div>
                <p className="eyebrow">BLACK–SCHOLES MODEL</p>
                <h2>Option prices & Greeks</h2>
              </div>
              <span className="muted">
                Strike {formatPrice(data.strike)} · {data.days} days · Rate{" "}
                {formatNumber(data.ratePercent, 2)}%
              </span>
            </div>

            <div className="options-grid">
              <article className="option-card">
                <p className="eyebrow">CALL OPTION</p>
                <h3>{formatPrice(pick(call, ["price", "optionPrice"]))}</h3>
                <div className="option-detail">
                  <span>Delta</span>
                  <strong>{formatNumber(call.delta, 4)}</strong>
                </div>
                <div className="option-detail">
                  <span>Theta per day</span>
                  <strong>
                    {formatNumber(
                      pick(call, ["theta_per_day", "thetaPerDay", "theta"]),
                      5
                    )}
                  </strong>
                </div>
              </article>

              <article className="option-card">
                <p className="eyebrow">PUT OPTION</p>
                <h3>{formatPrice(pick(put, ["price", "optionPrice"]))}</h3>
                <div className="option-detail">
                  <span>Delta</span>
                  <strong>{formatNumber(put.delta, 4)}</strong>
                </div>
                <div className="option-detail">
                  <span>Theta per day</span>
                  <strong>
                    {formatNumber(
                      pick(put, ["theta_per_day", "thetaPerDay", "theta"]),
                      5
                    )}
                  </strong>
                </div>
              </article>
            </div>

            <div className="metric-grid">
              <MetricCard
                label="Volatility used"
                value={
                  numberOrNull(volatility) === null
                    ? "—"
                    : `${formatNumber(volatility, 2)}%`
                }
                note={
                  volatilitySource === "user-supplied volatility"
                    ? "User-supplied override"
                    : volatilitySource
                      ? `${volatilitySource[0].toUpperCase()}${volatilitySource.slice(1)}`
                      : "Source not reported"
                }
              />
              <MetricCard
                label="Risk-free rate"
                value={`${formatNumber(data.ratePercent)}%`}
                note="User-configured assumption"
              />
              <MetricCard
                label="Strike price"
                value={formatPrice(data.strike)}
              />
              <MetricCard
                label="Expiry"
                value={`${data.days} days`}
              />
            </div>
          </section>

          <section className="section-block">
            <div className="section-heading">
              <div>
                <p className="eyebrow">WHAT-IF ANALYSIS</p>
                <h2>Option price scenarios</h2>
                <p className="muted">
                  The underlying stock price changes while the other model
                  inputs are held constant.
                </p>
              </div>
            </div>

            <div className="panel table-panel">
              {scenarios.length > 0 ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Stock move</th>
                        <th>Scenario stock price</th>
                        <th>Call price</th>
                        <th>Put price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {scenarios.map((scenario, index) => (
                        <tr
                          key={`${scenario.stock_change_percent ?? scenario.change_percent ?? index}`}
                        >
                          <td>
                            {formatNumber(
                              pick(scenario, [
                                "stock_change_percent",
                                "change_percent",
                                "changePercent",
                              ]),
                              0
                            )}
                            %
                          </td>
                          <td>
                            {formatPrice(
                              pick(scenario, [
                                "scenario_spot",
                                "scenarioSpot",
                                "stock_price",
                                "spot",
                              ])
                            )}
                          </td>
                          <td>
                            {formatPrice(
                              pick(scenario.call, ["price", "optionPrice"])
                            )}
                          </td>
                          <td>
                            {formatPrice(
                              pick(scenario.put, ["price", "optionPrice"])
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="muted">
                  No scenario array was returned. Check the options API
                  response.
                </p>
              )}
            </div>
          </section>


          <section className="section-block">
            <div className="section-heading">
              <div>
                <p className="eyebrow">MULTI-AGENT ANALYSIS</p>
                <h2>Agent findings</h2>
                <p className="muted">
                  Technical indicators and option calculations are handled by separate
                  agents. The results are generated from your selected inputs.
                </p>
              </div>
              {agentResults && (
                <span className="live-tag">
                  Status: {agentResults.overallStatus}
                </span>
              )}
            </div>

            {agentsLoading && (
              <div className="loading-panel" role="status">
                <span className="spinner" />
                Running Technical and Options agents…
              </div>
            )}

            {agentsFailed && (
              <div className="error-message" role="alert">
                The agent analysis could not be completed. The sections above are unaffected.
              </div>
            )}

            {agentResults?.agents && (
              <div className="agent-grid">
                {agentResults.agents.map((agent) => (
                  <article className="panel agent-card" key={agent.agentName}>
                    <div className="agent-card-heading">
                      <div>
                        <p className="eyebrow">AGENT</p>
                        <h3>
                          {agent.agentName === "technical"
                            ? "Technical Agent"
                            : agent.agentName === "options"
                              ? "Options Agent"
                              : agent.agentName}
                        </h3>
                      </div>
                      <span className={`agent-status status-${agent.status}`}>
                        {agent.status}
                      </span>
                    </div>

                    <h4>Findings</h4>
                    {agent.findings?.length ? (
                      <ul className="agent-list">
                        {agent.findings.map((finding, index) => (
                          <li key={`${agent.agentName}-finding-${index}`}>
                            {finding}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">No findings returned.</p>
                    )}

                    <h4>Metrics</h4>
                    {Object.keys(agent.metrics || {}).length ? (
                      <dl className="agent-metrics">
                        {Object.entries(agent.metrics).map(([key, value]) => (
                          <div key={key}>
                            <dt>{key.replace(/([A-Z])/g, " $1")}</dt>
                            <dd>
                              {typeof value === "number"
                                ? formatNumber(value, 4)
                                : String(value)}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="muted">No metrics returned.</p>
                    )}

                    {agent.warnings?.length > 0 && (
                      <>
                        <h4>Notes and warnings</h4>
                        <ul className="agent-list agent-warnings">
                          {agent.warnings.map((warning, index) => (
                            <li key={`${agent.agentName}-warning-${index}`}>
                              {warning}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>

        
          <section className="section-block">
            <div className="section-heading">
              <div>
                <p className="eyebrow">AI INTERPRETATION</p>
                <h2>Analysis summary</h2>
              </div>
            </div>

            <div className="panel ai-panel">
              {aiLoading && (
                <p className="muted">Generating an explanation from the latest results…</p>
              )}

              {aiFailed && (
                <div className="error-message" role="alert">
                  The written summary could not be generated. The calculated sections above are unaffected.
                </div>
              )}

              {aiExplanation && (
                <>
                  {aiExplanation.summary && (
                    <div className="ai-section">
                      <h3>Summary</h3>
                      <p>{aiExplanation.summary}</p>
                    </div>
                  )}
                  {aiExplanation.outlook && (
                    <div className="ai-section">
                      <h3>Outlook interpretation</h3>
                      <p>{aiExplanation.outlook}</p>
                    </div>
                  )}
                  {!aiExplanation.summary && !aiExplanation.outlook && (
                    <pre className="raw-response">
                      {JSON.stringify(aiExplanation, null, 2)}
                    </pre>
                  )}
                </>
              )}

              {!aiLoading && !aiFailed && !aiExplanation && (
                <p className="muted">
                  No AI explanation is available yet.
                </p>
              )}
            </div>
          </section>

          <footer className="disclaimer">
            <strong>Important:</strong> This dashboard provides indicator-based
            analysis and theoretical option values, not guaranteed forecasts or
            investment advice. Black–Scholes assumptions may differ from actual
            market conditions. The broader market outlook uses the selected
            benchmark ticker.
          </footer>
        </>
      )}

      {!hasResults && !loading && (
        <section className="empty-state">
          <div className="empty-icon">↗</div>
          <h2>Your analysis will appear here</h2>
          <p>
            Enter a stock ticker, benchmark, strike, expiry, and risk-free rate,
            then select Analyze.
          </p>
        </section>
      )}
      </div>
    </div>
  );
}

export default App;