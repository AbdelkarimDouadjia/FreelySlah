import { useContext, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext.jsx";
import PaymentMethods, { goToPayment } from "../../components/PaymentMethods.jsx";
import { BackLink, Card, Container, EmptyState, ErrorState, Modal, Spinner, Stars, StatusBadge, Tabs } from "../../components/ui";
import { PROPOSAL_STATUS } from "../Project/Project.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { avatar, budgetLabel, formatDZD, rating, timeAgo, userName } from "../../utils/format";

/** Client view: all proposals received for one project, with hire (pay into escrow) and decline. */
const ProjectProposals = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { currentUser } = useContext(AuthContext);
  const [tab, setTab] = useState("pending");
  const [hiring, setHiring] = useState(null);
  const [provider, setProvider] = useState("");
  const [busy, setBusy] = useState(false);

  const project = useQuery({ queryKey: ["project", id], queryFn: async () => (await newRequest.get(`/projects/single/${id}`)).data });
  const proposals = useQuery({
    queryKey: ["proposals", id],
    queryFn: async () => (await newRequest.get("/proposals", { params: { projectId: id } })).data,
  });

  if (project.isLoading || proposals.isLoading) return <Spinner full />;
  if (project.error) return <Container className="py-10"><ErrorState error={project.error} /></Container>;
  if (String(project.data.userId) !== currentUser._id) return <Container className="py-10"><ErrorState error="Only the project owner can see its proposals." /></Container>;

  const p = project.data;
  const all = proposals.data || [];
  const list = all.filter((x) => (tab === "all" ? true : x.status === tab));

  const hire = async () => {
    setBusy(true);
    try {
      const res = await newRequest.post(`/proposals/${hiring._id}/accept`, { provider });
      goToPayment(res.data.redirectUrl, navigate);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
  };

  const decline = async (proposal) => {
    if (!window.confirm(`Decline the proposal from ${userName(proposal.freelancer)}?`)) return;
    try {
      await newRequest.post(`/proposals/${proposal._id}/reject`);
      toast.info("Proposal declined");
      qc.invalidateQueries({ queryKey: ["proposals", id] });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <BackLink to="/manageprojects">My projects</BackLink>
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold">{p.title}</h1>
          <p className="text-gray-500 mt-1">
            {budgetLabel(p)} · {p.status.replace("_", " ")} · {all.length} proposal{all.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to={`/project/${id}`} className="btn-outline">View project</Link>
          {p.status === "open" && <Link to={`/updateproject/${id}`} className="btn-outline">Edit</Link>}
        </div>
      </div>
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "pending", label: "Pending", count: all.filter((x) => x.status === "pending").length },
          { value: "accepted", label: "Hired", count: all.filter((x) => x.status === "accepted").length },
          { value: "rejected", label: "Declined", count: all.filter((x) => x.status === "rejected").length },
          { value: "all", label: "All", count: all.length },
        ]}
      />
      {list.length === 0 ? (
        <EmptyState title="No proposals here" text={p.status === "open" ? "Freelancers will apply soon. You will be notified." : undefined} />
      ) : (
        <div className="space-y-4">
          {list.map((x) => (
            <Card key={x._id}>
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
                  <p className="text-xl font-semibold">{formatDZD(x.totalPrice)}</p>
                  {p.budgetType === "hourly" && (
                    <p className="text-xs text-gray-500">{formatDZD(x.hourlyPrice)}/hr × {x.estimatedHours} h</p>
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
                <div className="flex gap-2">
                  <Link to={`/message?to=${x.sellerId}`} className="btn-outline !py-1.5">Message</Link>
                  {x.status === "pending" && p.status === "open" && (
                    <>
                      <button className="btn-outline !py-1.5" onClick={() => decline(x)}>Decline</button>
                      <button className="btn-primary !py-1.5" onClick={() => setHiring(x)}>Hire</button>
                    </>
                  )}
                  {x.status === "accepted" && <Link to="/orders?role=buyer&type=project" className="btn-primary !py-1.5">View contract</Link>}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={!!hiring} onClose={() => setHiring(null)} title={`Hire ${userName(hiring?.freelancer)}`}>
        <p className="text-sm text-gray-600 mb-4">
          You will pay <b>{formatDZD(hiring?.totalPrice)}</b> now. The money is held in escrow and released to the freelancer only when
          you accept the work.
        </p>
        <PaymentMethods kind="services" value={provider} onChange={setProvider} />
        <button className="btn-primary w-full mt-5" disabled={busy || !provider} onClick={hire}>
          {busy ? "Redirecting…" : `Pay ${formatDZD(hiring?.totalPrice)} and hire`}
        </button>
      </Modal>
    </Container>
  );
};

export default ProjectProposals;
