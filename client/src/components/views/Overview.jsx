import {
  headline, dateBadge, orbChips, orb, marketCard, priceCard, agentCheck, agentList, shockBars, notes, sessionRows, SPARK,
} from "../../lib/overviewModel.js";

const Calc = ({ children = "Calculated" }) => <span className="qv-pv qv-py">{"■"} {children}</span>;
const MARK = { ok: "✓", warn: "◐", fail: "✕" };

/** Same header on every card: a 15px title on the left, an optional badge on the right. */
const Head = ({ title, children }) => <div className="qv-ch"><h3 className="qv-ct">{title}</h3>{children}</div>;

function Orb({ data }) {
  const o = orb(data.stockOutlook);
  const chips = orbChips(data.stockOutlook, data.trend, data.stockPrice);
  return (
    <div className="qv-c qv-s4 qv-o-orb qv-a qv-a1">
      <Head title="Stock outlook"><span className="qv-chip">{data.ticker}</span></Head>
      <div className="qv-orb-wrap">
        <svg className="qv-orb-svg" viewBox="0 0 240 240" role="img" aria-label={o.score === null ? "No alignment score" : `Alignment score ${o.scoreText} out of 100`}>
          <circle cx="120" cy="120" r="108" fill="var(--acc)" opacity=".07" />
          <circle cx="120" cy="120" r="92" fill="none" stroke="var(--trk)" strokeWidth="10" />
          <circle className="qv-ring" cx="120" cy="120" r="92" fill="none" stroke="var(--acc)" strokeWidth="10" strokeLinecap="round"
            pathLength="100" strokeDasharray="100" strokeDashoffset={100 - o.fill} transform="rotate(-90 120 120)" />
          <text x="120" y="132" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="44" fontWeight="500" fill="var(--tx)">{o.scoreText}</text>
          <text x="120" y="156" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="11" fill="var(--tx2)">score</text>
        </svg>
        <div className="qv-orb-label">
          <div className="qv-h">{o.label || "Not available"}</div>
          <div className="qv-sub" style={{ fontSize: 12 }}>Indicator alignment score. A heuristic, not a probability.</div>
        </div>
        <ul className="qv-votes" aria-label="Indicator votes">
          {chips.map((c) => <li key={c.key}><i className={`qv-dot-${c.tone}`} />{c.text}</li>)}
        </ul>
      </div>
    </div>
  );
}

function PriceCard({ data }) {
  const p = priceCard(data);
  const c = p.chart;
  return (
    <div className="qv-c qv-s5 qv-o-price qv-a qv-a2">
      <Head title="Latest close"><span className="qv-chip"><i className="qv-dot-acc" />{p.date} {"·"} not a live quote</span></Head>
      <div className="qv-price">
        <span className="qv-m">{p.close}</span>
        <span>{"₹"}{p.rel ? ` · ${p.rel}` : ""}</span>
      </div>
      {c ? (
        <>
          <svg className="qv-spark" viewBox={`0 0 ${SPARK.w} ${SPARK.h}`} role="img"
            aria-label={`Line of the last ${c.sessions} closing prices for ${data.ticker}, ${c.from} to ${c.to}, ending at ${c.label}${c.smaY === null ? "" : ", with a dashed line at the latest 50-session average"}.`}>
            <g stroke="var(--bd)">{c.grid.map((y) => <line key={y} x1="0" y1={y} x2={SPARK.w} y2={y} />)}</g>
            {c.smaY !== null && <line x1={SPARK.left} y1={c.smaY} x2={SPARK.right} y2={c.smaY} stroke="var(--amb)" strokeWidth="1.6" strokeDasharray="5 4" />}
            <polyline className="qv-ln" pathLength="100" fill="none" stroke="var(--acc)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" points={c.points} />
            <line x1={c.endX} y1={c.endY} x2={c.endX} y2={SPARK.bottom + 2} stroke="var(--acc)" strokeDasharray="3 4" opacity=".6" />
            <circle cx={c.endX} cy={c.endY} r="5.5" fill="var(--acc)" stroke="var(--card)" strokeWidth="2.5" />
            <rect x={Math.min(c.endX - 52, SPARK.w - 108)} y="8" width="104" height="26" rx="13" fill="var(--dk)" />
            <text x={Math.min(c.endX, SPARK.w - 56)} y="25" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="12" fill="#F3F5F2">{c.label}</text>
          </svg>
          <p className="qv-foot">Last {c.sessions} closes{c.smaY === null ? "." : "; the dashed line marks the latest SMA50."}</p>
        </>
      ) : <p className="qv-empty" style={{ margin: "14px 0" }}>The price history needed for the chart was not returned.</p>}
      <div className="qv-tiles">
        {p.tiles.map((t) => (
          <div className="qv-tile" key={t.label}><div className="qv-l">{t.label}</div><span className={`qv-m${t.neg ? " is-neg" : ""}`}>{t.value}</span></div>
        ))}
      </div>
    </div>
  );
}

