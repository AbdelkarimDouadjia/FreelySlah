// The roles of a team that AI agents hold: what each one waits for, and its accepted result. The
// client runs the agent or takes the role back; everyone else on the team can only read the result.
import "../pages/Agents/agents.css";
import "./agent-roles.css";
import PropTypes from "prop-types";
import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import AgentMark from "../pages/Agents/AgentMark";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { formatDate } from "../utils/format";
import { agentRunPath, agentToRun } from "../utils/roles";
import { askConfirm } from "./Dialogs/dialogs";
import { t } from "../i18n";

export default function AgentRoles({ projectId, roles, isOwner = false, onChanged }) {
  const [busy, setBusy] = useState("");
  const held = roles.filter((r) => r.agent);
  if (!held.length) return null;

  const takeBack = async (r) => {
    const message = r.agent.doneAt
      ? t("Give “{{role}}” back to people? The result you accepted stays in your runs, and freelancers can apply again.", { role: r.title })
      : t("Give “{{role}}” back to people? It gets its share of the budget again, and freelancers can apply.", { role: r.title });
    if (!(await askConfirm(message, { confirmLabel: t("Give it back") }))) return;
    setBusy(r._id);
    try {
      await newRequest.delete(`/projects/${projectId}/roles/${r._id}/agent`);
      toast.success(t("“{{role}}” is open to freelancers again.", { role: r.title }));
      onChanged?.();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="agent-roles" aria-label={t("AI agents on this team")} data-testid="agent-roles">
      <h2>{t("AI agents on this team")}</h2>
      <ul>
        {held.map((r) => (
          <li key={r._id}>
            <AgentMark code={r.agent.code} />
            <div>
              <p className="agent-roles-title"><bdi>{r.title}</bdi></p>
              <p>
                {t("{{agent}} agent", { agent: t(r.agent.name) })} ·{" "}
                {agentToRun(r) ? (isOwner ? t("waiting for you to run it") : t("no result yet")) : t("done on {{date}}", { date: formatDate(r.agent.doneAt) })}
              </p>
            </div>
            <div className="agent-roles-actions">
              {agentToRun(r) && isOwner && <Link className="btn-primary" to={agentRunPath(projectId, r)}>{t("Run the agent")}</Link>}
              {r.agent.runId && <Link className="btn-outline" to={`/agents/runs/${r.agent.runId}`}>{t("See the result")}</Link>}
              {isOwner && onChanged && (
                <button type="button" className="agent-roles-back" disabled={busy === r._id} onClick={() => takeBack(r)}>{t("Give the role back to people")}</button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
AgentRoles.propTypes = { projectId: PropTypes.string.isRequired, roles: PropTypes.array.isRequired, isOwner: PropTypes.bool, onChanged: PropTypes.func };
