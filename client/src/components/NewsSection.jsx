import { Section, CalcBadge, AiBadge, Card, Eyebrow, Stat, StatusChip, Note } from "./ui.jsx";
import { Check } from "./icons.jsx";
import { fmtInt } from "../lib/format.js";
import { newsView } from "../lib/agentsModel.js";

export default function NewsSection({ agent, loading }) {
  const v = newsView(agent);
  const badges = <><CalcBadge />{v && !v.partial && <AiBadge />}</>;
  if (!v) {
    return (
      <Section id="news" num="09" title="News" sub="Headlines and snippets retrieved for the stock" badges={<CalcBadge />}>
        <Card><p className="muted-p">{loading ? "Retrieving articles\u2026" : "News was not returned for this run."}</p></Card>
      </Section>
    );
  }
  return (
    <Section id="news" num="09" title="News" sub="Headlines and snippets retrieved for the stock" badges={badges}>
      {v.partial && (
        <Note tone="warn" role="status">
          <span><strong>News analytics is unavailable.</strong> The rest of the report is unaffected.{" "}
            {v.articles.length > 0 ? "The retrieved articles are still shown below. Event checking was skipped." : "No articles were retrieved."}</span>
        </Note>
      )}
      <div className="news-grid">
        <Card className="news-left">
          <div className="stats">
            <Stat label="Articles retrieved" value={fmtInt(v.retrieved)} />
            <Stat label="Events validated" value={v.partial ? "\u2014" : fmtInt(v.validated)} note={v.partial ? "Not checked" : undefined} />
            <Stat label="Events unsupported" value={v.partial ? "\u2014" : fmtInt(v.unsupported)} note={v.partial ? "Not checked" : "Dropped, not shown as fact"} />
          </div>
          {v.events.length > 0 && (
            <div className="events">
              <Eyebrow>Validated events</Eyebrow>
              <ul>
                {v.events.map((e, i) => (
                  <li key={i}>
                    <div className="event-head"><StatusChip tone="ok" icon={<Check />}>Validated</StatusChip>{e.title}</div>
                    {e.evidence && <div className="event-evidence">Evidence: {"\u201C"}{e.evidence}{"\u201D"}</div>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
        <Card className="news-right">
          <Eyebrow>Retrieved articles</Eyebrow>
          {v.articles.length === 0 ? <p className="muted-p">No articles were retrieved for this stock.</p> : (
            <ol className="articles">
              {v.articles.map((a) => (
                <li key={a.n}>
                  <span className="art-n">{a.n}</span>
                  <div className="art-body">
                    <div className="art-title">{a.url
                      ? <a href={a.url} target="_blank" rel="noopener noreferrer">{a.title}</a> : a.title}</div>
                    {a.snippet && <div className="art-snippet">{a.snippet}</div>}
                  </div>
                  <div className="art-meta">{a.source}{a.source && <br />}{a.date}</div>
                </li>
              ))}
            </ol>
          )}
          <div className="foot-note">Headlines and snippets only. Articles are shown even when the AI step is unavailable.</div>
        </Card>
      </div>
    </Section>
  );
}
