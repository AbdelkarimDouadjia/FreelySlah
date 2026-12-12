import { useRef, useContext, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GoSearch, GoPeople } from "react-icons/go";
import { RiNotification3Line } from "react-icons/ri";
import { IoIosArrowDown } from "react-icons/io";
import { BsBoxSeam, BsCart3 } from "react-icons/bs";
import { BiUser, BiMenu, BiX } from "react-icons/bi";
import {
  IoBriefcaseOutline,
  IoBagCheckOutline,
  IoCalendarOutline,
  IoChatbubbleOutline,
  IoSettingsOutline,
  IoLogOutOutline,
  IoWalletOutline,
  IoSwapHorizontalOutline,
  IoShieldCheckmarkOutline,
} from "react-icons/io5";
import { toast } from "react-toastify";
import PropTypes from "prop-types";
import Navigation, { getNavigation } from "./Navigation.jsx";
import useStickyMenu from "./useStickyMenu.js";
import LanguageSwitcher from "../LanguageSwitcher.jsx";
import { AuthContext } from "../../context/AuthContext.jsx";
import { useSocket } from "../../context/SocketContext.jsx";
import { useCart } from "../../context/CartContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { avatar, homePath, timeAgo, userName } from "../../utils/format";
import { t as tr } from "../../i18n";

const SEARCH_TARGETS = {
  Services: { path: "/findservice", icon: <IoBriefcaseOutline className="me-2" /> },
  Talent: { path: "/findtalent", icon: <GoPeople className="me-2" /> },
  Projects: { path: "/findjob", icon: <IoBriefcaseOutline className="me-2" /> },
  Products: { path: "/findproduct", icon: <BsBoxSeam className="me-2" /> },
};

const Logo = ({ to }) => (
  <Link className="cursor-pointer text-[#222] pe-2 flex items-center" to={to}>
    <span dir="ltr" className="whitespace-nowrap text-xl font-bold text-[#022C22] playfair-display-regular relative">
      {tr("freely")}{" "}
      <span className="!text-base z-10 relative text-[#022C22] -ms-[2px] dancing-script-regular bg-[#BEF264]">{tr("Slah")}</span>
    </span>
  </Link>
);
Logo.propTypes = { to: PropTypes.string };

