import { Section, CalcBadge, StatusChip } from "./ui.jsx";
import { Check, Warn, Chevron } from "./icons.jsx";
import { agentRows } from "../lib/agentsModel.js";

export default function AgentStatus({ agentResults, loading, failed }) {
  const rows = agentResults ? agentRows(agentResults) : [];
  return (
    <Section id="agents" num="10" title="Agent status" sub="Six agents. Details collapsed by default." badges={<CalcBadge />}>
      {loading && <p className="muted-p" role="status">Running the six agents{"\u2026"}</p>}
      {failed && <p className="muted-p" role="alert">The agent analysis could not be completed. The sections above are unaffected.</p>}
      <div className="agent-list">
        {rows.map((r) => (
          <details className="agent" key={r.id}>
            <summary>
              <Chevron />
              <div className="agent-name"><div className="agent-title">{r.title}</div><div className="agent-id">{r.id}</div></div>
              <StatusChip tone={r.status.tone} icon={r.status.tone === "ok" ? <Check /> : <Warn size={11} />}>{r.status.text}</StatusChip>
              <div className="agent-line">{r.line}</div>
              {!r.missing && <div className="agent-counts">{r.counts}</div>}
            </summary>
            <div className="agent-detail">
              <div className="agent-h">Findings</div>
              {r.findings.length ? <ul>{r.findings.map((f, i) => <li key={i}>{f}</li>)}</ul> : <p>No findings were returned.</p>}
              {r.warnings.length > 0 && (<><div className="agent-h">Warnings</div><ul>{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></>)}
              {r.metricNames?.length > 0 && <div>Metrics reported: {r.metricNames.join(", ")}.</div>}
            </div>
          </details>
        ))}
      </div>
    </Section>
  );
}
