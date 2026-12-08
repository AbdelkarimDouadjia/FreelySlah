import ReportButton from "../../components/ReportButton.jsx";
import { useContext, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { BsBookmark, BsBookmarkFill } from "react-icons/bs";
import { AuthContext } from "../../context/AuthContext.jsx";
import SellerCard from "../../components/SellerCard.jsx";
import { Card, Container, ErrorState, Field, Spinner, StatusBadge } from "../../components/ui";
import { useSavedProjects } from "../FindJob/FindJob.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import Contracts from "../../components/Contracts.jsx";
import { uploadMany } from "../../utils/upload";
import { avatar, budgetLabel, formatDZD, formatDate, timeAgo, userName } from "../../utils/format";

export const PROPOSAL_STATUS = {
  pending: { label: "Pending", color: "bg-yellow-100 text-yellow-800" },
  accepted: { label: "Accepted", color: "bg-green-100 text-green-800" },
  rejected: { label: "Declined", color: "bg-gray-200 text-gray-700" },
  withdrawn: { label: "Withdrawn", color: "bg-gray-200 text-gray-700" },
};

const ProposalForm = ({ project, seat, onSent }) => {
  const supervisor = seat.kind === "supervisor";
  const fixed = project.budgetType === "fixed" || Boolean(seat.role);
  const [coverLetter, setCoverLetter] = useState("");
  const defaultPrice = seat.role ? seat.role.budget : fixed ? project.fixedPrice || "" : project.hourlyRateFrom || "";
  const [price, setPrice] = useState(defaultPrice);
  const [hours, setHours] = useState(fixed ? 1 : 10);
  useEffect(() => setPrice(defaultPrice), [defaultPrice]);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [declaration, setDeclaration] = useState("");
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
        attachments,
      });
      toast.success("Proposal sent! The client will be notified.");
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
      {supervisor && needsProfile && (
        <p className="text-sm bg-yellow-50 rounded-lg p-3 mb-4">
          Clients choose supervisors on their experience. <Link to="/settings/supervisor" className="underline">Publish your supervisor profile</Link>, then
          apply.
        </p>
      )}
      <Field
        label="Cover letter"
        hint={supervisor ? "Describe your experience managing similar projects and how you will coordinate the work." : "Explain why you are the right person (min. 20 characters)."}
      >
        <textarea className="form-input min-h-[160px]" required minLength={20} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} />
      </Field>
      {seat.role && (
        <p className="text-sm text-gray-500 mb-3">
          The client planned {formatDZD(seat.role.budget)} for this role.
        </p>
      )}
      {!supervisor && <div className="grid sm:grid-cols-2 gap-x-4">
        <Field label={fixed ? "Your price (DA)" : "Hourly rate (DA)"}>
          <input className="form-input" type="number" min="1" required value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        {!fixed && (
          <Field label="Estimated hours">
            <input className="form-input" type="number" min="1" required value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        )}
      </div>}
      {supervisor && (
        <Field
          label="Conflict-of-interest declaration"
          hint="Have you worked with this client or with freelancers who applied before? Say so here; the client also sees any earlier orders between you."
        >
          <textarea className="form-input" rows={2} value={declaration} onChange={(e) => setDeclaration(e.target.value)} placeholder="None" name="declaration" />
        </Field>
      )}
      <Field label="Attachments (optional)">
        <input type="file" multiple className="text-sm" onChange={(e) => setFiles(Array.from(e.target.files))} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-sm">
          {supervisor ? "Supervision fee" : "Total for the client"}: <b>{formatDZD(total)}</b>{" "}
          <span className="text-gray-500">
            {supervisor ? `(${project.supervisor.feePercent}% of the budget, set by the client)` : "(a platform fee is deducted from your earning)"}
          </span>
        </p>
        <button className="btn-primary" disabled={busy}>
          {busy ? "Sending…" : "Send proposal"}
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
      <span className="font-medium">{userName(user)}</span>
    </Link>
  ) : null;

