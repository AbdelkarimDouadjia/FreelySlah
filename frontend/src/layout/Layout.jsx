import { Suspense, useContext, useEffect } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { safeNextPath } from "../utils/format";
import NavbarF from "../components/NavbarF/NavbarF";
import Footer from "../components/section/Footer.jsx";
import { Spinner } from "../components/ui";

const ScrollTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

export function SiteLayout({ footer = true }) {
  return (
    <>
      <ScrollTop />
      <NavbarF />
      <main className="min-h-[70vh] bg-[#FAFAFA]">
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
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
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
