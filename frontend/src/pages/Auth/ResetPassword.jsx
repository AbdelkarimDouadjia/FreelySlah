import { useContext, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import AuthShell from "./AuthShell.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext.jsx";
import { t } from "../../i18n";

const ResetPassword = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { logout } = useContext(AuthContext);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const email = params.get("email") || "";
  const token = params.get("token") || "";

  const submit = async (e) => {
    e.preventDefault();
    if (password.length < 10) return toast.error(t("Password must be at least 10 characters."));
    if (password !== confirm) return toast.error(t("Passwords do not match."));
    setLoading(true);
    try {
      await newRequest.post("/auth/reset-password", { email, token, password }, { skipAuthRedirect: true });
      await logout();
      toast.success(t("Password updated. You can log in now."));
      navigate("/login", { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
    return undefined;
  };

  if (!email || !token) {
    return (
      <AuthShell title={t("Invalid link")} subtitle={t("This password reset link is incomplete or has expired.")}>
        <Link to="/forgot-password" className="btn-primary w-full">
          {t("Request a new link")}
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={t("Choose a new password")} subtitle={t("For {{email}}", { email })}>
      <form onSubmit={submit}>
        <input
          type="password"
          className="form-input mb-3"
          placeholder={t("New password (10+ characters)")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <input
          type="password"
          className="form-input mb-4"
          placeholder={t("Confirm new password")}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
        />
        <button className="btn-primary w-full" disabled={loading}>
          {loading ? t("Saving…") : t("Update password")}
        </button>
      </form>
    </AuthShell>
  );
};

export default ResetPassword;
