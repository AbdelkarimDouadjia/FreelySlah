import { useContext, useState } from "react";
import { Link } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { AuthContext } from "../../context/AuthContext";
import ManageTable from "../../components/ManageTable.jsx";
import { DeskHeader, DeskQueue, DeskStats } from "../HomeClient/Desk";
import { Container, EmptyState, Pagination } from "../../components/ui";
import useList from "../../hooks/useList";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { formatDZD } from "../../utils/format";
import { t, N_ } from "../../i18n";
import { askConfirm } from "../../components/Dialogs/dialogs";

const ManageProducts = () => {
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [scope, setScope] = useState("all");
  const [search, setSearch] = useState("");
  const list = useList("products", "/products", { userId: currentUser._id, page, limit: 100 });
  const orders = useList("orders", "/orders", { role: "seller", type: "product", status: "active,delivered", limit: 100 });
  const rows = list.items.filter(product => {
    if (scope === "hidden" && product.isActive) return false;
    if (scope === "empty" && product.stock !== 0 && !product.variants?.some(v => v.stock === 0)) return false;
    return product.title.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
  });
  const toShip = orders.items.filter(o => o.status === "active" && (!o.shipment?.status || o.shipment.status === "preparing")).length;
  const inTransit = orders.items.filter(o => ["shipped", "in_transit", "out_for_delivery"].includes(o.shipment?.status)).length;
  const returns = orders.items.filter(o => ["requested", "approved", "shipped_back"].includes(o.returnRequest?.status)).length;
  const activeOrders = "/orders?role=seller&type=product&status=active";
  const soldOut = list.items.filter(p => p.isActive && (p.stock === 0 || p.variants?.some(v => v.stock === 0))).length;
  const refresh = () => qc.invalidateQueries({ queryKey: ["products"] });

  const update = async (p, patch, msg) => {
    try {
      await newRequest.put(`/products/${p._id}`, patch);
      toast.success(t(msg));
      refresh();
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const remove = async (p) => {
    if (!(await askConfirm(t("Delete “{{title}}”?", { title: p.title }), { danger: true, confirmLabel: t("Delete") }))) return;
    try {
      await newRequest.delete(`/products/${p._id}`);
      toast.success(t("Product deleted"));
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="role-desk">
      <DeskHeader label={t("Shop management")} title={t("My products")}>
        <Link to={`/store/${currentUser._id}`} className="btn-outline">{t("View my store")}</Link>
        <Link to="/createproduct" className="btn-primary">{t("+ Add a product")}</Link>
      </DeskHeader>
      {orders.total > orders.items.length && <p className="mb-3">{t("Showing the most recent {{limit}} orders in progress.", { limit: orders.items.length })}</p>}
      <DeskQueue
        loading={orders.isLoading || list.isLoading}
        items={[
          toShip > 0 && { tone: "urgent", text: t("{{count}} order to ship", { count: toShip }), to: activeOrders, action: t("Prepare the shipments") },
          returns > 0 && { tone: "urgent", text: t("{{count}} return to handle", { count: returns }), to: "/orders?role=seller&type=product&status=delivered", action: t("Handle returns") },
          soldOut > 0 && { text: t("{{count}} published product is out of stock", { count: soldOut }), to: "/manageproducts", action: t("Restock") },
        ]}
      />
      <DeskStats query={orders} items={[
        { label: t("Orders in progress"), value: orders.items.length, to: "/orders?role=seller&type=product&status=active,delivered" },
        { label: t("To ship"), value: toShip, to: activeOrders, priority: toShip > 0 },
        { label: t("In transit"), value: inTransit, to: activeOrders },
        { label: t("Open returns"), value: returns, to: "/orders?role=seller&type=product&status=delivered", priority: returns > 0 },
      ]} />
      <nav className="desk-nav" aria-label={t("Shortcuts")}>
        <Link to="/orders?role=seller&type=product">{t("Orders")}</Link>
        <Link to="/wallet">{t("Earnings")}</Link>
      </nav>
      <h2 className="desk-title">{t("Inventory")}</h2>
      {list.items.length > 0 && (
        <div className="desk-filter">
          <input className="form-input" type="search" aria-label={t("Search by title")} placeholder={t("Search by title")} value={search} onChange={event => setSearch(event.target.value)} />
          {[[ "all", t("All") ], [ "empty", t("Out of stock") ], [ "hidden", t("Hidden") ]].map(([value, label]) => (
            <button type="button" key={value} aria-pressed={scope === value} onClick={() => setScope(value)}>{label}</button>
          ))}
        </div>
      )}
      {list.pages > 1 && <p className="mb-3">{t("Filters apply to this page.")}</p>}
      <div className="desk-inventory">
      <ManageTable
        query={list}
        rows={rows}
        empty={list.items.length ? <EmptyState title={t("No matching products")} action={<button className="btn-outline" onClick={() => { setScope("all"); setSearch(""); }}>{t("Clear filters")}</button>} /> :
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
                <img src={p.images?.[0] || "/scenes/parcel.webp"} alt="" className="w-12 h-12 rounded object-cover" />
                <span dir="auto" className="font-medium hover:text-fs-brand line-clamp-2">{p.title}</span>
              </Link>
            ),
          },
          { key: "price", label: t("Price"), render: (p) => <><span className="sm:hidden text-xs">{t("Price")}</span><bdi>{formatDZD(p.price)}</bdi></> },
          {
            key: "stock",
            label: t("Stock"),
            render: (p) => (
              <>
                <span className="sm:hidden text-xs">{t("Stock")}</span>
                {p.variants?.length ? (
                  <Link className="underline underline-offset-4" to={`/updateproduct/${p._id}`}>
                    {p.stock} · {t("Variants")} ({p.variants.length})
                  </Link>
                ) : (
                  <input
                    key={p.stock}
                    type="number"
                    min="0"
                    step="1"
                    defaultValue={p.stock}
                    aria-label={t("Stock") + " · " + p.title} className="form-input !w-20 !py-1"
                    onBlur={async event => {
                      const input = event.currentTarget;
                      const stock = input.valueAsNumber;
                      if (!Number.isSafeInteger(stock) || stock < 0) {
                        input.value = p.stock;
                        toast.error(t("Enter a whole number of units."));
                      } else if (stock !== p.stock) {
                        input.disabled = true;
                        const saved = await update(p, { stock }, N_("Stock updated"));
                        if (!saved) input.value = p.stock;
                        input.disabled = false;
                      }
                    }}
                  />
                )}
              </>
            ),
          },
          { key: "sales", label: t("Sold"), render: (p) => <><span className="sm:hidden text-xs">{t("Sold")}</span>{p.sales ?? 0}</> },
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
                <Link to={`/updateproduct/${p._id}`} className="text-fs-brand hover:underline">{t("Edit")}</Link>
                <button onClick={() => update(p, { isActive: !p.isActive }, p.isActive ? N_("Product hidden") : N_("Product is live"))} className="hover:underline">
                  {p.isActive ? t("Hide") : t("Publish")}
                </button>
                <button onClick={() => remove(p)} className="text-red-600 hover:underline">{t("Delete")}</button>
              </span>
            ),
          },
        ]}
      />
      </div>
      <Pagination page={page} pages={list.pages} onChange={setPage} />
    </Container>
  );
};

export default ManageProducts;
