import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AuthShell from "./AuthShell.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { t } from "../../i18n";

/** Opened from the bottom of a notification email, signed in or not. It asks first: mail scanners open every link. */
const StopEmails = () => {
  const [params] = useSearchParams();
  const [state, setState] = useState({ status: "ask" });
  const stop = async () => {
    setState({ status: "working" });
    try {
      await newRequest.post("/notifications/stop-emails", null, { params: { token: params.get("token") || "" }, skipAuthRedirect: true });
      setState({ status: "done" });
    } catch (err) {
      setState({ status: "error", message: getErrorMessage(err) });
    }
  };
  const settings = <Link to="/settings/notifications" className="btn-outline w-full mt-3">{t("Choose which emails you get")}</Link>;

  if (state.status === "done") {
    return (
      <AuthShell switchText={t("Already have an account?")} title={t("Emails stopped")} subtitle={t("You won't get emails about new activity any more. It still shows on the site, under the bell.")}>
        <Link to="/" className="btn-primary w-full">{t("Continue")}</Link>
        {settings}
      </AuthShell>
    );
  }
  if (state.status === "error") return <AuthShell switchText={t("Already have an account?")} title={t("This link didn't work")} subtitle={state.message}>{settings}</AuthShell>;
  return (
    <AuthShell switchText={t("Already have an account?")} title={t("Stop these emails?")} subtitle={t("You will no longer hear by email about orders, projects and messages while you are away.")}>
      <button type="button" className="btn-primary w-full" onClick={stop} disabled={state.status === "working"}>
        {state.status === "working" ? t("One moment.") : t("Stop these emails")}
      </button>
      {settings}
    </AuthShell>
  );
};

export default StopEmails;
