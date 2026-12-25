// Budget-constrained team formation, shown as a decision: where each plan sits between cost and
// finish date, how it differs from the best team, who does what in which order, and where the
// money goes. All figures come from GET /projects/:id/team-options; nothing here is estimated.
import PropTypes from "prop-types";
import { useRef, useState } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Trans } from "react-i18next";
import { toast } from "react-toastify";
import TeamTimeline from "../../components/TeamTimeline.jsx";
import AgentMark from "../Agents/AgentMark.jsx";
import "../Agents/agents.css";
import { askConfirm } from "../../components/Dialogs/dialogs";
import { Card, EmptyState, ErrorState, Spinner } from "../../components/ui";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { avatar, formatDZD, formatDate, userName } from "../../utils/format";
import { t as tr, N_ } from "../../i18n";

const OPTION_LABELS = {
  best: [N_("Best team"), N_("The highest overall quality that fits the money left.")],
  cheapest: [N_("Lowest cost"), N_("Every role covered for the least money.")],
  earliest: [N_("Earliest finish"), N_("The team that can deliver soonest, within the money.")],
  balanced: [N_("Balanced"), N_("Weighs quality (half), money (a quarter) and time (a quarter).")],
  robust: [N_("Safest plan"), N_("Keeps 10 % of the money aside and still meets the deadline if work runs late.")],
  emerging: [N_("Emerging talent"), N_("The best team that gives a newcomer (no job or review here yet) a place, within the same money, deadline and order of work.")],
  hybrid: [N_("People and agents"), N_("An AI agent takes each role it fully covers and you check its work. The best people take the other roles.")],
  partial: [N_("Start with part of the team"), N_("No complete team fits yet: the best team for the roles that can be covered.")],
};
const BASIS_LABELS = {
  declared: N_("availability declared on the profile"),
  declared_with_estimates: N_("declared, other jobs estimated"),
  proposal_only: N_("only the proposal's schedule (capacity not declared)"),
  unknown: N_("availability unknown"),
};
const ISSUE_LABELS = {
  stretched: N_("takes longer: fewer free hours than offered"),
  full: N_("fully booked"),
  max_jobs: N_("at their limit of jobs at once"),
  no_schedule: N_("no start, duration or weekly hours given"),
  prerequisite_unknown: N_("waits for a hired role with no end date"),
  prerequisite_overdue: N_("waits for a hired role that is late"),
  prerequisite_disputed: N_("waits for a hired role in dispute"),
};
const PART_LABELS = { fit: N_("fit to the role"), rating: N_("reputation"), experience: N_("experience"), recommended: N_("supervisor recommendation") };

const DAY = 86400000;
const label = (kind) => tr(OPTION_LABELS[kind]?.[0] || kind);
// people only: an agent has no reputation or profile to score
const suitability = (o) => Math.round(o.quality / Math.max(1, o.people));
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / DAY);

/** How a plan differs from the reference plan (the first one: the best team, or the partial team). */
const Difference = ({ option, reference }) => {
  if (option === reference) return <span className="plan-diff">{tr("The reference for the others")}</span>;
  const money = option.total - reference.total;
  const time = option.finishDate && reference.finishDate ? days(option.finishDate, reference.finishDate) : null;
  const bits = [
    money < 0 ? tr("{{amount}} cheaper", { amount: formatDZD(-money) }) : money > 0 ? tr("{{amount}} more", { amount: formatDZD(money) }) : tr("Same cost"),
    time == null ? null : time < 0 ? tr("{{count}} day sooner", { count: -time }) : time > 0 ? tr("{{count}} day later", { count: time }) : tr("same finish"),
  ].filter(Boolean);
  return <span className="plan-diff">{bits.join(" · ")}</span>;
};
Difference.propTypes = { option: PropTypes.object.isRequired, reference: PropTypes.object.isRequired };

