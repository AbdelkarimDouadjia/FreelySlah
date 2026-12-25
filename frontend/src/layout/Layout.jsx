import useDocumentTitle from "../hooks/useDocumentTitle";
import useSiteInfo from "../hooks/useSiteInfo";
import { Suspense, useContext, useEffect, useRef } from "react";
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-toastify";
import { AuthContext } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext.jsx";
import { safeNextPath } from "../utils/format";
import NavbarF from "../components/NavbarF/NavbarF";
import Footer from "../components/section/Footer.jsx";
import VersionNote from "../components/VersionNote.jsx";
import { Spinner } from "../components/ui";
import { t } from "../i18n";
import { usePageEnter } from "../motion";
import Assistant from "../components/Assistant/Assistant.jsx";

/** New page: back to the top. A link with a #section lands on that section once it has rendered. */
const ScrollTop = () => {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo(0, 0);
      return undefined;
    }
    let target;
    try { target = decodeURIComponent(hash.slice(1)); } catch { return undefined; }
    let tries = 0;
    const timer = setInterval(() => {
      const el = document.getElementById(target);
      if (el || ++tries > 20) clearInterval(timer);
      el?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }, 100);
    return () => clearInterval(timer);
  }, [pathname, hash]);
  return null;
};

/** Reminds a logged-in user to verify their address, only where ordering and posting need it and
 *  the server can really send the email. */
const VerifyBanner = () => {
  const { currentUser } = useContext(AuthContext);
  const { emailEnabled, emailVerificationRequired } = useSiteInfo();
  if (!emailEnabled || !emailVerificationRequired || !currentUser || currentUser.emailVerified !== false || currentUser.role === "admin") return null;
  return (
    <div className="verify-strip" role="status">
      <span className="verify-strip-icon" aria-hidden="true">@</span>
      <p>
        {t("Please verify your email address (")}<b>{currentUser.email}</b>{t(") to order, post projects or send proposals.")}
      </p>
      <Link to="/settings/password-security">{t("Resend the link")}</Link>
    </div>
  );
};

/** A lime hairline that runs across the top on each route change. */
const RouteSweep = () => {
  const { pathname } = useLocation();
  const bar = useRef(null);
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    el.classList.remove("is-running");
    void el.offsetWidth; // restart the animation
    el.classList.add("is-running");
  }, [pathname]);
  return <span ref={bar} className="route-sweep" aria-hidden="true" />;
};

/** A live notification toast was clicked: mark it read and follow its link inside the app. */
const NotificationOpener = () => {
  const navigate = useNavigate();
  const { markRead } = useSocket();
  useEffect(() => {
    const open = (e) => {
      const n = e.detail;
      toast.dismiss();
      markRead(n._id).catch(() => {});
      if (n.link) navigate(n.link);
    };
    window.addEventListener("fs-open-notification", open);
    return () => window.removeEventListener("fs-open-notification", open);
  }, [navigate, markRead]);
  return null;
};

/** Opening the page a notification is about reads it: no badge and no email about something already seen. */
const NotificationReader = () => {
  const { pathname, search } = useLocation();
  const { notifications, markRead } = useSocket();
  const asked = useRef(new Set()); // one request each, however often this renders meanwhile
  useEffect(() => {
    const read = () => {
      if (document.visibilityState !== "visible") return;
      for (const n of notifications) {
        if (n.read || asked.current.has(n._id) || ![pathname, pathname + search].includes(n.link)) continue;
        asked.current.add(n._id);
        markRead(n._id).catch(() => {});
      }
    };
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, [pathname, search, notifications, markRead]);
  return null;
};

export function SiteLayout({ footer = true }) {
  const main = useRef(null);
  const { pathname } = useLocation();
  usePageEnter(main, pathname);
  useDocumentTitle();
  return (
    <>
      <ScrollTop />
      <RouteSweep />
      <NotificationOpener />
      <NotificationReader />
      <a className="skip" href="#content">{t("Skip to content")}</a>
      <NavbarF />
      <VerifyBanner />
      <main ref={main} id="content" tabIndex={-1} className="min-h-[70vh]">
        <Suspense fallback={<Spinner full />}>
          <Outlet />
        </Suspense>
      </main>
      {footer && <Footer note={<VersionNote />} />}
      <Assistant />
    </>
  );
}
SiteLayout.propTypes = {};

export function BareLayout() {
  useDocumentTitle();
  return (
    <>
      <ScrollTop />
      <Suspense fallback={<Spinner full />}>
        <Outlet />
      </Suspense>
    </>
  );
}

/** Requires a logged-in user. role="admin" restricts to admins, seller=true to selling mode. */
export function RequireAuth({ role, seller }) {
  const { currentUser, checking } = useContext(AuthContext);
  const location = useLocation();
  if (checking) return <Spinner full />;
  if (!currentUser) {
    // Carry a studio draft through sign-in without putting client text in URLs or access logs.
    const state = location.pathname === "/createproject" && typeof location.state?.studioIdea === "string"
      ? { studioIdea: location.state.studioIdea.slice(0, 2000) } : undefined;
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} state={state} replace />;
  }
  if (role && currentUser.role !== role) return <Navigate to="/" replace />;
  if (seller && !currentUser.isSeller) return <Navigate to="/become-seller" replace />;
  return <Outlet />;
}
RequireAuth.propTypes = {};

/** A form of its own for each thing edited: "new" never opens with what was being edited. */
export function FormOf({ form: Form }) {
  const { id } = useParams();
  return <Form key={id || "new"} />;
}
FormOf.propTypes = {};

/** Only for visitors (login/signup). */
export function GuestOnly() {
  const { currentUser } = useContext(AuthContext);
  const location = useLocation();
  if (currentUser) {
    const next = safeNextPath(new URLSearchParams(location.search).get("next"));
    // The sign-in page redirects too, and either may come last: both carry the project draft
    if (next) return <Navigate to={next} state={next === "/createproject" ? location.state : undefined} replace />;
    if (!currentUser.profileCompleted && currentUser.role !== "admin") return <Navigate to="/welcome" replace />;
    return <Navigate to={currentUser.role === "admin" ? "/admin" : currentUser.isSeller ? "/homefreelancer" : "/homeclient"} replace />;
  }
  return <Outlet />;
}
