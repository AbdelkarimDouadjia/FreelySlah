import { FiPaperclip } from "react-icons/fi";
import ReportButton from "../../components/ReportButton.jsx";
import ShareButton from "../../components/ShareButton.jsx";
import { useContext, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { BsBookmark, BsBookmarkFill } from "react-icons/bs";
import { AuthContext } from "../../context/AuthContext.jsx";
import SellerCard from "../../components/SellerCard.jsx";
import { Card, Container, Field, Spinner, StatusBadge } from "../../components/ui";
import { useSavedProjects } from "../FindJob/FindJob.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import Contracts from "../../components/Contracts.jsx";
import { uploadMany } from "../../utils/upload";
import { PROJECT_STATUS, avatar, budgetLabel, formatDZD, formatDate, timeAgo, userName } from "../../utils/format";
import { roleOpen } from "../../utils/roles";
import AgentMark from "../Agents/AgentMark.jsx";
import "../Agents/agents.css";
import { Trans } from "react-i18next";
import { t, N_ } from "../../i18n";
import { FreelancerDiscovery } from "../../components/TeamDiscovery.jsx";
import ScheduleAgreement from "../../components/ScheduleAgreement.jsx";
import PageError from "../../components/PageError.jsx";
import useDraft from "../../hooks/useDraft";
import DraftNotice from "../../components/DraftNotice.jsx";

export const PROPOSAL_STATUS = {
  pending: { label: N_("Pending"), color: "bg-yellow-100 text-yellow-800" },
  accepted: { label: N_("Accepted"), color: "bg-green-100 text-green-800" },
  rejected: { label: N_("Declined"), color: "bg-gray-200 text-gray-700" },
  withdrawn: { label: N_("Withdrawn"), color: "bg-gray-200 text-gray-700" },
};

const ProposalForm = ({ project, seat, onSent }) => {
  const supervisor = seat.kind === "supervisor";
  const fixed = project.budgetType === "fixed" || Boolean(seat.role);
  const defaultPrice = seat.role ? seat.role.budget : fixed ? project.fixedPrice || "" : project.hourlyRateFrom || "";
  // The freelancer's own schedule for this job: each part optional (left empty = not said)
  const [files, setFiles] = useState([]);
  const [f, setF, unsent] = useDraft(`proposal:${project._id}:${seat.key}`, () => ({
    coverLetter: "", price: defaultPrice, hours: fixed ? 1 : 10, declaration: "",
    plan: { startDate: "", durationDays: "", weeklyHours: "" },
  }), { files: files.length });
  const { coverLetter, price, hours, declaration, plan } = f;
  const put = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const [setCoverLetter, setPrice, setHours, setDeclaration, setPlan] = ["coverLetter", "price", "hours", "declaration", "plan"].map(put);
  const planBody = Object.fromEntries(Object.entries(plan).filter(([, v]) => v !== "").map(([k, v]) => [k, k === "startDate" ? v : Number(v)]));
  // The client changed the price meanwhile: follow it, unless the freelancer set their own
  const offered = useRef(defaultPrice);
  useEffect(() => {
    const before = offered.current;
    if (before === defaultPrice) return;
    offered.current = defaultPrice;
    setF((s) => (s.price === before ? { ...s, price: defaultPrice } : s));
  }, [defaultPrice, setF]);
  const [busy, setBusy] = useState(false);
  const [needsProfile, setNeedsProfile] = useState(false);
  const total = supervisor ? project.supervisorFee : Number(price || 0) * (fixed ? 1 : Number(hours || 0));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const attachments = await uploadMany(files, "proposals");
      await newRequest.post("/proposals", {
        projectId: project._id,
        kind: seat.kind,
        ...(seat.role && { roleId: seat.role._id }),
        coverLetter,
        ...(!supervisor && { hourlyPrice: Number(price), estimatedHours: fixed ? 1 : Number(hours) }),
        ...(supervisor && { conflictDeclaration: declaration }),
        ...(Object.keys(planBody).length && { plan: planBody }),
        attachments,
      });
      unsent.sent();
      toast.success(t("Proposal sent! The client will be notified."));
      onSent();
    } catch (err) {
      if (err?.details?.code === "SUPERVISOR_PROFILE_REQUIRED") setNeedsProfile(true);
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <DraftNotice draft={unsent} />
      {supervisor && needsProfile && (
        <p className="text-sm bg-yellow-50 rounded-lg p-3 mb-4">
          {t("Clients choose supervisors on their experience.")} <Link to="/settings/supervisor" className="underline">{t("Publish your supervisor profile")}</Link>{t(", then apply.")}
        </p>
      )}
      <Field
        label={t("Cover letter")}
        hint={supervisor ? t("Describe your experience managing similar projects and how you will coordinate the work.") : t("Explain why you are the right person (min. 20 characters).")}
      >
        <textarea className="form-input min-h-[160px]" name="coverLetter" required minLength={20} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} />
      </Field>
      {seat.role && (
        <p className="text-sm text-gray-500 mb-3">
          {t("The client planned {{amount}} for this role.", { amount: formatDZD(seat.role.budget) })}
        </p>
      )}
      {!supervisor && <div className="grid sm:grid-cols-2 gap-x-4">
        <Field label={fixed ? t("Your price (DA)") : t("Hourly rate (DA)")}>
          <input className="form-input" type="number" min="1" required value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        {!fixed && (
          <Field label={t("Estimated hours")}>
            <input className="form-input" type="number" min="1" required value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        )}
      </div>}
      <fieldset className="border rounded-xl px-4 pt-2 mb-4" data-testid="proposal-plan">
        <legend className="text-sm font-medium px-1">{t("Your schedule (optional)")}</legend>
        <p className="text-xs text-gray-500 mb-2">
          {t("Teams are planned from these. Left empty, the client sees your timing as unknown, and you are not placed in teams that must meet a deadline.")}
          {project.deadline && ` ${t("Deadline: {{date}}.", { date: formatDate(project.deadline) })}`}
        </p>
        <div className="grid sm:grid-cols-3 gap-x-4">
          <Field label={t("Can start on")}>
            <input className="form-input" type="date" name="planStart" value={plan.startDate} onChange={(e) => setPlan({ ...plan, startDate: e.target.value })} />
          </Field>
          <Field label={t("Days needed")}>
            <input className="form-input" type="number" min="1" max="730" name="planDays" value={plan.durationDays} onChange={(e) => setPlan({ ...plan, durationDays: e.target.value })} />
          </Field>
          <Field label={t("Hours a week")}>
            <input className="form-input" type="number" min="1" max="80" name="planHours" value={plan.weeklyHours} onChange={(e) => setPlan({ ...plan, weeklyHours: e.target.value })} />
          </Field>
        </div>
      </fieldset>
      {supervisor && (
        <Field
          label={t("Conflict-of-interest declaration")}
          hint={t("Have you worked with this client or with freelancers who applied before? Say so here; the client also sees any earlier orders between you.")}
        >
          <textarea className="form-input" rows={2} value={declaration} onChange={(e) => setDeclaration(e.target.value)} placeholder={t("None")} name="declaration" />
        </Field>
      )}
      <Field label={t("Attachments (optional)")}>
        <input type="file" multiple className="text-sm" onChange={(e) => setFiles(Array.from(e.target.files))} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-sm">
          {supervisor ? t("Supervision fee") : t("Total for the client")}: <b>{formatDZD(total)}</b>{" "}
          <span className="text-gray-500">
            {supervisor ? t("({{percent}}% of the budget, set by the client)", { percent: project.supervisor.feePercent }) : t("(a platform fee is deducted from your earning)")}
          </span>
        </p>
        <button className="btn-primary" disabled={busy}>
          {busy ? t("Sending…") : t("Send proposal")}
        </button>
      </div>
    </form>
  );
};
ProposalForm.propTypes = {};

