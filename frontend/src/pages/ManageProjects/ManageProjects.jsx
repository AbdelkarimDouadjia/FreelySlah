import { useContext } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext";
import ManageTable from "../../components/ManageTable.jsx";
import { Container, EmptyState, PageHeader, StatusBadge } from "../../components/ui";
import useList from "../../hooks/useList";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { budgetLabel, formatDate } from "../../utils/format";
import { t, N_ } from "../../i18n";

const PROJECT_STATUS = {
  open: { label: N_("Open"), color: "bg-green-100 text-green-800" },
  in_progress: { label: N_("In progress"), color: "bg-blue-100 text-blue-800" },
  completed: { label: N_("Completed"), color: "bg-gray-200 text-gray-700" },
  closed: { label: N_("Closed"), color: "bg-gray-200 text-gray-700" },
  cancelled: { label: N_("Cancelled"), color: "bg-gray-200 text-gray-700" },
};

const ManageProjects = () => {
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const list = useList("my-projects", "/projects", { userId: currentUser._id, limit: 100 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["my-projects"] });

  const setStatus = async (p, status) => {
    try {
      await newRequest.put(`/projects/${p._id}`, { status });
      toast.success(status === "open" ? "Project reopened" : "Project closed");
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const remove = async (p) => {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    try {
      await newRequest.delete(`/projects/${p._id}`);
      toast.success(t("Project deleted"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <PageHeader title={t("My projects")} actions={<Link to="/createproject" className="btn-primary">{t("+ Post a project")}</Link>} />
      <ManageTable
        query={list}
        rows={list.items}
        empty={
          <EmptyState
            title={t("No projects yet")}
            text={t("Post a project and receive proposals from freelancers.")}
            action={<Link to="/createproject" className="btn-primary">{t("Post a project")}</Link>}
          />
        }
        columns={[
          {
            key: "title",
            label: t("Project"),
            render: (p) => (
              <Link to={`/manageprojects/${p._id}`} className="font-medium hover:text-[#5BBB7B] block min-w-[220px]">
                {p.title}
                <span className="block text-xs text-gray-500 font-normal">{p.category}</span>
              </Link>
            ),
          },
          { key: "budget", label: t("Budget"), render: (p) => budgetLabel(p) },
          {
            key: "proposals",
            label: t("Proposals"),
            render: (p) => (
              <Link to={`/manageprojects/${p._id}`} className="text-[#0E9F6E] underline">
                {p.proposalsCount || 0}
              </Link>
            ),
          },
          { key: "created", label: t("Posted"), render: (p) => formatDate(p.createdAt) },
          { key: "status", label: t("Status"), render: (p) => <StatusBadge status={p.status} map={PROJECT_STATUS} /> },
          {
            key: "actions",
            label: "",
            className: "text-end whitespace-nowrap",
            render: (p) => (
              <span className="flex gap-3 justify-end">
                {p.status === "open" && <Link to={`/updateproject/${p._id}`} className="text-[#0E9F6E] hover:underline">{t("Edit")}</Link>}
                {p.status === "open" && <button onClick={() => setStatus(p, "closed")} className="hover:underline">{t("Close")}</button>}
                {p.status === "closed" && <button onClick={() => setStatus(p, "open")} className="hover:underline">{t("Reopen")}</button>}
                {["open", "closed"].includes(p.status) && (
                  <button onClick={() => remove(p)} className="text-red-600 hover:underline">{t("Delete")}</button>
                )}
              </span>
            ),
          },
        ]}
      />
    </Container>
  );
};

export default ManageProjects;
