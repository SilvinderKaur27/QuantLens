import { Warn } from "./icons.jsx";
import { EXAMPLES, sentAs } from "../lib/format.js";

const FIELDS = [
  { key: "ticker", label: "Stock ticker", flex: 2.2, text: true },
  { key: "marketTicker", label: "Benchmark ticker", flex: 1.5, text: true },
  { key: "strike", label: "Option strike (\u20B9)", flex: 1.4 },
  { key: "days", label: "Days to expiry", flex: 1.2 },
  { key: "rate", label: "Risk-free rate (%)", flex: 1.4 },
];

export default function InputBar({ values, onChange, onSubmit, loading, errors = {} }) {
  const rateSent = sentAs(values.rate);
  return (
    <form className="card inputs" aria-label="Inputs" onSubmit={onSubmit} noValidate>
      <div className="inputs-row">
        {FIELDS.map((f) => {
          const err = errors[f.key];
          return (
            <div className="field" style={{ flex: `${f.flex} 1 130px` }} key={f.key}>
              <label htmlFor={`in-${f.key}`}>{f.label}</label>
              <input
                id={`in-${f.key}`}
                type="text"
                inputMode={f.text ? "text" : "decimal"}
                value={values[f.key]}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={err ? "true" : undefined}
                aria-describedby={err ? `err-${f.key}` : f.key === "rate" ? "hint-rate" : undefined}
                className={err ? "input input-bad" : "input"}
                onChange={(e) => onChange(f.key, e.target.value)}
              />
              {err && <span id={`err-${f.key}`} className="field-err" role="alert"><Warn size={12} />{err}</span>}
              {f.key === "rate" && !err && (
                <span id="hint-rate" className="field-hint">
                  Assumption · {rateSent === null ? "enter a number" : `sent as ${rateSent}`}
                </span>
              )}
            </div>
          );
        })}
        <div className="field-btn">
          <button type="submit" className="btn" disabled={loading}>{loading ? "Analyzing\u2026" : "Analyze"}</button>
        </div>
      </div>
      <div className="examples">
        <span className="examples-label">Example NSE tickers</span>
        {EXAMPLES.map((t) => (
          <button type="button" key={t} className="pill" onClick={() => onChange("ticker", t)} disabled={loading}>{t}</button>
        ))}
      </div>
    </form>
  );
}