const Member = ({ user }) =>
  user ? (
    <Link to={`/profile/${user._id}`} className="flex items-center gap-2 text-sm">
      <img src={avatar(user)} alt="" className="w-7 h-7 rounded-full object-cover" />
      <span className="font-medium"><bdi>{userName(user)}</bdi></span>
    </Link>
  ) : null;

/** Seats a freelancer can apply for: one per team role, the supervisor seat, or the whole project. */
const openSeats = (project) => {
  const accepting = ["open", "in_progress"].includes(project.status);
  if (!accepting) return [];
  const seats = [];
  if (project.isTeam) {
    project.roles.filter(roleOpen).forEach((r) => seats.push({ key: r._id, kind: "work", role: r, label: r.title }));
  } else if (!project.hiredFreelancerId) {
    seats.push({ key: "work", kind: "work", label: t("Freelancer") });
  }
  if (project.supervisor?.enabled && !project.supervisor.userId) seats.push({ key: "supervisor", kind: "supervisor", label: t("Supervisor") });
  return seats;
};

const Project = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const [seatKey, setSeatKey] = useState(params.get("role") || "");
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const saved = useSavedProjects();
  const { data: project, isLoading, error } = useQuery({
    queryKey: ["project", id],
    queryFn: async () => (await newRequest.get(`/projects/single/${id}`)).data,
  });
  const isOwner = currentUser && project && currentUser._id === String(project.userId);
  const mine = useQuery({
    queryKey: ["my-proposal", id],
    queryFn: async () => (await newRequest.get("/proposals", { params: { projectId: id } })).data,
    enabled: !!currentUser?.isSeller && !!project && !isOwner,
  });

  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} />;

  const myProposals = mine.data || [];
  const seats = openSeats(project);
  const appliedKeys = new Set(myProposals.filter((p) => ["pending", "accepted"].includes(p.status)).map((p) => (p.kind === "supervisor" ? "supervisor" : p.roleId || "work")));
  const hasTeamProposal = project.isTeam && myProposals.some((p) => p.kind === "work" && ["pending", "accepted"].includes(p.status));
  const available = seats.filter((s) => !appliedKeys.has(s.key) && !(hasTeamProposal && s.kind === "work"));
  const seat = available.find((s) => s.key === seatKey) || available[0];
  const memberIds = [project.supervisor?.userId, project.hiredFreelancerId, ...(project.roles || []).map((r) => r.freelancerId)].filter(Boolean);
  const isMember = currentUser && memberIds.includes(currentUser._id);
  const isSupervisor = currentUser && project.supervisor?.userId === currentUser._id;
  const hasTeamChat = project.isTeam || project.supervisor?.userId;

  return (
    <Container className="py-10">
      <div className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm text-gray-500">
                  {t(project.category)}
                  {project.subCategory && ` · ${t(project.subCategory)}`} · {t("posted {{when}}", { when: timeAgo(project.createdAt) })}
                </p>
                <h1 dir="auto" className="text-2xl md:text-3xl font-semibold mt-1">{project.title}</h1>
<ShareButton title={project.title} className="mt-2 me-3" />
<ReportButton targetType="project" targetId={id} ownerId={String(project.userId)} />
              </div>
              {saved.enabled && !isOwner && (
                <button className="text-2xl text-fs-brand" onClick={() => saved.toggle(project._id)} title={t("Save")}>
                  {saved.isSaved(project._id) ? <BsBookmarkFill /> : <BsBookmark />}
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-4 gap-4 mt-6 text-sm">
              <div>
                <p className="text-gray-500">{t("Budget")}</p>
                <p className="font-medium">{project.isTeam && project.budget ? formatDZD(project.budget) : budgetLabel(project)}</p>
              </div>
              {project.scopeLevel && <div><p className="text-gray-500">{t("Level")}</p><p className="font-medium">{t(project.scopeLevel)}</p></div>}
              {project.scopeDuration && <div><p className="text-gray-500">{t("Duration")}</p><p className="font-medium">{t(project.scopeDuration)}</p></div>}
              <div><p className="text-gray-500">{t("Proposals")}</p><p className="font-medium">{project.proposalsCount || 0}</p></div>
            </div>
          </Card>
          <Card>
            <h2 className="font-semibold mb-3">{t("Project description")}</h2>
            <p dir="auto" className="text-[#444] whitespace-pre-line leading-relaxed text-sm">{project.description}</p>
            {project.skills?.length > 0 && (
              <>
                <h3 className="font-semibold mt-6 mb-2">{t("Skills required")}</h3>
                <div className="flex flex-wrap gap-2">
                  {project.skills.map((s) => (
                    <Link key={s} to={`/findjob?search=${encodeURIComponent(s)}`} className="text-xs bg-[#F1F2F4] px-3 py-1 rounded-full">
                      {s}
                    </Link>
                  ))}
                </div>
              </>
            )}
            {project.attachments?.length > 0 && (
              <>
                <h3 className="font-semibold mt-6 mb-2">{t("Attachments")}</h3>
                <ul className="space-y-1">
                  {project.attachments.map((a) => (
                    <li key={a.url || a.fileName}>
                      <a href={a.url} target="_blank" rel="noreferrer" className="text-sm text-fs-brand underline">
                        <FiPaperclip aria-hidden="true" className="inline me-1" />{a.fileName}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          {(project.isTeam || project.supervisor?.enabled) && (
            <Card>
              <h2 className="font-semibold mb-1">{project.isTeam ? t("Team") : t("Project roles")}</h2>
              <p className="text-sm text-gray-500 mb-4">
                {project.isTeam
                  ? t("The client is building a team. Each role is hired separately and the team works together in a group chat.")
                  : t("The client wants a supervisor to manage this project.")}
              </p>
              <ul className="divide-y">
                {(project.roles || []).map((r) => (
                  <li key={r._id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p dir="auto" className="font-medium">{r.title}</p>
                      <p className="text-xs text-gray-500">
                        {r.skills?.join(" · ") || "—"}{!r.agent && <> · {formatDZD(r.budget)}</>}
                      </p>
                    </div>
                    {r.freelancerId ? (
                      <Member user={project.members?.[r.freelancerId]} />
                    ) : r.agent ? (
                      <Link to={`/agents/${r.agent.code}`} className="flex items-center gap-2 text-sm">
                        <AgentMark code={r.agent.code} />
                        <span className="font-medium">{t("{{agent}} agent", { agent: t(r.agent.name) })}</span>
                      </Link>
                    ) : (
                      <span className="text-xs font-medium bg-green-50 text-green-800 px-2.5 py-1 rounded-full">{t("Open")}</span>
                    )}
                  </li>
                ))}
                {project.supervisor?.enabled && (
                  <li className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{t("Supervisor")}</p>
                      <p className="text-xs text-gray-500">
                        {t("Reviews proposals, recommends freelancers and coordinates the work")} · {project.supervisor.feePercent}% = {formatDZD(project.supervisorFee)}
                      </p>
                    </div>
                    {project.supervisor.userId ? (
                      <Member user={project.members?.[project.supervisor.userId]} />
                    ) : (
                      <span className="text-xs font-medium bg-green-50 text-green-800 px-2.5 py-1 rounded-full">{t("Open")}</span>
                    )}
                  </li>
                )}
              </ul>
            </Card>
          )}

          {(isMember || isOwner) && hasTeamChat && (
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{isOwner ? t("Talk to your team in one place.") : t("You are part of this project's team.")}</p>
              <div className="flex gap-2">
                {isSupervisor && (
                  <Link to={`/manageprojects/${project._id}`} className="btn-outline">
                    {t("Review proposals")}
                  </Link>
                )}
                <Link to={`/message?c=project_${project._id}`} className="btn-primary">
                  {t("Open team chat")}
                </Link>
              </div>
            </Card>
          )}

          {currentUser && (isOwner || isMember) && project.status !== "open" && (
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{t("Tasks, documents, scope changes and risks are shared in the project workspace.")}</p>
              <Link to={`/project/${project._id}/workspace`} className="btn-primary">
                {t("Open workspace")}
              </Link>
            </Card>
          )}
          {currentUser && (isOwner || isMember) && <Contracts projectId={project._id} />}
          {project.isTeam && currentUser && !isOwner && !isMember && !isSupervisor && ["open", "in_progress"].includes(project.status) && (
            <FreelancerDiscovery project={project} currentUser={currentUser} />
          )}

          {!seats.length && !isOwner && !isMember && (
            <Card className="!bg-gray-50">
              <p className="text-sm">
                <Trans i18nKey="This project is <b>{{status}}</b> and no longer accepts proposals." values={{ status: t(PROJECT_STATUS[project.status] || project.status) }} components={{ b: <b /> }} />
              </p>
            </Card>
          )}

          {isOwner ? (
            <Card>
              <p className="text-sm mb-3">{t("This is your project.")}</p>
              <div className="flex flex-wrap gap-2">
                <Link to={`/manageprojects/${project._id}`} className="btn-primary">
                  {t("Review proposals ({{count}})", { count: project.proposalsCount || 0 })}
                </Link>
                <Link to={`/updateproject/${project._id}`} className="btn-outline">{t("Edit project")}</Link>
              </div>
            </Card>
          ) : (
            <>
              {myProposals.map((p) => (
                <Card key={p._id}>
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold">
                      {p.kind === "supervisor"
                        ? t("Your proposal as supervisor")
                        : p.roleId
                          ? t("Your proposal for {{role}}", { role: project.roles.find((r) => r._id === p.roleId)?.title || t("a role") })
                          : t("Your proposal")}
                    </h2>
                    <StatusBadge status={p.status} map={PROPOSAL_STATUS} />
                  </div>
                  <p className="text-sm text-gray-500 mt-1">
                    {t("Sent {{date}}", { date: formatDate(p.createdAt) })} · {formatDZD(p.totalPrice)}
                  </p>
                  {p.recommendation?.by && <p className="text-sm text-green-700 mt-2">{t("★ Recommended by the project supervisor")}</p>}
                  <ScheduleAgreement proposal={p} canAnswer onAnswered={() => mine.refetch()} />
                  <p dir="auto" className="text-sm whitespace-pre-line mt-3">{p.coverLetter}</p>
                  <Link to="/proposals" className="text-sm text-fs-brand underline mt-3 inline-block">
                    {t("Manage my proposals")}
                  </Link>
                </Card>
              ))}
            </>
          )}
          {!isOwner && seat && (
            <Card>
              <h2 className="font-semibold mb-4">{t("Submit a proposal")}</h2>
              {available.length > 1 && currentUser?.isSeller && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {available.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setSeatKey(s.key)}
                      className={`px-3 py-1.5 rounded-full border text-sm ${s.key === seat.key ? "border-fs-brand bg-green-50 text-fs-ink" : ""}`}
                    >
                      {t("Apply as {{seat}}", { seat: s.label })}
                    </button>
                  ))}
                </div>
              )}
              {!currentUser ? (
                <Link to={`/login?next=/project/${id}`} className="btn-primary">{t("Log in to apply")}</Link>
              ) : !currentUser.isSeller ? (
                <p className="text-sm">
                  {t("Switch to selling mode to apply.")}{" "}
                  <Link to="/become-seller" className="text-fs-brand underline">{t("Become a seller")}</Link>
                </p>
              ) : (
                <ProposalForm
                  key={`${project._id}:${seat.key}`}
                  project={project}
                  seat={seat}
                  onSent={() => {
                    qc.invalidateQueries({ queryKey: ["my-proposal", id] });
                    qc.invalidateQueries({ queryKey: ["project", id] });
                  }}
                />
              )}
            </Card>
          )}
        </div>
        <aside className="space-y-6">
          <SellerCard seller={project.client} title={t("About the client")} />
        </aside>
      </div>
    </Container>
  );
};

export default Project;
