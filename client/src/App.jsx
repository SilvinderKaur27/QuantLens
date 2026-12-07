import { useState } from "react";
import "./ql.css";
import { API_BASE, fetchJSON, percentToDecimal } from "./api";
import { parseInput } from "./lib/format.js";
import { describeError, SAFE } from "./lib/safeError.js";
import { latestPrice } from "./lib/sectionsModel.js";
import { byId } from "./lib/agentsModel.js";
import "./qv.css";
import { summaryMode } from "./lib/agentsModel.js";
import { readTheme, saveTheme } from "./lib/theme.js";
import { agentCheck } from "./lib/overviewModel.js";
import Sidebar from "./components/Sidebar.jsx";
import TopBar from "./components/TopBar.jsx";
import AppHeader from "./components/AppHeader.jsx";
import Overview from "./components/views/Overview.jsx";
import Legacy, { LegacyMethod } from "./components/views/Legacy.jsx";
import { EmptyState, ProgressCard, Skeleton, FailureCard } from "./components/PageParts.jsx";

const DEFAULT_TICKER = "RELIANCE.NS";
const DEFAULT_MARKET_TICKER = "^NSEI";

// Same unwrapping as before: the endpoints return either the object or a wrapper around it.
const unwrapTrend = (raw) => raw?.trend ?? raw?.data ?? raw ?? {};
const unwrapStock = (raw) => raw?.stock ?? raw?.data ?? raw ?? {};

function App() {
  const [values, setValues] = useState({
    ticker: DEFAULT_TICKER, marketTicker: DEFAULT_MARKET_TICKER, strike: "1400", days: "30", rate: "5",
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [failure, setFailure] = useState(null);
  const [view, setView] = useState("overview");
  const [theme, setTheme] = useState(readTheme);
  const chooseTheme = (t) => { setTheme(t); saveTheme(t); };
  const [startedAt, setStartedAt] = useState(0);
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
    setStartedAt(Date.now());
    setAgentResults(null);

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

  const agents = byId(agentResults);
  const stockPrice = data ? latestPrice(data.stock, data.trend) : null;
  const dataView = data ? { ...data, stockPrice } : null;
  const busy = loading || agentsLoading || aiLoading;
  const stage = {
    calc: loading ? "run" : "done",
    agents: agentsLoading ? "run" : agentResults ? "done" : agentsFailed ? "fail" : "wait",
    ai: aiLoading ? "run" : aiExplanation ? "done" : aiFailed ? "fail" : "wait",
  };
  const check = agentCheck(agentResults);
  const status = dataView && hasResults ? {
    pair: `${dataView.ticker} vs ${dataView.marketTicker}`, date: dataView.trend?.lastBarDate,
    agents: check ? { ran: check.ran, total: check.total } : null, conflicts: check ? check.conflicts : null,
  } : null;
  const aiMode = summaryMode({ loading: aiLoading, failed: aiFailed, explanation: aiExplanation });

  return (
    <div className="qv" data-theme={theme}>
      <Sidebar view={view} onSelect={setView} />
      <main className="qv-main">
        <AppHeader view={view} theme={theme} onTheme={chooseTheme} />
        <TopBar values={values} onChange={setValue} onSubmit={handleAnalyze} loading={loading} errors={fieldErrors} status={status} />

        {view === "method" ? <LegacyMethod /> : (
          <>
            {failure && <div className="qv-legacy ql"><FailureCard failure={failure} onRetry={handleAnalyze} disabled={loading} /></div>}
            {busy && <div className="qv-legacy ql"><ProgressCard ticker={values.ticker.trim().toUpperCase()} since={startedAt} {...stage} /></div>}
            {loading && !hasResults && <div className="qv-legacy ql"><Skeleton /></div>}
            {!dataView && !busy && !failure && <div className="qv-legacy ql"><EmptyState /></div>}
            {hasResults && dataView && (view === "overview"
              ? <Overview data={dataView} agentResults={agentResults} agentsLoading={agentsLoading} agentsFailed={agentsFailed} aiMode={aiMode} onOpen={setView} />
              : <Legacy view={view} data={dataView} agents={agents} agentResults={agentResults} agentsLoading={agentsLoading}
                  agentsFailed={agentsFailed} aiExplanation={aiExplanation} aiLoading={aiLoading} aiFailed={aiFailed} />)}
          </>
        )}

        <div className="qv-foot-edu">
          <b>For education only.</b> Theoretical Black-Scholes values {"·"} Latest close, not a live quote {"·"} Fundamentals are a latest snapshot {"·"} News is headline and snippet only.
          Nothing here is investment advice, a recommendation or a prediction. QuantLens {"·"} Silvinder Kaur {"·"} PEC Chandigarh {"·"} MCP511
        </div>
      </main>
    </div>
  );
}

export default App;
