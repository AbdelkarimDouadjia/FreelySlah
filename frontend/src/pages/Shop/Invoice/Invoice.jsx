import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Spinner } from "../../../components/ui";
import newRequest from "../../../utils/newRequest";
import { PAYMENT_LABELS, formatDZD, formatDate, userName } from "../../../utils/format";
import { t } from "../../../i18n";

/** Printable invoice for an order (buyer, seller or admin). */
export default function Invoice() {
  const { id } = useParams();
  const { data: o, isLoading, error } = useQuery({
    queryKey: ["order", id],
    queryFn: async () => (await newRequest.get(`/orders/${id}`)).data,
  });

  if (isLoading) return <Spinner full />;
  if (error) return <p className="p-10 text-center text-red-600">{t("Invoice not available.")}</p>;

  const lines =
    o.type === "product"
      ? o.items.map((i) => ({ label: i.title, qty: i.qty, unit: i.price }))
      : [{ label: `${o.title}${o.tier?.title ? ` – ${o.tier.title}` : ""}`, qty: 1, unit: o.price }];
  if (o.shippingFee) lines.push({ label: t("Shipping"), qty: 1, unit: o.shippingFee });

  return (
    <div className="bg-gray-100 min-h-screen py-10 print:bg-white print:py-0">
      <div className="max-w-3xl mx-auto px-4">
        <div className="flex justify-end mb-4 print:hidden">
          <button onClick={() => window.print()} className="btn-primary">
            {t("Print / save as PDF")}
          </button>
        </div>
        <div className="bg-white rounded-xl shadow p-8 md:p-12 print:shadow-none">
          <div className="flex flex-wrap justify-between gap-6 mb-10">
            <span className="text-4xl font-bold text-[#022C22] playfair-display-regular">
              {t("freely")} <span className="text-lg dancing-script-regular bg-[#BEF264]">{t("Slah")}</span>
            </span>
            <div className="text-end text-sm">
              <p className="text-xl font-semibold">{t("Invoice")}</p>
              <p className="text-gray-500">#{o.invoiceNumber || o._id}</p>
              <p className="text-gray-500">{t("Date:")} {formatDate(o.paidAt || o.createdAt)}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-6 text-sm mb-10">
            <div>
              <p className="text-gray-500 mb-1">{t("Billed to")}</p>
              <p className="font-medium">{o.shippingAddress?.fullName || userName(o.buyer)}</p>
              {o.shippingAddress?.address && <p>{o.shippingAddress.address}</p>}
              {o.shippingAddress?.city && <p>{[o.shippingAddress.city, o.shippingAddress.state].filter(Boolean).join(", ")}</p>}
              {o.shippingAddress?.phone && <p>{o.shippingAddress.phone}</p>}
            </div>
            <div className="text-end">
              <p className="text-gray-500 mb-1">{t("Seller")}</p>
              <p className="font-medium">{o.seller?.userStore?.storeName || userName(o.seller)}</p>
              <p>{[o.seller?.city, o.seller?.country].filter(Boolean).join(", ")}</p>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-start text-gray-500">
                <th className="py-2">{t("Description")}</th>
                <th className="py-2 text-end">{t("Qty")}</th>
                <th className="py-2 text-end">{t("Unit price")}</th>
                <th className="py-2 text-end">{t("Amount")}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-b">
                  <td className="py-3">{l.label}</td>
                  <td className="py-3 text-end">{l.qty}</td>
                  <td className="py-3 text-end">{formatDZD(l.unit)}</td>
                  <td className="py-3 text-end">{formatDZD(l.unit * l.qty)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="py-4 text-end font-semibold">{t("Total (DZD)")}</td>
                <td className="py-4 text-end font-semibold">{formatDZD(o.price)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="text-sm text-gray-500 mt-6">
            {t("Payment:")} {PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod} {t("· Status:")} {o.status.replace("_", " ")}
          </p>
          <p className="text-xs text-gray-400 mt-10 text-center">{t("FreelySlah · Algeria · Thank you for your business.")}</p>
        </div>
      </div>
    </div>
  );
}
