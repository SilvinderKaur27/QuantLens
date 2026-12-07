import { useState } from "react";
import { sentAs, fmtDate, assumptionSummary } from "../lib/format.js";

const ASSUMPTIONS = [
  { key: "strike", label: "Strike (₹)" },
  { key: "days", label: "Days to expiry" },
  { key: "rate", label: "Risk-free rate (%)" },
];

function Field({ id, label, value, onChange, error, text, style, hint }) {
  return (
    <div className="qv-field" style={style}>
      <label className="qv-l" htmlFor={`qv-${id}`}>{label}</label>
      <input
        id={`qv-${id}`} className="qv-in" type="text" inputMode={text ? "text" : "decimal"}
        value={value} autoComplete="off" spellCheck={false}
        aria-invalid={error ? "true" : undefined} aria-describedby={error ? `qv-err-${id}` : hint ? `qv-hint-${id}` : undefined}
        onChange={(e) => onChange(id, e.target.value)}
      />
      {error && <span id={`qv-err-${id}`} className="qv-ferr" role="alert">{error}</span>}
      {!error && hint && <span id={`qv-hint-${id}`} className="qv-hint">{hint}</span>}
    </div>
  );
}

/** Compact control bar: ticker, benchmark and the Analyze button; model assumptions fold away. */
export default function TopBar({ values, onChange, onSubmit, loading, errors = {}, status }) {
  const [open, setOpen] = useState(false);
  const rateSent = sentAs(values.rate);
  const hasAssumptionError = ASSUMPTIONS.some((f) => errors[f.key]);
  const expanded = open || hasAssumptionError; // errors must never hide inside a collapsed panel
  const emptyTicker = values.ticker.trim() === "";
  return (
    <section className="qv-c qv-bar" aria-label="Analysis inputs">
      <form onSubmit={onSubmit} noValidate>
        <div className="qv-bar-row">
          <Field id="ticker" label="Stock ticker" value={values.ticker} onChange={onChange} error={errors.ticker} text style={{ flex: "2 1 200px" }} />
          <Field id="marketTicker" label="Benchmark" value={values.marketTicker} onChange={onChange} error={errors.marketTicker} text style={{ flex: "1.4 1 150px" }} />
          <button type="submit" className="qv-btn" disabled={loading || emptyTicker} aria-busy={loading ? "true" : undefined}>
            {loading ? <><span className="qv-spin" aria-hidden="true" />Analyzing{"…"}</> : <>Analyze {"→"}</>}
          </button>
        </div>
        <div id="qv-assump" className="qv-assump" hidden={!expanded} role="group" aria-label="Model assumptions">
          {ASSUMPTIONS.map((f) => (
            <Field key={f.key} id={f.key} label={f.label} value={values[f.key]} onChange={onChange} error={errors[f.key]}
              hint={f.key === "rate" ? `Assumption · ${rateSent === null ? "enter a number" : `sent as ${rateSent}`}` : undefined} />
          ))}
        </div>
      </form>
      <div className="qv-bar-sub">
        <button type="button" className="qv-tog" aria-expanded={expanded} aria-controls="qv-assump" onClick={() => setOpen(!open)}>
          <svg width="10" height="10" viewBox="0 0 12 12" aria-hidden="true"><path d="M4 2 8 6 4 10" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
          Model assumptions
        </button>
        <span className="qv-sum">{assumptionSummary(values)}</span>
        <div className="qv-status">
          {status?.pair && <span className="qv-m" style={{ fontSize: 12 }}>{status.pair}</span>}
          {status?.date && <span>Latest close {fmtDate(status.date)}, not a live quote</span>}
          {status?.agents && <span className={`qv-pv ${status.agents.ran === status.agents.total ? "qv-bull" : "qv-amb"}`}>{"●"} {status.agents.ran} of {status.agents.total} agents ran</span>}
          {status?.conflicts !== null && status?.conflicts !== undefined && <span className="qv-pv qv-neu">{status.conflicts} {status.conflicts === 1 ? "conflict" : "conflicts"}</span>}
          <span>Rate is an assumption{rateSent === null ? "" : `, sent as ${rateSent}`}</span>
        </div>
      </div>
    </section>
  );
}
