// Settings → Credentials: licences, approvals, certificates, diplomas and trade registrations.
// An admin checks each one; verified credentials show as a badge on the trades they cover.
// The number and the document are only visible to you and to the admins.
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Card, Field, StatusBadge } from "../../../components/ui";
import { CATEGORIES, CREDENTIAL_ADVISED } from "../../../constants/catalog";
import newRequest, { getErrorMessage } from "../../../utils/newRequest";
import upload from "../../../utils/upload";
import { formatDate } from "../../../utils/format";
import { t, N_ } from "../../../i18n";
import { askConfirm } from "../../../components/Dialogs/dialogs";

const KINDS = [
  { value: "licence", label: N_("Licence") },
  { value: "approval", label: N_("Approval (agrément)") },
  { value: "certificate", label: N_("Certificate") },
  { value: "diploma", label: N_("Diploma") },
  { value: "registration", label: N_("Trade registration") },
];
const STATUS = {
  pending: { label: N_("Waiting for review"), color: "bg-amber-50 text-amber-800" },
  verified: { label: N_("Verified"), color: "bg-green-50 text-green-700" },
  rejected: { label: N_("Not accepted"), color: "bg-red-50 text-red-700" },
};
const TRADES = [...CATEGORIES["Construction & Crafts"], ...CATEGORIES["Home & Local Services"]];
const EMPTY = { kind: "certificate", title: "", issuer: "", number: "", year: "", trades: [], documentUrl: "", supervision: false, validUntil: "" };

const Credentials = () => {
  const [list, setList] = useState(null);
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const load = () =>
    newRequest
      .get("/users/me/credentials")
      .then((r) => setList(r.data))
      .catch((e) => toast.error(getErrorMessage(e)));
  useEffect(() => {
    load();
  }, []);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const toggleTrade = (trade) => setF({ ...f, trades: f.trades.includes(trade) ? f.trades.filter((x) => x !== trade) : [...f.trades, trade] });

  const attach = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const url = await upload(file, "credentials");
      setF((x) => ({ ...x, documentUrl: url }));
    } catch (err) {
      toast.error(getErrorMessage(err, N_("Upload failed.")));
    }
    setBusy(false);
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await newRequest.post("/users/me/credentials", { ...f, year: f.year || undefined, validUntil: f.validUntil || null });
      setList(r.data);
      setF(EMPTY);
      toast.success(t("Sent for review. You will get a notification."));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    if (!(await askConfirm(t("Remove this credential? Its badge disappears from your services."), { danger: true, confirmLabel: t("Remove") }))) return;
    try {
      setList((await newRequest.delete(`/users/me/credentials/${id}`)).data);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  return (
    <div className="space-y-6" data-testid="credentials">
      <div>
        <h2 className="text-2xl font-semibold">{t("Credentials")}</h2>
        <p className="text-sm text-gray-600 mt-1">
          {t("Add the licences, approvals or certificates you hold. An admin checks each one; once verified, a badge appears on your services for the trades it covers. The number and the document stay private: only you and the admins see them.")}
        </p>
        <p className="text-xs text-gray-500 mt-1">
          {t("Clients most often ask for one for: {{trades}}.", { trades: CREDENTIAL_ADVISED.map((x) => t(x)).join(", ") })}
        </p>
      </div>

      {list?.length > 0 && (
        <div className="space-y-3">
          {list.map((c) => (
            <Card key={c._id} className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <b dir="auto">{c.title}</b> <span className="text-sm text-gray-500">· {t(KINDS.find((k) => k.value === c.kind)?.label || c.kind)}</span>
                <p className="text-sm text-gray-600">
                  {c.issuer}
                  {c.year ? ` · ${c.year}` : ""}
                  {c.number ? ` · ${t("No.")} ${c.number}` : ""}
                </p>
                {c.trades?.length > 0 && <p className="text-xs text-gray-500">{c.trades.map((x) => t(x)).join(", ")}</p>}
                {c.supervision && <p className="text-xs text-gray-500">{t("Backs my supervisor profile")}</p>}
                {c.validUntil && <p className="text-xs text-gray-500">{t("Valid until {{date}}", { date: formatDate(c.validUntil) })}</p>}
                {c.status === "rejected" && c.note && <p dir="auto" className="text-sm text-red-700 mt-1">{c.note}</p>}
                {c.reviewedAt && <p className="text-xs text-gray-400">{t("Reviewed on {{date}}", { date: formatDate(c.reviewedAt) })}</p>}
              </div>
              <div className="flex items-center gap-3">
                <StatusBadge status={c.status} map={STATUS} />
                <button type="button" className="text-sm text-red-600 underline" onClick={() => remove(c._id)}>
                  {t("Remove")}
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <h3 className="sm:col-span-2 font-semibold">{t("Add a credential")}</h3>
          <Field label={t("Type")}>
            <select className="form-input" value={f.kind} onChange={set("kind")}>
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {t(k.label)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Name of the credential")}>
            <input className="form-input" name="title" value={f.title} onChange={set("title")} placeholder={t("e.g. Building electrician certificate")} required />
          </Field>
          <Field label={t("Issued by")}>
            <input className="form-input" name="issuer" value={f.issuer} onChange={set("issuer")} placeholder={t("e.g. the training centre or the authority")} required />
          </Field>
          <Field label={t("Year")}>
            <input className="form-input" name="year" type="number" min="1950" max={new Date().getFullYear()} value={f.year} onChange={set("year")} />
          </Field>
          <Field label={t("Number (private)")}>
            <input className="form-input" name="number" value={f.number} onChange={set("number")} />
          </Field>
          <Field label={t("Document (private)")}>
            <input type="file" accept="image/*,application/pdf" onChange={(e) => attach(e.target.files?.[0])} />
            {f.documentUrl && <span className="block text-xs text-green-700 mt-1">{t("Document attached")}</span>}
          </Field>
          <div className="sm:col-span-2">
            <span className="block text-sm font-medium mb-2">{t("Trades it covers")}</span>
            <div className="flex flex-wrap gap-2">
              {TRADES.map((trade) => (
                <label key={trade} className={`text-sm border rounded-full px-3 py-1 cursor-pointer ${f.trades.includes(trade) ? "border-fs-brand bg-green-50" : ""}`}>
                  <input type="checkbox" className="me-1" checked={f.trades.includes(trade)} onChange={() => toggleTrade(trade)} />
                  {t(trade)}
                </label>
              ))}
            </div>
          </div>
          <Field label={t("Valid until (if it expires)")}>
            <input className="form-input" name="validUntil" type="date" value={f.validUntil} onChange={set("validUntil")} />
          </Field>
          <label className="sm:col-span-2 flex items-start gap-3 text-sm cursor-pointer">
            <input type="checkbox" className="mt-1" checked={f.supervision} onChange={(e) => setF({ ...f, supervision: e.target.checked })} />
            <span>
              <span className="font-medium block">{t("It backs my supervisor profile")}</span>
              <span className="text-gray-500">
                {t("For example a project management certificate or an engineering diploma. Once verified, clients see “Verified qualification” on your supervisor profile.")}
              </span>
            </span>
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className="px-5 py-2 bg-fs-brand text-white rounded-3xl disabled:opacity-50">
              {t("Send for review")}
            </button>
          </div>
        </form>
      </Card>
    </div>
  );
};

export default Credentials;
