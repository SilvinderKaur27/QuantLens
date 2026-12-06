import { Up, Down, Dot, Dashed, Check, Square, Diamond, Lines, Clock, Warn } from "./icons.jsx";

const VOTE = {
  bullish: { cls: "chip chip-bull", icon: <Up />, text: "Bullish" },
  bearish: { cls: "chip chip-bear", icon: <Down />, text: "Bearish" },
  neutral: { cls: "chip chip-neutral", icon: <Dot />, text: "Neutral" },
  none: { cls: "chip chip-neutral", icon: <Dashed />, text: "Not available" },
};

/** Bullish / Bearish / Neutral / Not available chip. size "lg" is the big label next to the score. */
export function VoteChip({ vote, size = "sm", text }) {
  const v = VOTE[vote] || VOTE.none;
  return <span className={`${v.cls}${size === "lg" ? " chip-lg" : ""}`}>{v.icon}{text ?? v.text}</span>;
}

/** Small status chip: tone ok | warn | run | wait | fail | muted. */
export function StatusChip({ tone = "muted", icon, children }) {
  return <span className={`chip chip-${tone}`}>{icon}{children}</span>;
}

/** "Calculated · Python" label shown at the right of every calculated section. */
export function CalcBadge() {
  return <span className="badge badge-calc"><Square />Calculated · Python</span>;
}
export function AiBadge({ children = "AI interpretation · Gemini, validated" }) {
  return <span className="badge badge-ai"><Diamond />{children}</span>;
}
export function RuleBadge({ children = "Rule-based summary" }) {
  return <span className="badge badge-rule"><Lines />{children}</span>;
}

export function Section({ id, num, title, sub, badges, children }) {
  return (
    <section aria-labelledby={`h-${id}`}>
      <div id={id} className="sec-head">
        <span className="sec-num">{num}</span>
        <h2 id={`h-${id}`}>{title}</h2>
        {sub && <span className="sec-sub">{sub}</span>}
        {badges && <span className="sec-badges">{badges}</span>}
      </div>
      {children}
    </section>
  );
}

export function Card({ className = "", children, ...rest }) {
  return <div className={`card ${className}`} {...rest}>{children}</div>;
}

export function Eyebrow({ children }) {
  return <div className="eyebrow">{children}</div>;
}

export function Note({ children, tone = "warn", role = "note" }) {
  return <div role={role} className={`note note-${tone}`}><Warn />{children}</div>;
}

export function Stat({ label, value, unit, note }) {
  return (
    <div className="stat">
      <div className="eyebrow">{label}</div>
      <div className="stat-value">{value}{unit && <span className="stat-unit">{unit}</span>}</div>
      {note && <div className="stat-note">{note}</div>}
    </div>
  );
}

export { Check, Clock };
