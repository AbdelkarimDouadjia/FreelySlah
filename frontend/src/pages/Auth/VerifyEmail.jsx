import { useContext, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AuthShell from "./AuthShell.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext.jsx";
import { t } from "../../i18n";

/** Opened from the verification (or email-change) link. Works logged in or not. */
const VerifyEmail = () => {
  const [params] = useSearchParams();
  const { currentUser, refreshUser, updateUser } = useContext(AuthContext);
  const [state, setState] = useState({ status: "working" });
  const sent = useRef(false);
  const token = params.get("token") || "";

  useEffect(() => {
    if (sent.current) return; // StrictMode runs effects twice; the token is single use
    sent.current = true;
    if (!token) {
      setState({ status: "error", message: t("This link is incomplete.") });
      return;
    }
    newRequest
      .post("/auth/verify-email", { token }, { skipAuthRedirect: true })
      .then(async ({ data }) => {
        if (data.changed) updateUser(null); // the server ended every session
        else await refreshUser();
        setState({ status: "ok", ...data });
      })
      .catch((err) => setState({ status: "error", message: getErrorMessage(err) }));
  }, [token, refreshUser, updateUser]);

  if (state.status === "working") return <AuthShell switchText={t("Already have an account?")} title={t("Checking your link…")} subtitle={t("One moment.")} />;
  if (state.status === "error") {
    return (
      <AuthShell switchText={t("Already have an account?")} title={t("This link didn't work")} subtitle={state.message}>
        <Link to={currentUser ? "/settings/password-security" : "/login"} className="btn-primary w-full">
          {currentUser ? t("Send a new link") : t("Log in")}
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell switchText={t("Already have an account?")} title={state.changed ? t("Email address changed") : t("Email verified")} subtitle={state.message}>
      <Link to={state.changed || !currentUser ? "/login" : "/"} className="btn-primary w-full">
        {state.changed || !currentUser ? t("Log in") : t("Continue")}
      </Link>
    </AuthShell>
  );
};

export default VerifyEmail;
