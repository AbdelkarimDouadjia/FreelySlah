import { useContext, useMemo, useRef, useState, useEffect } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import { FiArrowLeft, FiArrowRight, FiAlertCircle } from "react-icons/fi";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { signInWithGoogle } from "../../utils/googleAuth.js";
import { AuthContext } from "../../context/AuthContext.jsx";
import { safeNextPath } from "../../utils/format.js";
import { countryOptions } from "../../constants/countries";
import { TIME_ZONE, browserTimeZone } from "../../utils/algiersTime";
import { t, N_ } from "../../i18n";
import AuthLayout, { AuthField, GoogleButton, PasswordInput } from "../Auth/AuthLayout.jsx";
import RoleCards, { ROLES, saveIntent, savedIntent } from "../Auth/RoleCards.jsx";

/** 0–4. Length matters most (the server's rule is 10+ characters, no common passwords). */
export const passwordScore = (p) => {
  if (!p) return 0;
  if (p.length < 10) return 1;
  let s = 2;
  if (p.length >= 14) s += 1;
  if (/[A-Z]/.test(p) + /[0-9]/.test(p) + /[^A-Za-z0-9]/.test(p) + /\s/.test(p) >= 2) s += 1;
  return Math.min(s, 4);
};
const SCORE_LABEL = ["", N_("Too short"), N_("Good"), N_("Strong"), N_("Very strong")];

