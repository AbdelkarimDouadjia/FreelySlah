// What each agent gives back, on screen and as a spreadsheet. Every figure and every line here comes
// from the run; the page only words it.
import PropTypes from "prop-types";
import { FiAlertCircle } from "react-icons/fi";
import { formatCount, formatDZD, formatDate, formatMoney, formatNumber } from "../../utils/format";
import { N_, t } from "../../i18n";
import { CHECK, COLUMN_TYPE, FIGURE as N, GAP, ISSUE, KIND } from "./labels";

const shape = { o: PropTypes.object.isRequired };

const BriefOutput = ({ o }) => (
  <div className="ag-out">
    {o.summary && <p className="ag-out-lead" data-out>{o.summary}</p>}
    {o.deliverables?.length > 0 && (
      <section data-out><h3>{t("Deliverables")}</h3><ul>{o.deliverables.map((d) => <li key={d}>{d}</li>)}</ul></section>
    )}
    {o.roles?.length > 0 && (
      <section data-out>
        <h3>{t("Roles with a budget split")}</h3>
        <table className="ag-table">
          <thead><tr><th>{t("Role")}</th><th>{t("Skills")}</th><th>{t("Share")}</th></tr></thead>
          <tbody>
            {o.roles.map((r) => (
              <tr key={r.title}>
                <td dir="auto">{r.title}</td>
                <td>{r.skills.join(", ")}</td>
                <td><bdi>{r.budgetShare}%</bdi>{r.budget ? <small> · <bdi>{formatDZD(r.budget)}</bdi></small> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    )}
    {o.questions?.length > 0 && (
      <section data-out><h3>{t("Open questions")}</h3><ul>{o.questions.map((q) => <li key={q.id}>{q.question}{q.why && <small> · {q.why}</small>}</li>)}</ul></section>
    )}
    {o.risks?.length > 0 && (
      <section data-out><h3>{t("Risks")}</h3><ul>{o.risks.map((r) => <li key={r}>{r}</li>)}</ul></section>
    )}
  </div>
);
BriefOutput.propTypes = shape;

const CheckOutput = ({ o }) => (
  <div className="ag-out">
    <p className="ag-out-lead" data-out>
      {t("{{a}} addressed, {{p}} partly, {{n}} not mentioned.", { a: o.totals.addressed, p: o.totals.partly, n: o.totals.not_mentioned })}
    </p>
    <ul className="ag-checks">
      {o.items.map((i, k) => (
        <li key={k} className={`is-${i.status}`} data-out>
          <span className="ag-check-state">{t(CHECK[i.status])}</span>
          <p dir="auto">{i.requirement}</p>
          {i.missing.length > 0 && <small>{t("Not found: {{words}}", { words: i.missing.join(", ") })}</small>}
        </li>
      ))}
    </ul>
  </div>
);
CheckOutput.propTypes = shape;

// ---------- data analyst ----------
const rowList = (i) => (i.rows.length ? t(i.count > i.rows.length ? N_("Rows {{rows}}…") : i.count === 1 ? N_("Row {{rows}}") : N_("Rows {{rows}}"), { rows: i.rows.join(", ") }) : "");
const issueText = (i) => t(ISSUE[i.reading ? `${i.code}_${i.reading}` : i.code] || i.code, { count: formatCount(i.count), column: i.column, variants: (i.variants || []).map((v) => `“${v}”`).join(", ") });
const period = (value, unit) => (unit === "year" ? value : formatDate(unit === "month" ? `${value}-01T12:00:00` : `${value}T12:00:00`, unit === "month" ? { year: "numeric", month: "short" } : undefined));

/** Decimals for a whole column: all of them or none, so the figures line up. */
const digits = (values) => (values.some((v) => v !== null && !Number.isInteger(v)) ? 2 : 0);

/** A wide table scrolls inside its own frame, with the keyboard too. */
// "@" stands for the phone numbers and emails found among other values (services/agents/dataAnalyst.js)
const groupsOf = (b) => b.groups.map((g) => (g.value === "@" ? { ...g, value: t("Contact details") } : g));
const Wide = ({ label, children }) => <div className="ag-scroll" role="group" aria-label={label} tabIndex={0}>{children}</div>;
Wide.propTypes = { label: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

/** One row per group, with a bar for the eye and the figure in words. No bar when a value is negative. */
const Bars = ({ caption, first, measure, items, shares }) => {
  const of = (g) => (measure ? g.total : g.rows);
  const most = Math.max(...items.map(of));
  const drawn = most > 0 && items.every((g) => of(g) >= 0);
  const [totals, averages] = [digits(items.map((g) => g.total)), digits(items.map((g) => g.average))];
  return (
    <Wide label={caption}>
      <table className="ag-table ag-bars">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{first}</th>
            {drawn && <th className="ag-bar-cell" aria-hidden="true" />}
            {measure && <th scope="col" className="is-number">{t("Total")}</th>}
            {shares && <th scope="col" className="is-number">{t("Share")}</th>}
            {measure && <th scope="col" className="is-number">{t("Average")}</th>}
            <th scope="col" className="is-number">{t("Rows")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((g) => (
            <tr key={g.value}>
              <th scope="row"><bdi>{g.label || g.value}</bdi></th>
              {drawn && <td className="ag-bar-cell" aria-hidden="true"><i style={{ inlineSize: `${(of(g) / most) * 100}%` }} /></td>}
              {measure && <td className="is-number">{formatNumber(g.total, totals)}</td>}
              {shares && <td className="is-number"><bdi>{formatNumber(g.share)}%</bdi></td>}
              {measure && <td className="is-number">{g.average === null ? "–" : formatNumber(g.average, averages)}</td>}
              <td className="is-number">{formatCount(g.rows)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Wide>
  );
};
Bars.propTypes = { caption: PropTypes.string.isRequired, first: PropTypes.string.isRequired, measure: PropTypes.string, items: PropTypes.array.isRequired, shares: PropTypes.bool };

const groupTitle = (b) => (b.measure ? t("{{measure}} by {{by}}", { measure: b.measure, by: b.by }) : t("Rows by {{by}}", { by: b.by }));
const trendTitle = (b) => (b.measure ? t("{{measure}} over time", { measure: b.measure }) : t("Rows over time"));

const DataOutput = ({ o }) => {
  const numbers = o.columns.filter((c) => c.numbers);
  const others = o.columns.filter((c) => !c.numbers);
  return (
    <div className="ag-out">
      <p className="ag-out-lead" data-out>{t("Rows read: {{rows}}. Columns: {{columns}}. Things to check: {{issues}}.", { rows: formatCount(o.rows), columns: o.columns.length, issues: o.issues.length })}</p>
      {o.issues.length > 0 && (
        <section data-out>
          <h3>{t("Check first")}</h3>
          <ul className="ag-issues">
            {o.issues.map((i, k) => (
              <li key={k}>
                <FiAlertCircle aria-hidden="true" />
                <p>{i.column && <b dir="auto">{i.column}</b>} {issueText(i)} {i.rows.length > 0 && <small>{rowList(i)}</small>}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
      {o.breakdown && (
        <section data-out>
          <h3>{groupTitle(o.breakdown)}</h3>
          <Bars caption={groupTitle(o.breakdown)} first={o.breakdown.by} measure={o.breakdown.measure} items={groupsOf(o.breakdown)} shares={o.breakdown.groups.some((g) => g.share !== null)} />
          {o.breakdown.others > 0 && <p className="ag-fine">{t("Smaller groups not shown: {{count}}", { count: formatCount(o.breakdown.others) })}</p>}
        </section>
      )}
      {o.trend && (
        <section data-out>
          <h3>{trendTitle(o.trend)}</h3>
          <Bars caption={trendTitle(o.trend)} first={o.trend.by} measure={o.trend.measure} items={o.trend.periods.map((p) => ({ ...p, label: period(p.value, o.trend.unit) }))} />
        </section>
      )}
      {numbers.length > 0 && (
        <section data-out>
          <h3>{t("Columns with numbers")}</h3>
          <Wide label={t("Columns with numbers")}>
            <table className="ag-table">
              <thead><tr><th scope="col">{t("Column")}</th>{[N.sum, N.mean, N.median, N.min, N.max].map((n) => <th scope="col" key={n} className="is-number">{t(n)}</th>)}</tr></thead>
              <tbody>
                {numbers.map((c) => (
                  <tr key={c.name}>
                    <th scope="row"><bdi>{c.name}</bdi></th>
                    {["sum", "mean", "median", "min", "max"].map((k) => <td key={k} className="is-number">{formatNumber(c.numbers[k], digits(["sum", "min", "max"].map((x) => c.numbers[x])) || digits([c.numbers[k]]))}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </Wide>
        </section>
      )}
      {others.length > 0 && (
        <section data-out>
          <h3>{t("Other columns")}</h3>
          <Wide label={t("Other columns")}>
            <table className="ag-table">
              <thead><tr><th scope="col">{t("Column")}</th><th scope="col">{t("Holds")}</th><th scope="col">{t("Most frequent")}</th></tr></thead>
              <tbody>
                {others.map((c) => (
                  <tr key={c.name}>
                    <th scope="row"><bdi>{c.name}</bdi></th>
                    <td>{t(COLUMN_TYPE[c.type])}{c.unique ? <small> · {t("different values: {{count}}", { count: formatCount(c.unique) })}</small> : null}</td>
                    <td dir="auto">{c.dates ? `${formatDate(`${c.dates.from}T12:00:00`)} – ${formatDate(`${c.dates.to}T12:00:00`)}` : c.contact ? t("Contact details: not repeated here") : (c.top || []).slice(0, 3).map((x) => `${x.value} (${formatCount(x.count)})`).join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Wide>
        </section>
      )}
    </div>
  );
};
DataOutput.propTypes = shape;

// ---------- document reader ----------
const Line = ({ n }) => <small className="ag-line">{t("line {{n}}", { n })}</small>;
Line.propTypes = { n: PropTypes.number.isRequired };

const ReaderOutput = ({ o }) => (
  <div className="ag-out">
    <p className="ag-out-lead" data-out>{t("Requirements: {{r}}. Dates: {{d}}. Amounts: {{a}}. Undecided: {{u}}.", { r: o.requirements.length, d: o.dates.length, a: o.amounts.length, u: o.open.length })}</p>
    {(o.missing.length > 0 || o.contacts > 0) && (
      <ul className="ag-issues" data-out>
        {o.missing.map((m) => <li key={m}><FiAlertCircle aria-hidden="true" /><p>{t(GAP[m])}</p></li>)}
        {o.contacts > 0 && <li><FiAlertCircle aria-hidden="true" /><p>{t("Phone numbers or emails in this document: {{count}}. Remove them before you share it.", { count: formatCount(o.contacts) })}</p></li>}
      </ul>
    )}
    {o.open.length > 0 && (
      <section data-out><h3>{t("Still undecided")}</h3><ul>{o.open.map((x, k) => <li key={k}><span dir="auto">{x.text}</span> <Line n={x.line} /></li>)}</ul></section>
    )}
    {o.requirements.length > 0 && (
      <section>
        <h3>{t("What it asks for")}</h3>
        <ul className="ag-checks">
          {o.requirements.map((r, k) => (
            <li key={k} className={`is-${r.kind}`} data-out>
              <span className="ag-check-state">{t(KIND[r.kind])}</span>
              <p dir="auto">{r.text}</p>
              <small>{r.section && <bdi>{r.section} · </bdi>}{t("line {{n}}", { n: r.line })}</small>
            </li>
          ))}
        </ul>
      </section>
    )}
    {o.unsorted.length > 0 && (
      <details className="ag-rest" data-out>
        <summary>{t("Sentences it could not classify: {{count}}. Check that no requirement is among them.", { count: formatCount(o.unsorted.length) })}</summary>
        <ul>{o.unsorted.map((x, k) => <li key={k}><span dir="auto">{x.text}</span> <Line n={x.line} /></li>)}</ul>
      </details>
    )}
    {o.left > 0 && <p className="ag-fine">{t("This document holds more than the report can list. Left out: {{count}}. Split it to see everything.", { count: formatCount(o.left) })}</p>}
    {o.dates.length > 0 && (
      <section data-out>
        <h3>{t("Dates")}</h3>
        <ul>{o.dates.map((d, k) => <li key={k}><b>{formatDate(`${d.date}T12:00:00`)}</b> <Line n={d.line} /><br /><small dir="auto">{d.context}</small></li>)}</ul>
      </section>
    )}
    {o.amounts.length > 0 && (
      <section data-out>
        <h3>{t("Amounts")}</h3>
        <ul>{o.amounts.map((a, k) => <li key={k}><b><bdi>{formatMoney(a.amount, a.currency)}</bdi></b> <Line n={a.line} />{a.unsure && <small> · {t("check it: it may be in centimes")}</small>}<br /><small dir="auto">{a.context}</small></li>)}</ul>
      </section>
    )}
  </div>
);
ReaderOutput.propTypes = shape;

const VIEW = { "brief-analyst": BriefOutput, "delivery-checker": CheckOutput, "data-analyst": DataOutput, "document-reader": ReaderOutput };

export default function Output({ agent, output }) {
  const View = VIEW[agent];
  return View ? <View o={output} /> : null;
}
Output.propTypes = { agent: PropTypes.string.isRequired, output: PropTypes.object.isRequired };

// ---------- the same results as rows of a spreadsheet ----------
const bars = (title, first, b, items) => [
  [title],
  [first, ...(b.measure ? [t("Total"), t("Average")] : []), t("Rows")],
  ...items.map((g) => [g.value, ...(b.measure ? [g.total, g.average] : []), g.rows]),
  [],
];
const SHEET = {
  "brief-analyst": (o) => [
    [t("Role"), t("Skills"), t("Share"), t("Budget (DZD)")],
    ...(o.roles || []).map((r) => [r.title, r.skills.join(", "), `${r.budgetShare}%`, r.budget]),
  ],
  "delivery-checker": (o) => [[t("Requirement"), t("State"), t("Words not found")], ...o.items.map((i) => [i.requirement, t(CHECK[i.status]), i.missing.join(", ")])],
  "data-analyst": (o) => [
    ...(o.breakdown ? bars(groupTitle(o.breakdown), o.breakdown.by, o.breakdown, groupsOf(o.breakdown)) : []),
    ...(o.trend ? bars(trendTitle(o.trend), o.trend.by, o.trend, o.trend.periods) : []),
    [t("Column"), t("Holds"), t("Empty cells"), ...[N.sum, N.mean, N.median, N.min, N.max].map((n) => t(n))],
    ...o.columns.map((c) => [c.name, t(COLUMN_TYPE[c.type]), c.missing, ...(c.numbers ? ["sum", "mean", "median", "min", "max"].map((k) => c.numbers[k]) : [])]),
    [],
    ...(o.issues.length ? [[t("Check first")], ...o.issues.map((i) => [i.column, issueText(i), rowList(i)])] : []),
  ],
  "document-reader": (o) => [
    [t("Kind"), t("Text"), t("Section"), t("Line"), t("Date or amount")],
    ...o.requirements.map((r) => [t(KIND[r.kind]), r.text, r.section, r.line]),
    ...o.open.map((r) => [t("Still undecided"), r.text, "", r.line]),
    ...o.unsorted.map((r) => [t("Not classified"), r.text, "", r.line]),
    ...o.dates.map((d) => [t("Date"), d.context, "", d.line, d.date]),
    ...o.amounts.map((a) => [t("Amount ({{currency}})", { currency: a.currency }), a.context, "", a.line, a.amount]),
  ],
};
export const sheetOf = (run) => SHEET[run.agent]?.(run.output) || [];
