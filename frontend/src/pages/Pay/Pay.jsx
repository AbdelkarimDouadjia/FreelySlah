import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import PaymentMethods, { goToPayment } from "../../components/PaymentMethods.jsx";
import { BackLink, Card, Container, Spinner } from "../../components/ui";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { formatDZD } from "../../utils/format";
import { t as tr } from "../../i18n";
import PageError from "../../components/PageError.jsx";

/** Checkout for a service (gig) package: requirements + payment method. */
const Pay = () => {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [tierIndex, setTierIndex] = useState(Number(params.get("tier")) || 0);
  const [provider, setProvider] = useState("");
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);

  const { data: gig, isLoading, error } = useQuery({
    queryKey: ["gig", id],
    queryFn: async () => (await newRequest.get(`/gigs/single/${id}`)).data,
  });

  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} />;

  const tiers = gig.pricingTiers || [];
  const tier = tiers[tierIndex] || tiers[0];
  const requirements = gig.serviceRequirement || [];

  const submit = async (e) => {
    e.preventDefault();
    const missing = requirements.find((r, i) => r.mandatory && !String(answers[i] || "").trim());
    if (missing) return toast.error(tr("Please answer: {{question}}", { question: missing.text }));
    setBusy(true);
    try {
      const res = await newRequest.post("/orders/checkout", {
        type: "gig",
        gigId: id,
        tierIndex,
        provider,
        requirementsAnswers: requirements.map((r, i) => ({ question: r.text, answer: String(answers[i] || "") })),
      });
      goToPayment(res.data.redirectUrl, navigate);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
    return undefined;
  };

  return (
    <Container className="py-10">
      <BackLink to={`/service/${id}`}>{tr("Back to the service")}</BackLink>
      <h1 className="text-3xl font-semibold mb-8">{tr("Checkout")}</h1>
      <form onSubmit={submit} className="grid lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-6">
          {tiers.length > 1 && (
            <Card>
              <h2 className="font-semibold mb-4">{tr("1. Package")}</h2>
              <div className="grid sm:grid-cols-3 gap-3">
                {tiers.map((t, i) => (
                  <button
                    type="button"
                    key={i}
                    onClick={() => setTierIndex(i)}
                    className={`text-start border rounded-xl p-4 ${i === tierIndex ? "border-fs-brand bg-green-50" : "border-[#E9E9E9]"}`}
                  >
                    <p className="font-medium">{t.title || tr("Package {{number}}", { number: i + 1 })}</p>
                    <p className="text-lg font-semibold mt-1">{formatDZD(t.price)}</p>
                    <p className="text-xs text-gray-500 mt-1">{tr("{{count}} day", { count: t.deliveryDays })} · {tr("{{count}} revision", { count: t.revisions ?? 0 })}</p>
                  </button>
                ))}
              </div>
            </Card>
          )}
          {requirements.length > 0 && (
            <Card>
              <h2 className="font-semibold mb-1">{tiers.length > 1 ? "2." : "1."} {tr("Requirements")}</h2>
              <p className="text-sm text-gray-500 mb-4">{tr("The seller needs this information to start.")}</p>
              {requirements.map((r, i) => (
                <label key={i} className="block mb-4">
                  <span className="block text-sm font-medium mb-1.5">
                    {r.text} {r.mandatory && <span className="text-red-500">*</span>}
                  </span>
                  {r.choices?.length ? (
                    <select className="form-input" value={answers[i] || ""} onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}>
                      <option value="">{tr("Choose…")}</option>
                      {r.choices.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  ) : (
                    <textarea
                      className="form-input min-h-[80px]"
                      value={answers[i] || ""}
                      onChange={(e) => setAnswers({ ...answers, [i]: e.target.value })}
                    />
                  )}
                </label>
              ))}
            </Card>
          )}
          <Card>
            <h2 className="font-semibold mb-4">{tr("Payment method")}</h2>
            <PaymentMethods kind="services" value={provider} onChange={setProvider} />
          </Card>
        </div>
        <aside>
          <Card className="lg:sticky lg:top-24">
            <div className="flex gap-3">
              <img src={gig.serviceImages?.[0] || "/scenes/deal.webp"} alt="" className="w-20 h-14 rounded-lg object-cover" />
              <p dir="auto" className="text-sm font-medium line-clamp-3">{gig.title}</p>
            </div>
            <dl className="text-sm space-y-2 mt-5 border-t pt-4">
              <div className="flex justify-between"><dt className="text-gray-500">{tr("Package")}</dt><dd dir="auto">{tier?.title}</dd></div>
              <div className="flex justify-between"><dt className="text-gray-500">{tr("Delivery")}</dt><dd>{tier && tr("{{count}} day", { count: tier.deliveryDays })}</dd></div>
              <div className="flex justify-between text-base font-semibold border-t pt-3"><dt>{tr("Total")}</dt><dd>{formatDZD(tier?.price)}</dd></div>
            </dl>
            <button className="btn-primary w-full mt-5" disabled={busy || !provider}>
              {busy ? tr("Redirecting…") : tr("Pay {{amount}}", { amount: formatDZD(tier?.price) })}
            </button>
            <p className="text-xs text-gray-500 mt-3 text-center">
              {tr("The seller is paid only after you accept the delivery.")}
            </p>
          </Card>
        </aside>
      </form>
    </Container>
  );
};

export default Pay;
