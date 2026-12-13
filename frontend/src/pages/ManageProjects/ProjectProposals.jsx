import "./project-plans.css";
import TeamTimeline from "../../components/TeamTimeline.jsx";
import { useContext, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Trans } from "react-i18next";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext.jsx";
import PaymentMethods, { goToPayment } from "../../components/PaymentMethods.jsx";
import Contracts, { MilestoneEditor, cleanPlan } from "../../components/Contracts.jsx";
import { BackLink, Card, Container, EmptyState, ErrorState, Modal, Spinner, Stars, StatusBadge, Tabs } from "../../components/ui";
import { PROPOSAL_STATUS } from "../Project/Project.jsx";
import ScheduleAgreement from "../../components/ScheduleAgreement.jsx";
import { ClientDiscovery } from "../../components/TeamDiscovery.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { PROJECT_STATUS, avatar, budgetLabel, formatDZD, formatDate, rating, timeAgo, userName } from "../../utils/format";
import { t as tr, N_ } from "../../i18n";

const seatOf = (proposal) => (proposal.kind === "supervisor" ? "supervisor" : proposal.roleId || "work");

const BudgetBar = ({ summary }) => {
  if (!summary) return null;
  const pct = (v) => `${Math.min(100, (v / summary.budget) * 100)}%`;
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap justify-between gap-2 text-sm mb-2">
        <span className="font-medium">{tr("Budget {{amount}}", { amount: formatDZD(summary.budget) })}</span>
        <span className="text-gray-600">
          {tr("Committed {{amount}}", { amount: formatDZD(summary.committed) })}
          {summary.pending > 0 && ` · ${tr("Awaiting payment {{amount}}", { amount: formatDZD(summary.pending) })}`}
          {summary.reserved > 0 && ` · ${tr("Reserved for supervisor {{amount}}", { amount: formatDZD(summary.reserved) })}`} ·{" "}
          <b>{tr("Left {{amount}}", { amount: formatDZD(summary.remaining) })}</b>
        </span>
      </div>
      <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden flex">
        <div className="bg-[#1F4B3F]" style={{ width: pct(summary.committed) }} />
        <div className="bg-yellow-400" style={{ width: pct(summary.pending || 0) }} />
        <div className="bg-[#5BBB7B]/50" style={{ width: pct(summary.reserved) }} />
      </div>
      <p className="text-xs text-gray-500 mt-2">{tr("You can never hire beyond your budget or a role's budget. An unpaid hire holds its amount for up to an hour. Raise budgets from “Edit” if you need to.")}</p>
    </Card>
  );
};