function NavbarF() {
  const { currentUser, updateUser, logout } = useContext(AuthContext);
  const { notifications, unread, unreadMessages, markAllRead, markRead, clearAll } = useSocket();
  const cart = useCart();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawer = useRef(null);
  useEffect(() => {
    if (mobileOpen) drawer.current?.showModal();
  }, [mobileOpen]);
  const sticky = useStickyMenu(50);
  const [openDropdown, setOpenDropdown] = useState(null);
  const [search, setSearch] = useState("");
  const [searchTarget, setSearchTarget] = useState("Services");

  useEffect(() => {
    const close = (e) => {
      if (!e.target.closest(".dropdown")) setOpenDropdown(null);
    };
    const escape = e => {
      if (e.key === "Escape" && openDropdown) {
        document.querySelector(".dropdown button[aria-expanded=true]")?.focus();
        setOpenDropdown(null);
      }
    };
    document.addEventListener("keydown", escape);
    document.addEventListener("mousedown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, [openDropdown]);

  const toggle = (name) => setOpenDropdown((d) => (d === name ? null : name));

  const submitSearch = (e) => {
    e.preventDefault();
    const q = search.trim();
    navigate(`${SEARCH_TARGETS[searchTarget].path}${q ? `?search=${encodeURIComponent(q)}` : ""}`);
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
        { to: `/profile/${currentUser._id}`, icon: <BiUser className="me-4 text-xl" />, label: tr("My profile") },
        currentUser.isSeller
          ? { to: "/manageservices", icon: <IoBriefcaseOutline className="me-4 text-lg" />, label: tr("Manage services") }
          : { to: "/manageprojects", icon: <IoBriefcaseOutline className="me-4 text-lg" />, label: tr("Manage projects") },
        { to: "/orders", icon: <IoBagCheckOutline className="me-4 text-lg" />, label: tr("Orders") },
        { to: "/appointments", icon: <IoCalendarOutline className="me-4 text-lg" />, label: tr("Appointments") },
        { to: "/message", icon: <IoChatbubbleOutline className="me-4 text-lg" />, label: tr("Messages") },
        currentUser.isSeller && { to: "/wallet", icon: <IoWalletOutline className="me-4 text-lg" />, label: tr("Earnings") },
        currentUser.role === "admin" && {
          to: "/admin",
          icon: <IoShieldCheckmarkOutline className="me-4 text-lg" />,
          label: tr("Admin panel"),
        },
        { to: "/settings", icon: <IoSettingsOutline className="me-4 text-lg" />, label: tr("Settings") },
      ].filter(Boolean)
    : [];

  const iconBtn =
    "relative mx-[8px] text-[#6B7177] hover:text-[#1DBF73] py-[12px] dropdown flex items-center";
  const badge =
    "absolute top-0 -end-2 min-w-[18px] h-[18px] px-1 bg-[#ac2632] text-white rounded-full text-center text-[11px] leading-[18px]";

  const rightIcons = currentUser && (
    <>
      <Link to="/message" className={iconBtn} title={tr("Messages")}>
        <span className="sr-only">{tr("Messages")}</span>
        <IoChatbubbleOutline className="text-xl" />
        {unreadMessages > 0 && <span className={badge}>{unreadMessages > 99 ? "99+" : unreadMessages}</span>}
      </Link>
      <div className="relative dropdown">
        <button aria-expanded={openDropdown === "notifications"} onClick={() => toggle("notifications")} className={iconBtn} title={tr("Notifications")}>
          <span className="sr-only">{tr("Notifications")}</span>
          <RiNotification3Line className="text-xl" />
          {unread > 0 && <span className={badge}>{unread > 99 ? "99+" : unread}</span>}
        </button>
        {openDropdown === "notifications" && (
          <div className="absolute end-0 mt-1 w-[340px] max-w-[90vw] bg-white border border-gray-300 rounded-lg shadow-lg z-50 text-base text-[#333]">
            <div className="p-3 border-b border-gray-200 flex justify-between items-center">
              <h3 className="text-lg font-semibold">{tr("Notifications")}</h3>
              <div className="flex gap-3 text-sm">
                {unread > 0 && (
                  <button onClick={markAllRead} className="text-[#1DBF73] hover:text-[#159e63]">
                    {tr("Mark all read")}
                  </button>
                )}
                {notifications.length > 0 && (
                  <button onClick={clearAll} className="text-gray-500 hover:text-red-500">
                    {tr("Clear")}
                  </button>
                )}
              </div>
            </div>
            <ul className="max-h-[380px] overflow-y-auto">
              {notifications.length === 0 && <li className="p-6 text-center text-gray-500 text-sm">{tr("You're all caught up.")}</li>}
              {notifications.map((n) => (
                <li key={n._id}>
                <button type="button"
                  onClick={() => openNotification(n)}
                  className={`w-full text-start px-4 py-3 border-b border-gray-100 cursor-pointer hover:bg-gray-50 ${n.read ? "" : "bg-green-50"}`}
                >
                  <p className="font-semibold text-sm">{n.title}</p>
                  {n.message && <p className="text-sm text-gray-600 line-clamp-2">{n.message}</p>}
                  <p className="text-xs text-gray-400 mt-1">{timeAgo(n.createdAt)}</p>
                </button>
                </li>
              ))}
            </ul>
            <Link
              to="/notifications"
              onClick={() => setOpenDropdown(null)}
              className="block text-center text-sm py-2 text-[#1DBF73] hover:bg-gray-50"
            >
              {tr("See all notifications")}
            </Link>
          </div>
        )}
      </div>
    </>
  );

  const cartIcon = (!currentUser || !currentUser.isSeller) && (
    <Link to="/shopcart" className={iconBtn} title={tr("Cart")}>
      <BsCart3 className="text-xl" />
      {cart.count > 0 && <span className={badge}>{cart.count}</span>}
    </Link>
  );

  return (
    <>
      {/* Desktop */}
      <header
        className={`market-header bg-white border-[#E9E9E9] py-[12px] border-b px-0 max-[992px]:hidden text-[15px] text-[#6B7177] leading-[28px] transition-all duration-300 z-[99] ${
          sticky ? "sticky top-0 shadow-sm" : ""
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
            <LanguageSwitcher className="me-3" />
            <form role="search"
              onSubmit={submitSearch}
              className="hidden 2xl:flex items-center border border-gray-300 rounded-3xl me-4 bg-white"
            >
              <GoSearch className="text-[#222] text-[18px] mx-3" />
              <input
                type="search" aria-label={tr("Search")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr("Search")}
                className="outline-none bg-transparent w-[145px] text-[#333] py-[6px]"
              />
              <select aria-label={tr("Search in")} className="border-s ps-2 me-3 bg-white" value={searchTarget} onChange={e => setSearchTarget(e.target.value)}>
                {Object.keys(SEARCH_TARGETS).map(name => <option key={name} value={name}>{tr(name)}</option>)}
              </select>
            </form>

            {currentUser && !currentUser.isSeller && !currentUser.freelancerType && (
              <Link className="mx-[12px] text-[#222] font-medium" to="/become-seller">
                {tr("Become a Seller")}
              </Link>
            )}
            {cartIcon}
            {rightIcons}
            {!currentUser && (
              <>
                <Link className="mx-[12px] text-[#222] font-medium" to="/login">
                  {tr("Sign in")}
                </Link>
                <Link
                  className="text-[15px] py-[6px] px-[25px] rounded font-medium bg-[#5BBB7B] border-2 border-[#5BBB7B] text-white hover:bg-[#1F4B3F] hover:border-[#1F4B3F]"
                  to="/signup"
                >
                  {tr("Join")}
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
                  <span className="max-w-[140px] truncate">{userName(currentUser)}</span>
                  <IoIosArrowDown className={`${openDropdown === "user" ? "rotate-180" : ""} transition-all`} />
                </button>
                {openDropdown === "user" && (
                  <div className="absolute top-[50px] end-0 bg-white rounded-lg border border-gray-300 flex flex-col w-[260px] z-50 shadow-md">
                    <div className="flex items-center gap-3 p-4 border-b border-gray-200">
                      <img className="w-12 h-12 rounded-full object-cover" src={avatar(currentUser)} alt="" />
                      <div className="flex flex-col overflow-hidden">
                        <p className="font-medium text-gray-800 truncate text-lg">{userName(currentUser)}</p>
                        <p className="text-sm text-gray-500 truncate">{currentUser.email}</p>
                        <p className="text-xs text-[#1DBF73]">{currentUser.isSeller ? tr("Selling mode") : tr("Buying mode")}</p>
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
                          <IoSwapHorizontalOutline className="me-4 text-lg" />
                          <span>{currentUser.isSeller ? tr("Switch to buying") : tr("Switch to selling")}</span>
                        </button>
                      )}
                      <button
                        className="px-4 py-2.5 hover:bg-gray-100 flex items-center text-black text-base w-full text-start"
                        onClick={handleLogout}
                      >
                        <IoLogOutOutline className="me-4 text-lg" />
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
      <header className="min-[993px]:hidden sticky top-0 z-[99] bg-white border-b border-[#E9E9E9] px-4 py-2 flex items-center justify-between">
        <Logo to={homePath(currentUser)} />
        <div className="flex items-center">
          {cartIcon}
          {currentUser && (
            <>
              <Link to="/message" aria-label={[tr("Messages"), unreadMessages || ""].join(" ").trim()} className={iconBtn}>
                <IoChatbubbleOutline className="text-xl" />
                {unreadMessages > 0 && <span className={badge}>{unreadMessages}</span>}
              </Link>
              <Link to="/notifications" aria-label={[tr("Notifications"), unread || ""].join(" ").trim()} className={iconBtn}>
                <RiNotification3Line className="text-xl" />
                {unread > 0 && <span className={badge}>{unread}</span>}
              </Link>
            </>
          )}
          <button aria-expanded={mobileOpen} className="ms-3 text-2xl text-[#222]" onClick={() => setMobileOpen(true)} aria-label={tr("Open menu")}>
            <BiMenu />
          </button>
        </div>
      </header>
      {mobileOpen && (
        <dialog ref={drawer} aria-label={tr("Menu")} onClose={() => setMobileOpen(false)} className="mobile-drawer">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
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
              <button onClick={() => setMobileOpen(false)} className="text-2xl" aria-label={tr("Close menu")}>
                <BiX />
              </button>
            </div>
            <div className="px-4 pt-3">
              <LanguageSwitcher className="w-full" />
            </div>
            <form onSubmit={(e) => { submitSearch(e); setMobileOpen(false); }} className="p-4 grid gap-2">
              <select aria-label={tr("Search in")} className="form-input" value={searchTarget} onChange={e => setSearchTarget(e.target.value)}>
                {Object.keys(SEARCH_TARGETS).map(name => <option key={name} value={name}>{tr(name)}</option>)}
              </select>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                type="search" aria-label={tr("Search")} placeholder={tr("Search")}
                className="border rounded px-3 py-2 w-full"
              />
              <button className="btn-primary">{tr("Search")}</button>
            </form>
            <nav className="px-2 pb-6" onClick={(e) => e.target.closest("a") && setMobileOpen(false)}>
              {getNavigation(currentUser).map((item) =>
                item.children ? (
                  <div key={item.id} className="py-2">
                    <p className="px-3 text-xs uppercase tracking-wide text-gray-400">{item.name}</p>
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
                      <button onClick={() => { switchMode(); setMobileOpen(false); }} className="flex items-center px-3 py-2 w-full text-start">
                        <IoSwapHorizontalOutline className="me-4 text-lg" />
                        {currentUser.isSeller ? tr("Switch to buying") : tr("Switch to selling")}
                      </button>
                    )}
                    <button onClick={() => { handleLogout(); setMobileOpen(false); }} className="flex items-center px-3 py-2 w-full text-start">
                      <IoLogOutOutline className="me-4 text-lg" />
                      {tr("Log out")}
                    </button>
                  </>
                ) : (
                  <>
                    <Link to="/login" className="block px-3 py-2 text-[#222]">{tr("Sign in")}</Link>
                    <Link to="/signup" className="block px-3 py-2 text-[#1DBF73] font-medium">{tr("Join FreelySlah")}</Link>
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
