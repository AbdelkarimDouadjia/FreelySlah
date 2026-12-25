// One agent run, from approval to review. The page polls while the run is queued or running, moves
// the state rail when the state changes, and shows the output marked as an agent's work. Accepting
// or rejecting it is the user's decision. An accepted result finishes the team role the agent holds, if
// the run was made for one; nothing else is applied anywhere.
import "./agents.css";
import AgentMark from "./AgentMark";
import { AuthContext } from "../../context/AuthContext";
import PropTypes from "prop-types";
import { useContext, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { FiCheck, FiDownload, FiPrinter, FiX } from "react-icons/fi";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { BackLink, Spinner } from "../../components/ui";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { downloadText, toCsv } from "../../utils/csv";
import { formatCount, formatDZD, formatDateTime } from "../../utils/format";
import { t } from "../../i18n";
import { serverText } from "../../i18n/serverText";
import { RunState } from "./Agents";
import { EVENTS, INPUT_LABEL, PATH, PERMISSION, STATES } from "./labels";
import Output, { sheetOf } from "./outputs";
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

const SHORT = 600;
/** What the agent will read, shortened when it is a whole document, with a way to see all of it. */
const Given = ({ value }) => {
  const [open, setOpen] = useState(false);
  const text = String(value);
  if (text.length <= SHORT * 1.5) return <dd dir="auto">{text}</dd>;
  return (
    <dd dir="auto">
      {open ? text : `${text.slice(0, SHORT)}…`}
      <button type="button" className="ag-more" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? t("Show less") : t("Show all {{count}} characters", { count: formatCount(text.length) })}
      </button>
    </dd>
  );
};
Given.propTypes = { value: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired };

/** Where the document reader's list goes next: the delivery checker reads 40 lines and 4,000 characters. */
const requirementsOf = (output) => {
  let text = "";
  for (const r of output.requirements.slice(0, 40)) {
    const line = `${r.text.replace(/\s+/g, " ")}\n`;
    if (text.length + line.length > 4000) break;
    text += line;
  }
  return text.trim();
};

const Take = ({ run }) => (
  <div className="ag-actions ag-take">
    <button className="btn-ghost" onClick={() => window.print()}><FiPrinter aria-hidden="true" /> {t("Print / save as PDF")}</button>
    <button className="btn-ghost" onClick={() => downloadText(`FreelySlah-${run.agent}-${run._id.slice(-6)}.csv`, toCsv(sheetOf(run)))}><FiDownload aria-hidden="true" /> {t("Download for Excel (CSV)")}</button>
  </div>
);
Take.propTypes = { run: PropTypes.object.isRequired };

/** What the people on a project see of an agent's role: the result the client accepted, nothing else. */
const SharedResult = ({ run }) => (
  <div className="ag ag-run" data-testid="shared-result">
    <BackLink to={`/project/${run.project}/workspace`}>{t("Workspace")}</BackLink>
    <header className="ag-run-head">
      <AgentMark code={run.agent} />
      <div>
        <h1>{t(run.agentName)}</h1>
        <p className="ag-cat">{t("The client accepted this result for your project. What they gave the agent is not shown.")}</p>
      </div>
    </header>
    <section className="ag-result">
      <div className="ag-result-head">
        <h2>{t("Output")}</h2>
        <span className="ag-made">{t("Made by an agent")} · {run.engine === "rules" ? t("rules engine") : t("AI model")}</span>
      </div>
      <Output agent={run.agent} output={run.output} />
      <p className="ag-fine ag-source">{t("{{agent}}, version {{version}}. Run {{id}}, finished {{when}}.", { agent: t(run.agentName), version: run.version, id: run._id, when: formatDateTime(run.finishedAt) })}</p>
      <Take run={run} />
    </section>
  </div>
);
SharedResult.propTypes = { run: PropTypes.object.isRequired };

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
      if (r.data.role && r.data.project) {
        qc.invalidateQueries({ queryKey: ["project", r.data.project] });
        qc.invalidateQueries({ queryKey: ["workspace", r.data.project] });
      }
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
  if (run.shared) return <SharedResult run={run} />;

  return (
    <div className="ag ag-run">
      {run.role ? <BackLink to={`/manageprojects/${run.project}`}>{t("Your project")}</BackLink> : <BackLink to="/agents">{t("AI agents")}</BackLink>}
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
                  <div key={k}><dt>{t(INPUT_LABEL[k] || k)}</dt><Given value={v} /></div>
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
              <Output agent={run.agent} output={run.output} />
              <p className="ag-fine ag-source">
                {t("{{agent}}, version {{version}}. Run {{id}}, finished {{when}}.", { agent: t(run.agentName), version: run.version, id: run._id, when: formatDateTime(run.finishedAt) })}{" "}
                {run.status === "awaiting_review" && t("Nobody has reviewed this yet.")}
              </p>
              <Take run={run} />

              {run.status === "awaiting_review" && (
                <div className="ag-review">
                  {run.role && <p className="ag-role">{t("This run is for a role in your team. Accepting it finishes the role and shows this output to your team, without what you gave the agent or your note.")}</p>}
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
          {run.output && run.agent === "document-reader" && run.output.requirements.length > 0 && (
            <Link className="g-link" to="/agents/delivery-checker" state={{ from: run._id, input: { requirements: requirementsOf(run.output) } }}>{t("Check a delivery against these requirements")}</Link>
          )}
          {!LIVE.includes(run.status) && (run.role ? run.status !== "completed" : !run.project) && (
            <Link className="g-link" to={`/agents/${run.agent}${run.role ? `?project=${run.project}&role=${run.role}` : ""}`} state={{ from: run._id, input: run.input }}>{t("Change the input and run again")}</Link>
          )}
          {run.agent === "brief-analyst" && run.status === "completed" && !run.project && (
            <Link className="g-link" to="/createproject" state={{ studioIdea: `${run.input.title}\n\n${run.input.description || ""}`.trim() }}>{t("Post it as a project")}</Link>
          )}
        </aside>
      </div>
    </div>
  );
}
