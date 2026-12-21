import { useRef, useContext, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  FiSearch, FiBell, FiChevronDown, FiShoppingCart, FiUser, FiMenu, FiX, FiBriefcase,
  FiShoppingBag, FiCalendar, FiMessageCircle, FiSettings, FiLogOut, FiCreditCard, FiRepeat, FiShield,
} from "react-icons/fi";
import "./header.css";
import { toast } from "react-toastify";
import PropTypes from "prop-types";
import Navigation, { getNavigation } from "./Navigation.jsx";
import useStickyMenu from "./useStickyMenu.js";
import SearchPalette from "./SearchPalette.jsx";
import PreferencesMenu, { PreferenceFields } from "../Preferences.jsx";
import { AuthContext } from "../../context/AuthContext.jsx";
import { useSocket } from "../../context/SocketContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { avatar, homePath, userName } from "../../utils/format";
import { t as tr } from "../../i18n";
import { Wordmark } from "../ui";
import { NotificationRow, groupByDay } from "../Notifications/NotificationList.jsx";
import { askConfirm } from "../Dialogs/dialogs";

const SEARCH_TARGETS = {
  Services: "/findservice",
  Talent: "/findtalent",
  Projects: "/findjob",
  Products: "/findproduct",
};

const Logo = ({ to }) => (
  <Link className="studio-brand" to={to} aria-label={"FreelySlah"}><Wordmark animate /></Link>
);
Logo.propTypes = { to: PropTypes.string };

