import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import AuthShell from "./AuthShell.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import useSiteInfo from "../../hooks/useSiteInfo";
import { t } from "../../i18n";

const ForgotPassword = () => {
  const { emailEnabled } = useSiteInfo();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await newRequest.post("/auth/forgot-password", { email }, { skipAuthRedirect: true });
      setSent(true);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title={t("Forgot your password?")}
      subtitle={t("Enter the email of your account and we will send you a link to choose a new password.")}
    >
      {emailEnabled === false ? (
        <div className="text-sm text-gray-700 bg-green-50 border border-green-200 rounded-lg p-4">
          {t("This demo site cannot send emails yet, so a reset link would not reach you.")}{" "}
          <Link to="/contactus" className="text-fs-brand font-medium">{t("Write to the team")}</Link>
        </div>
      ) : sent ? (
        <div className="text-sm text-gray-700 bg-green-50 border border-green-200 rounded-lg p-4">
          {t("If an account exists for")} <b>{email}</b>{t(", a reset link is on its way. It is valid for 1 hour.")}
        </div>
      ) : (
        <form onSubmit={submit}>
          <label htmlFor="forgot-email" className="block text-sm font-medium mb-1.5">{t("Email")}</label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            required
            className="form-input mb-4"
            placeholder={t("you@example.com")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <button className="btn-primary w-full" disabled={loading}>
            {loading ? t("Sending…") : t("Send reset link")}
          </button>
        </form>
      )}
      <p className="text-sm text-center mt-6">
        <Link to="/login" className="text-fs-brand font-medium">
          {t("Back to login")}
        </Link>
      </p>
    </AuthShell>
  );
};

export default ForgotPassword;
