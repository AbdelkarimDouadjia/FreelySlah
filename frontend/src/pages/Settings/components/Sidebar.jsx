// Settings navigation, grouped the way people look for things: who I am, my money, my work.
import { NavLink } from "react-router-dom";
import {
  FiAward,
  FiCalendar,
  FiCreditCard,
  FiDollarSign,
  FiLock,
  FiMail,
  FiSliders,
  FiUser,
  FiUsers,
} from "react-icons/fi";
import { t, N_ } from "../../../i18n";

export const SECTIONS = [
  {
    title: N_("Account"),
    items: [
      { to: "/settings/contact-info", label: N_("Contact Info"), hint: N_("Name, email, phone, address"), icon: FiMail },
      { to: "/settings/profile-settings", label: N_("Profile Settings"), hint: N_("Identity, level, linked accounts"), icon: FiSliders },
      { to: "/editmyprofile", label: N_("My Profile"), hint: N_("What clients see"), icon: FiUser },
      { to: "/settings/password-security", label: N_("Password & Security"), hint: N_("Password, sessions, account"), icon: FiLock },
    ],
  },
  {
    title: N_("Money"),
    items: [
      { to: "/settings/billing-payments", label: N_("Billing & Payments"), hint: N_("How you pay, receipts"), icon: FiCreditCard },
      { to: "/settings/get-paid", label: N_("Get Paid"), hint: N_("Balance and payout method"), icon: FiDollarSign },
    ],
  },
  {
    title: N_("Work"),
    items: [
      { to: "/settings/availability", label: N_("Availability"), hint: N_("Hours, start date, time off"), icon: FiCalendar },
      { to: "/settings/supervisor", label: N_("Supervisor profile"), hint: N_("Coordinate other people's work"), icon: FiUsers },
      { to: "/settings/credentials", label: N_("Credentials"), hint: N_("Diplomas and licences"), icon: FiAward },
    ],
  },
];

const Sidebar = () => (
  <aside className="st-side">
    <nav aria-label={t("Settings")}>
      {SECTIONS.map((group) => (
        <div className="st-group" key={group.title}>
          <h2>{t(group.title)}</h2>
          <ul>
            {group.items.map(({ to, label, hint, icon: Icon }) => (
              <li key={to}>
                <NavLink to={to} className={({ isActive }) => `st-link${isActive ? " is-active" : ""}`}>
                  <span className="st-link-icon"><Icon aria-hidden="true" /></span>
                  <span className="st-link-text">
                    <b>{t(label)}</b>
                    <small>{t(hint)}</small>
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  </aside>
);

export default Sidebar;
