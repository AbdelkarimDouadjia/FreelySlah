import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiCreditCard, FiFileText, FiLock, FiTruck } from "react-icons/fi";
import newRequest from "../../../utils/newRequest";
import { PAYMENT_LABELS } from "../../../utils/format";
import { t } from "../../../i18n";

const ICONS = { cod: FiTruck };

/** Cards are never stored by FreelySlah: payments go through Chargily (CIB/EDAHABIA) or Stripe checkout pages. */
const BillingPayments = () => {
  const { data } = useQuery({
    queryKey: ["payment-providers"],
    queryFn: async () => (await newRequest.get("/payments/providers")).data,
  });
  const methods = [...new Set([...(data?.services || []), ...(data?.products || [])])];
  return (
    <div>
      <h2 className="st-title">{t("Billing & payments")}</h2>
      <p className="st-lead">{t("You choose a payment method at checkout and pay on the secure page of the payment provider. FreelySlah never sees or stores your card number. Your money is held in escrow and released to the seller only after you accept the delivery.")}</p>

      <section className="st-card" aria-labelledby="st-how">
        <div className="st-card-head">
          <div>
            <h3 id="st-how" className="st-card-title">{t("How you pay")}</h3>
            <p>{t("Methods available at checkout right now")}</p>
          </div>
          <span className="st-badge is-ok"><FiLock aria-hidden="true" />{t("Escrow on every order")}</span>
        </div>
        {methods.length > 0 && (
          <ul className="st-pay" style={{ listStyle: "none", padding: 0 }}>
            {methods.map((m) => {
              const Icon = ICONS[m] || FiCreditCard;
              return <li key={m}><Icon aria-hidden="true" />{PAYMENT_LABELS[m] || m}</li>;
            })}
          </ul>
        )}
        <ol className="st-steps">
          <li><span><b>{t("You pay")}</b>{t("The amount is held, not sent to the seller.")}</span></li>
          <li><span><b>{t("The seller delivers")}</b>{t("You review the work or the parcel.")}</span></li>
          <li><span><b>{t("You accept")}</b>{t("Only then is the money released.")}</span></li>
        </ol>
      </section>

      <section className="st-card" aria-labelledby="st-receipts">
        <div className="st-card-head">
          <div>
            <h3 id="st-receipts" className="st-card-title">{t("Receipts")}</h3>
            <p>
              {t("Every paid order has a printable invoice. Open an order from")}{" "}
              <Link to="/orders?role=buyer" className="text-fs-brand underline">{t("your purchases")}</Link>{" "}
              {t("and click “View invoice”.")}
            </p>
          </div>
          <FiFileText aria-hidden="true" style={{ fontSize: 28, color: "var(--brand)", flex: "none" }} />
        </div>
        <Link className="st-btn" to="/orders?role=buyer">{t("Open my purchases")}</Link>
      </section>
    </div>
  );
};

export default BillingPayments;
