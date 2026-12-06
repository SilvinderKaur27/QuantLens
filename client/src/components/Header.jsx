import { Logo } from "./icons.jsx";

const PAGES = [
  { id: "analyze", label: "Analyze" },
  { id: "evidence", label: "Evidence" },
];

export default function Header({ page, onNavigate }) {
  return (
    <header className="hdr">
      <a className="brand" href="/" onClick={(e) => { e.preventDefault(); onNavigate("analyze"); }} aria-label="QuantLens home">
        <Logo />
        <span className="brand-name">QuantLens</span>
      </a>
      <nav aria-label="Pages" className="nav">
        {PAGES.map((p) => (
          <a
            key={p.id}
            href={`#${p.id}`}
            className={page === p.id ? "nav-link nav-active" : "nav-link"}
            aria-current={page === p.id ? "page" : undefined}
            onClick={(e) => { e.preventDefault(); onNavigate(p.id); }}
          >{p.label}</a>
        ))}
        <span className="nav-link nav-off">Method <span className="nav-small">(P2)</span></span>
      </nav>
      <div className="hdr-right">Educational tool · MCP511 · PEC Chandigarh</div>
    </header>
  );
}
