import { useContext, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext.jsx";
import PaymentMethods, { goToPayment } from "../../components/PaymentMethods.jsx";
import Contracts, { MilestoneEditor, cleanPlan } from "../../components/Contracts.jsx";
import { BackLink, Card, Container, EmptyState, ErrorState, Modal, Spinner, Stars, StatusBadge, Tabs } from "../../components/ui";
import { PROPOSAL_STATUS } from "../Project/Project.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { avatar, budgetLabel, formatDZD, rating, timeAgo, userName } from "../../utils/format";

const seatOf = (proposal) => (proposal.kind === "supervisor" ? "supervisor" : proposal.roleId || "work");

const BudgetBar = ({ summary }) => {
  if (!summary) return null;
  const pct = (v) => `${Math.min(100, (v / summary.budget) * 100)}%`;
  return (
    <Card className="mb-6">
      <div className="flex flex-wrap justify-between gap-2 text-sm mb-2">
        <span className="font-medium">Budget {formatDZD(summary.budget)}</span>
        <span className="text-gray-600">
          Committed {formatDZD(summary.committed)}
          {summary.pending > 0 && ` · Awaiting payment ${formatDZD(summary.pending)}`}
          {summary.reserved > 0 && ` · Reserved for supervisor ${formatDZD(summary.reserved)}`} · <b>Left {formatDZD(summary.remaining)}</b>
        </span>
      </div>
      <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden flex">
        <div className="bg-[#1F4B3F]" style={{ width: pct(summary.committed) }} />
        <div className="bg-yellow-400" style={{ width: pct(summary.pending || 0) }} />
        <div className="bg-[#5BBB7B]/50" style={{ width: pct(summary.reserved) }} />
      </div>
      <p className="text-xs text-gray-500 mt-2">You can never hire beyond your budget or a role&apos;s budget. An unpaid hire holds its amount for up to an hour. Raise budgets from “Edit” if you need to.</p>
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
      toast.success(`${userName(m.freelancer)} was invited to apply`);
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
        <EmptyState title="No matching freelancers yet" text="Add more skills to the project so we can find the right people." />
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
                <span className="text-xs bg-green-50 text-green-800 rounded-full px-2 py-0.5 whitespace-nowrap">Match {Math.round(m.score)}</span>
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
                  Message
                </Link>
                {m.applied ? (
                  <span className="text-sm text-gray-500 self-center">Already applied</span>
                ) : m.invited ? (
                  <span className="text-sm text-green-700 self-center">Invited ✓</span>
                ) : (
                  <button className="btn-primary !py-1.5 !text-sm" onClick={() => invite(m)}>
                    Invite to apply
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
  best: ["Best team", "The highest overall quality that fits the money left."],
  cheapest: ["Lowest cost", "Every role covered for the least money."],
  reserve: ["Best with a 10 % reserve", "Keeps a tenth of the money aside for surprises."],
  partial: ["Start with part of the team", "No complete team fits yet: the best team for the roles that can be covered."],
};
const PART_LABELS = { fit: "fit to the role", rating: "reputation", experience: "experience", recommended: "supervisor recommendation" };

/** Budget-constrained team formation: complete teams from the pending proposals, or why none fits. */
const TeamBuilder = ({ project, isOwner, onApplied }) => {
  const [busy, setBusy] = useState("");
  const q = useQuery({
    queryKey: ["team-options", project._id],
    queryFn: async () => (await newRequest.get(`/projects/${project._id}/team-options`)).data,
  });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <ErrorState error={q.error} onRetry={q.refetch} />;
  const { roles, options, infeasible, candidates, budget } = q.data;
  if (!roles.length) return <EmptyState title="Every role is filled or being hired" />;
  const cand = new Map(candidates.map((c) => [c.id, c]));
  const roleTitle = (id) => roles.find((r) => r.id === id)?.title;

  const apply = async (option) => {
    setBusy(option.kind);
    try {
      const res = await newRequest.post(`/projects/${project._id}/team-options/apply`, { picks: option.picks.map((x) => ({ proposalId: x.candidateId })) });
      const moved = res.data.changes.map((c) => `${c.title}: ${formatDZD(c.from)} → ${formatDZD(c.to)}`).join(", ");
      toast.success(`Role budgets updated${moved ? ` (${moved})` : ""}. Now hire each freelancer.`);
      onApplied();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <div data-testid="team-builder">
      <p className="text-sm text-gray-600 mb-4">
        {roles.length} open role{roles.length > 1 ? "s" : ""} ({roles.map((r) => r.title).join(", ")}) · {candidates.length} pending proposal
        {candidates.length === 1 ? "" : "s"} · <b>{formatDZD(budget)}</b> free for these roles. Quality combines fit to the role (50 %), reputation (30 %), experience
        (10 %) and the supervisor&apos;s recommendation (10 %). A freelancer holds one role at most.
      </p>
      {infeasible && (
        <Card className="mb-4 !border-orange-300" data-testid="team-infeasible">
          <p className="font-semibold text-orange-900">No complete team fits yet</p>
          <ul className="list-disc ms-5 mt-2 text-sm space-y-1">
            {infeasible.missing.length > 0 && <li>No proposal yet for: {infeasible.missing.map((m) => m.title).join(", ")}.</li>}
            {infeasible.shortfall > 0 && (
              <li>
                The cheapest complete team costs {formatDZD(infeasible.cheapestComplete)}, {formatDZD(infeasible.shortfall)} more than what is free.
              </li>
            )}
            {infeasible.remedies.map((r, i) => (
              <li key={i}>
                {r.kind === "raise_budget" && `Raise the budget by ${formatDZD(r.amount)}.`}
                {r.kind === "drop_role" && `Or drop “${r.title}”: the other roles fit for ${formatDZD(r.total)}.`}
                {r.kind === "more_proposals" && (r.cheapest ? `Or find a cheaper “${r.title}” (the lowest offer is ${formatDZD(r.cheapest)}).` : `Invite freelancers for “${r.title}”.`)}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <div className="grid lg:grid-cols-2 gap-4">
        {options.map((o) => (
          <Card key={o.kind} data-testid={`team-option-${o.kind}`}>
            <div className="flex justify-between gap-3">
              <div>
                <p className="font-semibold">{OPTION_LABELS[o.kind][0]}</p>
                <p className="text-xs text-gray-500">{OPTION_LABELS[o.kind][1]}</p>
              </div>
              <div className="text-right">
                <p className="text-xl font-semibold">{formatDZD(o.total)}</p>
                <p className="text-xs text-gray-500">{formatDZD(o.leftover)} left · quality {Math.round(o.quality / Math.max(1, o.picks.length))}/100</p>
              </div>
            </div>
            <div className="mt-4 space-y-3">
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
                    {c && (
                      <p className="text-xs text-gray-500 mt-1">
                        {c.quality}/100 ·{" "}
                        {Object.entries(c.parts)
                          .filter(([k, v]) => k !== "recommended" || v)
                          .map(([k, v]) => `${PART_LABELS[k]} ${Math.round(v * 100)} %`)
                          .join(" · ")}
                        {c.matchedSkills.length > 0 && ` · skills: ${c.matchedSkills.join(", ")}`}
                        {c.completed > 0 && ` · ${c.completed} job${c.completed > 1 ? "s" : ""} done`}
                      </p>
                    )}
                  </div>
                );
              })}
              {o.kind === "partial" && (
                <p className="text-xs text-gray-500 border-t pt-3">Not covered: {roles.filter((r) => !o.picks.some((x) => x.roleId === r.id)).map((r) => r.title).join(", ")}</p>
              )}
            </div>
            {o.rebalance.length > 0 && (
              <p className="text-xs text-orange-800 bg-orange-50 rounded-lg px-3 py-2 mt-4">
                Moves budget between roles: {o.rebalance.map((r) => `${r.title} ${formatDZD(r.from)} → ${formatDZD(r.to)}`).join(", ")}. The total stays within your budget.
              </p>
            )}
            {!o.proven && <p className="text-xs text-gray-500 mt-2">Search stopped early: this option is good but may not be the very best.</p>}
            {isOwner && (
              <button className="btn-primary w-full mt-4" disabled={!!busy} onClick={() => apply(o)}>
                {busy === o.kind ? "Updating…" : "Use this team"}
              </button>
            )}
          </Card>
        ))}
      </div>
      {!options.length && !infeasible && <EmptyState title="No proposals for the open roles yet" />}
    </div>
  );
};

/** Client (and supervisor) view of a project: proposals per seat, recommendations, budget and matches. */
const ProjectProposals = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { currentUser } = useContext(AuthContext);
  const [tab, setTab] = useState("pending");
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
  if (project.error) return <Container className="py-10"><ErrorState error={project.error} /></Container>;
  const p = project.data;
  const isOwner = String(p.userId) === currentUser._id;
  const isSupervisor = p.supervisor?.userId === currentUser._id;
  if (!isOwner && !isSupervisor) return <Container className="py-10"><ErrorState error="Only the client and the project supervisor can see its proposals." /></Container>;

  const seats = [
    ...(p.isTeam ? p.roles.map((r) => ({ key: r._id, label: r.title, filled: Boolean(r.freelancerId) })) : [{ key: "work", label: "Freelancer", filled: Boolean(p.hiredFreelancerId) }]),
    ...(p.supervisor?.enabled ? [{ key: "supervisor", label: "Supervisor", filled: Boolean(p.supervisor.userId) }] : []),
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
      { title: "First milestone", amount: half, dueDate: "" },
      { title: "Final delivery", amount: proposal.totalPrice - half, dueDate: "" },
    ]);
  };
  const planSum = plan.reduce((s, m) => s + (Number(m.amount) || 0), 0);
  const planOk = !split || (planSum === hiring?.totalPrice && plan.every((m) => m.title.trim().length >= 2 && Number(m.amount) >= 100));
  const payNow = split ? Number(plan[0]?.amount) || 0 : hiring?.totalPrice;

  const decline = async (proposal) => {
    if (!window.confirm(`Decline the proposal from ${userName(proposal.freelancer)}?`)) return;
    try {
      await newRequest.post(`/proposals/${proposal._id}/reject`);
      toast.info("Proposal declined");
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const recommend = async (proposal, on, declaration = "") => {
    const note = on && !declaration ? window.prompt("Why do you recommend this freelancer? (optional)", "") : proposal._note || "";
    if (note === null) return;
    try {
      await newRequest.post(`/proposals/${proposal._id}/recommend`, { recommended: on, note, declaration });
      toast.success(on ? "Recommendation sent to the client" : "Recommendation removed");
      refresh();
    } catch (err) {
      const d = err?.details;
      if (d?.code === "CONFLICT_DECLARATION_REQUIRED") {
        const text = window.prompt(
          `You have a prior relationship with this freelancer: ${d.relationships.join("; ")}.\n\nDescribe it for the client (it is shown next to your recommendation):`,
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
      <BackLink to={isOwner ? "/manageprojects" : `/project/${id}`}>{isOwner ? "My projects" : "Project"}</BackLink>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold">{p.title}</h1>
          <p className="text-gray-500 mt-1">
            {p.isTeam ? `Team of ${p.roles.length}` : budgetLabel(p)} · {p.status.replace("_", " ")} · {all.length} proposal{all.length === 1 ? "" : "s"}
            {isSupervisor && " · you supervise this project"}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to={`/project/${id}`} className="btn-outline">View project</Link>
          {(p.isTeam || p.supervisor?.userId) && <Link to={`/message?c=project_${id}`} className="btn-outline">Team chat</Link>}
          {p.status !== "open" && <Link to={`/project/${id}/workspace`} className="btn-outline">Workspace</Link>}
          {isOwner && accepting && <Link to={`/updateproject/${id}`} className="btn-outline">Edit</Link>}
        </div>
      </div>

      {isOwner && <BudgetBar summary={p.budgetSummary} />}
      <div className="mb-6">
        <Contracts projectId={id} />
      </div>

      {seats.length > 1 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {[{ key: "all", label: "All seats" }, ...seats].map((s) => (
            <button
              key={s.key}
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
          { value: "pending", label: "Pending", count: inSeat.filter((x) => x.status === "pending").length },
          { value: "accepted", label: "Hired", count: inSeat.filter((x) => x.status === "accepted").length },
          { value: "rejected", label: "Declined", count: inSeat.filter((x) => x.status === "rejected").length },
          { value: "all", label: "All", count: inSeat.length },
          ...(accepting && p.isTeam && p.budget ? [{ value: "teams", label: "Team builder" }] : []),
          ...(accepting ? [{ value: "matches", label: "Recommended freelancers" }] : []),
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
      ) : tab === "matches" ? (
        <Matches project={p} />
      ) : list.length === 0 ? (
        <EmptyState
          title="No proposals here"
          text={accepting ? "Matching freelancers were notified. Invite more from “Recommended freelancers”." : undefined}
          action={accepting ? <button className="btn-outline" onClick={() => setTab("matches")}>See recommended freelancers</button> : undefined}
        />
      ) : (
        <div className="space-y-4">
          {list.map((x) => (
            <Card key={x._id} className={x.recommendation?.by ? "!border-[#5BBB7B]" : ""}>
              {x.recommendation?.by && (
                <div className="text-sm text-green-800 bg-green-50 rounded-lg px-3 py-2 mb-4">
                  ★ Recommended by the supervisor{x.recommendation.note ? `: “${x.recommendation.note}”` : ""}
                  {x.recommendation.declaration && (
                    <p className="text-orange-800 mt-1">Declared tie: “{x.recommendation.declaration}”</p>
                  )}
                </div>
              )}
              {x.relationships?.length > 0 && (
                <p className="text-sm text-orange-800 bg-orange-50 rounded-lg px-3 py-2 mb-4" data-testid="relationships">
                  ⚠ Prior relationship {x.relationships.join("; ")}
                </p>
              )}
              {x.kind === "supervisor" && (
                <p className="text-sm bg-gray-50 rounded-lg px-3 py-2 mb-4">
                  Conflict-of-interest declaration: {x.conflictDeclaration ? `“${x.conflictDeclaration}”` : "none given"} ·{" "}
                  <Link to={`/supervisors/${x.sellerId}`} className="underline">
                    supervisor profile and track record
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
                <div className="text-right">
                  {seats.length > 1 && <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">{seatLabel(x)}</p>}
                  <p className="text-xl font-semibold">{formatDZD(x.totalPrice)}</p>
                  {p.budgetType === "hourly" && x.kind !== "supervisor" && !p.isTeam && (
                    <p className="text-xs text-gray-500">
                      {formatDZD(x.hourlyPrice)}/hr × {x.estimatedHours} h
                    </p>
                  )}
                  <div className="mt-1"><StatusBadge status={x.status} map={PROPOSAL_STATUS} /></div>
                </div>
              </div>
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
                <span className="text-xs text-gray-500">Received {timeAgo(x.createdAt)}</span>
                <div className="flex flex-wrap gap-2">
                  <Link to={`/message?to=${x.sellerId}`} className="btn-outline !py-1.5">Message</Link>
                  {isSupervisor && x.status === "pending" && x.kind !== "supervisor" && (
                    <button className="btn-outline !py-1.5" onClick={() => recommend(x, !x.recommendation?.by)}>
                      {x.recommendation?.by ? "Remove recommendation" : "Recommend"}
                    </button>
                  )}
                  {isOwner && x.status === "pending" && accepting && !seatFilled(x) && (
                    <>
                      <button className="btn-outline !py-1.5" onClick={() => decline(x)}>Decline</button>
                      <button className="btn-primary !py-1.5" onClick={() => startHire(x)}>Hire</button>
                    </>
                  )}
                  {isOwner && x.status === "accepted" && x.orderId && (
                    <Link to={`/orders/${x.orderId}`} className="btn-primary !py-1.5">View contract</Link>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!hiring} onClose={() => setHiring(null)} title={`Hire ${userName(hiring?.freelancer)}${hiring && seats.length > 1 ? ` as ${seatLabel(hiring)}` : ""}`}>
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
                className={`text-left border rounded-xl p-3 ${split === v ? "border-[#5BBB7B] bg-green-50" : ""}`}
                data-testid={v ? "hire-milestones" : "hire-full"}
              >
                <span className="block font-medium text-sm">{t}</span>
                <span className="block text-xs text-gray-500">{d}</span>
              </button>
            ))}
          </div>
        )}
        {split && (
          <div className="mb-4">
            <MilestoneEditor value={plan} onChange={setPlan} total={hiring?.totalPrice} />
            <p className="text-xs text-gray-500 mt-2">
              The whole {formatDZD(hiring?.totalPrice)} is reserved from your budget. You pay the first milestone now and fund each next one when you are ready.
            </p>
          </div>
        )}
        <p className="text-sm text-gray-600 mb-4">
          You will pay <b>{formatDZD(payNow)}</b> now. The money is held in escrow and released only when you accept the work.
        </p>
        {p.budgetSummary && hiring && hiring.totalPrice > p.budgetSummary.remaining + (hiring.kind === "supervisor" ? p.budgetSummary.reserved : 0) && (
          <p className="text-sm text-red-600 mb-4">This is more than the {formatDZD(p.budgetSummary.remaining)} left in your budget. Raise the budget first or agree on a lower price.</p>
        )}
        <PaymentMethods kind="services" value={provider} onChange={setProvider} />
        <button className="btn-primary w-full mt-5" disabled={busy || !provider || !planOk} onClick={hire}>
          {busy ? "Redirecting…" : `Pay ${formatDZD(payNow)} and hire`}
        </button>
      </Modal>
    </Container>
  );
};

export default ProjectProposals;
