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

const ManageServices = () => {
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const list = useList("gigs", "/gigs", { userId: currentUser._id, limit: 100 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["gigs"] });

  const toggle = async (g) => {
    try {
      await newRequest.put(`/gigs/${g._id}`, { isActive: !g.isActive });
      toast.success(g.isActive ? "Service paused" : "Service is live again");
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const remove = async (g) => {
    if (!window.confirm(`Delete "${g.title}"? This can't be undone.`)) return;
    try {
      await newRequest.delete(`/gigs/${g._id}`);
      toast.success("Service deleted");
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <PageHeader title="My services" actions={<Link to="/createservice" className="btn-primary">+ Create a service</Link>} />
      <ManageTable
        query={list}
        rows={list.items}
        empty={
          <EmptyState
            title="You have no services yet"
            text="Create a service so clients can order from you directly."
            action={<Link to="/createservice" className="btn-primary">Create a service</Link>}
          />
        }
        columns={[
          {
            key: "title",
            label: "Service",
            render: (g) => (
              <Link to={`/service/${g._id}`} className="flex items-center gap-3 min-w-[240px]">
                <img src={g.serviceImages?.[0] || "/static/images/listings/g-1.jpg"} alt="" className="w-16 h-11 rounded object-cover" />
                <span className="font-medium hover:text-[#5BBB7B] line-clamp-2">{g.title}</span>
              </Link>
            ),
          },
          { key: "price", label: "From", render: (g) => formatDZD(g.startingPrice) },
          { key: "sales", label: "Orders", render: (g) => g.sales || 0 },
          { key: "rating", label: "Rating", render: (g) => <Stars value={rating(g.totalStars, g.starNumber)} count={g.starNumber || 0} /> },
          { key: "created", label: "Created", render: (g) => formatDate(g.createdAt) },
          {
            key: "status",
            label: "Status",
            render: (g) => (
              <span className={`text-xs px-2 py-1 rounded-full ${g.isActive ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-600"}`}>
                {g.isActive ? "Live" : "Paused"}
              </span>
            ),
          },
          {
            key: "actions",
            label: "",
            className: "text-right whitespace-nowrap",
            render: (g) => (
              <span className="flex gap-3 justify-end">
                <Link to={`/updateservice/${g._id}`} className="text-[#0E9F6E] hover:underline">Edit</Link>
                <button onClick={() => toggle(g)} className="hover:underline">{g.isActive ? "Pause" : "Activate"}</button>
                <button onClick={() => remove(g)} className="text-red-600 hover:underline">Delete</button>
              </span>
            ),
          },
        ]}
      />
    </Container>
  );
};

export default ManageServices;