/** Freelancers the platform recommends for the project (or a role), with an invite button. */
const Matches = ({ project }) => {
  const qc = useQueryClient();
  const [roleId, setRoleId] = useState(project.isTeam ? project.roles.find((r) => !r.freelancerId)?._id || "" : "");
  const matches = useQuery({
    queryKey: ["matches", project._id, roleId],
    queryFn: async () => (await newRequest.get(`/projects/${project._id}/matches`, { params: roleId ? { roleId } : {} })).data,
  });
  const invite = async (m) => {
    try {
      await newRequest.post(`/projects/${project._id}/invite`, { userId: m.freelancer._id, ...(roleId && { roleId }) });
      toast.success(tr("{{name}} was invited to apply", { name: userName(m.freelancer) }));
      qc.invalidateQueries({ queryKey: ["matches", project._id] });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  return (
    <div>
      {project.isTeam && (
        <div className="flex flex-wrap gap-2 mb-4">
          {project.roles.map((r) => (
            <button
              key={r._id}
              onClick={() => setRoleId(r._id)}
              className={`px-3 py-1.5 rounded-full border text-sm ${roleId === r._id ? "border-[#5BBB7B] bg-green-50 text-[#1F4B3F]" : ""}`}
            >
              {r.title}
              {r.freelancerId ? " ✓" : ""}
            </button>
          ))}
        </div>
      )}
      {matches.isLoading ? (
        <Spinner />
      ) : matches.error ? (
        <ErrorState error={matches.error} onRetry={matches.refetch} />
      ) : !matches.data.length ? (
        <EmptyState title={tr("No matching freelancers yet")} text={tr("Add more skills to the project so we can find the right people.")} />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {matches.data.map((m) => (
            <Card key={m.freelancer._id} className="!p-5">
              <div className="flex items-start justify-between gap-3">
                <Link to={`/profile/${m.freelancer._id}`} className="flex items-center gap-3">
                  <img src={avatar(m.freelancer)} alt="" className="w-11 h-11 rounded-full object-cover" />
                  <div>
                    <p className="font-semibold">{userName(m.freelancer)}</p>
                    <p className="text-xs text-gray-500">{m.freelancer.userOccupation || m.freelancer.profileTitle}</p>
                  </div>
                </Link>
                <span className="text-xs bg-green-50 text-green-800 rounded-full px-2 py-0.5 whitespace-nowrap">{tr("Match")} {Math.round(m.score)}</span>
              </div>
              <p className="text-xs text-gray-600 mt-3">{m.reasons.join(" · ")}</p>
              {m.matchedSkills.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-2">
                  {m.matchedSkills.map((s) => (
                    <span key={s} className="text-xs bg-[#F1F2F4] rounded-full px-2 py-0.5">
                      {s}
                    </span>
                  ))}
                </div>
              )}
              <div className="flex gap-2 mt-4">
                <Link to={`/message?to=${m.freelancer._id}`} className="btn-outline !py-1.5 !text-sm">
                  {tr("Message")}
                </Link>
                {m.applied ? (
                  <span className="text-sm text-gray-500 self-center">{tr("Already applied")}</span>
                ) : m.invited ? (
                  <span className="text-sm text-green-700 self-center">{tr("Invited ✓")}</span>
                ) : (
                  <button className="btn-primary !py-1.5 !text-sm" onClick={() => invite(m)}>
                    {tr("Invite to apply")}
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

const OPTION_LABELS = {
  best: [N_("Best team"), N_("The highest overall quality that fits the money left.")],
  cheapest: [N_("Lowest cost"), N_("Every role covered for the least money.")],
  earliest: [N_("Earliest finish"), N_("The team that can deliver soonest, within the money.")],
  balanced: [N_("Balanced"), N_("Weighs quality (half), money (a quarter) and time (a quarter).")],
  robust: [N_("Safest plan"), N_("Keeps 10 % of the money aside and still meets the deadline if work runs late.")],
  emerging: [N_("Emerging talent"), N_("The best team that gives a newcomer (no job or review here yet) a place, within the same money, deadline and order of work.")],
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

/** Budget-constrained team formation: complete teams from the pending proposals, or why none fits. */
const TeamBuilder = ({ project, isOwner, onApplied }) => {
  const [busy, setBusy] = useState("");
  const [policy, setPolicy] = useState("standard");
  const q = useQuery({
    queryKey: ["team-options", project._id, policy],
    queryFn: async () => (await newRequest.get(`/projects/${project._id}/team-options`, { params: { policy } })).data,
  });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { roles, options, infeasible, candidates, budget, deadlineDate } = q.data;
  if (!roles.length) return <EmptyState title={tr("Every role is filled or being hired")} />;
  const dates = options.flatMap(o => o.picks.flatMap(pick => [pick.startDate, pick.finishDate])).filter(Boolean).map(Date.parse).filter(Number.isFinite);
  const range = dates.length ? [Math.min(...dates), Math.max(...dates)] : undefined;
  const cand = new Map(candidates.map((c) => [c.id, c]));
  const roleTitle = (id) => roles.find((r) => r.id === id)?.title;
  const placed = new Set(options.flatMap((o) => o.picks.map((x) => x.candidateId)));
  const aside = candidates.filter((c) => !placed.has(c.id) && (c.timing?.blocked || (deadlineDate && c.schedulable === false)));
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

  const apply = async (option) => {
    setBusy(option.kind);
    try {
      const res = await newRequest.post(`/projects/${project._id}/team-options/apply`, { picks: option.picks.map((x) => ({ proposalId: x.candidateId })) });
      const moved = res.data.changes.map((c) => `${c.title}: ${formatDZD(c.from)} → ${formatDZD(c.to)}`).join(", ");
      toast.success(moved ? tr("Role budgets updated ({{changes}}). Now hire each freelancer.", { changes: moved }) : tr("Role budgets updated. Now hire each freelancer."));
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
      {!!options.length && (
        <section className="plan-comparison">
          <h2>{tr("Compare teams")}</h2>
          <p>{tr("Select a plan to see its members, schedule and trade-offs.")}</p>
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
              {options.map(o => (
                <tr key={o.kind}>
                  <th scope="row">
                    <a href={"#plan-" + o.kind}>{tr(OPTION_LABELS[o.kind][0])}</a>
                    {!!o.also?.length && <small>{o.also.map(kind => tr(OPTION_LABELS[kind][0])).join(" · ")}</small>}
                  </th>
                  <td data-field={tr("Total cost")}>
                    <bdi>{formatDZD(o.total)}</bdi>
                    {budget > 0 && <span className="cost-track" aria-hidden="true"><i style={{inlineSize: Math.min(100, o.total * 100 / budget) + "%"}} /></span>}
                  </td>
                  <td data-field={tr("Estimated finish")}>{o.finishDate ? formatDate(o.finishDate) : tr("Dates unknown")}</td>
                  <td data-field={tr("Roles covered")}><bdi>{o.picks.length} / {roles.length}</bdi></td>
                  <td data-field={tr("Suitability")}><bdi>{Math.round(o.quality / Math.max(1, o.picks.length))} / 100</bdi></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>{tr("These estimates include only the roles shown.")}</p>
        </section>
      )}
      <p className="mb-3 text-sm font-medium">{tr("Scores compare suitability. They do not predict the chance of success.")}</p>
      <label className="text-sm flex flex-wrap items-center gap-2 mb-3">
        {tr("Ranking")}
        <select className="input !w-auto !py-1" value={policy} onChange={(e) => setPolicy(e.target.value)} data-testid="team-policy">
          <option value="standard">{tr("Standard (counts experience on the platform)")}</option>
          <option value="no_experience">{tr("Without experience (fairer to newcomers)")}</option>
        </select>
      </label>
      <p className="text-sm text-gray-600 mb-4">
        {tr("{{count}} open role", { count: roles.length })} ({roles.map((r) => r.title).join(", ")}) · {tr("{{count}} pending proposal", { count: candidates.length })} ·{" "}
        <Trans i18nKey="<b>{{amount}}</b> free for these roles." values={{ amount: formatDZD(budget) }} components={{ b: <b /> }} />{" "}
        {policy === "no_experience"
          ? tr("Ranking without experience: quality combines fit to the role (56 %), reputation (33 %) and the supervisor's recommendation (11 %). A freelancer holds one role at most.")
          : tr("Quality combines fit to the role (50 %), reputation (30 %), experience (10 %) and the supervisor's recommendation (10 %). A freelancer holds one role at most.")}{" "}
        {deadlineDate
          ? tr("Every team must finish by {{date}}, with roles that wait for others starting after them.", { date: formatDate(deadlineDate) })
          : tr("No deadline set: dates are shown where freelancers gave them.")}{" "}
        {tr("Missing availability is never taken as “free any time”.")}
      </p>
      {infeasible && (
        <Card className="mb-4 !border-orange-300" data-testid="team-infeasible">
          <p className="font-semibold text-orange-900">{tr("No complete team fits yet")}</p>
          <ul className="list-disc ms-5 mt-2 text-sm space-y-1">
            {infeasible.missing.length > 0 && <li>{tr("No proposal yet for:")} {infeasible.missing.map((m) => m.title).join(", ")}.</li>}
            {infeasible.shortfall > 0 && (
              <li>
                {tr("The cheapest complete team costs {{cost}}, {{shortfall}} more than what is free.", { cost: formatDZD(infeasible.cheapestComplete), shortfall: formatDZD(infeasible.shortfall) })}
              </li>
            )}
            {(infeasible.reasons || []).map((r, i) => reason(r) && <li key={`r${i}`}>{reason(r)}</li>)}
            {infeasible.remedies.map((r, i) => (
              <li key={i}>
                {r.kind === "raise_budget" && tr("Raise the budget by {{amount}}.", { amount: formatDZD(r.amount) })}
                {r.kind === "extend_deadline" && tr("Move the deadline to {{date}} ({{count}} day later).", { date: formatDate(r.finishDate), count: r.days })}
                {r.kind === "raise_budget_and_extend" && tr("Raise the budget by {{amount}} and move the deadline back by {{count}} day.", { amount: formatDZD(r.amount), count: r.days })}
                {r.kind === "confirm_availability" && tr("Ask the applicants for “{{role}}” to add their start date, duration and weekly hours.", { role: r.title })}
                {r.kind === "drop_role" && tr("Or drop “{{role}}”: the other roles fit for {{amount}}.", { role: r.title, amount: formatDZD(r.total) })}
                {r.kind === "more_proposals" &&
                  (r.cheapest
                    ? tr("Or find a cheaper “{{role}}” (the lowest offer is {{amount}}).", { role: r.title, amount: formatDZD(r.cheapest) })
                    : tr("Invite freelancers for “{{role}}”.", { role: r.title }))}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="plan-options">
        {options.map((o) => (
          <Card id={"plan-" + o.kind} tabIndex={-1} key={o.kind} data-testid={`team-option-${o.kind}`}>
            <div className="plan-heading">
              <div>
                <h3 className="font-semibold">{tr(OPTION_LABELS[o.kind][0])}</h3>
                <p className="text-xs text-gray-500">{tr(OPTION_LABELS[o.kind][1])}</p>
                {o.also?.length > 0 && (
                  <p className="text-xs text-[#1F4B3F] mt-1" data-testid="team-option-also">
                    {tr("Also the: {{list}}", { list: o.also.map((k) => tr(OPTION_LABELS[k][0])).join(", ") })}
                  </p>
                )}
              </div>
              <div className="text-end">
                <p className="text-xl font-semibold">{formatDZD(o.total)}</p>
                <p className="text-xs text-gray-500">{tr("{{amount}} left · quality {{score}}/100", { amount: formatDZD(o.leftover), score: Math.round(o.quality / Math.max(1, o.picks.length)) })}</p>
                <p className="text-xs text-gray-500" data-testid="team-option-finish">
                  {o.finishDate
                    ? o.slack != null
                      ? tr("Done by {{date}} · {{count}} day to spare", { date: formatDate(o.finishDate), count: o.slack })
                      : tr("Done by {{date}}", { date: formatDate(o.finishDate) })
                    : tr("Finish date unknown")}
                </p>
              </div>
            </div>
            <TeamTimeline range={range} roles={project.roles} option={o} roleTitle={roleTitle} />
            <div className="plan-members mt-4 space-y-3">
              {o.picks.map((x) => {
                const c = cand.get(x.candidateId);
                return (
                  <div key={x.candidateId} className="border-t pt-3 text-sm">
                    <div className="flex justify-between gap-2">
                      <span>
                        <span className="text-xs uppercase tracking-wide text-gray-500">{roleTitle(x.roleId)}</span>{" "}
                        <Link to={`/profile/${x.freelancerId}`} className="font-medium hover:underline">{userName(c?.freelancer)}</Link>
                      </span>
                      <span className="font-medium">{formatDZD(x.price)}</span>
                    </div>
                    <p className="text-xs text-gray-600 mt-1">
                      {x.startDate ? tr("{{from}} → {{to}}", { from: formatDate(x.startDate), to: formatDate(x.finishDate) }) : tr("Dates unknown")}
                      {c?.timing && ` · ${tr(BASIS_LABELS[c.timing.basis] || BASIS_LABELS.unknown)}`}
                      {c?.timing?.issues?.includes("stretched") && ` · ${tr(ISSUE_LABELS.stretched)}`}
                      {o.critical?.includes(x.roleId) && o.picks.length > 1 && ` · ${tr("on the critical path")}`}
                    </p>
                    {c && (
                      <p className="text-xs text-gray-500 mt-1">
                        {c.quality}/100 ·{" "}
                        {Object.entries(c.parts)
                          .filter(([k, v]) => k !== "recommended" || v)
                          .map(([k, v]) => `${tr(PART_LABELS[k])} ${Math.round(v * 100)} %`)
                          .join(" · ")}
                        {c.matchedSkills.length > 0 && ` · ${tr("skills: {{list}}", { list: c.matchedSkills.join(", ") })}`}
                        {c.completed > 0 && ` · ${tr("{{count}} job done", { count: c.completed })}`}
                      </p>
                    )}
                  </div>
                );
              })}
              {o.kind === "partial" && (
                <p className="text-xs text-gray-500 border-t pt-3">{tr("Not covered:")} {roles.filter((r) => !o.picks.some((x) => x.roleId === r.id)).map((r) => r.title).join(", ")}</p>
              )}
            </div>
            {o.rebalance.length > 0 && (
              <p className="text-xs text-orange-800 bg-orange-50 rounded-lg px-3 py-2 mt-4">
                {tr("Moves budget between roles: {{changes}}. The total stays within your budget.", { changes: o.rebalance.map((r) => `${r.title} ${formatDZD(r.from)} → ${formatDZD(r.to)}`).join(", ") })}
              </p>
            )}
            {!o.proven && <p className="text-xs text-gray-500 mt-2">{tr("Search stopped early: this option is good but may not be the very best.")}</p>}
            {isOwner && (
              <button className="btn-primary w-full mt-4" disabled={!!busy} onClick={() => apply(o)}>
                {busy === o.kind ? tr("Updating…") : tr("Use this team")}
              </button>
            )}
          </Card>
        ))}
      </div>
      {aside.length > 0 && (
        <Card className="mt-4" data-testid="team-aside">
          <p className="font-semibold text-sm">{tr("Not placed in any team")}</p>
          <ul className="text-sm mt-2 space-y-1">
            {aside.map((c) => (
              <li key={c.id}>
                {userName(c.freelancer)} ({roleTitle(c.roleId)}): {(c.timing?.blocked ? [c.timing.blocked] : c.timing?.issues || []).map((k) => tr(ISSUE_LABELS[k] || BASIS_LABELS.unknown)).join(", ")}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {!options.length && !infeasible && <EmptyState title={tr("No proposals for the open roles yet")} />}
    </div>
  );
};

/** Client (and supervisor) view of a project: proposals per seat, recommendations, budget and matches. */
const ProjectProposals = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { currentUser } = useContext(AuthContext);
  const [tab, setTab] = useState(new URLSearchParams(window.location.search).get("tab") || "pending");
  const [seat, setSeat] = useState("all");
  const [hiring, setHiring] = useState(null);
  const [provider, setProvider] = useState("");
  const [busy, setBusy] = useState(false);
  const [split, setSplit] = useState(false);
  const [plan, setPlan] = useState([]);

  const project = useQuery({ queryKey: ["project", id], queryFn: async () => (await newRequest.get(`/projects/single/${id}`)).data });
  const proposals = useQuery({
    queryKey: ["proposals", id],
    queryFn: async () => (await newRequest.get("/proposals", { params: { projectId: id } })).data,
  });

  if (project.isLoading || proposals.isLoading) return <Spinner full />;
  if (project.error) return <Container className="py-10 project-plans"><ErrorState error={project.error} /></Container>;
  const p = project.data;
  const isOwner = String(p.userId) === currentUser._id;
  const isSupervisor = p.supervisor?.userId === currentUser._id;
  if (!isOwner && !isSupervisor) return <Container className="py-10"><ErrorState error={tr("Only the client and the project supervisor can see its proposals.")} /></Container>;

  const seats = [
    ...(p.isTeam ? p.roles.map((r) => ({ key: r._id, label: r.title, filled: Boolean(r.freelancerId) })) : [{ key: "work", label: tr("Freelancer"), filled: Boolean(p.hiredFreelancerId) }]),
    ...(p.supervisor?.enabled ? [{ key: "supervisor", label: tr("Supervisor"), filled: Boolean(p.supervisor.userId) }] : []),
  ];
  const seatLabel = (x) => seats.find((s) => s.key === seatOf(x))?.label;
  const seatFilled = (x) => seats.find((s) => s.key === seatOf(x))?.filled;
  const all = proposals.data || [];
  const inSeat = all.filter((x) => seat === "all" || seatOf(x) === seat);
  const list = inSeat
    .filter((x) => (tab === "all" ? true : x.status === tab))
    .sort((a, b) => Boolean(b.recommendation?.by) - Boolean(a.recommendation?.by));
  const accepting = ["open", "in_progress"].includes(p.status);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["team-options", id] });
    qc.invalidateQueries({ queryKey: ["proposals", id] });
    qc.invalidateQueries({ queryKey: ["project", id] });
  };

  const hire = async () => {
    setBusy(true);
    try {
      const res = await newRequest.post(`/proposals/${hiring._id}/accept`, { provider, ...(split && { milestones: cleanPlan(plan) }) });
      goToPayment(res.data.redirectUrl, navigate);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
  };

  const startHire = (proposal) => {
    setHiring(proposal);
    setSplit(false);
    const half = Math.round(proposal.totalPrice / 2);
    setPlan([
      { title: tr("First milestone"), amount: half, dueDate: "" },
      { title: tr("Final delivery"), amount: proposal.totalPrice - half, dueDate: "" },
    ]);
  };
  const planSum = plan.reduce((s, m) => s + (Number(m.amount) || 0), 0);
  const planOk = !split || (planSum === hiring?.totalPrice && plan.every((m) => m.title.trim().length >= 2 && Number(m.amount) >= 100));
  const payNow = split ? Number(plan[0]?.amount) || 0 : hiring?.totalPrice;

  const decline = async (proposal) => {
    if (!window.confirm(tr("Decline the proposal from {{name}}?", { name: userName(proposal.freelancer) }))) return;
    try {
      await newRequest.post(`/proposals/${proposal._id}/reject`);
      toast.info(tr("Proposal declined"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const recommend = async (proposal, on, declaration = "") => {
    const note = on && !declaration ? window.prompt(tr("Why do you recommend this freelancer? (optional)"), "") : proposal._note || "";
    if (note === null) return;
    try {
      await newRequest.post(`/proposals/${proposal._id}/recommend`, { recommended: on, note, declaration });
      toast.success(on ? tr("Recommendation sent to the client") : tr("Recommendation removed"));
      refresh();
    } catch (err) {
      const d = err?.details;
      if (d?.code === "CONFLICT_DECLARATION_REQUIRED") {
        const text = window.prompt(
          tr("You have a prior relationship with this freelancer: {{ties}}.\n\nDescribe it for the client (it is shown next to your recommendation):", { ties: d.relationships.join("; ") }),
          ""
        );
        if (text) return recommend({ ...proposal, _note: note }, on, text);
        return;
      }
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <BackLink to={isOwner ? "/manageprojects" : `/project/${id}`}>{isOwner ? tr("My projects") : tr("Project")}</BackLink>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold">{p.title}</h1>
          <p className="text-gray-500 mt-1">
            {p.isTeam ? tr("Team of {{count}}", { count: p.roles.length }) : budgetLabel(p)} · {tr(PROJECT_STATUS[p.status] || p.status)} · {tr("{{count}} proposal", { count: all.length })}
            {isSupervisor && tr(" · you supervise this project")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={`/project/${id}`} className="btn-outline">{tr("View project")}</Link>
          {(p.isTeam || p.supervisor?.userId) && <Link to={`/message?c=project_${id}`} className="btn-outline">{tr("Team chat")}</Link>}
          {p.status !== "open" && <Link to={`/project/${id}/workspace`} className="btn-outline">{tr("Workspace")}</Link>}
          {isOwner && accepting && <Link to={`/updateproject/${id}`} className="btn-outline">{tr("Edit")}</Link>}
        </div>
      </div>

      {isOwner && <BudgetBar summary={p.budgetSummary} />}
      <div className="mb-6">
        <Contracts projectId={id} />
      </div>

      {seats.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {[{ key: "all", label: tr("All seats") }, ...seats].map((s) => (
            <button
              key={s.key}
              aria-pressed={seat === s.key}
              onClick={() => setSeat(s.key)}
              className={`px-3 py-1.5 rounded-full border text-sm ${seat === s.key ? "border-[#5BBB7B] bg-green-50 text-[#1F4B3F]" : ""}`}
            >
              {s.label}
              {s.filled ? " ✓" : ""}
            </button>
          ))}
        </div>
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "pending", label: tr("Pending"), count: inSeat.filter((x) => x.status === "pending").length },
          { value: "accepted", label: tr("Hired"), count: inSeat.filter((x) => x.status === "accepted").length },
          { value: "rejected", label: tr("Declined"), count: inSeat.filter((x) => x.status === "rejected").length },
          { value: "all", label: tr("All"), count: inSeat.length },
          ...(accepting && p.isTeam ? [{ value: "discovery", label: tr("Find a team") }] : []),
          ...(accepting && p.isTeam && p.budget ? [{ value: "teams", label: tr("Team builder") }] : []),
          ...(accepting ? [{ value: "matches", label: tr("Recommended freelancers") }] : []),
        ]}
      />
      {tab === "teams" ? (
        <TeamBuilder
          project={p}
          isOwner={isOwner}
          onApplied={() => {
            refresh();
            qc.invalidateQueries({ queryKey: ["team-options", id] });
            setTab("pending");
          }}
        />
      ) : tab === "discovery" ? (
        <ClientDiscovery project={p} isOwner={isOwner} />
      ) : tab === "matches" ? (
        <Matches project={p} />
      ) : list.length === 0 ? (
        <EmptyState
          title={tr("No proposals here")}
          text={accepting ? tr("Matching freelancers were notified. Invite more from “Recommended freelancers”.") : undefined}
          action={accepting ? <button className="btn-outline" onClick={() => setTab("matches")}>{tr("See recommended freelancers")}</button> : undefined}
        />
      ) : (
        <div className="space-y-4">
          {list.map((x) => (
            <Card key={x._id} className={x.recommendation?.by ? "!border-[#5BBB7B]" : ""}>
              {x.recommendation?.by && (
                <div className="text-sm text-green-800 bg-green-50 rounded-lg px-3 py-2 mb-4">
                  {x.recommendation.note ? tr("★ Recommended by the supervisor: “{{note}}”", { note: x.recommendation.note }) : tr("★ Recommended by the supervisor")}
                  {x.recommendation.declaration && (
                    <p className="text-orange-800 mt-1">{tr("Declared tie: “{{text}}”", { text: x.recommendation.declaration })}</p>
                  )}
                </div>
              )}
              {x.relationships?.length > 0 && (
                <p className="text-sm text-orange-800 bg-orange-50 rounded-lg px-3 py-2 mb-4" data-testid="relationships">
                  {tr("⚠ Prior relationship")} {x.relationships.join("; ")}
                </p>
              )}
              {x.kind === "supervisor" && (
                <p className="text-sm bg-gray-50 rounded-lg px-3 py-2 mb-4">
                  {tr("Conflict-of-interest declaration:")} {x.conflictDeclaration ? `“${x.conflictDeclaration}”` : tr("none given")} ·{" "}
                  <Link to={`/supervisors/${x.sellerId}`} className="underline">
                    {tr("supervisor profile and track record")}
                  </Link>
                </p>
              )}
              <div className="flex flex-wrap items-start justify-between gap-4">
                <Link to={`/profile/${x.sellerId}`} className="flex items-center gap-3">
                  <img src={avatar(x.freelancer)} alt="" className="w-12 h-12 rounded-full object-cover" />
                  <div>
                    <p className="font-semibold">{userName(x.freelancer)}</p>
                    <p className="text-xs text-gray-500">{x.freelancer?.userOccupation || x.freelancer?.profileTitle}</p>
                    <Stars value={rating(x.freelancer?.ratingSum, x.freelancer?.ratingCount)} count={x.freelancer?.ratingCount || 0} />
                  </div>
                </Link>
                <div className="text-end">
                  {seats.length > 1 && <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">{seatLabel(x)}</p>}
                  <p className="text-xl font-semibold">{formatDZD(x.totalPrice)}</p>
                  {p.budgetType === "hourly" && x.kind !== "supervisor" && !p.isTeam && (
                    <p className="text-xs text-gray-500">
                      {formatDZD(x.hourlyPrice)}{tr("/hr ×")} {x.estimatedHours} h
                    </p>
                  )}
                  <div className="mt-1"><StatusBadge status={x.status} map={PROPOSAL_STATUS} /></div>
                </div>
              </div>
              <ScheduleAgreement proposal={x} />
              <p className="text-sm whitespace-pre-line mt-4 text-[#444]">{x.coverLetter}</p>
              {x.attachments?.length > 0 && (
                <div className="flex flex-wrap gap-3 mt-3">
                  {x.attachments.map((a) => (
                    <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="text-sm text-[#0E9F6E] underline">
                      📎 {a.fileName}
                    </a>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 mt-4 border-t pt-4">
                <span className="text-xs text-gray-500">{tr("Received")} {timeAgo(x.createdAt)}</span>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/message?to=${x.sellerId}`} className="btn-outline !py-1.5">{tr("Message")}</Link>
                  {isSupervisor && x.status === "pending" && x.kind !== "supervisor" && (
                    <button className="btn-outline !py-1.5" onClick={() => recommend(x, !x.recommendation?.by)}>
                      {x.recommendation?.by ? tr("Remove recommendation") : tr("Recommend")}
                    </button>
                  )}
                  {isOwner && x.status === "pending" && accepting && !seatFilled(x) && (
                    <>
                      <button className="btn-outline !py-1.5" onClick={() => decline(x)}>{tr("Decline")}</button>
                      <button className="btn-primary !py-1.5" onClick={() => startHire(x)}>{tr("Hire")}</button>
                    </>
                  )}
                  {isOwner && x.status === "accepted" && x.orderId && (
                    <Link to={`/orders/${x.orderId}`} className="btn-primary !py-1.5">{tr("View contract")}</Link>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!hiring} onClose={() => setHiring(null)} title={hiring && seats.length > 1 ? tr("Hire {{name}} as {{seat}}", { name: userName(hiring?.freelancer), seat: seatLabel(hiring) }) : tr("Hire {{name}}", { name: userName(hiring?.freelancer) })}>
        {hiring?.kind !== "supervisor" && (
          <div className="grid grid-cols-2 gap-2 mb-4" role="radiogroup">
            {[
              [false, "Pay in full", "One payment, released when you accept the work."],
              [true, "Split into milestones", "Fund and accept the work step by step."],
            ].map(([v, t, d]) => (
              <button
                key={t}
                type="button"
                onClick={() => setSplit(v)}
                className={`text-start border rounded-xl p-3 ${split === v ? "border-[#5BBB7B] bg-green-50" : ""}`}
                data-testid={v ? "hire-milestones" : "hire-full"}
              >
                <span className="block font-medium text-sm">{tr(t)}</span>
                <span className="block text-xs text-gray-500">{tr(d)}</span>
              </button>
            ))}
          </div>
        )}
        {split && (
          <div className="mb-4">
            <MilestoneEditor value={plan} onChange={setPlan} total={hiring?.totalPrice} />
            <p className="text-xs text-gray-500 mt-2">
              {tr("The whole {{amount}} is reserved from your budget. You pay the first milestone now and fund each next one when you are ready.", { amount: formatDZD(hiring?.totalPrice) })}
            </p>
          </div>
        )}
        <p className="text-sm text-gray-600 mb-4">
          <Trans
            i18nKey="You will pay <b>{{amount}}</b> now. The money is held in escrow and released only when you accept the work."
            values={{ amount: formatDZD(payNow) }}
            components={{ b: <b /> }}
          />
        </p>
        {p.budgetSummary && hiring && hiring.totalPrice > p.budgetSummary.remaining + (hiring.kind === "supervisor" ? p.budgetSummary.reserved : 0) && (
          <p className="text-sm text-red-600 mb-4">{tr("This is more than the {{amount}} left in your budget. Raise the budget first or agree on a lower price.", { amount: formatDZD(p.budgetSummary.remaining) })}</p>
        )}
        <PaymentMethods kind="services" value={provider} onChange={setProvider} />
        <button className="btn-primary w-full mt-5" disabled={busy || !provider || !planOk} onClick={hire}>
          {busy ? tr("Redirecting…") : tr("Pay {{amount}} and hire", { amount: formatDZD(payNow) })}
        </button>
      </Modal>
    </Container>
  );
};

export default ProjectProposals;
