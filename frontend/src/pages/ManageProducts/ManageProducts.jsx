import { useContext } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext";
import ManageTable from "../../components/ManageTable.jsx";
import { Container, EmptyState, PageHeader } from "../../components/ui";
import useList from "../../hooks/useList";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { formatDZD } from "../../utils/format";
import { t, N_ } from "../../i18n";

const ManageProducts = () => {
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const list = useList("products", "/products", { userId: currentUser._id, limit: 100 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["products"] });

  const update = async (p, patch, msg) => {
    try {
      await newRequest.put(`/products/${p._id}`, patch);
      toast.success(t(msg));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const remove = async (p) => {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    try {
      await newRequest.delete(`/products/${p._id}`);
      toast.success(t("Product deleted"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <nav className="desk-links"><Link to="/orders?role=seller">{t("Orders")}</Link><Link to="/wallet">{t("Earnings")}</Link></nav>
      <PageHeader
        title={t("My products")}
        actions={
          <>
            <Link to={`/store/${currentUser._id}`} className="btn-outline">{t("View my store")}</Link>
            <Link to="/createproduct" className="btn-primary">{t("+ Add a product")}</Link>
          </>
        }
      />
      <ManageTable
        query={list}
        rows={list.items}
        empty={
          <EmptyState
            title={t("No products yet")}
            text={t("Add your first product to open your store.")}
            action={<Link to="/createproduct" className="btn-primary">{t("Add a product")}</Link>}
          />
        }
        columns={[
          {
            key: "title",
            label: t("Product"),
            render: (p) => (
              <Link to={`/product/${p._id}`} className="flex items-center gap-3 min-w-[220px]">
                <img src={p.images?.[0] || "/static/images/shop/1.png"} alt="" className="w-12 h-12 rounded object-cover" />
                <span className="font-medium hover:text-[#5BBB7B] line-clamp-2">{p.title}</span>
              </Link>
            ),
          },
          { key: "price", label: t("Price"), render: (p) => formatDZD(p.price) },
          {
            key: "stock",
            label: t("Stock"),
            render: (p) => (
              <input
                type="number"
                min="0"
                defaultValue={p.stock}
                aria-label={t("Stock") + " · " + p.title} className="form-input !w-20 !py-1"
                onBlur={(e) => Number(e.target.value) !== p.stock && update(p, { stock: Number(e.target.value) }, N_("Stock updated"))}
              />
            ),
          },
          { key: "sales", label: t("Sold"), render: (p) => p.sales || 0 },
          {
            key: "status",
            label: t("Status"),
            render: (p) => (
              <span className={`text-xs px-2 py-1 rounded-full ${p.isActive ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-600"}`}>
                {p.isActive ? t("Live") : t("Hidden")}
              </span>
            ),
          },
          {
            key: "actions",
            label: "",
            className: "text-end whitespace-nowrap",
            render: (p) => (
              <span className="flex gap-3 justify-end">
                <Link to={`/updateproduct/${p._id}`} className="text-[#0E9F6E] hover:underline">{t("Edit")}</Link>
                <button onClick={() => update(p, { isActive: !p.isActive }, p.isActive ? N_("Product hidden") : N_("Product is live"))} className="hover:underline">
                  {p.isActive ? t("Hide") : t("Publish")}
                </button>
                <button onClick={() => remove(p)} className="text-red-600 hover:underline">{t("Delete")}</button>
              </span>
            ),
          },
        ]}
      />
    </Container>
  );
};

export default ManageProducts;
