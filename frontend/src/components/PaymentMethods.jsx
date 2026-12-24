import { FiCreditCard, FiDollarSign, FiGlobe, FiPlayCircle } from "react-icons/fi";
import { useEffect, useMemo } from "react";
import PropTypes from "prop-types";
import { useQuery } from "@tanstack/react-query";
import newRequest from "../utils/newRequest";
import { ErrorState } from "./ui";
import { t, N_ } from "../i18n";

const INFO = {
  chargily: { title: N_("EDAHABIA / CIB"), text: N_("Algerian cards, paid securely through Chargily Pay."), icon: FiCreditCard },
  stripe: { title: N_("International card"), text: N_("Visa / Mastercard through Stripe (charged in EUR)."), icon: FiGlobe },
  cod: { title: N_("Cash on delivery"), text: N_("Pay the seller in cash when you receive your order."), icon: FiDollarSign },
  mock: { title: N_("Test payment"), text: N_("Demo mode: simulate a successful or failed payment."), icon: FiPlayCircle },
};

/** Radio list of the payment methods enabled on the server. kind = "services" | "products". */
const Icon = ({ of: Glyph = FiCreditCard }) => <Glyph aria-hidden="true" />;
Icon.propTypes = { of: PropTypes.elementType };

const PaymentMethods = ({ kind = "services", value, onChange }) => {
  const { data, isLoading, isLoadingError, error, refetch } = useQuery({
    queryKey: ["payment-providers"],
    queryFn: async () => (await newRequest.get("/payments/providers")).data,
    staleTime: 5 * 60_000,
  });
  const list = useMemo(() => data?.[kind] || [], [data, kind]);

  useEffect(() => {
    if (list.length && !list.includes(value)) onChange(list[0]);
  }, [list, value, onChange]);

  if (isLoading) return <p className="text-sm text-gray-500">{t("Loading payment methods…")}</p>;
  if (isLoadingError) return <ErrorState error={error} onRetry={refetch} />;
  if (!list.length) return <p className="text-sm text-red-600">{t("No payment method is available right now. Please contact support.")}</p>;

  return (
    <div className="space-y-3">
      {list.map((p) => (
        <label
          key={p}
          className={`flex items-start gap-3 border rounded-xl p-4 cursor-pointer ${
            value === p ? "border-fs-brand bg-green-50" : "border-[#E9E9E9] bg-white"
          }`}
        >
          <input type="radio" name="provider" className="mt-1 accent-fs-brand" checked={value === p} onChange={() => onChange(p)} />
          <span className="text-2xl leading-none"><Icon of={INFO[p]?.icon} /></span>
          <span>
            <span className="block font-medium text-[#222]">{INFO[p] ? t(INFO[p].title) : p}</span>
            <span className="block text-sm text-gray-500">{INFO[p] && t(INFO[p].text)}</span>
          </span>
        </label>
      ))}
    </div>
  );
};
PaymentMethods.propTypes = { kind: PropTypes.string, value: PropTypes.string, onChange: PropTypes.func };
export default PaymentMethods;

/** Send the browser to the provider (external URL) or to an in-app page. */
export const goToPayment = (redirectUrl, navigate) => {
  if (!redirectUrl) return;
  try {
    const url = new URL(redirectUrl, window.location.origin);
    if (url.origin === window.location.origin) navigate(url.pathname + url.search);
    else window.location.assign(url.href);
  } catch {
    window.location.assign(redirectUrl);
  }
};
