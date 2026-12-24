// One agent's spec sheet, and the form that prepares a run. Preparing a run executes nothing: the
// next screen shows exactly what the agent will read and asks for approval.
import "./agents.css";
import AgentMark from "./AgentMark";
import PropTypes from "prop-types";
import { useContext, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { FiCheck, FiX } from "react-icons/fi";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext";
import useList from "../../hooks/useList";
import { BackLink, Spinner } from "../../components/ui";
import { t } from "../../i18n";
import { CANNOT, LANGS, PERMISSION } from "./labels";
import PageError from "../../components/PageError.jsx";

const RunForm = ({ agent }) => {
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const projects = useList("my-projects", "/projects", { userId: currentUser._id, limit: 100 });
  const [values, setValues] = useState({});
  const [projectId, setProjectId] = useState("");
  const [busy, setBusy] = useState(false);
  // one key per prepared form: a double click or a retried request can't create two runs
  const idempotencyKey = useMemo(() => `${agent.code}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, [agent.code]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const input = Object.fromEntries(Object.entries(values).filter(([, v]) => String(v).trim() !== ""));
      const r = await newRequest.post(`/agents/${agent.code}/runs`, { input, idempotencyKey, ...(projectId && { projectId }) });
      navigate(`/agents/runs/${r.data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
  };

  const fromProject = agent.acceptsProject && projectId;
  return (
    <form className="ag-form" onSubmit={submit}>
      <h2>{t("Prepare a run")}</h2>
      {agent.acceptsProject && (projects.items || []).length > 0 && (
        <label className="ag-field">
          <span>{t("Read one of your projects")}</span>
          <select value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">{t("No, I'll type the brief")}</option>
            {projects.items.map((p) => <option key={p._id} value={p._id}>{p.title}</option>)}
          </select>
        </label>
      )}
      {!fromProject &&
        agent.inputs.map((i) => (
          <label className="ag-field" key={i.name}>
            <span>{t(i.label)}{!i.required && <small> · {t("optional")}</small>}</span>
            {i.type === "longtext" ? (
              <textarea rows={6} maxLength={i.max} required={i.required} value={values[i.name] || ""} onChange={(e) => setValues((v) => ({ ...v, [i.name]: e.target.value }))} />
            ) : (
              <input type={i.type === "number" ? "number" : "text"} min={i.type === "number" ? 1 : undefined} maxLength={i.max} required={i.required} value={values[i.name] || ""} onChange={(e) => setValues((v) => ({ ...v, [i.name]: e.target.value }))} />
            )}
          </label>
        ))}
      <button className="btn-ink" disabled={busy}>{busy ? t("Preparing…") : t("Prepare the run")}</button>
      <p className="ag-fine">{t("Nothing runs yet. You will see what the agent reads and approve it first.")}</p>
    </form>
  );
};
RunForm.propTypes = { agent: PropTypes.object.isRequired };

export default function AgentDetail() {
  const { code } = useParams();
  const { currentUser } = useContext(AuthContext);
  const q = useQuery({ queryKey: ["agent", code], queryFn: () => newRequest.get(`/agents/${code}`).then((r) => r.data) });
  if (q.isLoading) return <Spinner full />;
  if (q.error) return <PageError error={q.error} />;
  const a = q.data;

  return (
    <div className="ag ag-detail">
      <BackLink to="/agents">{t("All agents")}</BackLink>
      <header className="ag-detail-head">
        <AgentMark code={a.code} large />
        <div>
          <p className="ag-cat">{t(a.category)} · {t("by {{owner}}", { owner: a.owner })} · {t("version {{v}}", { v: a.version })}</p>
          <h1>{t(a.name)}</h1>
          <p className="ag-lead">{t(a.summary)}</p>
        </div>
      </header>

      <div className="ag-detail-grid">
        <div className="ag-sheet">
          <section>
            <h2>{t("Takes")}</h2>
            <ul>{a.inputs.map((i) => <li key={i.name}>{t(i.label)}{!i.required && <small> · {t("optional")}</small>}</li>)}</ul>
          </section>
          <section>
            <h2>{t("Gives back")}</h2>
            <ul>{a.outputs.map((o) => <li key={o}>{t(o)}</li>)}</ul>
          </section>
          <section>
            <h2>{t("It can")}</h2>
            <ul className="ag-can">
              {[...a.permissions, ...(a.projectPermissions || [])].map((p) => <li key={p}><FiCheck aria-hidden="true" /> {t(PERMISSION[p] || p)}{p === "read:project" && <small> · {t("only if you choose a project")}</small>}</li>)}
            </ul>
          </section>
          <section>
            <h2>{t("It cannot")}</h2>
            <ul className="ag-cannot">{a.cannot.map((c) => <li key={c}><FiX aria-hidden="true" /> {t(CANNOT[c] || c)}</li>)}</ul>
          </section>
          <section>
            <h2>{t("Limits")}</h2>
            <ul>{a.limitations.map((l) => <li key={l}>{t(l)}</li>)}</ul>
          </section>
          <dl className="ag-facts">
            <div><dt>{t("Runs on")}</dt><dd>{t(a.engine.label)}</dd></div>
            <div><dt>{t("Languages")}</dt><dd>{a.languages.map((l) => t(LANGS[l] || l)).join(", ")}</dd></div>
            <div><dt>{t("Time")}</dt><dd>{t(a.expectedTime)}</dd></div>
            <div><dt>{t("Cost")}</dt><dd>{t(a.cost.note)}</dd></div>
            <div><dt>{t("Review")}</dt><dd>{t("You review every output before it counts.")}</dd></div>
            <div><dt>{t("Evaluation")}</dt><dd>{a.evaluation ? t(a.evaluation) : t("No published evaluation yet.")}</dd></div>
          </dl>
        </div>
        <aside className="ag-side">
          {currentUser ? (
            <RunForm agent={a} />
          ) : (
            <div className="ag-form">
              <h2>{t("Use this agent")}</h2>
              <p>{t("Sign in to prepare a run. You approve it before it starts.")}</p>
              <Link className="btn-ink" to={`/login?next=/agents/${a.code}`}>{t("Sign in")}</Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
