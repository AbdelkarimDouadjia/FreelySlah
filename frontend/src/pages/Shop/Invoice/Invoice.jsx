import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Spinner, Wordmark } from "../../../components/ui";
import PageError from "../../../components/PageError.jsx";
import useDocumentTitle from "../../../hooks/useDocumentTitle";
import newRequest from "../../../utils/newRequest";
import { ORDER_STATUS, paymentLabel, formatDZD, formatDate, userName } from "../../../utils/format";
import { t } from "../../../i18n";

/** Printable invoice for an order (buyer, seller or admin). */
export default function Invoice() {
  const { id } = useParams();
  useDocumentTitle();
  const { data: o, isLoading, error, refetch } = useQuery({
    queryKey: ["order", id],
    queryFn: async () => (await newRequest.get(`/orders/${id}`)).data,
  });

  if (isLoading) return <Spinner full />;
  if (error) return <main><PageError error={error} onRetry={refetch} /></main>;

  const lines =
    o.type === "product"
      ? o.items.map((i) => ({ label: i.title, qty: i.qty, unit: i.price }))
      : [{ label: `${o.title}${o.tier?.title ? ` – ${o.tier.title}` : ""}`, qty: 1, unit: o.price }];
  if (o.shippingFee) lines.push({ label: t("Shipping"), qty: 1, unit: o.shippingFee });

  return (
    <main className="bg-gray-100 min-h-screen py-10 print:bg-white print:py-0">
      <div className="max-w-3xl mx-auto px-4">
        <div className="flex justify-end mb-4 print:hidden">
          <button onClick={() => window.print()} className="btn-primary">
            {t("Print / save as PDF")}
          </button>
        </div>
        <div className="bg-white rounded-xl shadow p-5 sm:p-8 md:p-12 print:shadow-none">
          <div className="flex flex-wrap justify-between gap-6 mb-10">
            <Wordmark className="wordmark--large" />
            <div className="text-end text-sm">
              <h1 className="text-xl font-semibold">{t("Invoice")}</h1>
              <p className="text-gray-500"><bdi dir="ltr">#{o.invoiceNumber || o._id}</bdi></p>
              <p className="text-gray-500">{t("Date:")} {formatDate(o.paidAt || o.createdAt)}</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-6 text-sm mb-10">
            <div>
              <p className="text-gray-500 mb-1">{t("Billed to")}</p>
              <p className="font-medium"><bdi>{o.shippingAddress?.fullName || userName(o.buyer)}</bdi></p>
              {o.shippingAddress?.address && <p>{o.shippingAddress.address}</p>}
              {o.shippingAddress?.city && <p>{[o.shippingAddress.city, o.shippingAddress.state].filter(Boolean).join(", ")}</p>}
              {o.shippingAddress?.phone && <p>{o.shippingAddress.phone}</p>}
            </div>
            <div className="text-end">
              <p className="text-gray-500 mb-1">{t("Seller")}</p>
              <p className="font-medium"><bdi>{o.seller?.userStore?.storeName || userName(o.seller)}</bdi></p>
              <p>{[o.seller?.city, o.seller?.country].filter(Boolean).map((x) => t(x)).join(", ")}</p>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-start text-gray-500">
                <th className="py-2 text-start">{t("Description")}</th>
                <th className="py-2 ps-4 text-end max-sm:hidden">{t("Qty")}</th>
                <th className="py-2 ps-4 text-end max-sm:hidden">{t("Unit price")}</th>
                <th className="py-2 ps-4 text-end">{t("Amount")}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={i} className="border-b">
                  <td className="py-3">
                    <bdi className="block">{l.label}</bdi>
                    <span className="block text-gray-500 sm:hidden">{l.qty} × {formatDZD(l.unit)}</span>
                  </td>
                  <td className="py-3 ps-4 text-end max-sm:hidden">{l.qty}</td>
                  <td className="py-3 ps-4 text-end max-sm:hidden">{formatDZD(l.unit)}</td>
                  <td className="py-3 ps-4 text-end whitespace-nowrap">{formatDZD(l.unit * l.qty)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2} className="max-sm:hidden" />
                <td className="py-4 text-end font-semibold">{t("Total (DZD)")}</td>
                <td className="py-4 ps-4 text-end font-semibold whitespace-nowrap">{formatDZD(o.price)}</td>
              </tr>
            </tfoot>
          </table>
          <p className="text-sm text-gray-500 mt-6">
            {t("Payment:")} {paymentLabel(o.paymentMethod)} {t("· Status:")} {t(ORDER_STATUS[o.status]?.label || o.status)}
          </p>
          <p className="text-xs text-gray-600 mt-10 text-center">{t("FreelySlah · Algeria · Thank you for your business.")}</p>
        </div>
      </div>
    </main>
  );
}
