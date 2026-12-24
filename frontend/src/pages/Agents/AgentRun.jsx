// One agent run, from approval to review. The page polls while the run is queued or running, moves
// the state rail when the state changes, and shows the output marked as an agent's work. Accepting
// or rejecting it is the user's decision; nothing is applied anywhere else.
import "./agents.css";
import AgentMark from "./AgentMark";
import { AuthContext } from "../../context/AuthContext";
import PropTypes from "prop-types";
import { useContext, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { FiCheck, FiX } from "react-icons/fi";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { BackLink, Spinner } from "../../components/ui";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { formatDZD, formatDateTime } from "../../utils/format";
import { t } from "../../i18n";
import { serverText } from "../../i18n/serverText";
import { RunState } from "./Agents";
import { CHECK, EVENTS, INPUT_LABEL, PATH, PERMISSION, STATES } from "./labels";
import { askConfirm } from "../../components/Dialogs/dialogs";
import PageError from "../../components/PageError.jsx";

const LIVE = ["queued", "running"];

/** The run's path as a rail; the fill and the current stop animate when the state moves on. */
const Rail = ({ status }) => {
  const scope = useRef(null);
  const off = !PATH.includes(status); // rejected, failed, cancelled leave the happy path
  const reached = status === "rejected" ? PATH.indexOf("awaiting_review") : off ? -1 : PATH.indexOf(status);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.to(".ag-rail-fill", { scaleX: Math.max(0, reached) / (PATH.length - 1), duration: 0.9, ease: "expo.out" });
        gsap.fromTo(".ag-rail li.is-current .ag-dot", { scale: 0.4 }, { scale: 1, duration: 0.6, ease: "back.out(2.5)" });
      });
      mm.add("(prefers-reduced-motion: reduce)", () => gsap.set(".ag-rail-fill", { scaleX: Math.max(0, reached) / (PATH.length - 1) }));
      return () => mm.revert();
    },
    { scope, dependencies: [status] }
  );
  return (
    <div className="ag-rail" ref={scope}>
      <div className="ag-rail-track"><i className="ag-rail-fill" /></div>
      <ol>
        {PATH.map((s, i) => (
          <li key={s} className={`${i < reached ? "is-done" : ""}${i === reached ? " is-current" : ""}`}>
            <span className="ag-dot" aria-hidden="true" />
            <span>{t(STATES[s])}</span>
          </li>
        ))}
      </ol>
      {off && <p className={`ag-off is-${status}`}>{t(STATES[status])}</p>}
    </div>
  );
};
Rail.propTypes = { status: PropTypes.string.isRequired };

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
BriefOutput.propTypes = { o: PropTypes.object.isRequired };

const CheckOutput = ({ o }) => (
  <div className="ag-out">
    <p className="ag-out-lead" data-out>
      {t("{{a}} addressed, {{p}} partly, {{n}} not mentioned.", { a: o.totals.addressed, p: o.totals.partly, n: o.totals.not_mentioned })}
    </p>
    <ul className="ag-checks">
      {o.items.map((i, k) => (
        <li key={k} className={`is-${i.status}`} data-out>
          <span className="ag-check-state">{t(CHECK[i.status])}</span>
          <p>{i.requirement}</p>
          {i.missing.length > 0 && <small>{t("Not found: {{words}}", { words: i.missing.join(", ") })}</small>}
        </li>
      ))}
    </ul>
  </div>
);
CheckOutput.propTypes = { o: PropTypes.object.isRequired };

