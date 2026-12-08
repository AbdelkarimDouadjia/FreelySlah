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

const ManageProducts = () => {
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const list = useList("products", "/products", { userId: currentUser._id, limit: 100 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["products"] });

  const update = async (p, patch, msg) => {
    try {
      await newRequest.put(`/products/${p._id}`, patch);
      toast.success(msg);
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  const remove = async (p) => {
    if (!window.confirm(`Delete "${p.title}"?`)) return;
    try {
      await newRequest.delete(`/products/${p._id}`);
      toast.success("Product deleted");
      refresh();
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <Container className="py-10">
      <PageHeader
        title="My products"
        actions={
          <>
            <Link to={`/store/${currentUser._id}`} className="btn-outline">View my store</Link>
            <Link to="/createproduct" className="btn-primary">+ Add a product</Link>
          </>
        }
      />
      <ManageTable
        query={list}
        rows={list.items}
        empty={
          <EmptyState
            title="No products yet"
            text="Add your first product to open your store."
            action={<Link to="/createproduct" className="btn-primary">Add a product</Link>}
          />
        }
        columns={[
          {
            key: "title",
            label: "Product",
            render: (p) => (
              <Link to={`/product/${p._id}`} className="flex items-center gap-3 min-w-[220px]">
                <img src={p.images?.[0] || "/static/images/shop/1.png"} alt="" className="w-12 h-12 rounded object-cover" />
                <span className="font-medium hover:text-[#5BBB7B] line-clamp-2">{p.title}</span>
              </Link>
            ),
          },
          { key: "price", label: "Price", render: (p) => formatDZD(p.price) },
          {
            key: "stock",
            label: "Stock",
            render: (p) => (
              <input
                type="number"
                min="0"
                defaultValue={p.stock}
                className="form-input !w-20 !py-1"
                onBlur={(e) => Number(e.target.value) !== p.stock && update(p, { stock: Number(e.target.value) }, "Stock updated")}
              />
            ),
          },
          { key: "sales", label: "Sold", render: (p) => p.sales || 0 },
          {
            key: "status",
            label: "Status",
            render: (p) => (
              <span className={`text-xs px-2 py-1 rounded-full ${p.isActive ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-600"}`}>
                {p.isActive ? "Live" : "Hidden"}
              </span>
            ),
          },
          {
            key: "actions",
            label: "",
            className: "text-right whitespace-nowrap",
            render: (p) => (
              <span className="flex gap-3 justify-end">
                <Link to={`/updateproduct/${p._id}`} className="text-[#0E9F6E] hover:underline">Edit</Link>
                <button onClick={() => update(p, { isActive: !p.isActive }, p.isActive ? "Product hidden" : "Product is live")} className="hover:underline">
                  {p.isActive ? "Hide" : "Publish"}
                </button>
                <button onClick={() => remove(p)} className="text-red-600 hover:underline">Delete</button>
              </span>
            ),
          },
        ]}
      />
    </Container>
  );
};

export default ManageProducts;
