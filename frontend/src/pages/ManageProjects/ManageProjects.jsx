import "./project-plans.css";
import { useContext, useState } from "react";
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
import { askConfirm } from "../../components/Dialogs/dialogs";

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
  const [query, setQuery] = useState("");
  const [status, setFilter] = useState("");
  const visible = list.items.filter(p => (!status || p.status === status) && p.title.toLowerCase().includes(query.trim().toLowerCase()));
  const refresh = () => qc.invalidateQueries({ queryKey: ["my-projects"] });

  const setStatus = async (p, status) => {
    try {
      await newRequest.put(`/projects/${p._id}`, { status });
      toast.success(status === "open" ? t("Project reopened") : t("Project closed"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const remove = async (p) => {
    if (!(await askConfirm(t("Delete “{{title}}”?", { title: p.title }), { danger: true, confirmLabel: t("Delete") }))) return;
    try {
      await newRequest.delete(`/projects/${p._id}`);
      toast.success(t("Project deleted"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10 project-catalog">
      <PageHeader title={t("My projects")} actions={<Link to="/createproject" className="btn-primary">{t("+ Post a project")}</Link>} />
      {list.items.length > 0 && (
        <div className="project-filters">
          <input type="search" aria-label={t("Search your projects")} className="form-input" placeholder={t("Search your projects")} value={query} onChange={event => setQuery(event.target.value)} />
          <select className="form-input" aria-label={t("Filter by status")} value={status} onChange={event => setFilter(event.target.value)}>
            <option value="">{t("All")}</option>
            {Object.entries(PROJECT_STATUS).map(([key, details]) => <option key={key} value={key}>{t(details.label)}</option>)}
          </select>
        </div>
      )}
      <ManageTable
        query={list}
        rows={visible}
        empty={list.items.length ? (
          <EmptyState title={t("No matching projects")} action={<button className="btn-outline" onClick={() => { setQuery(""); setFilter(""); }}>{t("Clear filters")}</button>} />
        ) :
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
              <Link to={`/manageprojects/${p._id}`} className="font-medium hover:text-fs-brand block min-w-[220px]">
                <bdi>{p.title}</bdi>
                <span className="block text-xs text-gray-500 font-normal">{t(p.category)}</span>
              </Link>
            ),
          },
          { key: "budget", label: t("Budget"), render: (p) => budgetLabel(p) },
          {
            key: "proposals",
            label: t("Proposals"),
            render: (p) => (
              <Link to={`/manageprojects/${p._id}`} className="text-fs-brand underline"><span className="sr-only">{t("Proposals")} · </span>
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
                {p.status === "open" && <Link to={`/updateproject/${p._id}`} className="text-fs-brand hover:underline">{t("Edit")}</Link>}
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