export default function AgentRun() {
  const { id } = useParams();
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const outRef = useRef(null);
  const q = useQuery({
    queryKey: ["agent-run", id, currentUser?._id],
    queryFn: () => newRequest.get(`/agents/runs/${id}`).then((r) => r.data),
    refetchInterval: (query) => (LIVE.includes(query.state.data?.status) ? 1000 : false),
  });
  const run = q.data;

  useGSAP(
    () => {
      if (!outRef.current) return;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => gsap.from(outRef.current.querySelectorAll("[data-out]"), { opacity: 0, y: 14, stagger: 0.07, duration: 0.6, ease: "expo.out" }));
      return () => mm.revert();
    },
    { dependencies: [Boolean(run?.output)] }
  );

  const act = async (path, body) => {
    setBusy(true);
    try {
      const r = await newRequest.post(`/agents/runs/${id}/${path}`, body);
      qc.setQueryData(["agent-run", id, currentUser?._id], r.data);
      qc.invalidateQueries({ queryKey: ["agent-runs"] });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const erase = async () => {
    if (!(await askConfirm(t("Delete this run, its input and its output? This can't be undone."), { danger: true, confirmLabel: t("Delete") }))) return;
    try {
      await newRequest.delete(`/agents/runs/${id}`);
      qc.invalidateQueries({ queryKey: ["agent-runs"] });
      navigate("/agents");
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  if (q.isLoading) return <Spinner full />;
  if (q.error) return <PageError error={q.error} />;

  return (
    <div className="ag ag-run">
      <BackLink to="/agents">{t("AI agents")}</BackLink>
      <header className="ag-run-head">
        <AgentMark code={run.agent} />
        <div>
          <h1>{t(run.agentName)}</h1>
          <p className="ag-cat">{t("Run prepared {{when}}", { when: formatDateTime(run.createdAt) })}</p>
        </div>
        <RunState status={run.status} />
      </header>

      <Rail status={run.status} />
      <p className="sr-only" role="status">{t(STATES[run.status])}</p>

      <div className="ag-run-grid">
        <div>
          {run.status === "awaiting_approval" && (
            <section className="ag-approve">
              <h2>{t("Approve this run?")}</h2>
              <p>{t("The agent will read only this, and nothing else:")}</p>
              <ul className="ag-can">{run.permissions.map((p) => <li key={p}><FiCheck aria-hidden="true" /> {t(PERMISSION[p] || p)}</li>)}</ul>
              <dl className="ag-input">
                {Object.entries(run.input).map(([k, v]) => (
                  <div key={k}><dt>{t(INPUT_LABEL[k] || k)}</dt><dd>{String(v)}</dd></div>
                ))}
              </dl>
              <p className="ag-fine">{t("Agents cost nothing while they are in preview. Spending cap for this run: {{cap}}.", { cap: formatDZD(run.maxSpendDZD) })}</p>
              <div className="ag-actions">
                <button className="btn-ink" disabled={busy} onClick={() => act("approve")}>{t("Approve and run")}</button>
                <button className="btn-ghost" disabled={busy} onClick={() => act("cancel")}>{t("Cancel")}</button>
              </div>
            </section>
          )}

          {LIVE.includes(run.status) && (
            <section className="ag-working" aria-busy="true">
              <span className="ag-mark is-large is-working" aria-hidden="true" />
              <p>{run.status === "queued" ? t("Waiting to start…") : t("Working on it…")}</p>
              <button className="btn-ghost" disabled={busy} onClick={() => act("cancel")}>{t("Cancel the run")}</button>
            </section>
          )}

          {run.status === "failed" && (
            <section className="ag-failed" role="alert">
              <h2>{t("The run stopped")}</h2>
              <p>{run.error ? serverText(run.error) : t("The agent could not finish this run.")}</p>
              {run.canRetry && <button className="btn-ink" disabled={busy} onClick={() => act("retry")}>{t("Try again")}</button>}
            </section>
          )}

          {run.output && (
            <section className="ag-result" ref={outRef}>
              <div className="ag-result-head">
                <h2>{t("Output")}</h2>
                <span className="ag-made">{t("Made by an agent")} · {run.engine === "rules" ? t("rules engine") : t("AI model")}</span>
              </div>
              {run.agent === "delivery-checker" ? <CheckOutput o={run.output} /> : <BriefOutput o={run.output} />}

              {run.status === "awaiting_review" && (
                <div className="ag-review">
                  <label className="ag-field">
                    <span>{t("Note for your records")} <small>· {t("optional")}</small></span>
                    <textarea rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
                  </label>
                  <div className="ag-actions">
                    <button className="btn-ink" disabled={busy} onClick={() => act("review", { decision: "accept", note })}>{t("Accept the output")}</button>
                    <button className="btn-ghost" disabled={busy} onClick={() => act("review", { decision: "reject", note })}>{t("Reject it")}</button>
                  </div>
                </div>
              )}
              {run.review?.decision && (
                <p className={`ag-decision is-${run.review.decision}`}>
                  {run.review.decision === "accepted" ? <FiCheck aria-hidden="true" /> : <FiX aria-hidden="true" />}
                  {run.review.decision === "accepted" ? t("You accepted this output.") : t("You rejected this output.")}
                  {run.review.note && <span> “{run.review.note}”</span>}
                </p>
              )}
            </section>
          )}
        </div>

        <aside className="ag-log">
          <h2>{t("Activity")}</h2>
          <ol>
            {run.events.map((e, i) => (
              <li key={i}>
                <b>{t(EVENTS[e.type] || e.type)}</b>
                <time dateTime={e.at}>{formatDateTime(e.at)}</time>
              </li>
            ))}
          </ol>
          <p className="ag-fine">{t("Kept until {{date}}, then deleted automatically.", { date: formatDateTime(run.expiresAt) })}</p>
          {!LIVE.includes(run.status) && <button className="ag-delete" onClick={erase}>{t("Delete this run now")}</button>}
          {run.agent === "brief-analyst" && run.status === "completed" && (
            <Link className="g-link" to="/createproject">{t("Post a project")}</Link>
          )}
        </aside>
      </div>
    </div>
  );
}
