import { useState, useContext, useRef, useEffect } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { FiArrowRight, FiAlertCircle, FiShield } from "react-icons/fi";
import newRequest, { getErrorMessage } from "../../utils/newRequest.js";
import { signInWithGoogle } from "../../utils/googleAuth.js";
import { AuthContext } from "../../context/AuthContext.jsx";
import { homePath, safeNextPath } from "../../utils/format.js";
import { hasDrafts } from "../../utils/drafts";
import { t } from "../../i18n";
import AuthLayout, { AuthField, GoogleButton, PasswordInput } from "../Auth/AuthLayout.jsx";

export const Login = () => {
  const { updateUser, ended } = useContext(AuthContext);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const next = safeNextPath(params.get("next"));

  // Set when the account has two-factor authentication: the password step passed
  const [mfa, setMfa] = useState(null);
  const [code, setCode] = useState("");
  const codeInput = useRef(null);
  useEffect(() => {
    if (mfa) codeInput.current?.focus();
  }, [mfa]);

  const afterLogin = (user) => {
    if (user?.mfaRequired) {
      setMfa({ token: user.mfaToken });
      return;
    }
    updateUser(user);
    toast.success(user.fname ? t("Welcome back, {{name}}!", { name: user.fname }) : t("Welcome back!"));
    if (next) navigate(next, { replace: true, state: next === "/createproject" ? state : undefined });
    else if (!user.profileCompleted && user.role !== "admin") navigate("/welcome", { replace: true });
    else navigate(homePath(user), { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError(t("Enter your email and password."));
      return;
    }
    setLoading(true);
    try {
      const res = await newRequest.post("/auth/login", { email: email.trim(), password }, { skipAuthRedirect: true });
      afterLogin(res.data);
    } catch (err) {
      setError(getErrorMessage(err) || t("Could not log in"));
    } finally {
      setLoading(false);
    }
  };

  const submitCode = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await newRequest.post("/auth/mfa/login", { mfaToken: mfa.token, code: code.trim() }, { skipAuthRedirect: true });
      setMfa(null);
      afterLogin(res.data);
    } catch (err) {
      setError(getErrorMessage(err));
      if (err?.response?.status === 401) setMfa(null);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleClick = async () => {
    try {
      afterLogin(await signInWithGoogle());
    } catch (err) {
      if (err?.code === "auth/popup-closed-by-user") return;
      toast.error(getErrorMessage(err) || t("Could not log in with Google"));
    }
  };

  const signupLink = `/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <AuthLayout switchText={t("New to FreelySlah?")} switchLink={signupLink} switchLabel={t("Create an account")} switchState={state}>
      {mfa ? (
        <>
          <span className="auth-eyebrow">{t("Two-step verification")}</span>
          <h1>{t("One more step")}</h1>
          <p className="auth-lede">{t("Enter the 6-digit code from your authenticator app, or one of your recovery codes.")}</p>
          <form onSubmit={submitCode} noValidate>
            {error && <p className="auth-alert" role="alert"><FiAlertCircle aria-hidden="true" />{error}</p>}
            <AuthField id="mfa-code" label={t("Authentication code")}>
              <div className="auth-input">
                <input ref={codeInput} id="mfa-code" name="code" autoComplete="one-time-code" inputMode="text" value={code}
                  onChange={(e) => setCode(e.target.value)} style={{ letterSpacing: ".3em", fontVariantNumeric: "tabular-nums" }} />
              </div>
            </AuthField>
            <button type="submit" className="auth-submit" disabled={loading || code.trim().length < 6}>
              {loading ? <span className="fs-spin" aria-hidden="true" /> : <FiShield aria-hidden="true" />}
              {t("Verify and sign in")}
            </button>
            <button type="button" className="auth-back" onClick={() => { setMfa(null); setCode(""); }}>{t("Use another account")}</button>
          </form>
        </>
      ) : (
        <>
          <span className="auth-eyebrow">{t("Sign in")}</span>
          <h1>{t("Welcome back.")}</h1>
          <p className="auth-lede">{t("Pick up your projects, messages and orders where you left them.")}</p>
          {ended && (
            <p className="auth-alert is-note" role="status" data-testid="session-ended">
              <FiAlertCircle aria-hidden="true" style={{ marginBlockStart: 3, flex: "none" }} />
              <span>{t("Your session ended. Sign in again to carry on.")} {hasDrafts() && t("We kept what you were writing.")}</span>
            </p>
          )}
          <GoogleButton onClick={handleGoogleClick}>{t("Continue with Google")}</GoogleButton>
          <form onSubmit={handleSubmit} noValidate>
            {error && <p className="auth-alert" role="alert"><FiAlertCircle aria-hidden="true" style={{ marginBlockStart: 3, flex: "none" }} />{error}</p>}
            <AuthField id="email" label={t("Email")}>
              <div className="auth-input">
                <input id="email" name="email" type="email" autoComplete="email" inputMode="email" value={email}
                  onChange={(e) => setEmail(e.target.value)} placeholder={t("your@email.com")} autoFocus />
              </div>
            </AuthField>
            <AuthField id="password" label={t("Password")} aside={<Link to="/forgot-password">{t("Forgot password?")}</Link>}>
              <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t("Your password")} />
            </AuthField>
            <button type="submit" className="auth-submit" disabled={loading}>
              {loading ? <><span className="fs-spin" aria-hidden="true" />{t("Signing in…")}</> : <>{t("Sign in")}<FiArrowRight aria-hidden="true" /></>}
            </button>
          </form>
          <p className="auth-note">
            {t("New here?")} <Link to={signupLink} state={state}>{t("Create a free account")}</Link>
          </p>
        </>
      )}
    </AuthLayout>
  );
};

export default Login;
