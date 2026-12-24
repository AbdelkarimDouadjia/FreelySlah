import { FiCheckCircle, FiClock, FiXCircle } from "react-icons/fi";
import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, Container, Spinner, StatusBadge } from "../../components/ui";
import { useCart } from "../../context/CartContext.jsx";
import newRequest from "../../utils/newRequest";
import { PAYMENT_LABELS, formatDZD } from "../../utils/format";
import { t } from "../../i18n";

/** Landing page after the payment provider redirects back. Polls the API until the payment settles. */
const PaymentResult = () => {
  const [params] = useSearchParams();
  const paymentId = params.get("paymentId");
  const qc = useQueryClient();
  const { clearCart } = useCart();

  const { data, isLoading, error } = useQuery({
    queryKey: ["payment", paymentId],
    queryFn: async () => (await newRequest.get(`/payments/${paymentId}`)).data,
    enabled: !!paymentId,
    refetchInterval: (q) => {
      const p = q.state.data?.payment;
      return p?.status === "pending" && p.provider !== "cod" ? 3000 : false;
    },
  });
  const status = data?.payment?.status;
  const ok = status === "paid" || (data?.payment?.provider === "cod" && status !== "failed");

  useEffect(() => {
    if (ok) {
      if (data.orders.some((o) => o.type === "product")) clearCart();
      qc.invalidateQueries({ queryKey: ["orders"] });
      qc.invalidateQueries({ queryKey: ["order-stats"] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok]);

  if (!paymentId) return <Container className="py-16 text-center">{t("Missing payment reference.")}</Container>;
  if (isLoading) return <Spinner full label={t("Checking your payment…")} />;
  if (error) return <Container className="py-16 text-center text-red-600">{t("We could not load this payment.")}</Container>;

  const { payment, orders } = data;
  return (
    <Container className="py-16 max-w-2xl">
      <Card className="text-center">
        <div className={`text-6xl mb-4 flex justify-center ${ok ? "text-fs-brand" : status === "pending" ? "text-fs-amber-ink" : "text-fs-late"}`} aria-hidden="true">{ok ? <FiCheckCircle /> : status === "pending" ? <FiClock /> : <FiXCircle />}</div>
        <h1 className="text-2xl font-semibold">
          {ok
            ? payment.provider === "cod"
              ? t("Order placed!")
              : t("Payment successful!")
            : status === "pending"
              ? t("Waiting for confirmation…")
              : t("Payment failed")}
        </h1>
        <p className="text-gray-500 mt-2">
          {ok
            ? payment.provider === "cod"
              ? t("You will pay in cash when you receive your order.")
              : t("Your money is held safely until you confirm the delivery.")
            : status === "pending"
              ? t("This usually takes a few seconds. You can leave this page; we will notify you.")
              : t("No money was taken. You can try again with another payment method.")}
        </p>
        <div className="text-start mt-8 border-t pt-6 space-y-3">
          {orders.map((o) => (
            <Link key={o._id} to={`/orders/${o._id}`} className="flex items-center justify-between gap-3 hover:bg-gray-50 rounded-lg p-2">
              <span dir="auto" className="text-sm font-medium truncate">{o.title}</span>
              <span className="flex items-center gap-3 shrink-0">
                <span className="text-sm">{formatDZD(o.price)}</span>
                <StatusBadge status={o.status} />
              </span>
            </Link>
          ))}
          <p className="text-xs text-gray-500 pt-2">
            {PAYMENT_LABELS[payment.provider]} {t("· total")} {formatDZD(payment.amount)}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-3 mt-8">
          <Link to="/orders" className="btn-primary">
            {t("Go to my orders")}
          </Link>
          {!ok && status !== "pending" && (
            <Link to="/findservice" className="btn-outline">
              {t("Continue browsing")}
            </Link>
          )}
        </div>
      </Card>
    </Container>
  );
};

export default PaymentResult;
