import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { Card, Container, Spinner } from "../../components/ui";
import PageError from "../../components/PageError.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { formatDZD } from "../../utils/format";
import { t } from "../../i18n";

/** Demo payment page (only when the API runs with ENABLE_MOCK_PAYMENTS). */
const MockPayment = () => {
  const [params] = useSearchParams();
  const paymentId = params.get("paymentId");
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const { data, isLoading, isLoadingError, error, refetch } = useQuery({
    queryKey: ["payment", paymentId],
    queryFn: async () => (await newRequest.get(`/payments/${paymentId}`)).data,
    enabled: !!paymentId,
  });

  const pay = async (outcome) => {
    setBusy(true);
    try {
      await newRequest.post(`/payments/${paymentId}/mock`, { outcome });
      navigate(`/payment/result?paymentId=${paymentId}`, { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
      setBusy(false);
    }
  };

  if (isLoading) return <Spinner full />;
  if (isLoadingError) return <PageError error={error} onRetry={refetch} />;
  return (
    <Container className="py-16 max-w-lg">
      <Card className="text-center">
        <p className="text-xs uppercase tracking-wider text-orange-500 font-semibold">{t("Test mode")}</p>
        <h1 className="text-2xl font-semibold mt-2">{t("Simulated payment")}</h1>
        <p className="text-gray-500 mt-2">{t("No real money is involved. Choose the outcome to test the order flow.")}</p>
        <p className="text-3xl font-bold mt-6">{formatDZD(data?.payment?.amount)}</p>
        <div className="flex flex-col gap-3 mt-8">
          <button className="btn-primary" disabled={busy} onClick={() => pay("success")}>
            {t("Simulate successful payment")}
          </button>
          <button className="btn-outline" disabled={busy} onClick={() => pay("fail")}>
            {t("Simulate failed payment")}
          </button>
        </div>
      </Card>
    </Container>
  );
};

export default MockPayment;
