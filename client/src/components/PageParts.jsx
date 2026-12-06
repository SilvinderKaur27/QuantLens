import { useEffect, useState } from "react";
import { StatusChip, Card } from "./ui.jsx";
import { Check, Clock, Dashed, Warn } from "./icons.jsx";
import { fmtDate } from "../lib/format.js";

const LINKS = [
  ["verdict", "Verdict"], ["under", "Underlying"], ["opt", "Options"], ["scen", "Scenarios"], ["risk", "Market risk"],
  ["fund", "Fundamentals"], ["news", "News"], ["agents", "Agents"], ["summary", "Summary"],
];

export function SectionNav({ ticker, marketTicker, lastDate }) {
  return (
    <div className="secnav">
      <span><strong>{ticker}</strong> vs {marketTicker}{lastDate ? ` · latest close ${fmtDate(lastDate)}` : ""}</span>
      <span className="secnav-links">{LINKS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}</span>
    </div>
  );
}

export function Footer() {
  return (
    <footer className="foot">
      <div className="foot-main">
        <strong>For education only.</strong> Theoretical Black-Scholes values · Latest close, not a live quote · Fundamentals are a
        latest snapshot · News is headline and snippet only. Nothing here is investment advice, a recommendation or a prediction.
        Numbers are calculated in Python; the AI only explains them.
      </div>
      <div className="foot-small">QuantLens · Silvider Kaur · PEC Chandigarh · MCP511</div>
    </footer>
  );
}

export function EmptyState() {
  return (
    <Card className="empty">
      <h2>Enter a ticker and press Analyze</h2>
      <p>QuantLens will show indicator analysis, Black-Scholes values and Greeks, price-shock scenarios, market risk,
        fundamentals and news for the stock you choose.</p>
      <ol>
        <li>Pick a stock and a benchmark.</li>
        <li>Set the strike, days to expiry and the risk-free rate assumption.</li>
        <li>Press Analyze. Calculated sections appear first.</li>
      </ol>
    </Card>
  );
}

const ROW = {
  done: { tone: "ok", icon: <Check />, text: "Completed" },
  run: { tone: "run", icon: <Clock size={11} />, text: "Running" },
  wait: { tone: "wait", icon: null, text: "Waiting" },
  fail: { tone: "warn", icon: <Warn size={11} />, text: "Unavailable" },
};

/** Seconds since `since` (ms epoch), ticking once a second while mounted. */
function useElapsed(since) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [since]);
  return Math.max(0, Math.round((now - since) / 1000));
}

export function ProgressCard({ ticker, since, calc, agents, ai }) {
  const secs = useElapsed(since);
  const rows = [
    { name: "Calculated sections", note: calc === "done" ? "Sections 02 to 08 ready" : "Fetching prices, indicators, options and benchmark", state: calc },
    { name: "Agents", note: agents === "done" ? "Six agents finished" : agents === "wait" ? "Starts after the calculated sections" : agents === "fail" ? "The agent analysis could not be completed" : "Running the six agents", state: agents },
    { name: "AI interpretation", note: ai === "wait" ? "Starts when the agents finish" : ai === "done" ? "Summary ready" : ai === "fail" ? "Rule-based summary shown" : "Writing the summary", state: ai },
  ];
  return (
    <Card className="progress" role="status" aria-live="polite">
      <div className="progress-head"><Clock size={16} />Analyzing {ticker} · {secs} s elapsed</div>
      <p className="muted-p">Calculated sections are shown as soon as they are ready. The AI step can take up to 25 s.</p>
      {rows.map((r) => (
        <div className="progress-row" key={r.name}>
          <div><div className="progress-name">{r.name}</div><div className="progress-note">{r.note}</div></div>
          <StatusChip tone={ROW[r.state].tone} icon={ROW[r.state].icon ?? <Dashed size={11} />}>{ROW[r.state].text}</StatusChip>
        </div>
      ))}
    </Card>
  );
}

export function Skeleton() {
  return <div className="skeleton" aria-hidden="true"><span /><span /><span /></div>;
}

/** Calm, local failure card. `failure` is one of the fixed messages from lib/safeError.js. */
export function FailureCard({ failure, onRetry, disabled }) {
  return (
    <div className="fail" role="alert">
      <div className="fail-title"><Warn size={18} />{failure.title}</div>
      <p>{failure.body}</p>
      <button type="button" className="btn" onClick={onRetry} disabled={disabled}>Retry</button>
    </div>
  );
}
