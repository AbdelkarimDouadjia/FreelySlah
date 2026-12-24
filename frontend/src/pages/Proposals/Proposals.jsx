import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { Card, Container, EmptyState, ErrorState, Modal, PageHeader, Spinner, StatusBadge, Tabs } from "../../components/ui";
import { PROPOSAL_STATUS } from "../Project/Project.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { formatDZD, PROJECT_STATUS, timeAgo } from "../../utils/format";
import { t } from "../../i18n";
import { askConfirm } from "../../components/Dialogs/dialogs";

/** Freelancer view of the proposals they sent. */
const Proposals = () => {
  const qc = useQueryClient();
  const [tab, setTab] = useState("pending");
  const [editing, setEditing] = useState(null);
  const { data = [], isLoading, isLoadingError, error, refetch } = useQuery({
    queryKey: ["my-proposals"],
    queryFn: async () => (await newRequest.get("/proposals", { params: { mine: true } })).data,
  });
  const list = data.filter((p) => (tab === "all" ? true : p.status === tab));

  const refresh = () => qc.invalidateQueries({ queryKey: ["my-proposals"] });

  const withdraw = async (p) => {
    if (!(await askConfirm(t("Withdraw this proposal?"), { danger: true, confirmLabel: t("Withdraw") }))) return;
    try {
      await newRequest.delete(`/proposals/${p._id}`);
      toast.info(t("Proposal withdrawn"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      await newRequest.put(`/proposals/${editing._id}`, {
        coverLetter: editing.coverLetter,
        hourlyPrice: Number(editing.hourlyPrice),
        estimatedHours: Number(editing.estimatedHours),
      });
      toast.success(t("Proposal updated"));
      setEditing(null);
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <PageHeader
        title={t("My proposals")}
        actions={<Link to="/findjob" className="btn-primary">{t("Find more work")}</Link>}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "pending", label: t("Active"), count: data.filter((p) => p.status === "pending").length },
          { value: "accepted", label: t("Hired"), count: data.filter((p) => p.status === "accepted").length },
          { value: "rejected", label: t("Declined"), count: data.filter((p) => p.status === "rejected").length },
          { value: "all", label: t("All"), count: data.length },
        ]}
      />
      {isLoading ? (
        <Spinner />
      ) : isLoadingError ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : list.length === 0 ? (
        <EmptyState title={t("No proposals here")} text={t("Browse open projects and send your first proposal.")} />
      ) : (
        <div className="space-y-3">
          {list.map((p) => (
            <Card key={p._id} className="!p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link to={`/project/${p.projectId}`} className="font-medium hover:text-fs-brand">
                    {p.project?.title || t("Project")}
                  </Link>
                  <p className="text-xs text-gray-500 mt-1">
                    {p.kind === "supervisor"
                      ? t("As supervisor · ")
                      : p.roleId
                        ? `${t("Role")}: ${p.project?.roles?.find((r) => r._id === p.roleId)?.title || t("team member")} · `
                        : ""}
                    {p.recommendation?.by && t("★ Recommended · ")}
                    {t("Sent")} {timeAgo(p.createdAt)} · {formatDZD(p.totalPrice)}
                    {p.project?.status && p.project.status !== "open" && ` · ${t("Project")}: ${t(PROJECT_STATUS[p.project.status] || p.project.status)}`}
                  </p>
                </div>
                <StatusBadge status={p.status} map={PROPOSAL_STATUS} />
              </div>
              <p dir="auto" className="text-sm text-[#444] mt-3 line-clamp-2">{p.coverLetter}</p>
              {p.status === "pending" && (
                <div className="flex gap-3 mt-3 text-sm">
                  <button className="text-fs-brand hover:underline" onClick={() => setEditing({ ...p })}>{t("Edit")}</button>
                  <button className="text-red-600 hover:underline" onClick={() => withdraw(p)}>{t("Withdraw")}</button>
                </div>
              )}
              {p.status === "accepted" && (
                <Link to="/orders?role=seller&type=project" className="text-sm text-fs-brand underline mt-3 inline-block">
                  {t("Go to the contract")}
                </Link>
              )}
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={t("Edit proposal")}>
        {editing && (
          <form onSubmit={save}>
            <textarea
              className="form-input min-h-[140px]"
              minLength={20}
              value={editing.coverLetter}
              onChange={(e) => setEditing({ ...editing, coverLetter: e.target.value })}
            />
            <div className="grid grid-cols-2 gap-3 mt-3">
              <input className="form-input" type="number" min="1" value={editing.hourlyPrice} onChange={(e) => setEditing({ ...editing, hourlyPrice: e.target.value })} />
              <input className="form-input" type="number" min="1" value={editing.estimatedHours} onChange={(e) => setEditing({ ...editing, estimatedHours: e.target.value })} />
            </div>
            <p className="text-xs text-gray-500 mt-1">{t("Price · hours")}</p>
            <button className="btn-primary w-full mt-4">{t("Save")}</button>
          </form>
        )}
      </Modal>
    </Container>
  );
};

export default Proposals;