/** Cost (across) against finish date (down): lower-left is cheaper and sooner. A picture of the plan list below it. */
const TradeoffMap = ({ options, budget, deadlineDate, selected, onSelect }) => {
  const dated = options.filter((o) => o.finishDate);
  if (dated.length < 2) return null;
  const W = 420, H = 300, L = 14, R = 14, T = 22, B = 30;
  const costs = dated.map((o) => o.total);
  const x0 = Math.floor((Math.min(...costs) * 0.9) / 1000) * 1000;
  const x1 = Math.ceil((Math.max(budget || 0, ...costs) * 1.04) / 1000) * 1000;
  const times = dated.map((o) => Date.parse(o.finishDate));
  const deadline = deadlineDate ? Date.parse(deadlineDate) : null;
  const y0 = Math.min(...times) - DAY;
  const y1 = Math.max(deadline || 0, ...times) + DAY;
  const x = (v) => L + ((v - x0) / Math.max(1, x1 - x0)) * (W - L - R);
  const y = (v) => T + ((v - y0) / Math.max(1, y1 - y0)) * (H - T - B);
  const seen = new Map();
  return (
    <figure className="plan-map">
      <figcaption>
        <strong>{tr("Cost against finish date")}</strong>
        <span>{tr("Plans further left cost less; plans higher up finish sooner.")}</span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("Cost against finish date")} dir="ltr">
        <rect x={L} y={T} width={W - L - R} height={H - T - B} className="plan-map-field" />
        {budget > 0 && budget <= x1 && (
          <g className="plan-map-limit">
            <line x1={x(budget)} x2={x(budget)} y1={T} y2={H - B} />
            <text x={x(budget) - 6} y={T + 14} textAnchor="end">{tr("Budget")}</text>
          </g>
        )}
        {deadline && (
          <g className="plan-map-limit">
            <line x1={L} x2={W - R} y1={y(deadline)} y2={y(deadline)} />
            <text x={L + 6} y={y(deadline) - 6}>{tr("Deadline")} · {formatDate(deadlineDate)}</text>
          </g>
        )}
        <text className="plan-map-axis" x={L} y={H - 10}>{formatDZD(x0)}</text>
        <text className="plan-map-axis" x={W - R} y={H - 10} textAnchor="end">{formatDZD(x1)}</text>
        {dated.map((o) => {
          const cx = x(o.total), cy = y(Date.parse(o.finishDate));
          const key = `${Math.round(cx / 24)}:${Math.round(cy / 18)}`;
          const stack = seen.get(key) || 0;
          seen.set(key, stack + 1);
          const right = cx < W / 2;
          const names = label(o.kind) + (o.also?.length ? ` +${o.also.length}` : "");
          return (
            <g key={o.kind} className={`plan-map-point${o.kind === selected ? " is-selected" : ""}`} onClick={() => onSelect(o.kind)}>
              <circle cx={cx} cy={cy} r={o.kind === selected ? 9 : 7} />
              <text x={cx + (right ? 14 : -14)} y={cy + 4 + stack * 16} textAnchor={right ? "start" : "end"}>{names}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
};
TradeoffMap.propTypes = { options: PropTypes.array.isRequired, budget: PropTypes.number, deadlineDate: PropTypes.string, selected: PropTypes.string, onSelect: PropTypes.func.isRequired };

/** Where the plan's money goes, role by role, and what stays free. */
const MoneySplit = ({ option, budget, roleTitle }) => {
  if (!(budget > 0)) return null;
  const share = (v) => `${Math.max(0, Math.min(100, (v / budget) * 100))}%`;
  return (
    <div className="plan-money">
      <div className="plan-money-bar" aria-hidden="true">
        {option.picks.map((x) => <i key={x.candidateId} style={{ inlineSize: share(x.price) }} />)}
      </div>
      <ul>
        {option.picks.map((x) => (
          <li key={x.candidateId}><bdi>{roleTitle(x.roleId)}</bdi> <b><bdi>{formatDZD(x.price)}</bdi></b></li>
        ))}
        {option.leftover != null && <li className="is-free">{tr("Still free")} <b><bdi>{formatDZD(option.leftover)}</bdi></b></li>}
      </ul>
    </div>
  );
};
MoneySplit.propTypes = { option: PropTypes.object.isRequired, budget: PropTypes.number, roleTitle: PropTypes.func.isRequired };

/** Roles grouped by the order of work: a role sits one step after the roles it waits for (roles as the API gives them). */
const workSteps = (picks, projectRoles) => {
  const deps = new Map(projectRoles.map((r) => [String(r.id), (r.dependsOn || []).map(String)]));
  const inPlan = new Set(picks.map((x) => x.roleId));
  const memo = new Map();
  const step = (id, trail = new Set()) => {
    if (memo.has(id)) return memo.get(id);
    if (trail.has(id)) return 0;
    trail.add(id);
    const before = (deps.get(id) || []).filter((d) => inPlan.has(d));
    const s = before.length ? 1 + Math.max(...before.map((d) => step(d, trail))) : 0;
    memo.set(id, s);
    return s;
  };
  const steps = [];
  for (const x of picks) (steps[step(x.roleId)] ||= []).push(x);
  return steps.filter(Boolean);
};

/** An agent's seat in a plan: its price, what it was measured on, and the way to keep a person there. */
const AgentSeat = ({ pick, agent, isOwner, onKeepPerson }) => (
  <>
    <div className="plan-seat-person">
      <AgentMark code={agent.code} />
      <div>
        <Link to={`/agents/${agent.code}`}>{tr(agent.name)}</Link>
        <span>{tr("AI agent")} · <bdi>{formatDZD(pick.price)}</bdi></span>
      </div>
    </div>
    <p className="plan-seat-dates">{pick.startDate ? formatDate(pick.startDate) : tr("Dates unknown")}</p>
    <p className="plan-seat-note">{tr("One day is planned for you to run it and check the result.")}</p>
    <details className="plan-seat-why">
      <summary>{tr("How well does it work?")}</summary>
      <p>{tr(agent.evaluation)}</p>
    </details>
    {isOwner && <button type="button" className="plan-fix" onClick={() => onKeepPerson(pick.roleId)}>{tr("Keep a person")}</button>}
  </>
);
AgentSeat.propTypes = { pick: PropTypes.object.isRequired, agent: PropTypes.object.isRequired, isOwner: PropTypes.bool, onKeepPerson: PropTypes.func.isRequired };

const PlanDetail = ({ option, project, roles, cand, agents, budget, range, isOwner, busy, onApply, onKeepPerson }) => {
  const roleTitle = (id) => roles.find((r) => r.id === id)?.title;
  const waitsFor = (roleId) =>
    (roles.find((r) => r.id === roleId)?.dependsOn || []).map((d) => roleTitle(String(d))).filter(Boolean);
  const steps = workSteps(option.picks, roles);
  const scope = useRef(null);
  const shownTotal = useRef(option.total);
  // Switching plans answers the click: the total counts to the new figure, the money bar is re-laid,
  // seats settle in step order and the schedule bars grow from their start dates.
  useGSAP(
    () => {
      const total = scope.current.querySelector(".plan-total bdi")?.firstChild;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const rtl = document.documentElement.dir === "rtl";
        const from = rtl ? "100% 50%" : "0% 50%";
        const n = { v: shownTotal.current };
        gsap.to(n, { v: option.total, duration: 0.7, ease: "power2.out", onUpdate: () => { if (total) total.nodeValue = formatDZD(Math.round(n.v)); } });
        gsap.fromTo(".plan-money-bar i", { scaleX: 0, transformOrigin: from }, { scaleX: 1, duration: 0.55, ease: "power3.out", stagger: 0.06 });
        gsap.fromTo(".plan-seat", { y: 14, opacity: 0 }, { y: 0, opacity: 1, duration: 0.5, ease: "power3.out", stagger: 0.07, delay: 0.1 });
        gsap.fromTo(".time-track > div", { scaleX: 0, transformOrigin: from }, { scaleX: 1, duration: 0.7, ease: "expo.out", stagger: 0.08, delay: 0.2 });
      });
      shownTotal.current = option.total;
      return () => { mm.revert(); if (total) total.nodeValue = formatDZD(option.total); };
    },
    { scope, dependencies: [option.kind, option.total] }
  );
  return (
    <section ref={scope} id={"plan-" + option.kind} tabIndex={-1} className="plan-detail" data-testid={`team-option-${option.kind}`} aria-labelledby={`plan-title-${option.kind}`}>
      <header className="plan-heading">
        <div>
          <h3 id={`plan-title-${option.kind}`}>{label(option.kind)}</h3>
          <p>{tr(OPTION_LABELS[option.kind]?.[1] || "")}</p>
          {option.also?.length > 0 && (
            <p className="plan-also" data-testid="team-option-also">{tr("Also the: {{list}}", { list: option.also.map(label).join(", ") })}</p>
          )}
        </div>
        <div className="plan-figures">
          <p className="plan-total"><bdi>{formatDZD(option.total)}</bdi></p>
          <p>
            {option.picks.some((x) => x.agent)
              ? tr("{{amount}} left · quality of the people {{score}}/100", { amount: formatDZD(option.leftover), score: suitability(option) })
              : tr("{{amount}} left · quality {{score}}/100", { amount: formatDZD(option.leftover), score: suitability(option) })}
          </p>
          <p data-testid="team-option-finish">
            {option.finishDate
              ? option.slack != null
                ? tr("Done by {{date}} · {{count}} day to spare", { date: formatDate(option.finishDate), count: option.slack })
                : tr("Done by {{date}}", { date: formatDate(option.finishDate) })
              : tr("Finish date unknown")}
          </p>
        </div>
      </header>

      <MoneySplit option={option} budget={budget} roleTitle={roleTitle} />

      <h4 className="plan-subhead">{tr("Who does what, in which order")}</h4>
      <ol className="plan-flow" data-steps={Math.min(steps.length, 5)}>
        {steps.map((group, i) => (
          <li key={i} className="plan-step">
            <span className="plan-step-label">{tr("Step {{n}}", { n: i + 1 })}</span>
            <ul>
              {group.map((x) => {
                const c = cand.get(x.candidateId);
                const critical = option.critical?.includes(x.roleId) && option.picks.length > 1;
                const before = waitsFor(x.roleId);
                if (x.agent) {
                  return (
                    <li key={x.candidateId} className="plan-seat is-agent" data-testid="agent-seat">
                      <p className="plan-seat-role"><bdi>{roleTitle(x.roleId)}</bdi></p>
                      <AgentSeat pick={x} agent={agents.find((a) => a.roleId === x.roleId)} isOwner={isOwner} onKeepPerson={onKeepPerson} />
                    </li>
                  );
                }
                return (
                  <li key={x.candidateId} className={`plan-seat${critical ? " is-critical" : ""}`}>
                    <p className="plan-seat-role"><bdi>{roleTitle(x.roleId)}</bdi></p>
                    <div className="plan-seat-person">
                      <img src={avatar(c?.freelancer)} alt="" width="40" height="40" />
                      <div>
                        <Link to={`/profile/${x.freelancerId}`}><bdi>{userName(c?.freelancer)}</bdi></Link>
                        <span><bdi>{formatDZD(x.price)}</bdi></span>
                      </div>
                    </div>
                    <p className="plan-seat-dates">
                      {x.startDate ? tr("{{from}} → {{to}}", { from: formatDate(x.startDate), to: formatDate(x.finishDate) }) : tr("Dates unknown")}
                    </p>
                    {before.length > 0 && <p className="plan-seat-note">{tr("Starts after:")} <bdi>{before.join(" · ")}</bdi></p>}
                    <p className="plan-seat-note">
                      {[
                        critical && tr("on the critical path"),
                        c?.timing && tr(BASIS_LABELS[c.timing.basis] || BASIS_LABELS.unknown),
                        c?.timing?.issues?.includes("stretched") && tr(ISSUE_LABELS.stretched),
                      ].filter(Boolean).join(" · ")}
                    </p>
                    {c && (
                      <details className="plan-seat-why">
                        <summary>{tr("Suitability {{score}}/100", { score: c.quality })}</summary>
                        <ul>
                          {Object.entries(c.parts)
                            .filter(([k, v]) => k !== "recommended" || v)
                            .map(([k, v]) => (
                              <li key={k}>
                                <span>{tr(PART_LABELS[k])}</span>
                                <meter min="0" max="1" value={v} aria-label={tr(PART_LABELS[k])} />
                                <b>{Math.round(v * 100)} %</b>
                              </li>
                            ))}
                        </ul>
                        {c.matchedSkills.length > 0 && <p>{tr("skills: {{list}}", { list: c.matchedSkills.join(", ") })}</p>}
                        {c.completed > 0 && <p>{tr("{{count}} job done", { count: c.completed })}</p>}
                      </details>
                    )}
                  </li>
                );
              })}
            </ul>
          </li>
        ))}
      </ol>
      {option.kind === "partial" && (
        <p className="plan-seat-note">{tr("Not covered:")} {roles.filter((r) => !option.picks.some((x) => x.roleId === r.id)).map((r) => r.title).join(", ")}</p>
      )}

      <TeamTimeline range={range} roles={project.roles} option={option} roleTitle={roleTitle} />

      {option.rebalance.length > 0 && (
        <p className="plan-warning">
          {tr("Moves budget between roles: {{changes}}. The total stays within your budget.", { changes: option.rebalance.map((r) => `${r.title} ${formatDZD(r.from)} → ${formatDZD(r.to)}`).join(", ") })}
        </p>
      )}
      {!option.proven && <p className="plan-seat-note">{tr("Search stopped early: this option is good but may not be the very best.")}</p>}
      {isOwner && (
        <button className="btn-primary plan-use" disabled={!!busy} onClick={() => onApply(option)}>
          {busy === option.kind ? tr("Updating…") : tr("Use this team")}
        </button>
      )}
    </section>
  );
};
PlanDetail.propTypes = {
  option: PropTypes.object.isRequired, project: PropTypes.object.isRequired, roles: PropTypes.array.isRequired, cand: PropTypes.instanceOf(Map).isRequired,
  agents: PropTypes.array.isRequired, budget: PropTypes.number, range: PropTypes.array, isOwner: PropTypes.bool, busy: PropTypes.string, onApply: PropTypes.func.isRequired,
  onKeepPerson: PropTypes.func.isRequired,
};

/** No complete team: why, and what the client can do about it, with a way to do it. */
const Blockers = ({ infeasible, project, isOwner, withAgents, onFindPeople, onUseAgent }) => {
  const reason = (r) => {
    switch (r.kind) {
      case "deadline":
        return tr("The earliest any complete team can finish is {{date}}, {{count}} day after the deadline.", { date: formatDate(r.earliestFinishDate), count: r.late });
      case "too_late":
        return tr("Nobody can finish “{{role}}” by the deadline (earliest: {{date}}).", { role: r.title, date: formatDate(r.earliestFinishDate) });
      case "availability_unknown":
        return tr("Nobody who applied for “{{role}}” has said when they can work.", { role: r.title });
      case "search_stopped":
        return tr("The search stopped before checking every combination: a team may exist. Try again with fewer proposals.");
      case "combination":
        return tr("The same freelancers are the only ones who fit several roles.");
      default:
        return null;
    }
  };
  const editProject = isOwner && <Link className="plan-fix" to={`/updateproject/${project._id}`}>{tr("Edit the project")}</Link>;
  return (
    <Card className="plan-blockers" data-testid="team-infeasible">
      <p className="plan-blockers-title">{withAgents ? tr("No complete team of people fits yet") : tr("No complete team fits yet")}</p>
      <div className="plan-blockers-grid">
        <div>
          <h4 className="plan-subhead">{tr("What stands in the way")}</h4>
          <ul>
            {infeasible.missing.length > 0 && <li>{tr("No proposal yet for:")} {infeasible.missing.map((m) => m.title).join(", ")}.</li>}
            {infeasible.shortfall > 0 && (
              <li>{tr("The cheapest complete team costs {{cost}}, {{shortfall}} more than what is free.", { cost: formatDZD(infeasible.cheapestComplete), shortfall: formatDZD(infeasible.shortfall) })}</li>
            )}
            {(infeasible.reasons || []).map((r, i) => reason(r) && <li key={`r${i}`}>{reason(r)}</li>)}
          </ul>
        </div>
        {infeasible.remedies.length > 0 && (
          <div>
            <h4 className="plan-subhead">{tr("What you can do")}</h4>
            <ul>
              {infeasible.remedies.map((r, i) => (
                <li key={i}>
                  <span>
                    {r.kind === "use_agent" && tr("The {{agent}} agent can do “{{role}}”.", { agent: tr(r.agentName), role: r.title })}
                    {r.kind === "raise_budget" && tr("Raise the budget by {{amount}}.", { amount: formatDZD(r.amount) })}
                    {r.kind === "extend_deadline" && tr("Move the deadline to {{date}} ({{count}} day later).", { date: formatDate(r.finishDate), count: r.days })}
                    {r.kind === "raise_budget_and_extend" && tr("Raise the budget by {{amount}} and move the deadline back by {{count}} day.", { amount: formatDZD(r.amount), count: r.days })}
                    {r.kind === "confirm_availability" && tr("Ask the applicants for “{{role}}” to add their start date, duration and weekly hours.", { role: r.title })}
                    {r.kind === "drop_role" && tr("Or drop “{{role}}”: the other roles fit for {{amount}}.", { role: r.title, amount: formatDZD(r.total) })}
                    {r.kind === "more_proposals" &&
                      (r.cheapest
                        ? tr("Or find a cheaper “{{role}}” (the lowest offer is {{amount}}).", { role: r.title, amount: formatDZD(r.cheapest) })
                        : tr("Invite freelancers for “{{role}}”.", { role: r.title }))}
                  </span>
                  {["raise_budget", "extend_deadline", "raise_budget_and_extend", "drop_role"].includes(r.kind) && editProject}
                  {r.kind === "use_agent" && isOwner && <button type="button" className="plan-fix" onClick={() => onUseAgent(r)}>{tr("Give it this role")}</button>}
                  {r.kind === "more_proposals" && onFindPeople && <button type="button" className="plan-fix" onClick={onFindPeople}>{tr("See who fits")}</button>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Card>
  );
};
Blockers.propTypes = { infeasible: PropTypes.object.isRequired, project: PropTypes.object.isRequired, isOwner: PropTypes.bool, withAgents: PropTypes.bool, onFindPeople: PropTypes.func, onUseAgent: PropTypes.func.isRequired };

const TeamBuilder = ({ project, isOwner, onApplied, onFindPeople }) => {
  const [busy, setBusy] = useState("");
  const [policy, setPolicy] = useState("standard");
  const [chosen, setChosen] = useState("");
  const [kept, setKept] = useState([]); // roles an agent could take, that the client keeps for people
  const q = useQuery({
    queryKey: ["team-options", project._id, policy, kept.join(",")],
    queryFn: async () => (await newRequest.get(`/projects/${project._id}/team-options`, { params: { policy, ...(kept.length && { people: kept.join(",") }) } })).data,
    placeholderData: keepPreviousData,
  });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { roles, options, infeasible, candidates, agents, budget, deadlineDate } = q.data;
  if (!roles.length) return <EmptyState title={tr("Every role is filled or being hired")} />;
  const selected = options.find((o) => o.kind === chosen) || options[0];
  const dates = options.flatMap((o) => o.picks.flatMap((pick) => [pick.startDate, pick.finishDate])).filter(Boolean).map(Date.parse).filter(Number.isFinite);
  const range = dates.length ? [Math.min(...dates), Math.max(...dates)] : undefined;
  const cand = new Map(candidates.map((c) => [c.id, c]));
  const roleTitle = (id) => roles.find((r) => r.id === id)?.title;
  const placed = new Set(options.flatMap((o) => o.picks.map((x) => x.candidateId)));
  const aside = candidates.filter((c) => !placed.has(c.id) && (c.timing?.blocked || (deadlineDate && c.schedulable === false)));

  // Hiring still comes after, one person at a time; an agent takes its role at once, so that part is confirmed
  const confirmAgents = (given) => {
    const names = given.map((a) => `${a.title} (${tr(a.name)})`).join(", ");
    const applicants = given.reduce((s, a) => s + a.applicants, 0);
    return askConfirm(
      [
        tr("Give these roles to AI agents: {{list}}? They close to new proposals, and you can give them back to people at any time.", { list: names }),
        applicants > 0 && tr("{{count}} person applied. Their proposal stays available until you accept the agent's result.", { count: applicants }),
      ].filter(Boolean).join("\n\n"),
      { title: tr("People and agents"), confirmLabel: tr("Give the roles") }
    );
  };
  const apply = async (option) => {
    const given = agents.filter((a) => option.picks.some((x) => x.agent && x.roleId === a.roleId));
    if (given.length && !(await confirmAgents(given))) return;
    setBusy(option.kind);
    try {
      const res = await newRequest.post(`/projects/${project._id}/team-options/apply`, {
        picks: option.picks.map((x) => (x.agent ? { roleId: x.roleId, agent: x.agent } : { proposalId: x.candidateId })),
      });
      const moved = res.data.changes.map((c) => `${c.title}: ${formatDZD(c.from)} → ${formatDZD(c.to)}`).join(", ");
      if (option.picks.every((x) => x.agent)) toast.success(tr("The agent holds the role. Run it when you are ready."));
      else toast.success(moved ? tr("Role budgets updated ({{changes}}). Now hire each freelancer.", { changes: moved }) : tr("Role budgets updated. Now hire each freelancer."));
      const waiting = (res.data.schedules || []).filter((x) => x.status === "proposed").length;
      if (waiting) toast.info(tr("{{count}} freelancer(s) must first agree to the dates of this plan; they have been notified.", { count: waiting }));
      onApplied();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="team-builder" data-testid="team-builder">
      <header className="plan-intro">
        <div>
          <h2>{tr("Compare teams")}</h2>
          <p>
            {tr("{{count}} open role", { count: roles.length })} ({roles.map((r) => r.title).join(", ")}) · {tr("{{count}} pending proposal", { count: candidates.length })} ·{" "}
            <Trans i18nKey="<b>{{amount}}</b> free for these roles." values={{ amount: formatDZD(budget) }} components={{ b: <b /> }} />{" "}
            {deadlineDate
              ? tr("Every team must finish by {{date}}, with roles that wait for others starting after them.", { date: formatDate(deadlineDate) })
              : tr("No deadline set: dates are shown where freelancers gave them.")}
          </p>
        </div>
        <label className="plan-policy">
          {tr("Ranking")}
          <select className="input" value={policy} onChange={(e) => setPolicy(e.target.value)} data-testid="team-policy">
            <option value="standard">{tr("Standard (counts experience on the platform)")}</option>
            <option value="no_experience">{tr("Without experience (fairer to newcomers)")}</option>
          </select>
        </label>
      </header>

      {infeasible && (
        <Blockers
          infeasible={infeasible}
          project={project}
          isOwner={isOwner}
          withAgents={options.some((o) => o.kind === "hybrid")}
          onFindPeople={onFindPeople}
          onUseAgent={(r) => apply({ kind: "agent", picks: [{ roleId: r.roleId, agent: r.agent }] })}
        />
      )}
      {kept.length > 0 && (
        <ul className="plan-kept">
          {agents.filter((a) => kept.includes(a.roleId)).map((a) => (
            <li key={a.roleId}>
              <span>{tr("You keep “{{role}}” for a person.", { role: a.title })}</span>
              <button type="button" className="plan-fix" onClick={() => setKept(kept.filter((id) => id !== a.roleId))}>{tr("Plan it with the {{agent}} agent", { agent: tr(a.name) })}</button>
            </li>
          ))}
        </ul>
      )}

      {options.length > 0 && (
        <div className="plan-board">
            <ul className="plan-picker" aria-label={tr("Plans")}>
              {options.map((o) => (
                <li key={o.kind}>
                  <button type="button" aria-pressed={o === selected} onClick={() => setChosen(o.kind)}>
                    <span className="plan-name">{label(o.kind)}</span>
                    {!!o.also?.length && <small>{tr("Also the: {{list}}", { list: o.also.map(label).join(", ") })}</small>}
                    <span className="plan-cost">
                      <bdi>{formatDZD(o.total)}</bdi>
                      {budget > 0 && <span className="cost-track" aria-hidden="true"><i style={{ inlineSize: Math.min(100, (o.total * 100) / budget) + "%" }} /></span>}
                    </span>
                    <span className="plan-meta">
                      {o.finishDate ? formatDate(o.finishDate) : tr("Dates unknown")} · {tr("{{n}}/{{total}} roles", { n: o.picks.length, total: roles.length })} · {tr("suitability {{score}}/100", { score: suitability(o) })}
                    </span>
                    <Difference option={o} reference={options[0]} />
                  </button>
                </li>
              ))}
            </ul>
          <PlanDetail option={selected} project={project} roles={roles} cand={cand} agents={agents} budget={budget} range={range} isOwner={isOwner} busy={busy} onApply={apply} onKeepPerson={(id) => setKept([...kept, id])} />
          <aside className="plan-side">
            <TradeoffMap options={options} budget={budget} deadlineDate={deadlineDate} selected={selected.kind} onSelect={setChosen} />
            <p className="plan-honesty">{tr("Scores compare suitability. They do not predict the chance of success.")}{" "}
              {options.some((o) => o.kind === "hybrid") && tr("Agents are not scored: a plan with agents is compared on its people, its cost and its dates.")} {tr("Missing availability is never taken as “free any time”.")}</p>
          </aside>
        </div>
      )}

      {options.length > 0 && (
        <details className="plan-comparison">
          <summary>{tr("Show the plans as a table")}</summary>
          <table>
            <thead>
              <tr>
                <th scope="col">{tr("Plan")}</th>
                <th scope="col">{tr("Total cost")}</th>
                <th scope="col">{tr("Estimated finish")}</th>
                <th scope="col">{tr("Roles covered")}</th>
                <th scope="col">{tr("Suitability")}</th>
              </tr>
            </thead>
            <tbody>
              {options.map((o) => (
                <tr key={o.kind}>
                  <th scope="row">{label(o.kind)}</th>
                  <td data-field={tr("Total cost")}><bdi>{formatDZD(o.total)}</bdi></td>
                  <td data-field={tr("Estimated finish")}>{o.finishDate ? formatDate(o.finishDate) : tr("Dates unknown")}</td>
                  <td data-field={tr("Roles covered")}><bdi>{o.picks.length} / {roles.length}</bdi></td>
                  <td data-field={tr("Suitability")}><bdi>{suitability(o)} / 100</bdi></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>{tr("These estimates include only the roles shown.")}</p>
        </details>
      )}

      {aside.length > 0 && (
        <Card className="plan-aside" data-testid="team-aside">
          <p className="plan-subhead">{tr("Not placed in any team")}</p>
          <ul>
            {aside.map((c) => (
              <li key={c.id}>
                <bdi>{userName(c.freelancer)}</bdi> ({roleTitle(c.roleId)}): {(c.timing?.blocked ? [c.timing.blocked] : c.timing?.issues || []).map((k) => tr(ISSUE_LABELS[k] || BASIS_LABELS.unknown)).join(", ")}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {!options.length && !infeasible && <EmptyState title={tr("No proposals for the open roles yet")} />}
    </div>
  );
};
TeamBuilder.propTypes = { project: PropTypes.object.isRequired, isOwner: PropTypes.bool, onApplied: PropTypes.func.isRequired, onFindPeople: PropTypes.func };

export default TeamBuilder;
