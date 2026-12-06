import { useState } from "react";
import "./ql.css";
import { API_BASE, fetchJSON, percentToDecimal } from "./api";
import { parseInput } from "./lib/format.js";
import { describeError, SAFE } from "./lib/safeError.js";
import { latestPrice } from "./lib/sectionsModel.js";
import { byId } from "./lib/agentsModel.js";
import Header from "./components/Header.jsx";
import InputBar from "./components/InputBar.jsx";
import ConfidenceOutlook from "./components/ConfidenceOutlook.jsx";
import { Note } from "./components/ui.jsx";
import NewsSection from "./components/NewsSection.jsx";
import AgentStatus from "./components/AgentStatus.jsx";
import AnalysisSummary from "./components/AnalysisSummary.jsx";
import {
  Underlying, TechnicalDetail, OptionsSection, ScenariosSection, MarketRiskSection, FundamentalsSection, ConflictsSection,
} from "./components/Sections.jsx";
import EvidencePage from "./components/EvidencePage.jsx";
import { SectionNav, Footer, EmptyState, ProgressCard, Skeleton, FailureCard } from "./components/PageParts.jsx";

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
  const [page, setPage] = useState("analyze");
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
  const view = data ? { ...data, stockPrice } : null;
  const busy = loading || agentsLoading || aiLoading;
  const stage = {
    calc: loading ? "run" : "done",
    agents: agentsLoading ? "run" : agentResults ? "done" : agentsFailed ? "fail" : "wait",
    ai: aiLoading ? "run" : aiExplanation ? "done" : aiFailed ? "fail" : "wait",
  };

  return (
    <div className="ql">
      <div className="ql-page">
        <Header page={page} onNavigate={setPage} />

        {page === "evidence" ? <EvidencePage /> : (
          <>
          <Note>Theoretical Black-Scholes values · Latest close, not a live quote · Fundamentals are a latest snapshot · News is headline and snippet only</Note>

          <InputBar values={values} onChange={setValue} onSubmit={handleAnalyze} loading={loading} errors={fieldErrors} />

          {failure && <FailureCard failure={failure} onRetry={handleAnalyze} disabled={loading} />}

          {busy && <ProgressCard ticker={values.ticker.trim().toUpperCase()} since={startedAt} {...stage} />}
          {loading && !hasResults && <Skeleton />}

          {!view && !busy && !failure && <EmptyState />}

          {hasResults && view && (
            <>
              <SectionNav ticker={view.ticker} marketTicker={view.marketTicker} lastDate={view.trend?.lastBarDate} />
              <ConfidenceOutlook data={view} />
              <Underlying data={view} />
              <TechnicalDetail data={view} />
              <OptionsSection data={view} />
              <ScenariosSection data={view} riskAgent={agents.get("riskScenario")} />
              <MarketRiskSection data={view} agent={agents.get("marketRisk")} stockLabel={view.stockOutlook?.label} />
              <FundamentalsSection agent={agents.get("fundamental")} />
              <NewsSection agent={agents.get("news")} loading={agentsLoading} />
              <AgentStatus agentResults={agentResults} loading={agentsLoading} failed={agentsFailed} />
              <ConflictsSection agentResults={agentResults} loading={agentsLoading} />
              <AnalysisSummary agentResults={agentResults} explanation={aiExplanation} aiLoading={aiLoading} aiFailed={aiFailed} />
            </>
          )}
          </>
        )}

        <Footer />
      </div>
    </div>
  );
}

export default App;
