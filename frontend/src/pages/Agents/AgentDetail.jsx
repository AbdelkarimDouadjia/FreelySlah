// One agent's spec sheet, and the form that prepares a run. Preparing a run executes nothing: the
// next screen shows exactly what the agent will read and asks for approval.
import "./agents.css";
import AgentMark from "./AgentMark";
import RunForm from "./RunForm";
import { useContext } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiCheck, FiX } from "react-icons/fi";
import newRequest from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext";
import { BackLink, Spinner } from "../../components/ui";
import i18n, { t } from "../../i18n";
import { CANNOT, LANGS, PERMISSION } from "./labels";
import PageError from "../../components/PageError.jsx";

export default function AgentDetail() {
  const { code } = useParams();
  const { currentUser } = useContext(AuthContext);
  const q = useQuery({ queryKey: ["agent", code], queryFn: () => newRequest.get(`/agents/${code}`).then((r) => r.data) });
  // ?project=…&role=…: the client runs the agent for a role it holds in their team
  const [params] = useSearchParams();
  const projectId = params.get("project");
  const project = useQuery({
    queryKey: ["project", projectId],
    queryFn: () => newRequest.get(`/projects/single/${projectId}`).then((r) => r.data),
    enabled: Boolean(projectId && currentUser),
  });
  const held = project.data?.roles?.find((r) => r._id === params.get("role") && r.agent?.code === code);
  const forRole = held && { projectId, roleId: held._id, role: held.title, project: project.data.title, done: Boolean(held.agent.doneAt), runId: held.agent.runId };
  if (q.isLoading || (projectId && project.isLoading)) return <Spinner full />;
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

      <div className={`ag-detail-grid${forRole ? " is-for-role" : ""}`}>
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
          {a.roleSkills && (
            <section className="ag-team">
              <h2>{t("In a team")}</h2>
              <p>{t("It can hold a team role that asks only for skills it covers. The Team builder of your project then plans people and agents together.")}</p>
              <ul className="ag-skills">{(a.roleSkills[i18n.language] || a.roleSkills.en).map((s) => <li key={s}>{s}</li>)}</ul>
            </section>
          )}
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
            <RunForm key={`${a.code}:${forRole?.roleId || ""}`} agent={a} forRole={forRole || null} />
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
