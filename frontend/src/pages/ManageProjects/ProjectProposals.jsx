import { FiPaperclip } from "react-icons/fi";
import "./project-plans.css";
import TeamBuilder from "./TeamBuilder.jsx";
import AgentRoles from "../../components/AgentRoles.jsx";
import { roleOpen } from "../../utils/roles";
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
import { PROJECT_STATUS, avatar, budgetLabel, formatDZD, rating, timeAgo, userName, jobTitle } from "../../utils/format";
import { t as tr, N_ } from "../../i18n";
import { useServerText } from "../../i18n/serverText";
import { askConfirm, askText } from "../../components/Dialogs/dialogs";
import PageError from "../../components/PageError.jsx";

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
        <div className="bg-fs-ink" style={{ width: pct(summary.committed) }} />
        <div className="bg-yellow-400" style={{ width: pct(summary.pending || 0) }} />
        <div className="bg-fs-brand/50" style={{ width: pct(summary.reserved) }} />
      </div>
      <p className="text-xs text-gray-500 mt-2">{tr("You can never hire beyond your budget or a role's budget. An unpaid hire holds its amount for up to an hour. Raise budgets from “Edit” if you need to.")}</p>
    </Card>
  );
};

/** Freelancers the platform recommends for the project (or a role), with an invite button. */
const Matches = ({ project }) => {
  const say = useServerText();
  const qc = useQueryClient();
  const [roleId, setRoleId] = useState(project.isTeam ? project.roles.find(roleOpen)?._id || "" : "");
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
              className={`px-3 py-1.5 rounded-full border text-sm ${roleId === r._id ? "border-fs-brand bg-green-50 text-fs-ink" : ""}`}
            >
              {r.title}
              {roleOpen(r) ? "" : " ✓"}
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
                    <p className="font-semibold"><bdi>{userName(m.freelancer)}</bdi></p>
                    <p className="text-xs text-gray-500"><bdi>{jobTitle(m.freelancer)}</bdi></p>
                  </div>
                </Link>
                <span className="text-xs bg-green-50 text-green-800 rounded-full px-2 py-0.5 whitespace-nowrap">{tr("Match")} {Math.round(m.score)}</span>
              </div>
              <p className="text-xs text-gray-600 mt-3">{m.reasons.map(say).join(" · ")}</p>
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

/** Client (and supervisor) view of a project: proposals per seat, recommendations, budget and matches. */
/** "with the client: 1 earlier paid order between them" */
const TIES = { "with the client": N_("with the client: {{tie}}"), "with the supervisor": N_("with the supervisor: {{tie}}") };
const tieText = (say) => (tie) => {
  const who = Object.keys(TIES).find((k) => tie.startsWith(`${k}: `));
  return who ? tr(TIES[who], { tie: say(tie.slice(who.length + 2)) }) : say(tie);
};

const ProjectProposals = () => {
  const say = useServerText();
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
  if (project.error) return <PageError error={project.error} />;
  const p = project.data;
  const isOwner = String(p.userId) === currentUser._id;
  const isSupervisor = p.supervisor?.userId === currentUser._id;
  if (!isOwner && !isSupervisor) return <PageError error={tr("Only the client and the project supervisor can see its proposals.")} />;
  if (proposals.isLoadingError) return <PageError error={proposals.error} onRetry={proposals.refetch} />;

  const seats = [
    ...(p.isTeam ? p.roles.map((r) => ({ key: r._id, label: r.title, filled: !roleOpen(r) })) : [{ key: "work", label: tr("Freelancer"), filled: Boolean(p.hiredFreelancerId) }]),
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
    if (!(await askConfirm(tr("Decline the proposal from {{name}}?", { name: userName(proposal.freelancer) }), { danger: true, confirmLabel: tr("Decline") }))) return;
    try {
      await newRequest.post(`/proposals/${proposal._id}/reject`);
      toast.info(tr("Proposal declined"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const recommend = async (proposal, on, declaration = "") => {
    const note = on && !declaration ? await askText(tr("Why do you recommend this freelancer? (optional)"), "", { title: tr("Recommend this freelancer") }) : proposal._note || "";
    if (note === null) return;
    try {
      await newRequest.post(`/proposals/${proposal._id}/recommend`, { recommended: on, note, declaration });
      toast.success(on ? tr("Recommendation sent to the client") : tr("Recommendation removed"));
      refresh();
    } catch (err) {
      const d = err?.details;
      if (d?.code === "CONFLICT_DECLARATION_REQUIRED") {
        const text = await askText(
          tr("You have a prior relationship with this freelancer: {{ties}}.\n\nDescribe it for the client (it is shown next to your recommendation):", { ties: d.relationships.map(tieText(say)).join("; ") }),
          "",
          { title: tr("Declare the relationship"), required: true }
        );
        if (text) return recommend({ ...proposal, _note: note }, on, text);
        return;
      }
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10 project-plans">
      <BackLink to={isOwner ? "/manageprojects" : `/project/${id}`}>{isOwner ? tr("My projects") : tr("Project")}</BackLink>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 dir="auto" className="text-2xl md:text-3xl font-semibold">{p.title}</h1>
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
      <AgentRoles projectId={id} roles={p.roles || []} isOwner={isOwner} onChanged={accepting && !p.acceptance?.at ? refresh : undefined} />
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
              className={`px-3 py-1.5 rounded-full border text-sm ${seat === s.key ? "border-fs-brand bg-green-50 text-fs-ink" : ""}`}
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
          onFindPeople={() => setTab("matches")}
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
            <Card key={x._id} className={x.recommendation?.by ? "!border-fs-brand" : ""}>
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
                  {tr("⚠ Prior relationship")} {x.relationships.map(tieText(say)).join("; ")}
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
                    <p className="font-semibold"><bdi>{userName(x.freelancer)}</bdi></p>
                    <p className="text-xs text-gray-500"><bdi>{jobTitle(x.freelancer)}</bdi></p>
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
              <p dir="auto" className="text-sm whitespace-pre-line mt-4 text-[#444]">{x.coverLetter}</p>
              {x.attachments?.length > 0 && (
                <div className="flex flex-wrap gap-3 mt-3">
                  {x.attachments.map((a) => (
                    <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="text-sm text-fs-brand underline">
                      <FiPaperclip aria-hidden="true" className="inline me-1" />{a.fileName}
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
              [false, N_("Pay in full"), N_("One payment, released when you accept the work.")],
              [true, N_("Split into milestones"), N_("Fund and accept the work step by step.")],
            ].map(([v, t, d]) => (
              <button
                key={t}
                type="button"
                onClick={() => setSplit(v)}
                className={`text-start border rounded-xl p-3 ${split === v ? "border-fs-brand bg-green-50" : ""}`}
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
