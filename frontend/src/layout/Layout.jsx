import { Suspense, useContext, useEffect, useRef } from "react";
import { Link, Navigate, Outlet, useLocation } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { safeNextPath } from "../utils/format";
import NavbarF from "../components/NavbarF/NavbarF";
import Footer from "../components/section/Footer.jsx";
import { Spinner } from "../components/ui";
import { t } from "../i18n";
import { usePageEnter } from "../motion";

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

/** Reminds a logged-in user to verify their address; ordering and posting need it. */
const VerifyBanner = () => {
  const { currentUser } = useContext(AuthContext);
  if (!currentUser || currentUser.emailVerified !== false || currentUser.role === "admin") return null;
  return (
    <div className="bg-amber-50 border-b border-amber-200 text-amber-900 text-sm px-4 py-2 text-center" role="status">
      {t("Please verify your email address (")}{currentUser.email}{t(") to order, post projects or send proposals.")}{" "}
      <Link to="/settings/password-security" className="underline font-medium">
        {t("Resend the link")}
      </Link>
    </div>
  );
};

export function SiteLayout({ footer = true }) {
  const main = useRef(null);
  const { pathname } = useLocation();
  usePageEnter(main, pathname);
  return (
    <>
      <ScrollTop />
      <a className="skip" href="#content">{t("Skip to content")}</a>
      <NavbarF />
      <VerifyBanner />
      <main ref={main} id="content" tabIndex={-1} className="min-h-[70vh]">
        <Suspense fallback={<Spinner full />}>
          <Outlet />
        </Suspense>
      </main>
      {footer && <Footer />}
    </>
  );
}
SiteLayout.propTypes = {};

export function BareLayout() {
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
      ? { studioIdea: location.state.studioIdea.slice(0, 300) } : undefined;
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} state={state} replace />;
  }
  if (role && currentUser.role !== role) return <Navigate to="/" replace />;
  if (seller && !currentUser.isSeller) return <Navigate to="/become-seller" replace />;
  return <Outlet />;
}
RequireAuth.propTypes = {};

/** Only for visitors (login/signup). */
export function GuestOnly() {
  const { currentUser } = useContext(AuthContext);
  const location = useLocation();
  if (currentUser) {
    const next = safeNextPath(new URLSearchParams(location.search).get("next"));
    if (next) return <Navigate to={next} replace />;
    if (!currentUser.profileCompleted && currentUser.role !== "admin") return <Navigate to="/welcome" replace />;
    return <Navigate to={currentUser.role === "admin" ? "/admin" : currentUser.isSeller ? "/homefreelancer" : "/homeclient"} replace />;
  }
  return <Outlet />;
}
