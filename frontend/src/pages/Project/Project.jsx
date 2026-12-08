import { useContext, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { BsBookmark, BsBookmarkFill } from "react-icons/bs";
import { AuthContext } from "../../context/AuthContext.jsx";
import SellerCard from "../../components/SellerCard.jsx";
import { Card, Container, ErrorState, Field, Spinner, StatusBadge } from "../../components/ui";
import { useSavedProjects } from "../FindJob/FindJob.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { uploadMany } from "../../utils/upload";
import { budgetLabel, formatDZD, formatDate, timeAgo } from "../../utils/format";

export const PROPOSAL_STATUS = {
  pending: { label: "Pending", color: "bg-yellow-100 text-yellow-800" },
  accepted: { label: "Accepted", color: "bg-green-100 text-green-800" },
  rejected: { label: "Declined", color: "bg-gray-200 text-gray-700" },
  withdrawn: { label: "Withdrawn", color: "bg-gray-200 text-gray-700" },
};

const ProposalForm = ({ project, onSent }) => {
  const fixed = project.budgetType === "fixed";
  const [coverLetter, setCoverLetter] = useState("");
  const [price, setPrice] = useState(fixed ? project.fixedPrice || "" : project.hourlyRateFrom || "");
  const [hours, setHours] = useState(fixed ? 1 : 10);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const total = Number(price || 0) * (fixed ? 1 : Number(hours || 0));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const attachments = await uploadMany(files, "proposals");
      await newRequest.post("/proposals", {
        projectId: project._id,
        coverLetter,
        hourlyPrice: Number(price),
        estimatedHours: fixed ? 1 : Number(hours),
        attachments,
      });
      toast.success("Proposal sent! The client will be notified.");
      onSent();
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <Field label="Cover letter" hint="Explain why you are the right person (min. 20 characters).">
        <textarea className="form-input min-h-[160px]" required minLength={20} value={coverLetter} onChange={(e) => setCoverLetter(e.target.value)} />
      </Field>
      <div className="grid sm:grid-cols-2 gap-x-4">
        <Field label={fixed ? "Your price (DA)" : "Hourly rate (DA)"}>
          <input className="form-input" type="number" min="1" required value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        {!fixed && (
          <Field label="Estimated hours">
            <input className="form-input" type="number" min="1" required value={hours} onChange={(e) => setHours(e.target.value)} />
          </Field>
        )}
      </div>
      <Field label="Attachments (optional)">
        <input type="file" multiple className="text-sm" onChange={(e) => setFiles(Array.from(e.target.files))} />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-sm">
          Total for the client: <b>{formatDZD(total)}</b>{" "}
          <span className="text-gray-500">(a platform fee is deducted from your earning)</span>
        </p>
        <button className="btn-primary" disabled={busy}>
          {busy ? "Sending…" : "Send proposal"}
        </button>
      </div>
    </form>
  );
};
ProposalForm.propTypes = {};

const Project = () => {
  const { id } = useParams();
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

  const myProposal = mine.data?.[0];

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
              </div>
              {saved.enabled && !isOwner && (
                <button className="text-2xl text-[#5BBB7B]" onClick={() => saved.toggle(project._id)} title="Save">
                  {saved.isSaved(project._id) ? <BsBookmarkFill /> : <BsBookmark />}
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-4 gap-4 mt-6 text-sm">
              <div><p className="text-gray-500">Budget</p><p className="font-medium">{budgetLabel(project)}</p></div>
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

          {project.status !== "open" && (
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
          ) : myProposal ? (
            <Card>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Your proposal</h2>
                <StatusBadge status={myProposal.status} map={PROPOSAL_STATUS} />
              </div>
              <p className="text-sm text-gray-500 mt-1">Sent {formatDate(myProposal.createdAt)} · {formatDZD(myProposal.totalPrice)}</p>
              <p className="text-sm whitespace-pre-line mt-3">{myProposal.coverLetter}</p>
              <Link to="/proposals" className="text-sm text-[#0E9F6E] underline mt-3 inline-block">Manage my proposals</Link>
            </Card>
          ) : project.status === "open" ? (
            <Card>
              <h2 className="font-semibold mb-4">Submit a proposal</h2>
              {!currentUser ? (
                <Link to={`/login?next=/project/${id}`} className="btn-primary">Log in to apply</Link>
              ) : !currentUser.isSeller ? (
                <p className="text-sm">
                  Switch to selling mode to apply.{" "}
                  <Link to="/become-seller" className="text-[#0E9F6E] underline">Become a seller</Link>
                </p>
              ) : (
                <ProposalForm
                  project={project}
                  onSent={() => {
                    qc.invalidateQueries({ queryKey: ["my-proposal", id] });
                    qc.invalidateQueries({ queryKey: ["project", id] });
                  }}
                />
              )}
            </Card>
          ) : null}
        </div>
        <aside className="space-y-6">
          <SellerCard seller={project.client} title="About the client" />
        </aside>
      </div>
    </Container>
  );
};

export default Project;
