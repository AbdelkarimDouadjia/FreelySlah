import PropTypes from "prop-types";
import AuthLayout from "./AuthLayout.jsx";
import { t } from "../../i18n";

/** Recovery and verification screens: the sign-in frame with a title, a line of context and the form. */
const AuthShell = ({ title, subtitle, children, switchText = t("Remembered it?") }) => (
  <AuthLayout switchText={switchText} switchLink="/login" switchLabel={t("Sign in")} headline={t("Welcome back.")} accent={t("We kept your seat.")}>
    <span className="auth-eyebrow">{t("Your account")}</span>
    <h1>{title}</h1>
    {subtitle && <p className="auth-lede">{subtitle}</p>}
    <div className="auth-shell-body">{children}</div>
  </AuthLayout>
);
AuthShell.propTypes = { title: PropTypes.node, subtitle: PropTypes.node, children: PropTypes.node, switchText: PropTypes.string };
export default AuthShell;
