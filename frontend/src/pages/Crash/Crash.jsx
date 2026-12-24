import { Component, useEffect } from "react";
import PropTypes from "prop-types";
import { useRouteError } from "react-router-dom";
import { FiRefreshCw } from "react-icons/fi";
import { t } from "../../i18n";
import { lasts } from "../../utils/safeStorage";
import { reportProblem } from "../../utils/reportProblem";

// A tab opened before a new version went online asks for page files that no longer exist
const STALE = /dynamically imported module|importing a module script|Failed to fetch dynamically|Unable to preload CSS/i;
const KEY = "reloaded-at";

function CrashMessage({ error }) {
  const stale = STALE.test(error?.message || "");
  useEffect(() => {
    if (!stale) return reportProblem(error);
    if (!lasts.sessionStorage) return; // nothing would remember this reload: it could go on for ever
    try {
      // once: if the file is still missing after a reload, show the message instead of looping
      if (Date.now() - Number(sessionStorage.getItem(KEY)) < 30_000) return;
      sessionStorage.setItem(KEY, Date.now());
      window.location.reload();
    } catch { /* storage is blocked: the button below does the same */ }
  }, [stale, error]);
  return (
    <div className="grid justify-items-center gap-5 text-center px-4 py-24" data-testid="crash" role="alert">
      <h1 className="text-3xl md:text-5xl font-semibold">{stale ? t("FreelySlah was just updated.") : t("This page ran into a problem.")}</h1>
      <p className="text-gray-600 max-w-prose">{stale ? t("Reload to get the new version.") : t("Nothing you saved is lost. Reload the page, or go back to the home page.")}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" className="btn-primary inline-flex items-center gap-2" onClick={() => window.location.reload()}>{t("Reload the page")}<FiRefreshCw aria-hidden="true" /></button>
        <a href="/" className="btn-outline inline-flex items-center">{t("Back to home")}</a>
      </div>
    </div>
  );
}

CrashMessage.propTypes = { error: PropTypes.any };

/** What a page shows when it breaks. The header and footer stay, so the visitor is never stuck. */
export default function Crash() {
  return <CrashMessage error={useRouteError()} />;
}

/** Around everything: what breaks outside a page (the cart, the chat, a dialog) would leave a blank screen. */
export class CrashGuard extends Component {
  static propTypes = { children: PropTypes.node };
  state = { failed: false, error: null };
  static getDerivedStateFromError(error) {
    return { failed: true, error };
  }
  render() {
    return this.state.failed ? <CrashMessage error={this.state.error} /> : this.props.children;
  }
}