function AgentCheck({ agentResults, loading, failed, onOpen }) {
  const a = agentCheck(agentResults);
  return (
    <div className="qv-c qv-dk qv-check qv-s3 qv-o-check qv-a qv-a3">
      <Head title="Agent check"><span>Rules</span></Head>
      <div className="qv-check-body">
        {a ? (
          <>
            <div className="qv-big">
              <span className="qv-m">{a.ran}/{a.total}</span>
              <p>agents ran {"·"} {a.conflicts === null ? "conflicts not reported" : `${a.conflicts} ${a.conflicts === 1 ? "conflict" : "conflicts"}`}</p>
            </div>
            <h3>Signal counts</h3>
            {a.counts.map((c) => (
              <div key={c.key}>
                <div className="qv-cnt"><span>{c.label}</span><span className="qv-m">{c.text}</span></div>
                <div className="qv-track"><div className="qv-bar-fill" style={{ width: `${c.pct}%`, background: c.key === "bull" ? "#3DD598" : c.key === "bear" ? "#FF7A86" : "#F2C14E" }} /></div>
              </div>
            ))}
            <small>Counts of agent signals. Not probabilities.</small>
          </>
        ) : (
          <p className="qv-wait" role={failed ? "alert" : "status"}>
            {loading ? "Running the six agents…" : failed ? "The agent analysis could not be completed. The calculated figures are unaffected." : "Agent results are not available yet."}
          </p>
        )}
        <button type="button" className="qv-btn" onClick={() => onOpen("synthesis")}>Open synthesis {"→"}</button>
      </div>
    </div>
  );
}

