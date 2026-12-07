import { VIEWS } from "../lib/views.js";

export function BrandMark() {
  return (
    <svg width="34" height="34" viewBox="0 0 34 34" role="img" aria-label="QuantLens logo">
      <rect width="34" height="34" rx="9" fill="#EE6A3C" />
      <circle cx="15" cy="15" r="6.5" fill="none" stroke="#161616" strokeWidth="2" />
      <path d="M20 20l5 5" stroke="#161616" strokeWidth="2" strokeLinecap="round" />
      <path d="M11.5 16.5l2.5-2.5 2 1.5 2.5-3" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Fixed sidebar. It stays on every view; the active item is the orange pill. */
export default function Sidebar({ view, onSelect }) {
  return (
    <nav className="qv-side" aria-label="Views">
      <div className="qv-brand">
        <BrandMark />
        <div><h1>QuantLens</h1><div>Market intelligence</div></div>
      </div>
      <div>
        <div className="qv-menu-l">Menu</div>
        <div className="qv-nav">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className="qv-nv" aria-current={view === v.id ? "page" : undefined} onClick={() => onSelect(v.id)}>
              <span>{v.num}</span>{v.label}
            </button>
          ))}
        </div>
      </div>
      <div className="qv-pledge">
        <b>Python calculates.</b>
        <b>The AI only explains.</b>
        <p>Every figure is computed by the analytics service. Gemini writes words around it and is checked against it.</p>
      </div>
      <div className="qv-edu">Educational tool<br />MCP511 {"·"} PEC Chandigarh</div>
    </nav>
  );
}