const Signup = () => {
  const { updateUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { state } = useLocation();
  const next = safeNextPath(params.get("next"));
  const [intent, setIntent] = useState(() => params.get("as") === "work" ? "work" : params.get("as") === "hire" ? "hire" : savedIntent());
  const [step, setStep] = useState(intent ? 1 : 0);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState({});
  const [user, setUser] = useState({ fname: "", lname: "", email: "", password: "", country: "Algeria", terms: false });
  const first = useRef(null);
  const countries = useMemo(() => countryOptions(document.documentElement.lang || "en"), []);
  const score = passwordScore(user.password);
  const role = ROLES.find((r) => r.value === intent);

  useEffect(() => {
    if (step === 1) first.current?.focus();
  }, [step]);

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setUser((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
    if (errors[name]) setErrors((x) => ({ ...x, [name]: undefined }));
  };

  const choose = (v) => {
    setIntent(v);
    saveIntent(v);
  };

  const done = (data) => {
    if (intent) saveIntent(intent); // also when it came from the ?as= link
    updateUser(data);
    if (next) toast.success(t("Your account is ready."));
    if (next) navigate(next, { replace: true, state: next === "/createproject" ? state : undefined });
    else navigate(data.profileCompleted ? "/" : "/welcome", { replace: true });
  };

  const handleGoogleClick = async () => {
    try {
      done(await signInWithGoogle());
    } catch (err) {
      if (err?.code === "auth/popup-closed-by-user") return;
      toast.error(getErrorMessage(err) || t("Sign up with Google failed."));
    }
  };

  const validateForm = () => {
    const e = {};
    if (!user.fname.trim()) e.fname = t("First name is required");
    if (!user.lname.trim()) e.lname = t("Last name is required");
    if (!/^\S+@\S+\.\S+$/.test(user.email.trim())) e.email = t("A valid email is required");
    if (user.password.length < 10) e.password = t("Password must be at least 10 characters. A short phrase works well.");
    if (!user.terms) e.terms = t("Please accept the terms to continue.");
    setErrors(e);
    const firstBad = Object.keys(e)[0];
    if (firstBad) document.getElementById(firstBad)?.focus();
    return !firstBad;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    setLoading(true);
    try {
      const { terms, ...body } = user; // eslint-disable-line no-unused-vars
      const res = await newRequest.post(
        "/auth/register",
        {
          ...body,
          email: body.email.trim(),
          country: user.country,
          timezone: user.country === "Algeria" ? TIME_ZONE : browserTimeZone(),
        },
        { skipAuthRedirect: true }
      );
      done(res.data);
    } catch (err) {
      const message = getErrorMessage(err) || t("Signup failed. Please try again.");
      if (/email/i.test(message)) setErrors({ email: message });
      else if (/password/i.test(message)) setErrors({ password: message });
      else setErrors({ form: message });
    } finally {
      setLoading(false);
    }
  };

  const loginLink = `/login${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <AuthLayout
      switchText={t("Already have an account?")} switchLink={loginLink} switchLabel={t("Sign in")} switchState={state}
      headline={intent === "work" ? t("Your skills.") : t("Big ideas.")} accent={intent === "work" ? t("The right clients.") : t("Right people.")}
    >
      <div className="auth-steps" aria-hidden="true"><i className="is-done" /><i className={step ? "is-done" : ""} /><i /></div>
      {step === 0 ? (
        <>
          <span className="auth-eyebrow">{t("Create your account")}</span>
          <h1>{t("What brings you here?")}</h1>
          <p className="auth-lede">{t("You can do both later: switch between hiring and selling at any time.")}</p>
          <RoleCards value={intent} onChange={choose} label={t("What brings you here?")} />
          <button type="button" className="auth-submit" disabled={!intent} onClick={() => setStep(1)}>
            {t("Continue")}<FiArrowRight aria-hidden="true" />
          </button>
          <p className="auth-note">{t("Already a member?")} <Link to={loginLink} state={state}>{t("Sign in")}</Link></p>
        </>
      ) : (
        <>
          <button type="button" className="auth-back" onClick={() => setStep(0)}><FiArrowLeft aria-hidden="true" />{t("Back")}</button>
          <h1>{intent === "work" ? t("Start earning with your skills.") : t("Let's build your first team.")}</h1>
          <p className="auth-lede">{t("Free to join. Takes under a minute.")}</p>
          {role && (
            <div className="auth-chosen">
              <img src={role.img} alt="" />
              <div><b>{t(role.title)}</b><span>{t("You can change this later")}</span></div>
              <button type="button" onClick={() => setStep(0)}>{t("Change")}</button>
            </div>
          )}
          <GoogleButton onClick={handleGoogleClick}>{t("Sign up with Google")}</GoogleButton>
          <form onSubmit={handleSubmit} noValidate>
            {errors.form && <p className="auth-alert" role="alert"><FiAlertCircle aria-hidden="true" style={{ marginBlockStart: 3, flex: "none" }} />{errors.form}</p>}
            <div className="auth-row">
              <AuthField id="fname" label={t("First name")} error={errors.fname}>
                <input ref={first} id="fname" name="fname" autoComplete="given-name" value={user.fname} onChange={handleChange} aria-invalid={!!errors.fname} />
              </AuthField>
              <AuthField id="lname" label={t("Last name")} error={errors.lname}>
                <input id="lname" name="lname" autoComplete="family-name" value={user.lname} onChange={handleChange} aria-invalid={!!errors.lname} />
              </AuthField>
            </div>
            <AuthField id="email" label={t("Email")} error={errors.email}>
              <input id="email" name="email" type="email" inputMode="email" autoComplete="email" value={user.email} onChange={handleChange}
                placeholder={t("your@email.com")} aria-invalid={!!errors.email} />
            </AuthField>
            <AuthField id="password" label={t("Password")} error={errors.password}
              hint={user.password ? `${t(SCORE_LABEL[score])} · ${t("10+ characters. A short phrase is easy to remember and hard to guess.")}` : t("10+ characters. A short phrase is easy to remember and hard to guess.")}>
              <PasswordInput id="password" value={user.password} onChange={handleChange} autoComplete="new-password" describedBy="password-hint" aria-invalid={!!errors.password} />
              <div className="auth-meter" data-score={score} aria-hidden="true"><i /><i /><i /><i /></div>
            </AuthField>
            <AuthField id="country" label={t("Country")}>
              <select id="country" name="country" value={user.country} onChange={handleChange} autoComplete="country-name">
                {countries.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
            </AuthField>
            <div>
              <label className="auth-check">
                <input type="checkbox" id="terms" name="terms" checked={user.terms} onChange={handleChange} aria-invalid={!!errors.terms} />
                <span>
                  {t("I agree to the")} <Link to="/terms" target="_blank">{t("Terms of use")}</Link> {t("and the")} <Link to="/privacy" target="_blank">{t("Privacy policy")}</Link>.
                </span>
              </label>
              {errors.terms && <p className="auth-error" role="alert">{errors.terms}</p>}
            </div>
            <button type="submit" className="auth-submit" disabled={loading}>
              {loading ? <><span className="fs-spin" aria-hidden="true" />{t("Creating your account…")}</> : <>{t("Create my account")}<FiArrowRight aria-hidden="true" /></>}
            </button>
          </form>
        </>
      )}
    </AuthLayout>
  );
};

export default Signup;
