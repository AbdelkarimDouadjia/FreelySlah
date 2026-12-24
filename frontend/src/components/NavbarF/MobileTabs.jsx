import PropTypes from "prop-types";
import { NavLink, useLocation } from "react-router-dom";
import { FiBriefcase, FiGrid, FiHeart, FiHome, FiMessageCircle, FiPlus, FiSearch, FiShoppingBag, FiUser } from "react-icons/fi";
import { homePath } from "../../utils/format";
import { t } from "../../i18n";

// Pages where one action matters and a second bar would be in the way
const HIDDEN = /^\/(message\/.+|checkout\/|shopcheckout|payment\/|admin)/;

/** The phone's bottom bar: the five places people go to most, always under the thumb. */
export default function MobileTabs({ user, unread, onSearch }) {
  const { pathname } = useLocation();
  if (HIDDEN.test(pathname)) return null;
  const home = { to: user ? homePath(user) : "/", icon: <FiHome />, label: t("Home"), end: true };
  const messages = { to: "/message", icon: <FiMessageCircle />, label: t("Messages"), count: unread };
  const tabs = !user
    ? [home, { to: "/services", icon: <FiGrid />, label: t("Categories") }, { search: true, icon: <FiSearch />, label: t("Search") }, { to: "/saved", icon: <FiHeart />, label: t("Saved") }, { to: "/login", icon: <FiUser />, label: t("Sign in") }]
    : user.isSeller
      ? [home, { to: "/findjob", icon: <FiBriefcase />, label: t("Projects") }, { to: "/createservice", icon: <FiPlus />, label: t("Publish"), name: t("New service"), main: true }, messages, { to: "/orders", icon: <FiShoppingBag />, label: t("Orders") }]
      : [home, { to: "/services", icon: <FiGrid />, label: t("Categories") }, { to: "/createproject", icon: <FiPlus />, label: t("Publish"), name: t("New project"), main: true }, messages, { to: "/orders", icon: <FiShoppingBag />, label: t("Orders") }];
  return (
    <nav className="m-tabs" aria-label={t("Quick navigation")}>
      {tabs.map(({ to, icon, label, name, end, main, search, count }) => {
        const body = <><span className="m-tab-icon" aria-hidden="true">{icon}</span><span>{label}</span></>;
        return search ? (
          <button key={label} type="button" onClick={onSearch}>{body}</button>
        ) : (
          <NavLink key={label} to={to} end={end} className={main ? "is-main" : ""} aria-label={count > 0 ? `${label} ${count}` : name && `${label}: ${name}`}>
            {body}{count > 0 && <span className="nt-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span>}
          </NavLink>
        );
      })}
    </nav>
  );
}
MobileTabs.propTypes = { user: PropTypes.object, unread: PropTypes.number, onSearch: PropTypes.func.isRequired };
