import { Section, CalcBadge, Card, VoteChip, Note } from "./ui.jsx";
import { buildVoteRows, missingBanner, voteSummary, SCORE_NOTE } from "../lib/outlookModel.js";

function OutlookCard({ role, ticker, outlook, trend, price, withPrices }) {
  const rows = buildVoteRows(outlook, trend, { price, withPrices });
  const banner = missingBanner(rows, outlook);
  const score = Number.isFinite(outlook?.score) ? outlook.score : null;
  const label = outlook?.label || "Neutral";
  const key = String(label).toLowerCase();
  return (
    <Card className="outlook-card" data-role={role}>
      <div className="outlook-who">
        <div className="eyebrow">{role}</div>
        <span className="outlook-ticker">{ticker}</span>
      </div>
      <div className="outlook-main">
        <VoteChip vote={key} size="lg" text={label} />
        <div className="score" aria-label={score === null ? "No score" : `Alignment score ${score} out of 100`}>
          <span className="score-n">{score === null ? "\u2014" : score}</span>
          <span className="score-of">/ 100</span>
        </div>
        <div className="score-note"><strong>Indicator alignment score</strong><br />{SCORE_NOTE}</div>
      </div>
      {banner && <Note tone="warn"><span><strong>{banner.lead}</strong> {banner.tail}</span></Note>}
      <div className="votes">
        {rows.map((r) => (
          <div className="vote" key={r.name}>
            <div className="vote-text">
              <div className="vote-title">{r.title}</div>
              <div className="vote-detail">{r.detail}</div>
            </div>
            <VoteChip vote={r.vote || "none"} />
          </div>
        ))}
      </div>
      {!banner && <div className="vote-summary">{voteSummary(rows, outlook)}</div>}
    </Card>
  );
}

export default function ConfidenceOutlook({ data }) {
  const price = data.stockPrice;
  return (
    <Section id="verdict" num="02" title="Confidence outlook" sub="Indicator votes behind each label" badges={<CalcBadge />}>
      <div className="two-up">
        <OutlookCard role="Stock" ticker={data.ticker} outlook={data.stockOutlook} trend={data.trend} price={price} withPrices />
        <OutlookCard role="Benchmark" ticker={data.marketTicker} outlook={data.marketOutlook} trend={data.marketTrend} withPrices={false} />
      </div>
    </Section>
  );
}
