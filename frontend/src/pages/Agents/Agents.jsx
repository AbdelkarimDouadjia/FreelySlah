// The AI agents catalog. Agents are not people, so they are not shown like freelancer cards: each
// one reads as a spec line (what it takes, what it gives back, what runs it, what it costs, who
// checks it), because you should know what an agent does before you use it.
import "./agents.css";
import AgentMark from "./AgentMark";
import PropTypes from "prop-types";
import { useContext, useRef } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiArrowUpRight } from "react-icons/fi";
import newRequest from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext";
import { Spinner, ErrorState } from "../../components/ui";
import { useReveal } from "../../motion";
import { formatDate } from "../../utils/format";
import { t } from "../../i18n";
import { STATES } from "./labels";

export const useAgents = () => useQuery({ queryKey: ["agents"], queryFn: () => newRequest.get("/agents").then((r) => r.data), staleTime: 60000 });

export const RunState = ({ status }) => <span className={`ag-state is-${status}`}>{t(STATES[status] || status)}</span>;
RunState.propTypes = { status: PropTypes.string.isRequired };

const MyRuns = () => {
  const { currentUser } = useContext(AuthContext);
  const runs = useQuery({ queryKey: ["agent-runs", currentUser._id], queryFn: () => newRequest.get("/agents/runs").then((r) => r.data) });
  if (!runs.data?.length) return null;
  return (
    <section className="ag-runs" aria-labelledby="ag-runs-title">
      <h2 id="ag-runs-title">{t("Your runs")}</h2>
      <ul>
        {runs.data.slice(0, 8).map((r) => (
          <li key={r._id}>
            <Link to={`/agents/runs/${r._id}`}>
              <span className="ag-mark" aria-hidden="true" />
              <b>{t(r.agentName)}</b>
              <span className="ag-runs-when">{formatDate(r.createdAt)}</span>
              <RunState status={r.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default function Agents() {
  const { currentUser } = useContext(AuthContext);
  const agents = useAgents();
  const scope = useRef(null);
  useReveal(scope, [agents.data?.length]);

  return (
    <div className="ag" ref={scope}>
      <header className="ag-hero">
        <h1>{t("AI agents")}</h1>
        <p>{t("Digital teammates for bounded tasks. Each agent is built and checked by FreelySlah, reads only what you give it, starts only when you approve, and hands its work back for your review.")}</p>
        {agents.data?.length === 2 && <p className="ag-preview"><span aria-hidden="true" />{t("Preview: two agents today, more as each one is proven.")}</p>}
      </header>

      {agents.isLoading && <Spinner />}
      {agents.error && <ErrorState error={agents.error} onRetry={agents.refetch} />}

      <ol className="ag-list">
        {(agents.data || []).map((a) => (
          <li key={a.code} className="ag-row" data-reveal>
            <div className="ag-who">
              <AgentMark code={a.code} />
              <div>
                <h2><Link to={`/agents/${a.code}`}>{t(a.name)}</Link></h2>
                <p className="ag-cat">{t(a.category)} · {t("by {{owner}}", { owner: a.owner })}</p>
                <p>{t(a.summary)}</p>
              </div>
            </div>
            <dl className="ag-spec">
              <div><dt>{t("Takes")}</dt><dd>{a.inputs.map((i) => t(i.label)).join(" · ")}</dd></div>
              <div><dt>{t("Gives back")}</dt><dd>{a.outputs.map((o) => t(o)).join(" · ")}</dd></div>
              <div><dt>{t("Runs on")}</dt><dd>{t(a.engine.label)}</dd></div>
              <div><dt>{t("Cost")}</dt><dd>{t(a.cost.note)}</dd></div>
            </dl>
            <Link className="btn-ink ag-use" to={`/agents/${a.code}`}>
              {t("See what it does")} <FiArrowUpRight aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>

      {currentUser && <MyRuns />}
    </div>
  );
}
