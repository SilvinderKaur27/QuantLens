import { useEffect, useState } from "react";
import { api } from "../api.js";
import protocol from "../data/protocol.json";
import { describeError } from "../lib/safeError.js";
import { evidenceView } from "../lib/evidenceModel.js";
import { Section, Card, Eyebrow, Stat, Note, StatusChip } from "./ui.jsx";
import { Clock, Dashed } from "./icons.jsx";
import { FailureCard } from "./PageParts.jsx";

function DiffChart({ chart }) {
  const W = 560, H = 120, axisY = 80;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" style={{ display: "block" }}
      aria-label={`Difference in accuracy between S1 and the matched S0 on the test split: ${chart.value} points, with its 95% interval. n = ${chart.n}.`}>
      <line x1={chart.zeroX} x2={chart.zeroX} y1="10" y2={axisY} stroke="var(--tx2)" />
      {chart.ticks.map((t) => (
        <g key={t.label}><line x1={t.x} x2={t.x} y1="14" y2={axisY} stroke="var(--bd)" />
          <text x={t.x} y={axisY + 16} textAnchor="middle" fontSize="12" fill="var(--tx2)">{t.label}</text></g>
      ))}
      <text x="8" y="49" fontSize="12" fontWeight="600" fill="var(--tx)">{chart.label}</text>
      <line x1={chart.xLo} x2={chart.xHi} y1="44" y2="44" stroke="var(--acc)" strokeWidth="2" />
      <line x1={chart.xLo} x2={chart.xLo} y1="38" y2="50" stroke="var(--acc)" strokeWidth="2" />
      <line x1={chart.xHi} x2={chart.xHi} y1="38" y2="50" stroke="var(--acc)" strokeWidth="2" />
      <circle cx={chart.x} cy="44" r="5.5" fill="var(--acc)" />
      <text x={chart.x} y="30" textAnchor="middle" fontSize="12" fontWeight="600" fill="var(--tx)">{chart.value}</text>
      <text x={(60 + 500) / 2} y={H - 4} textAnchor="middle" fontSize="12" fill="var(--tx2)">Difference in accuracy, points (test split)</text>
    </svg>
  );
}

export function Results({ v }) {
  return (
    <>
      <div className="ev-hero">
        <h1>What we tested and what we found</h1>
        <p>A read-only record of the benchmark. It reports what held up, what did not, and what has not been run yet.</p>
      </div>
      <Note>Scores are results from this project{"\u2019"}s own benchmark. They are not predictions about any stock.</Note>

      <Card>
        <div className="stack">
          <Eyebrow>Protocol: frozen chronological split</Eyebrow>
          <div className="tiles">
            {v.protocol.tiles.map((t) => (
              <div className="tile" style={{ flex: `${t.flex} 1 0` }} key={t.key}>
                <div className="tile-k">{t.label}</div><div className="tile-y">{t.years}</div><div className="tile-n">{t.note}</div>
              </div>
            ))}
          </div>
          <div className="stats wide">
            <Stat label="NSE stocks" value={v.protocol.stocks} />
            <Stat label="LLM-system subsample" value={v.protocol.subsample} unit="cases" note={v.protocol.subsampleNote} />
          </div>
          <div className="foot-s">{v.protocol.frozen}</div>
          {v.protocol.contamination && (
            <details className="limits inline"><summary><span className="chev-wrap" aria-hidden="true">{"\u203A"}</span>Contamination note</summary>
              <p className="para">{v.protocol.contamination}</p></details>
          )}
        </div>
      </Card>

      <Section id="results" num="02" title="Results" sub="Score with confidence interval"
        badges={v.preliminary ? <StatusChip tone="warn">Preliminary</StatusChip> : null}>
        <div className="split">
          <Card className="grow-14">
            <table className="t">
              <thead><tr><th className="l">System</th><th className="r">Score</th><th className="l">Comparison</th><th className="l">Difference (95% CI)</th></tr></thead>
              <tbody>
                {v.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="l">{r.id}</td>
                    <td className="strong">{r.score ?? "\u2014"}</td>
                    <td className="l">{r.comparison}</td>
                    <td className="l">{r.diff ? <><span className="strong-s">{r.diff.text}</span> <span className="muted-s">({r.diff.ci})</span></> : <span className="muted-s">{"\u2014"}</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="foot-s pad">Score is accuracy on the 2025 test split. LLM systems run on the fixed subsample; S0 is matched to the same cases. No claim of statistical significance or predictive skill is made.</div>
          </Card>
          <div className="grow-1">
            <Card>
              <div className="stack tight">
                <Eyebrow>S1 against matched S0</Eyebrow>
                {v.chart && <DiffChart chart={v.chart} />}
                {v.validation && (
                  <div className={v.validation.reverses ? "note note-warn strong-note" : "note note-info"}>
                    <span>{v.validation.headline} <span className="note-detail">{v.validation.detail}</span></span>
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
        {v.notes.length > 0 && (
          <div className="ev-notes">
            <Eyebrow>Notes from the scorer</Eyebrow>
            <ul>{v.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          </div>
        )}
      </Section>

      <Section id="findings" num="03" title="Findings" sub="In plain words">
        <div className="three-up">
          {v.findings.map((f) => (
            <Card className="finding" key={f.key}><h3>{f.title}</h3><p>{f.body}</p></Card>
          ))}
        </div>
      </Section>

      <Section id="notrun" num="04" title="Not yet run" sub="Stated openly">
        <Card>
          <ul className="notrun">
            {v.notRun.map((n) => (
              <li key={n.name}>
                <span className="chip chip-wait"><Clock />Not yet run</span>
                <strong>{n.name}</strong><span className="muted-s">{n.note}</span>
              </li>
            ))}
          </ul>
        </Card>
      </Section>
      {v.disclaimer && <div className="foot-s">{v.disclaimer}</div>}
    </>
  );
}

/** Renders one of the four states of the page; kept separate from the fetching so it can be tested. */
export function EvidenceBody({ state, onRetry }) {
  if (state.status === "loading") return <p className="muted-p" role="status"><Dashed size={12} /> Loading the benchmark record{"…"}</p>;
  if (state.status === "error") return <FailureCard failure={state.failure} onRetry={onRetry} />;
  if (!state.view.available) return <Card><p className="muted-p">No benchmark results are available yet. Nothing has been scored.</p></Card>;
  return <Results v={state.view} />;
}

export default function EvidencePage() {
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([api.backtestSummary(), api.calibration().catch(() => null)])
      .then(([summary, calibration]) => live && setState({ status: "ready", view: evidenceView({ summary, calibration, protocol }) }))
      .catch((e) => { console.error("evidence failed:", e); if (live) setState({ status: "error", failure: describeError(e) }); });
    return () => { live = false; };
  }, [attempt]);
  return <EvidenceBody state={state} onRetry={() => { setState({ status: "loading" }); setAttempt((n) => n + 1); }} />;
}