function AgentStatusCard({ agentResults, loading }) {
  const { items, done, total } = agentList(agentResults);
  return (
    <div className="qv-c qv-s6 qv-o-agents qv-a qv-a4">
      <Head title="Agent status"><span className="qv-chip">{agentResults ? `${done} of ${total} complete` : loading ? "Running" : "Not run"}</span></Head>
      {items.length === 0 && <p className="qv-empty" role="status">{loading ? "Running the six agents…" : "No agent results are available."}</p>}
      <div className="qv-list">
        {items.map((r) => (
          <div className="qv-ag" key={r.id}>
            <i className={r.tone === "ok" ? "qv-ok" : "qv-pt"}>{MARK[r.tone] || MARK.warn}</i>
            <div><b>{r.title}</b><span className="qv-ag-sub">{r.sub}</span></div>
            <em className={r.tone === "ok" ? "" : "is-warn"}>{r.status}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

function ShockCard({ data }) {
  const s = shockBars(data.options, data.strike);
  return (
    <div className="qv-c qv-s3 qv-o-shock qv-a qv-a3">
      <Head title="Call price by shock"><Calc /></Head>
      {s ? (
        <>
          <div className="qv-shock-v"><span className="qv-m">{s.baseText}</span><span>at 0%, strike {s.strike}</span></div>
          <div className="qv-bars">
            {s.bars.map((b, i) => (
              <div key={b.label} className={b.isBase ? "is-base" : ""}>
                <span className="qv-tip" style={{ bottom: `calc(${b.pct}% + 4px)` }}>{b.value}</span>
                <div className="qv-pb" style={{ height: `${b.pct}%`, animationDelay: `${0.2 + i * 0.08}s` }} />
              </div>
            ))}
          </div>
          <div className="qv-bar-l">{s.bars.map((b) => <span key={b.label} className={b.isBase ? "is-base" : ""}>{b.label}</span>)}</div>
        </>
      ) : <p className="qv-empty">Scenario prices were not returned.</p>}
    </div>
  );
}

function MarketCard({ data }) {
  const m = marketCard(data);
  const tone = m.label === "Bullish" ? "qv-bull" : m.label === "Bearish" ? "qv-bear" : "qv-neu";
  const mark = m.label === "Bullish" ? "▲ " : m.label === "Bearish" ? "▼ " : "● ";
  return (
    <div className="qv-c qv-s3 qv-o-market qv-a qv-a5">
      <Head title="Market outlook"><span className={`qv-pv ${tone}`}>{mark}{m.label || "Not available"}</span></Head>
      <div className="qv-gauge-wrap">
        <div className="qv-gauge">
          <svg viewBox="0 0 200 200" role="img" aria-label={m.score === null ? "No benchmark alignment score" : `Benchmark alignment score ${m.scoreText} of 100`}>
            <circle cx="100" cy="100" r="78" fill="none" stroke="var(--trk)" strokeWidth="12" />
            <circle className="qv-ring" cx="100" cy="100" r="78" fill="none" stroke="var(--acc)" strokeWidth="12" strokeLinecap="round"
              pathLength="100" strokeDasharray="100" strokeDashoffset={100 - m.fill} transform="rotate(-90 100 100)" />
          </svg>
          <div className="qv-gauge-n"><span className="qv-m">{m.scoreText}</span><span>{m.ticker}</span></div>
        </div>
        <p>{m.note}</p>
      </div>
    </div>
  );
}

function NotesCard({ agentResults, aiMode }) {
  const { shown, more } = notes(agentResults, { aiMode });
  return (
    <div className="qv-c qv-s12 qv-o-notes qv-a qv-a4">
      <Head title="Notes and warnings" />
      <div className="qv-notes">
        {shown.map((w) => (
          <div className="qv-ag" key={w.title}>
            <i className="qv-pt">!</i><div><b>{w.title}</b><span className="qv-ag-sub">{w.text}</span></div>
          </div>
        ))}
      </div>
      {more > 0 && <div className="qv-note-s">{more} more in Agent Findings.</div>}
    </div>
  );
}

function Sessions({ stock }) {
  const rows = sessionRows(stock);
  return (
    <div className="qv-c qv-s12 qv-o-sessions qv-a qv-a5">
      <Head title="Recent sessions" />
      {rows.length ? (
        <div className="qv-twrap">
          <table className="qv-t">
            <thead><tr><th>Date</th><th>Close</th><th>Volume</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.date}><td>{r.date}</td><td>{r.close}</td><td>{r.volume}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <p className="qv-empty">No recent sessions were returned.</p>}
      <div className="qv-note-s">Prices in {"₹"}. Volume in shares.</div>
    </div>
  );
}

export default function Overview({ data, agentResults, agentsLoading, agentsFailed, aiMode, onOpen }) {
  const h = headline(data);
  const d = dateBadge(data.trend?.lastBarDate);
  return (
    <div className="qv-bento">
      <div className="qv-s12 qv-hero qv-a" style={{ order: -1 }}>
        <h2>{h.first}{h.second && <> <span>{h.second}</span></>}</h2>
        <div className="qv-hero-row">
          {d && <div className="qv-date"><b>{d.day}</b><span>{d.weekday}<br />{d.month}</span></div>}
          <Calc>Calculated {"·"} Python</Calc>
        </div>
      </div>
      <Orb data={data} />
      <PriceCard data={data} />
      <AgentCheck agentResults={agentResults} loading={agentsLoading} failed={agentsFailed} onOpen={onOpen} />
      <AgentStatusCard agentResults={agentResults} loading={agentsLoading} />
      <ShockCard data={data} />
      <MarketCard data={data} />
      <NotesCard agentResults={agentResults} aiMode={aiMode} />
      <Sessions stock={data.stock} />
    </div>
  );
}