/** Seats a freelancer can apply for: one per team role, the supervisor seat, or the whole project. */
const openSeats = (project) => {
  const accepting = ["open", "in_progress"].includes(project.status);
  if (!accepting) return [];
  const seats = [];
  if (project.isTeam) {
    project.roles.filter((r) => !r.freelancerId).forEach((r) => seats.push({ key: r._id, kind: "work", role: r, label: r.title }));
  } else if (!project.hiredFreelancerId) {
    seats.push({ key: "work", kind: "work", label: "Freelancer" });
  }
  if (project.supervisor?.enabled && !project.supervisor.userId) seats.push({ key: "supervisor", kind: "supervisor", label: "Supervisor" });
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
  if (error) return <Container className="py-10"><ErrorState error={error} /></Container>;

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
                  {project.category}
                  {project.subCategory && ` · ${project.subCategory}`} · posted {timeAgo(project.createdAt)}
                </p>
                <h1 className="text-2xl md:text-3xl font-semibold mt-1">{project.title}</h1>
<ReportButton targetType="project" targetId={id} ownerId={String(project.userId)} />
              </div>
              {saved.enabled && !isOwner && (
                <button className="text-2xl text-[#5BBB7B]" onClick={() => saved.toggle(project._id)} title="Save">
                  {saved.isSaved(project._id) ? <BsBookmarkFill /> : <BsBookmark />}
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-4 gap-4 mt-6 text-sm">
              <div>
                <p className="text-gray-500">Budget</p>
                <p className="font-medium">{project.isTeam && project.budget ? formatDZD(project.budget) : budgetLabel(project)}</p>
              </div>
              <div><p className="text-gray-500">Level</p><p className="font-medium">{project.scopeLevel || "—"}</p></div>
              <div><p className="text-gray-500">Duration</p><p className="font-medium">{project.scopeDuration || "—"}</p></div>
              <div><p className="text-gray-500">Proposals</p><p className="font-medium">{project.proposalsCount || 0}</p></div>
            </div>
          </Card>
          <Card>
            <h2 className="font-semibold mb-3">Project description</h2>
            <p className="text-[#444] whitespace-pre-line leading-relaxed text-sm">{project.description}</p>
            {project.skills?.length > 0 && (
              <>
                <h3 className="font-semibold mt-6 mb-2">Skills required</h3>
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
                <h3 className="font-semibold mt-6 mb-2">Attachments</h3>
                <ul className="space-y-1">
                  {project.attachments.map((a) => (
                    <li key={a.url || a.fileName}>
                      <a href={a.url} target="_blank" rel="noreferrer" className="text-sm text-[#0E9F6E] underline">
                        📎 {a.fileName}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          {(project.isTeam || project.supervisor?.enabled) && (
            <Card>
              <h2 className="font-semibold mb-1">{project.isTeam ? "Team" : "Project roles"}</h2>
              <p className="text-sm text-gray-500 mb-4">
                {project.isTeam
                  ? "The client is building a team. Each role is hired separately and the team works together in a group chat."
                  : "The client wants a supervisor to manage this project."}
              </p>
              <ul className="divide-y">
                {(project.roles || []).map((r) => (
                  <li key={r._id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{r.title}</p>
                      <p className="text-xs text-gray-500">
                        {r.skills?.join(" · ") || "—"} · {formatDZD(r.budget)}
                      </p>
                    </div>
                    {r.freelancerId ? (
                      <Member user={project.members?.[r.freelancerId]} />
                    ) : (
                      <span className="text-xs font-medium bg-green-50 text-green-800 px-2.5 py-1 rounded-full">Open</span>
                    )}
                  </li>
                ))}
                {project.supervisor?.enabled && (
                  <li className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">Supervisor</p>
                      <p className="text-xs text-gray-500">
                        Reviews proposals, recommends freelancers and coordinates the work · {project.supervisor.feePercent}% = {formatDZD(project.supervisorFee)}
                      </p>
                    </div>
                    {project.supervisor.userId ? (
                      <Member user={project.members?.[project.supervisor.userId]} />
                    ) : (
                      <span className="text-xs font-medium bg-green-50 text-green-800 px-2.5 py-1 rounded-full">Open</span>
                    )}
                  </li>
                )}
              </ul>
            </Card>
          )}

          {(isMember || isOwner) && hasTeamChat && (
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">{isOwner ? "Talk to your team in one place." : "You are part of this project's team."}</p>
              <div className="flex gap-2">
                {isSupervisor && (
                  <Link to={`/manageprojects/${project._id}`} className="btn-outline">
                    Review proposals
                  </Link>
                )}
                <Link to={`/message?c=project_${project._id}`} className="btn-primary">
                  Open team chat
                </Link>
              </div>
            </Card>
          )}

          {currentUser && (isOwner || isMember) && project.status !== "open" && (
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm">Tasks, documents, scope changes and risks are shared in the project workspace.</p>
              <Link to={`/project/${project._id}/workspace`} className="btn-primary">
                Open workspace
              </Link>
            </Card>
          )}
          {currentUser && (isOwner || isMember) && <Contracts projectId={project._id} />}

          {!seats.length && !isOwner && !isMember && (
            <Card className="!bg-gray-50">
              <p className="text-sm">This project is <b>{project.status.replace("_", " ")}</b> and no longer accepts proposals.</p>
            </Card>
          )}

          {isOwner ? (
            <Card>
              <p className="text-sm mb-3">This is your project.</p>
              <div className="flex flex-wrap gap-2">
                <Link to={`/manageprojects/${project._id}`} className="btn-primary">
                  Review proposals ({project.proposalsCount || 0})
                </Link>
                <Link to={`/updateproject/${project._id}`} className="btn-outline">Edit project</Link>
              </div>
            </Card>
          ) : (
            <>
              {myProposals.map((p) => (
                <Card key={p._id}>
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold">
                      Your proposal
                      {p.kind === "supervisor" ? " as supervisor" : p.roleId ? ` for ${project.roles.find((r) => r._id === p.roleId)?.title || "a role"}` : ""}
                    </h2>
                    <StatusBadge status={p.status} map={PROPOSAL_STATUS} />
                  </div>
                  <p className="text-sm text-gray-500 mt-1">
                    Sent {formatDate(p.createdAt)} · {formatDZD(p.totalPrice)}
                  </p>
                  {p.recommendation?.by && <p className="text-sm text-green-700 mt-2">★ Recommended by the project supervisor</p>}
                  <p className="text-sm whitespace-pre-line mt-3">{p.coverLetter}</p>
                  <Link to="/proposals" className="text-sm text-[#0E9F6E] underline mt-3 inline-block">
                    Manage my proposals
                  </Link>
                </Card>
              ))}
            </>
          )}
          {!isOwner && seat && (
            <Card>
              <h2 className="font-semibold mb-4">Submit a proposal</h2>
              {available.length > 1 && currentUser?.isSeller && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {available.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setSeatKey(s.key)}
                      className={`px-3 py-1.5 rounded-full border text-sm ${s.key === seat.key ? "border-[#5BBB7B] bg-green-50 text-[#1F4B3F]" : ""}`}
                    >
                      Apply as {s.label}
                    </button>
                  ))}
                </div>
              )}
              {!currentUser ? (
                <Link to={`/login?next=/project/${id}`} className="btn-primary">Log in to apply</Link>
              ) : !currentUser.isSeller ? (
                <p className="text-sm">
                  Switch to selling mode to apply.{" "}
                  <Link to="/become-seller" className="text-[#0E9F6E] underline">Become a seller</Link>
                </p>
              ) : (
                <ProposalForm
                  key={seat.key}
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
          <SellerCard seller={project.client} title="About the client" />
        </aside>
      </div>
    </Container>
  );
};

export default Project;
