import { useContext } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext";
import ManageTable from "../../components/ManageTable.jsx";
import { Container, EmptyState, PageHeader, Stars } from "../../components/ui";
import useList from "../../hooks/useList";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { formatDZD, formatDate, rating } from "../../utils/format";
import { t } from "../../i18n";
import { askConfirm } from "../../components/Dialogs/dialogs";

const ManageServices = () => {
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const list = useList("gigs", "/gigs", { userId: currentUser._id, limit: 100 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["gigs"] });

  const toggle = async (g) => {
    try {
      await newRequest.put(`/gigs/${g._id}`, { isActive: !g.isActive });
      toast.success(g.isActive ? t("Service paused") : t("Service is live again"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const remove = async (g) => {
    if (!(await askConfirm(t("Delete “{{title}}”? This can't be undone.", { title: g.title }), { danger: true, confirmLabel: t("Delete") }))) return;
    try {
      await newRequest.delete(`/gigs/${g._id}`);
      toast.success(t("Service deleted"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <PageHeader title={t("My services")} actions={<Link to="/createservice" className="btn-primary">{t("+ Create a service")}</Link>} />
      <ManageTable stacked
        query={list}
        rows={list.items}
        empty={
          <EmptyState
            title={t("You have no services yet")}
            text={t("Create a service so clients can order from you directly.")}
            action={<Link to="/createservice" className="btn-primary">{t("Create a service")}</Link>}
          />
        }
        columns={[
          {
            key: "title",
            label: t("Service"),
            render: (g) => (
              <Link to={`/service/${g._id}`} className="flex items-center gap-3 min-w-[240px]">
                <img src={g.serviceImages?.[0] || "/scenes/deal.webp"} alt="" className="w-16 h-11 rounded object-cover" />
                <span dir="auto" className="font-medium hover:text-fs-brand line-clamp-2">{g.title}</span>
              </Link>
            ),
          },
          { key: "price", label: t("From"), render: (g) => formatDZD(g.startingPrice) },
          { key: "sales", label: t("Orders"), render: (g) => g.sales || 0 },
          { key: "rating", label: t("Rating"), render: (g) => <Stars value={rating(g.totalStars, g.starNumber)} count={g.starNumber || 0} /> },
          { key: "created", label: t("Created"), render: (g) => formatDate(g.createdAt) },
          {
            key: "status",
            label: t("Status"),
            render: (g) => (
              <span className={`text-xs px-2 py-1 rounded-full ${g.isActive ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-600"}`}>
                {g.isActive ? t("Live") : t("Paused")}
              </span>
            ),
          },
          {
            key: "actions",
            label: "",
            className: "text-end whitespace-nowrap",
            render: (g) => (
              <span className="flex gap-3 justify-end">
                <Link to={`/updateservice/${g._id}`} className="text-fs-brand hover:underline">{t("Edit")}</Link>
                <button onClick={() => toggle(g)} className="hover:underline">{g.isActive ? t("Pause") : t("Activate")}</button>
                <button onClick={() => remove(g)} className="text-red-600 hover:underline">{t("Delete")}</button>
              </span>
            ),
          },
        ]}
      />
    </Container>
  );
};

export default ManageServices;
