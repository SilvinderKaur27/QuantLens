import { Section, AiBadge, RuleBadge, StatusChip, Card } from "./ui.jsx";
import { Check, Chevron, Clock, Dashed } from "./icons.jsx";
import { summaryRows, limitations, summaryMode } from "../lib/agentsModel.js";
import { scrub } from "../lib/safeError.js";

const FALLBACK_REASON = "The AI step was not available; a rule-based summary is shown.";

export default function AnalysisSummary({ agentResults, explanation, aiLoading, aiFailed }) {
  const mode = summaryMode({ loading: aiLoading, failed: aiFailed, explanation });
  const rows = agentResults ? summaryRows(agentResults) : [];
  const llm = mode === "llm";
  const items = limitations(agentResults, llm ? explanation?.outlook : null);
  return (
    <Section id="summary" num="12" title="Analysis summary" sub="Structured, not a paragraph">
      <Card className="summary-card">
        <div className="summary-top">
          {mode === "pending" && <StatusChip tone="run" icon={<Clock />}>Writing the AI interpretation{"\u2026"}</StatusChip>}
          {llm && <>
            <AiBadge />
            <StatusChip tone="ok" icon={<Check />}>Numbers verified: every figure matches the calculated values</StatusChip>
            <span className="muted-s">Python calculated. The AI only explains.</span>
          </>}
          {(mode === "fallback" || mode === "none") && <>
            <RuleBadge />
            <StatusChip tone="muted" icon={<Dashed size={11} />}>Numbers verified: not applicable, no AI text</StatusChip>
          </>}
        </div>
        {mode === "fallback" && <div className="reason" role="status"><Clock size={16} />{FALLBACK_REASON}</div>}
        {llm && explanation?.summary && (
          <div className="sum-row"><div className="sum-k">AI overview</div><div className="sum-v">{scrub(explanation.summary)}</div></div>
        )}
        {rows.map((r) => (
          <div className="sum-row" key={r.key}><div className="sum-k">{r.title}</div><div className="sum-v">{r.text}</div></div>
        ))}
        {rows.length === 0 && mode !== "pending" && <p className="muted-p">No summary is available yet. Run an analysis to see one.</p>}
        <details className="limits">
          <summary><Chevron />Limitations</summary>
          <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
        </details>
      </Card>
    </Section>
  );
}
