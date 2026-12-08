import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import newRequest from "../../../utils/newRequest";
import { PAYMENT_LABELS } from "../../../utils/format";
import { t } from "../../../i18n";

/** Cards are never stored by FreelySlah: payments go through Chargily (CIB/EDAHABIA) or Stripe checkout pages. */
const BillingPayments = () => {
  const { data } = useQuery({
    queryKey: ["payment-providers"],
    queryFn: async () => (await newRequest.get("/payments/providers")).data,
  });
  const methods = [...new Set([...(data?.services || []), ...(data?.products || [])])];
  return (
    <div className="p-6">
      <h2 className="text-3xl tracking-tighter font-medium mb-4">{t("Billing & payments")}</h2>
      <div className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7 mb-7">
        <h3 className="text-2xl font-medium tracking-tighter mb-3">{t("How you pay")}</h3>
        <p className="text-gray-600 text-sm leading-relaxed">
          {t("You choose a payment method at checkout and pay on the secure page of the payment provider. FreelySlah never sees or stores your card number. Your money is held in escrow and released to the seller only after you accept the delivery.")}
        </p>
        {methods.length > 0 && (
          <ul className="mt-5 space-y-2">
            {methods.map((m) => (
              <li key={m} className="flex items-center gap-2 text-sm">
                <span className="w-2 h-2 rounded-full bg-[#5BBB7B]" /> {PAYMENT_LABELS[m] || m}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7">
        <h3 className="text-2xl font-medium tracking-tighter mb-3">{t("Receipts")}</h3>
        <p className="text-gray-600 text-sm">
          {t("Every paid order has a printable invoice. Open an order from")}{" "}
          <Link to="/orders?role=buyer" className="text-[#0E9F6E] underline">
            {t("your purchases")}
          </Link>{" "}
          {t("and click “View invoice”.")}
        </p>
      </div>
    </div>
  );
};

export default BillingPayments;