function NavbarF() {
  const { currentUser, updateUser, logout } = useContext(AuthContext);
  const { notifications, unread, unreadMessages, markAllRead, markRead, clearAll, removeOne } = useSocket();
  const [bellTab, setBellTab] = useState("all");
  // the bell swings once whenever the unread count goes up
  const [ringing, setRinging] = useState(false);
  const lastUnread = useRef(unread);
  useEffect(() => {
    if (unread > lastUnread.current) {
      setRinging(true);
      const id = setTimeout(() => setRinging(false), 1100);
      lastUnread.current = unread;
      return () => clearTimeout(id);
    }
    lastUnread.current = unread;
    return undefined;
  }, [unread]);
  const cart = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawer = useRef(null);
  useEffect(() => {
    if (mobileOpen) drawer.current?.showModal();
  }, [mobileOpen]);
  const sticky = useStickyMenu(50);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [search, setSearch] = useState("");
  const [searchTarget, setSearchTarget] = useState("Services");
  const [palette, setPalette] = useState(false);

  // "/" or Ctrl/⌘+K opens search from anywhere, except while typing in a field
  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target.closest?.("input,textarea,select,[contenteditable=true]");
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey)) {
        e.preventDefault();
        setPalette(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // A new page closes every open menu, including after the browser's back and forward buttons
  useEffect(() => {
    setOpenDropdown(null);
    drawer.current?.close();
  }, [location.pathname, location.search]);

  useEffect(() => {
    const close = (e) => {
      if (!e.target.closest(".dropdown")) setOpenDropdown(null);
    };
    const escape = e => {
      if (e.key === "Escape" && openDropdown) {
        document.querySelector(".market-header .dropdown button[aria-expanded=true]")?.focus();
        setOpenDropdown(null);
      }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("mousedown", close);
    document.addEventListener("focusin", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", escape);
    };
  }, [openDropdown]);

  const toggle = (name) => setOpenDropdown((d) => (d === name ? null : name));

  const submitSearch = (e) => {
    e.preventDefault();
    const q = search.trim();
    navigate(`${SEARCH_TARGETS[searchTarget]}${q ? `?search=${encodeURIComponent(q)}` : ""}`);
  };

  const handleLogout = async () => {
    await logout();
    setOpenDropdown(null);
    navigate("/login");
  };

  const switchMode = async () => {
    try {
      if (!currentUser.isSeller && !currentUser.freelancerType) {
        navigate("/become-seller");
        return;
      }
      const res = await newRequest.put("/users/me/mode", { isSeller: !currentUser.isSeller });
      updateUser(res.data);
      setOpenDropdown(null);
      toast.success(res.data.isSeller ? tr("Switched to selling") : tr("Switched to buying"));
      navigate(homePath(res.data));
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const openNotification = async (n) => {
    await markRead(n._id).catch(() => {});
    setOpenDropdown(null);
    if (n.link) navigate(n.link);
  };

  const userMenu = currentUser
    ? [
        { to: `/profile/${currentUser._id}`, icon: <FiUser className="me-4 text-xl" />, label: tr("My profile") },
        currentUser.isSeller
          ? { to: "/manageservices", icon: <FiBriefcase className="me-4 text-lg" />, label: tr("Manage services") }
          : { to: "/manageprojects", icon: <FiBriefcase className="me-4 text-lg" />, label: tr("Manage projects") },
        { to: "/orders", icon: <FiShoppingBag className="me-4 text-lg" />, label: tr("Orders") },
        { to: "/appointments", icon: <FiCalendar className="me-4 text-lg" />, label: tr("Appointments") },
        { to: "/message", icon: <FiMessageCircle className="me-4 text-lg" />, label: tr("Messages") },
        currentUser.isSeller && { to: "/wallet", icon: <FiCreditCard className="me-4 text-lg" />, label: tr("Earnings") },
        currentUser.role === "admin" && {
          to: "/admin",
          icon: <FiShield className="me-4 text-lg" />,
          label: tr("Admin panel"),
        },
        { to: "/settings", icon: <FiSettings className="me-4 text-lg" />, label: tr("Settings") },
      ].filter(Boolean)
    : [];

  const iconBtn =
    "site-action relative inline-flex items-center justify-center";
  const badge = "nt-badge";
  const shown = bellTab === "unread" ? notifications.filter((n) => !n.read) : notifications;
  const confirmClear = async () => {
    if (await askConfirm(tr("Remove every notification? This can't be undone."), { danger: true, confirmLabel: tr("Clear all") })) clearAll();
  };

  const rightIcons = currentUser && (
    <>
      <Link to="/message" className={iconBtn} title={tr("Messages")}>
        <span className="sr-only">{tr("Messages")}</span>
        <FiMessageCircle className="text-xl" />
        {unreadMessages > 0 && <span className={badge}>{unreadMessages > 99 ? "99+" : unreadMessages}</span>}
      </Link>
      <div className="relative dropdown">
        <button aria-expanded={openDropdown === "notifications"} onClick={() => toggle("notifications")} className={`${iconBtn} nt-bell ${ringing ? "is-ringing" : ""}`}
          title={tr("Notifications")} aria-label={[tr("Notifications"), unread || ""].join(" ").trim()}>
          <FiBell className="text-xl" aria-hidden="true" />
          {unread > 0 && <span className={badge} aria-hidden="true">{unread > 99 ? "99+" : unread}</span>}
        </button>
        {openDropdown === "notifications" && (
          <section className="nt-panel" aria-label={tr("Notifications")}>
            <div className="nt-panel-head">
              <h3>{tr("Notifications")}</h3>
              <div className="flex gap-1">
                {unread > 0 && <button type="button" onClick={markAllRead} className="nt-link">{tr("Mark all read")}</button>}
                {notifications.length > 0 && <button type="button" onClick={confirmClear} className="nt-link !text-[var(--muted)]">{tr("Clear")}</button>}
              </div>
            </div>
            <div className="nt-tabs" role="tablist" aria-label={tr("Filter notifications")}>
              <button type="button" role="tab" aria-selected={bellTab === "all"} onClick={() => setBellTab("all")}>{tr("All")} <span>{notifications.length}</span></button>
              <button type="button" role="tab" aria-selected={bellTab === "unread"} onClick={() => setBellTab("unread")}>{tr("Unread")} <span>{unread}</span></button>
            </div>
            <div className="nt-panel-body">
              {shown.length === 0 ? (
                <div className="nt-empty">
                  <span className="nt-empty-art" aria-hidden="true"><FiBell /></span>
                  <b>{tr("You're all caught up.")}</b>
                  <span>{tr("Order updates, proposals and messages will appear here.")}</span>
                </div>
              ) : groupByDay(shown.slice(0, 12)).map((g) => (
                <div key={g.key}>
                  <p className="nt-day">{g.label}</p>
                  <ul className="nt-list">
                    {g.items.map((n, i) => <NotificationRow key={n._id} n={n} index={i} compact onOpen={openNotification} onRemove={(x) => removeOne(x._id).catch(() => {})} />)}
                  </ul>
                </div>
              ))}
            </div>
            <Link to="/notifications" onClick={() => setOpenDropdown(null)} className="nt-panel-foot">
              {tr("See all notifications")}
            </Link>
          </section>
        )}
      </div>
    </>
  );

  const cartIcon = (!currentUser || !currentUser.isSeller) && (
    <Link to="/shopcart" className={iconBtn} title={tr("Cart")}>
      <span className="sr-only">{tr("Cart")}</span>
      <FiShoppingCart className="text-xl" />
      {cart.count > 0 && <span className={badge}>{cart.count}</span>}
    </Link>
  );

  return (
    <>
      {/* Desktop */}
      <header
        className={`market-header bg-white border-[#E9E9E9] py-[12px] border-b px-0 max-[1279px]:hidden text-[15px] text-[#6B7177] leading-[28px] transition-all duration-300 z-[99] ${
          sticky ? "is-scrolled" : ""
        }`}
      >
        <nav className="w-full px-4 mx-auto flex items-center justify-between">
          <div className="flex items-center">
            <Logo to={homePath(currentUser)} />
            <div className="ms-4 border-s border-[#E9E9E9] ps-2">
              <Navigation user={currentUser} />
            </div>
          </div>
          <div className="flex items-center">
            <PreferencesMenu className="me-2" />
            <button type="button" className="site-search" onClick={() => setPalette(true)} aria-keyshortcuts="/ Control+K" aria-label={tr("Search")}>
              <FiSearch aria-hidden="true" />
              <span>{tr("Search")}</span>
              <kbd aria-hidden="true">/</kbd>
            </button>

            {currentUser && !currentUser.isSeller && !currentUser.freelancerType && (
              <Link className="hd-become mx-[12px] text-[#222] font-medium" to="/become-seller">
                {tr("Become a Seller")}
              </Link>
            )}
            {cartIcon}
            {rightIcons}
            {!currentUser && (
              <>
                <Link className="hd-signin" to="/login">
                  {tr("Sign in")}
                </Link>
                <Link className="btn-ink hd-cta" to="/createproject">
                  {tr("Start a project")}
                </Link>
              </>
            )}

            {currentUser && (
              <div className="relative dropdown ms-3">
                <button
                  className="flex items-center gap-2 hover:bg-[#F9F9F9] rounded-full p-1 pe-3 border border-[#E9E9E9] text-[#222]"
                  aria-expanded={openDropdown === "user"} onClick={() => toggle("user")}
                >
                  <img className="w-8 h-8 rounded-full object-cover" src={avatar(currentUser)} alt="" />
                  <span className="hd-user-name max-w-[140px] truncate">{userName(currentUser)}</span>
                  <FiChevronDown className={`${openDropdown === "user" ? "rotate-180" : ""} transition-all`} />
                </button>
                {openDropdown === "user" && (
                  <div className="absolute top-[50px] end-0 bg-white rounded-lg border border-gray-300 flex flex-col w-[260px] z-50 shadow-md">
                    <div className="flex items-center gap-3 p-4 border-b border-gray-200">
                      <img className="w-12 h-12 rounded-full object-cover" src={avatar(currentUser)} alt="" />
                      <div className="flex flex-col overflow-hidden">
                        <p className="font-medium text-gray-800 truncate text-lg">{userName(currentUser)}</p>
                        <p className="text-sm text-gray-500 truncate">{currentUser.email}</p>
                        <p className="text-xs text-fs-brand">{currentUser.isSeller ? tr("Selling mode") : tr("Buying mode")}</p>
                      </div>
                    </div>
                    <div className="py-2">
                      {userMenu.map((m) => (
                        <Link
                          key={m.to}
                          className="px-4 py-2.5 hover:bg-gray-100 flex items-center text-black text-base"
                          to={m.to}
                          onClick={() => setOpenDropdown(null)}
                        >
                          {m.icon}
                          <span>{m.label}</span>
                        </Link>
                      ))}
                      {currentUser.role !== "admin" && (
                        <button
                          className="px-4 py-2.5 hover:bg-gray-100 flex items-center text-black text-base w-full text-start border-t border-gray-200"
                          onClick={switchMode}
                        >
                          <FiRepeat className="me-4 text-lg" />
                          <span>{currentUser.isSeller ? tr("Switch to buying") : tr("Switch to selling")}</span>
                        </button>
                      )}
                      <button
                        className="px-4 py-2.5 hover:bg-gray-100 flex items-center text-black text-base w-full text-start"
                        onClick={handleLogout}
                      >
                        <FiLogOut className="me-4 text-lg" />
                        <span>{tr("Log out")}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </nav>
      </header>

      {/* Mobile */}
      <header className="site-mobile min-[1280px]:hidden sticky top-0 z-[99] bg-white border-b border-[#E9E9E9] px-4 py-2 flex items-center justify-between">
        <Logo to={homePath(currentUser)} />
        <div className="flex items-center">
          <button type="button" className={iconBtn} onClick={() => setPalette(true)} aria-label={tr("Search")}>
            <FiSearch className="text-xl" />
          </button>
          {cartIcon}
          {currentUser && (
            <>
              <Link to="/message" aria-label={[tr("Messages"), unreadMessages || ""].join(" ").trim()} className={iconBtn}>
                <FiMessageCircle className="text-xl" />
                {unreadMessages > 0 && <span className={badge}>{unreadMessages}</span>}
              </Link>
              <Link to="/notifications" aria-label={[tr("Notifications"), unread || ""].join(" ").trim()} className={`${iconBtn} nt-bell ${ringing ? "is-ringing" : ""}`}>
                <FiBell className="text-xl" />
                {unread > 0 && <span className={badge}>{unread}</span>}
              </Link>
            </>
          )}
          <button aria-expanded={mobileOpen} className="site-action inline-flex items-center justify-center text-2xl" onClick={() => setMobileOpen(true)} aria-label={tr("Open menu")}>
            <FiMenu />
          </button>
        </div>
      </header>
      <SearchPalette open={palette} onClose={() => setPalette(false)} />
      {mobileOpen && (
        <dialog ref={drawer} aria-label={tr("Menu")} onClose={() => setMobileOpen(false)} className="mobile-drawer">
          <div className="absolute inset-0 bg-black/40" onClick={() => drawer.current?.close()} />
          <aside className="absolute end-0 top-0 h-full w-[300px] max-w-[85vw] bg-white shadow-xl overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b">
              {currentUser ? (
                <div className="flex items-center gap-3 overflow-hidden">
                  <img className="w-10 h-10 rounded-full object-cover" src={avatar(currentUser)} alt="" />
                  <span className="font-medium truncate">{userName(currentUser)}</span>
                </div>
              ) : (
                <span className="font-semibold">{tr("Menu")}</span>
              )}
              <button onClick={() => drawer.current?.close()} className="site-action inline-flex items-center justify-center text-2xl" aria-label={tr("Close menu")}>
                <FiX />
              </button>
            </div>
            <details className="px-4 border-b">
              <summary>{tr("Region and language")}</summary>
              <PreferenceFields compact />
            </details>
            <form onSubmit={(e) => { submitSearch(e); drawer.current?.close(); }} className="p-4 grid gap-2" role="search">
              <select aria-label={tr("Search in")} className="form-input" value={searchTarget} onChange={e => setSearchTarget(e.target.value)}>
                {Object.keys(SEARCH_TARGETS).map(name => <option key={name} value={name}>{tr(name)}</option>)}
              </select>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                type="search" aria-label={tr("Search")} placeholder={tr("Search")}
                className="border rounded px-3 py-2 w-full"
              />
              <button className="btn-primary" aria-label={tr("Search")}><FiSearch aria-hidden="true" /></button>
            </form>
            <nav className="px-2 pb-6" onClick={(e) => e.target.closest("a") && drawer.current?.close()}>
              {getNavigation(currentUser).map((item) =>
                item.children ? (
                  <div key={item.id} className="py-2">
                    <p className="px-3 text-xs uppercase tracking-wide text-gray-600">{item.name}</p>
                    {item.children.map((c) => (
                      <Link key={c.path} to={c.path} className="block px-3 py-2 rounded hover:bg-gray-100 text-[#222]">
                        {c.name}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <Link key={item.id} to={item.path} className="block px-3 py-2 rounded hover:bg-gray-100 text-[#222]">
                    {item.name}
                  </Link>
                )
              )}
              <div className="border-t mt-2 pt-2">
                {currentUser ? (
                  <>
                    {userMenu.map((m) => (
                      <Link key={m.to} to={m.to} className="flex items-center px-3 py-2 rounded hover:bg-gray-100 text-[#222]">
                        {m.icon}
                        {m.label}
                      </Link>
                    ))}
                    {currentUser.role !== "admin" && (
                      <button onClick={() => { switchMode(); drawer.current?.close(); }} className="flex items-center px-3 py-2 w-full text-start">
                        <FiRepeat className="me-4 text-lg" />
                        {currentUser.isSeller ? tr("Switch to buying") : tr("Switch to selling")}
                      </button>
                    )}
                    <button onClick={() => { handleLogout(); drawer.current?.close(); }} className="flex items-center px-3 py-2 w-full text-start">
                      <FiLogOut className="me-4 text-lg" />
                      {tr("Log out")}
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="block px-3 py-2 text-[#222]">{tr("Sign in")}</Link>
                    <Link to="/signup" className="block px-3 py-2 text-fs-brand font-medium">{tr("Join FreelySlah")}</Link>
                  </>
                )}
              </div>
            </nav>
          </aside>
        </dialog>
      )}
    </>
  );
}

export default NavbarF;
