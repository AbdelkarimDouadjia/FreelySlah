import { NavLink, useLocation } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { FiChevronDown } from "react-icons/fi";
import PropTypes from "prop-types";
import CategoryMenu from "./CategoryMenu.jsx";
import { t } from "../../i18n";


export const getNavigation = (user) => {
  if (!user) {
    return [
      { id: "categories", name: t("Categories"), path: "/services", mega: true },
      { id: 1, name: t("Find talent"), path: "/findtalent" },
      { id: 2, name: t("AI agents"), path: "/agents" },
      {
        id: 4,
        name: t("Explore"),
        children: [
          { name: t("Find services"), path: "/findservice" },
          { name: t("Services near you"), path: "/findservice?mode=onsite" },
          { name: t("Find a supervisor"), path: "/supervisors" },
          { name: t("Find projects"), path: "/findjob" },
          { name: t("Shop products"), path: "/findproduct" },
          { name: t("How it works"), path: "/#how" },
        ],
      },
    ];
  }
  const admin = user.role === "admin" ? [{ id: 9, name: t("Admin"), path: "/admin" }] : [];
  if (user.isSeller) {
    return [
      {
        id: 1,
        name: t("Find Work"),
        children: [
          { name: t("Browse projects"), path: "/findjob" },
          { name: t("Saved projects"), path: "/savedprojects" },
          { name: t("My proposals"), path: "/proposals" },
        ],
      },
      {
        id: 2,
        name: t("My Business"),
        children: [
          { name: t("My services"), path: "/manageservices" },
          { name: t("Create a service"), path: "/createservice" },
          { name: t("My products"), path: "/manageproducts" },
          { name: t("My store"), path: `/store/${user._id}` },
          { name: t("Public profile"), path: `/profile/${user._id}` },
        ],
      },
      { id: 3, name: t("Orders"), path: "/orders" },
      { id: 4, name: t("Earnings"), path: "/wallet" },
      { id: 5, name: t("Messages"), path: "/message", inHeader: false },
      ...admin,
    ];
  }
  return [
    { id: "categories", name: t("Categories"), path: "/services", mega: true },
    {
      id: 1,
      name: t("Projects"),
      children: [
        { name: t("Post a project"), path: "/createproject" },
        { name: t("My projects"), path: "/manageprojects" },
        { name: t("Find talent"), path: "/findtalent" },
        { name: t("Explore AI agents"), path: "/agents" },
        { name: t("Find a supervisor"), path: "/supervisors" },
        { name: t("Find services"), path: "/findservice" },
      ],
    },
    {
      id: 2,
      name: t("Shop"),
      children: [
        { name: t("Browse products"), path: "/findproduct" },
        { name: t("My cart"), path: "/shopcart" },
        { name: t("Saved"), path: "/saved" },
      ],
    },
    { id: 3, name: t("Orders"), path: "/orders" },
    // the header already shows messages as an icon with its unread count
    { id: 4, name: t("Messages"), path: "/message", inHeader: false },
    ...admin,
  ];
};

const Navigation = ({ user }) => {
  const [open, setOpen] = useState(null);
  const { pathname, search } = useLocation();
  const timer = useRef(null);
  useEffect(() => setOpen(null), [pathname, search]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // With a mouse, menus also open on hover; touch and keyboard keep the click/Enter behaviour
  const hoverable = () => window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const enter = (id) => {
    if (!hoverable()) return;
    clearTimeout(timer.current);
    setOpen(id);
  };
  const leave = () => {
    if (!hoverable()) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(null), 160);
  };
  return (
    <ul className="market-nav" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setOpen(null);
    }} onKeyDown={e => {
      if (e.key === "Escape" && open) {
        e.currentTarget.querySelector('[aria-expanded="true"]')?.focus();
        setOpen(null);
      }
    }}>
      {getNavigation(user).filter(item => item.inHeader !== false).map(item => (
        <li key={item.id} className={item.mega ? "has-mega" : undefined} onMouseEnter={item.children || item.mega ? () => enter(item.id) : undefined} onMouseLeave={item.children || item.mega ? leave : undefined}>
          {item.children || item.mega ? (
            <>
              <button type="button" aria-expanded={open === item.id}
                onClick={() => setOpen(open === item.id ? null : item.id)}>
                {item.name} <FiChevronDown aria-hidden="true" />
              </button>
              {open === item.id && item.mega && <CategoryMenu onNavigate={() => setOpen(null)} />}
              {open === item.id && item.children && (
                <ul className="nav-pop">
                  {item.children.map(child => (
                    <li key={child.path}>
                      <NavLink to={child.path} onClick={() => setOpen(null)}>{child.name}</NavLink>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : <NavLink to={item.path} onClick={() => setOpen(null)}>{item.name}</NavLink>}
        </li>
      ))}
    </ul>
  );
};
Navigation.propTypes = { user: PropTypes.object };
export default Navigation;
