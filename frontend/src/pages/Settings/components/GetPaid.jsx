import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { ErrorState, Spinner } from "../../../components/ui";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import { formatDZD } from "../../../utils/format";
import { PAYOUT_LABELS } from "../../../utils/format";
import { t, N_ } from "../../../i18n";

const HINTS = {
  ccp: N_("CCP account number with key, e.g. 0012345678 90"),
  baridimob: N_("RIP (20 digits) of your BaridiMob account"),
  bank: N_("RIB (20 digits) of your bank account"),
};

const GetPaid = () => {
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ["wallet"], queryFn: async () => (await newRequest.get("/wallet")).data });
  const [form, setForm] = useState({ method: "ccp", accountName: "", accountNumber: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (data?.payoutMethod?.method) setForm({ ...form, ...data.payoutMethod });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.payoutMethod?.method]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await newRequest.put("/wallet/payout-method", form);
      toast.success(t("Payout method saved"));
      qc.invalidateQueries({ queryKey: ["wallet"] });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  // the saved method first: arriving later, it would replace what is being typed
  if (isLoading) return <Spinner />;
  if (error) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <div className="p-6">
      <h2 className="text-3xl tracking-tighter font-medium mb-4">{t("Get paid")}</h2>
      <div className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7 mb-7">
        <div className="flex justify-between items-center">
          <span className="text-2xl font-medium tracking-tighter">{t("Available balance")}</span>
          <span className="text-xl font-bold text-green-600">{formatDZD(data?.balance)}</span>
        </div>
        <p className="text-gray-500 text-sm mt-1">{formatDZD(data?.inEscrow)} {t("in escrow on active orders")}</p>
        <Link to="/wallet" className="inline-block mt-5 bg-fs-brand text-white font-semibold py-[10px] px-6 rounded-2xl hover:bg-fs-brand-deep">
          {t("Withdraw earnings")}
        </Link>
      </div>
      <form onSubmit={save} className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7">
        <h3 className="text-2xl font-medium tracking-tighter mb-4">{t("Payout method")}</h3>
        <div className="grid sm:grid-cols-3 gap-3 mb-5">
          {Object.entries(PAYOUT_LABELS).map(([k, label]) => (
            <label key={k} className={`border rounded-xl p-3 cursor-pointer text-sm ${form.method === k ? "border-fs-brand bg-green-50" : ""}`}>
              <input type="radio" className="me-2 accent-fs-brand" checked={form.method === k} onChange={() => setForm({ ...form, method: k })} />
              {t(label)}
            </label>
          ))}
        </div>
        <label className="block mb-4">
          <span className="block text-sm font-medium mb-1.5">{t("Account holder name")}</span>
          <input className="form-input" required minLength={2} value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} />
        </label>
        <label className="block mb-5">
          <span className="block text-sm font-medium mb-1.5">{t("Account number")}</span>
          <input className="form-input" required minLength={5} value={form.accountNumber} onChange={(e) => setForm({ ...form, accountNumber: e.target.value })} />
          <span className="block text-xs text-gray-500 mt-1">{t(HINTS[form.method])}</span>
        </label>
        <button className="btn-primary" disabled={saving}>{saving ? t("Saving…") : t("Save payout method")}</button>
      </form>
    </div>
  );
};

export default GetPaid;
