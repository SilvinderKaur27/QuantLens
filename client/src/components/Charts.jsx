import { CHART, PAYOFF } from "../lib/sectionsModel.js";

const INK = "var(--tx)", MUTED = "var(--tx2)", GRID = "var(--bd)", GREEN = "var(--acc)";

/** Closing prices (last sessions) with the latest SMA50 as a dashed reference line. */
export function PriceChart({ chart, ticker, closeText, smaText }) {
  if (!chart) return null;
  const { w, h, left, right, bottom } = CHART;
  // keep the two right-hand labels from overlapping
  const smaY = chart.smaY === null ? null : Math.abs(chart.smaY - chart.closeY) < 14 ? chart.closeY - 14 : chart.smaY;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" style={{ display: "block" }}
      aria-label={`Line chart of the last ${chart.sessions} closing prices in rupees for ${ticker}, ${chart.from} to ${chart.to}. Latest close ${closeText}${smaText ? `, SMA50 ${smaText}` : ""}.`}>
      {chart.yTicks.map((t) => (
        <g key={t.label}><line x1={left} x2={right} y1={t.y} y2={t.y} stroke={GRID} />
          <text x={left - 8} y={t.y + 4} textAnchor="end" fontSize="12" fill={MUTED}>{t.label}</text></g>
      ))}
      <line x1={left} x2={right} y1={bottom} y2={bottom} stroke={MUTED} />
      {chart.months.map((m) => (
        <g key={m.label + m.x}><line x1={m.x} x2={m.x} y1={bottom} y2={bottom + 5} stroke={MUTED} />
          <text x={m.x} y={bottom + 19} textAnchor="middle" fontSize="12" fill={MUTED}>{m.label}</text></g>
      ))}
      {chart.smaY !== null && <line x1={left} x2={right} y1={chart.smaY} y2={chart.smaY} stroke={GREEN} strokeWidth="2" strokeDasharray="6 4" />}
      <polyline points={chart.points} fill="none" stroke={INK} strokeWidth="2" />
      <text x={right + 8} y={chart.closeY + 4} fontSize="12" fontWeight="600" fill={INK}>Close {chart.closeLabel}</text>
      {smaY !== null && <text x={right + 8} y={smaY + 4} fontSize="12" fontWeight="600" fill={GREEN}>SMA50 {chart.smaLabel}</text>}
      <text x={left} y="10" fontSize="12" fill={MUTED}>Price (₹)</text>
      <text x={(left + right) / 2} y={h - 4} textAnchor="middle" fontSize="12" fill={MUTED}>Session date, last {chart.sessions} sessions</text>
    </svg>
  );
}

/** Payoff at expiry, premium included, for a long call and a long put. */
export function PayoffChart({ chart, ticker }) {
  if (!chart) return null;
  const { w, h, left, right, top, bottom } = PAYOFF;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" role="img" style={{ display: "block" }}
      aria-label={`Payoff at expiry per share for a long call and a long put on ${ticker}, premium included. Open circles mark the breakevens.`}>
      {chart.yTicks.map((t) => (
        <g key={t.label}><line x1={left} x2={right} y1={t.y} y2={t.y} stroke={t.label === "0" ? MUTED : GRID} />
          <text x={left - 8} y={t.y + 4} textAnchor="end" fontSize="12" fill={MUTED}>{t.label}</text></g>
      ))}
      {chart.xTicks.map((t) => (
        <g key={t.label}><line x1={t.x} x2={t.x} y1={bottom} y2={bottom + 5} stroke={MUTED} />
          <text x={t.x} y={bottom + 19} textAnchor="middle" fontSize="12" fill={MUTED}>{t.label}</text></g>
      ))}
      <line x1={chart.spotX} x2={chart.spotX} y1={top} y2={bottom} stroke={MUTED} strokeDasharray="2 3" />
      <text x={chart.spotX + 6} y={top - 6} fontSize="12" fill={MUTED}>Spot {chart.spotLabel}</text>
      <polyline points={chart.put} fill="none" stroke={INK} strokeWidth="2" strokeDasharray="6 4" />
      <polyline points={chart.call} fill="none" stroke={GREEN} strokeWidth="2.5" />
      <circle cx={chart.callBE.x} cy={chart.callBE.y} r="4.5" fill="var(--card)" stroke={GREEN} strokeWidth="2" />
      <circle cx={chart.putBE.x} cy={chart.putBE.y} r="4.5" fill="var(--card)" stroke={INK} strokeWidth="2" />
      <text x={left} y="14" fontSize="12" fill={MUTED}>Profit / loss per share (₹)</text>
      <text x={(left + right) / 2} y={h - 6} textAnchor="middle" fontSize="12" fill={MUTED}>Underlying price at expiry (₹)</text>
    </svg>
  );
}
