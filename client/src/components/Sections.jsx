import { Section, CalcBadge, Card, Eyebrow, Stat, StatusChip } from "./ui.jsx";
import { Check, Dot, Up, Down, Warn } from "./icons.jsx";
import { PriceChart, PayoffChart } from "./Charts.jsx";
import {
  underlyingStats, lastSessions, priceChart, technicalDetail, greeksTable, optionInputs, scenarioRows,
  pnlSummary, payoffChart, marketRisk, fundamentalRows, conflictsView,
} from "../lib/sectionsModel.js";

const Table = ({ head, align = [], children, className = "" }) => (
  <table className={`t ${className}`}>
    <thead><tr>{head.map((h, i) => <th key={h} className={align[i] === "l" ? "l" : "r"}>{h}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table>
);

/* 03 */
export function Underlying({ data }) {
  const s = underlyingStats(data.trend, data.stockPrice);
  const rows = lastSessions(data.stock);
  const chart = priceChart(data.stock, data.trend?.sma50);
  return (
    <Section id="under" num="03" title="Underlying overview" sub="Where the stock stands at the latest close" badges={<CalcBadge />}>
      <div className="split">
        <Card className="grow-15">
          <div className="stack">
            <div className="stats">
              <Stat label="Latest close" value={s.close} unit={"\u20B9"} note={s.date} />
              <Stat label="SMA50" value={s.sma50} unit={"\u20B9"} note="50-session average" />
              <Stat label="RSI (14)" value={s.rsi} />
            </div>
            <div className="stats">
              <Stat label="MACD" value={s.macd} />
              <Stat label="Signal" value={s.signal} />
              <Stat label="Histogram" value={s.hist} />
            </div>
            {chart
              ? <PriceChart chart={chart} ticker={data.ticker} closeText={s.close} smaText={s.sma50} />
              : <p className="muted-p">The price history needed for the chart was not returned.</p>}
            {chart && <div className="foot-s">The dashed line marks the latest SMA50 value.</div>}
          </div>
        </Card>
        <Card className="grow-1">
          <div className="stack tight">
            <Eyebrow>Last 5 sessions</Eyebrow>
            {rows.length ? (
              <Table head={["Date", "Open", "High", "Low", "Close", "Volume"]} align={["l"]}>
                {rows.map((r, i) => (
                  <tr key={r.date + i}><td className="l">{r.date}</td><td>{r.open}</td><td>{r.high}</td><td>{r.low}</td>
                    <td className="strong">{r.close}</td><td>{r.volume}</td></tr>
                ))}
              </Table>
            ) : <p className="muted-p">No recent sessions were returned.</p>}
            <div className="foot-s">Prices in {"\u20B9"}. Volume in shares.</div>
          </div>
        </Card>
      </div>
    </Section>
  );
}

/* 04 */
function Marker({ pos }) {
  return (
    <div className="track" aria-hidden="true">
      <div className="track-line" />
      {pos !== null && <div className="track-mark" style={{ left: `${(pos * 100).toFixed(1)}%` }} />}
    </div>
  );
}

export function TechnicalDetail({ data }) {
  const d = technicalDetail(data.trend, data.stockPrice);
  return (
    <Section id="tech" num="04" title="Technical detail" sub="Bands, volume, levels and momentum" badges={<CalcBadge />}>
      <div className="three-up">
        <Card><div className="stack tight">
          <Eyebrow>Bollinger %B</Eyebrow><Marker pos={d.bollinger.pos} />
          <div className="bar-labels"><span>Lower {d.bollinger.lower}</span><span className="hl">%B {d.bollinger.pct}</span><span>Upper {d.bollinger.upper}</span></div>
          <div className="foot-s">Position of the close between the bands (0 = lower, 1 = upper).</div>
        </div></Card>
        <Card><div className="stack tight">
          <Eyebrow>20-session range</Eyebrow><Marker pos={d.range.pos} />
          <div className="bar-labels"><span>Support {d.range.support}</span><span className="hl">Close {d.range.close}</span><span>Resistance {d.range.resistance}</span></div>
          {d.range.note && <div className="foot-s">{d.range.note}</div>}
        </div></Card>
        <Card><div className="stats">
          <Stat label="Volume ratio" value={d.volumeRatio} unit={"\u00D7"} note="vs 20-session average" />
          <Stat label="Momentum 5 sessions" value={d.roc5 ?? "\u2014"} unit={d.roc5 ? "%" : undefined} />
          <Stat label="Momentum 10 sessions" value={d.roc10 ?? "\u2014"} unit={d.roc10 ? "%" : undefined} />
        </div></Card>
      </div>
    </Section>
  );
}

/* 05 */
export function OptionsSection({ data }) {
  const rows = greeksTable(data.options);
  const inp = optionInputs(data.options, data);
  return (
    <Section id="opt" num="05" title="Option prices and Greeks" sub="Black-Scholes, per share" badges={<CalcBadge />}>
      <div className="split">
        <Card className="grow-15">
          <Table head={["Measure", "Call", "Put"]} align={["l"]}>
            {rows.map((r) => <tr key={r.label}><td className="l">{r.label}</td><td className="strong">{r.call}</td><td className="strong">{r.put}</td></tr>)}
          </Table>
        </Card>
        <Card className="grow-1">
          <div className="kv-head"><Eyebrow>Inputs used</Eyebrow></div>
          {inp.rows.map((r) => (
            <div className="kv" key={r.k}>
              <span className="kv-k">{r.k}</span>
              <span className="kv-v">{r.v}{r.unit ? ` ${r.unit}` : ""}{r.note && <><br /><span className="kv-note">{r.note}</span></>}</span>
            </div>
          ))}
          {inp.moneyness && (
            <div className="chips">{inp.moneyness.map((t) => <StatusChip key={t} tone="muted" icon={<Dot />}>{t}</StatusChip>)}</div>
          )}
        </Card>
      </div>
    </Section>
  );
}

/* 06 */
function Pnl({ cell }) {
  if (!cell) return <td>{"\u2014"}</td>;
  return <td className={cell.up ? "up" : "down"}>{cell.up ? <Up size={8} /> : <Down size={8} />} {cell.text}</td>;
}

export function ScenariosSection({ data, riskAgent }) {
  const rows = scenarioRows(data.options);
  const pnl = pnlSummary(riskAgent);
  const chart = payoffChart(data.options, data.stockPrice);
  return (
    <Section id="scen" num="06" title="What-if scenarios" sub="Price shocks applied to the latest close" badges={<CalcBadge />}>
      <div className="split">
        <div className="stack grow-1">
          <Card>
            <div className="stack tight">
              <Eyebrow>Repriced options</Eyebrow>
              {rows.length ? (
                <Table head={["Price shock", "Scenario price (\u20B9)", "Call price (\u20B9)", "Put price (\u20B9)"]} align={["l"]}>
                  {rows.map((r) => <tr key={r.shock} className={r.isBase ? "base" : ""}><td className="l">{r.shock}</td><td>{r.spot}</td><td>{r.call}</td><td>{r.put}</td></tr>)}
                </Table>
              ) : <p className="muted-p">No scenarios were returned.</p>}
            </div>
          </Card>
          {pnl && (
            <Card>
              <div className="stack">
                <Eyebrow>Profit / loss vs premium paid</Eyebrow>
                <Table head={["Premium paid", pnl.downLabel, pnl.upLabel]} align={["l"]}>
                  <tr><td className="l">Long call · {pnl.call.prem} {"\u20B9"}</td><Pnl cell={pnl.call.down} /><Pnl cell={pnl.call.up} /></tr>
                  <tr><td className="l">Long put · {pnl.put.prem} {"\u20B9"}</td><Pnl cell={pnl.put.down} /><Pnl cell={pnl.put.up} /></tr>
                </Table>
                <div className="stats">{pnl.stats.map((s) => <Stat key={s.label} label={s.label} value={s.value} unit={"\u20B9"} note={s.note} />)}</div>
              </div>
            </Card>
          )}
        </div>
        <Card className="grow-1">
          <div className="stack tight">
            <Eyebrow>Payoff at expiry, premium included</Eyebrow>
            {chart ? <PayoffChart chart={chart} ticker={data.ticker} /> : <p className="muted-p">The payoff chart needs the strike and both premiums.</p>}
            {chart && <div className="foot-s">Open circles mark breakevens. Solid line: long call. Dashed line: long put.</div>}
          </div>
        </Card>
      </div>
    </Section>
  );
}

/* 07 */
export function MarketRiskSection({ data, agent, stockLabel }) {
  const v = marketRisk(agent, stockLabel);
  return (
    <Section id="risk" num="07" title="Market risk" sub="Stock against its benchmark" badges={<CalcBadge />}>
      {!v ? <Card><p className="muted-p">Market risk figures were not returned for this run.</p></Card> : (
        <div className="three-up">
          <Card><div className="stack">
            <div className="stats">
              <Stat label="Beta" value={v.beta} />
              <Stat label="Correlation" value={v.corr} note={`${v.sessions} sessions`} />
              <Stat label="Volatility ratio" value={v.volRatio} unit={"\u00D7"} note={"stock \u00F7 benchmark"} />
            </div>
            <div className="stack tight">
              <Eyebrow>Annualised volatility</Eyebrow>
              {v.vols.map((x, i) => (
                <div className="volrow" key={x.name}>
                  <span className="vol-name">{i === 0 ? data.ticker : data.marketTicker}</span>
                  <span className="vol-track"><span className={x.bench ? "vol-bar vol-bench" : "vol-bar"} style={{ width: `${(x.w * 100).toFixed(1)}%` }} /></span>
                  <span className="vol-val">{x.value}</span>
                </div>
              ))}
            </div>
          </div></Card>
          <Card><div className="stack">
            <Eyebrow>Relative return, stock minus benchmark</Eyebrow>
            <div className="stats">
              <Stat label="20 sessions" value={v.rel20} unit="pts" />
              <Stat label="60 sessions" value={v.rel60} unit="pts" />
            </div>
          </div></Card>
          <Card><div className="stack tight">
            <Eyebrow>Direction agreement</Eyebrow>
            <div>{v.direction === "disagree" ? <StatusChip tone="warn" icon={<Warn size={12} />}>Disagree</StatusChip>
              : v.direction === "agree" ? <StatusChip tone="ok" icon={<Check />}>Agree</StatusChip>
              : <StatusChip tone="muted" icon={<Dot />}>Not available</StatusChip>}</div>
            <p className="para">{v.sentence}</p>
            {v.returns && <p className="para muted-s">{v.returns}</p>}
          </div></Card>
        </div>
      )}
    </Section>
  );
}

/* 08 */
export function FundamentalsSection({ agent }) {
  const v = fundamentalRows(agent);
  return (
    <Section id="fund" num="08" title="Fundamentals" sub="Latest snapshot, not a time series" badges={<CalcBadge />}>
      <Card>
        {!v || !v.rows.length ? <p className="muted-p">Fundamentals were not returned for this run.</p> : (
          <>
            <table className="t fund">
              <thead><tr><th className="l">Metric</th><th className="r">Value</th><th className="l">Band</th></tr></thead>
              <tbody>
                {v.rows.map((r) => (
                  <tr key={r.key}>
                    <td className="l">{r.label}</td>
                    <td className="strong">{r.v} <span className="unit">{r.unit}</span></td>
                    <td className="l"><span className="bands">{r.bands.map((b) => (
                      <span key={b.name} className={b.on ? "band band-on" : "band"}>{b.on && <Check size={10} />}{b.name}</span>
                    ))}</span></td>
                  </tr>
                ))}
                {v.fcf && <tr><td className="l">Free-cash-flow trend</td><td className="strong">{v.fcf}</td><td className="l muted-s">Trend, no band</td></tr>}
              </tbody>
            </table>
            <div className="foot-s pad">Bands use generic thresholds, not sector-adjusted. A band describes size, not quality.</div>
          </>
        )}
      </Card>
    </Section>
  );
}

/* 11 */
export function ConflictsSection({ agentResults, loading }) {
  const v = conflictsView(agentResults);
  const count = v.list.length;
  return (
    <Section id="conflicts" num="11" title="Conflicts and synthesis" sub="Rule-based check across the six agents" badges={<CalcBadge />}>
      {!agentResults ? <Card><p className="muted-p">{loading ? "Waiting for the agents\u2026" : "Conflict checking runs after the agents finish."}</p></Card> : (
        <div className="split">
          <Card className="grow-1"><div className="stack tight">
            <Eyebrow>Conflict checker</Eyebrow>
            <div className="conf-count"><span className="big">{count}</span> {count === 1 ? "conflict" : "conflicts"} found</div>
            {count === 0 && <p className="para">No agent disagreements were detected by the rules.</p>}
            {v.list.map((c) => (
              <div className="conf" key={c.id || c.text}>
                {c.agents.length > 0 && <div className="conf-agents">
                  {c.agents.map((a, i) => <span key={a} className="conf-wrap">{i > 0 && <span className="conf-with">disagrees with</span>}<StatusChip tone="warn" icon={<Warn size={11} />}>{a}</StatusChip></span>)}
                </div>}
                <p className="para">{c.text}</p>
              </div>
            ))}
          </div></Card>
          <Card className="grow-1"><div className="stack tight">
            <div className="stats">{v.counts.map((c) => <Stat key={c.label} label={c.label} value={c.text} unit="signals" />)}</div>
            <div className="foot-s">Counts of agent signals. Whole numbers, not scores.</div>
          </div></Card>
        </div>
      )}
    </Section>
  );
}

