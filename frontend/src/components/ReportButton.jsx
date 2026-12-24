import { FiFlag } from "react-icons/fi";
import { useContext, useState } from "react";
import PropTypes from "prop-types";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { AuthContext } from "../context/AuthContext";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { Field, Modal } from "./ui";
import { t, N_ } from "../i18n";
import { serverText } from "../i18n/serverText";

const REASONS = [
  ["scam_or_fraud", N_("Scam or fraud")],
  ["off_platform_payment", N_("Asks to pay outside FreelySlah")],
  ["spam", N_("Spam")],
  ["inappropriate", N_("Inappropriate content")],
  ["harassment", N_("Harassment or abuse")],
  ["prohibited_item", N_("Prohibited item or service")],
  ["intellectual_property", N_("Copies someone else's work")],
  ["fake_review", N_("Fake review")],
  ["other", N_("Something else")],
];

/** "Report" link that opens a small form; moderators see it in Admin → Reports. */
const ReportButton = ({ targetType, targetId, ownerId, className = "" }) => {
  const { currentUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  if (currentUser && ownerId && String(currentUser._id) === String(ownerId)) return null;

  const start = () => {
    if (!currentUser) return navigate(`/login?next=${encodeURIComponent(window.location.pathname)}`);
    return setOpen(true);
  };
  const submit = async (e) => {
    e.preventDefault();
    if (!reason) return toast.error(t("Choose a reason."));
    setBusy(true);
    try {
      const { data } = await newRequest.post("/reports", { targetType, targetId, reason, details });
      toast.success(serverText(data.message));
      setOpen(false);
      setReason("");
      setDetails("");
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
    return undefined;
  };

  return (
    <>
      <button type="button" onClick={start} className={`text-xs text-gray-500 hover:text-red-600 hover:underline ${className}`}>
        <FiFlag aria-hidden="true" className="inline me-1" />{t("Report (button)")}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={t("Report this")}>
        <form onSubmit={submit}>
          <p className="text-sm text-gray-600 mb-4">{t("Our team reviews every report. The person you report is not told who reported them.")}</p>
          <Field label={t("Reason")}>
            <select className="form-input" value={reason} onChange={(e) => setReason(e.target.value)} aria-label={t("Reason")}>
              <option value="">{t("Choose…")}</option>
              {REASONS.filter(([v]) => v !== "fake_review" || targetType === "review").map(([v, label]) => (
                <option key={v} value={v}>
                  {t(label)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t("Details (optional)")} hint={t("What happened? Links or message excerpts help.")}>
            <textarea className="form-input" rows={4} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)} />
          </Field>
          <button className="btn-primary w-full" disabled={busy}>
            {t("Send report")}
          </button>
        </form>
      </Modal>
    </>
  );
};
ReportButton.propTypes = {
  targetType: PropTypes.oneOf(["user", "gig", "product", "project", "review", "message"]).isRequired,
  targetId: PropTypes.string.isRequired,
  ownerId: PropTypes.string,
  className: PropTypes.string,
};

export default ReportButton;
