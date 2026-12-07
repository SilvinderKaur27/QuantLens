// Views that have not been restyled yet. They render the existing components unchanged (same data,
// same labels) on a light panel, so nothing is lost while the redesign proceeds one view at a time.
import ConfidenceOutlook from "../ConfidenceOutlook.jsx";
import NewsSection from "../NewsSection.jsx";
import AgentStatus from "../AgentStatus.jsx";
import AnalysisSummary from "../AnalysisSummary.jsx";
import EvidencePage from "../EvidencePage.jsx";
import {
  Underlying, TechnicalDetail, OptionsSection, ScenariosSection, MarketRiskSection, FundamentalsSection, ConflictsSection,
} from "../Sections.jsx";

export default function Legacy({ view, data, agents, agentResults, agentsLoading, agentsFailed, aiExplanation, aiLoading, aiFailed }) {
  let body;
  switch (view) {
    case "technical": body = (<><ConfidenceOutlook data={data} /><Underlying data={data} /><TechnicalDetail data={data} /></>); break;
    case "options": body = <OptionsSection data={data} />; break;
    case "scenario": body = <ScenariosSection data={data} riskAgent={agents.get("riskScenario")} />; break;
    case "risk": body = <MarketRiskSection data={data} agent={agents.get("marketRisk")} stockLabel={data.stockOutlook?.label} />; break;
    case "fundamentals": body = <FundamentalsSection agent={agents.get("fundamental")} />; break;
    case "news": body = (<><NewsSection agent={agents.get("news")} loading={agentsLoading} /><ConflictsSection agentResults={agentResults} loading={agentsLoading} /></>); break;
    case "agents": body = <AgentStatus agentResults={agentResults} loading={agentsLoading} failed={agentsFailed} />; break;
    case "synthesis": body = <AnalysisSummary agentResults={agentResults} explanation={aiExplanation} aiLoading={aiLoading} aiFailed={aiFailed} />; break;
    default: body = null;
  }
  return <div className="qv-legacy ql"><div className="ql-page">{body}</div></div>;
}

export function LegacyMethod() {
  return <div className="qv-legacy ql"><div className="ql-page"><EvidencePage /></div></div>;
}
