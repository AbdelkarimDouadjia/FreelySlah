// The settings shell: who you are at the top, grouped sections on the side, the section on the right.
import { useContext } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { FiArrowUpRight, FiShield } from "react-icons/fi";
import Sidebar, { SECTIONS } from "./components/Sidebar";
import { AuthContext } from "../../context/AuthContext";
import { avatar, userName } from "../../utils/format";
import { t } from "../../i18n";
import "./settings.css";

const Settings = () => {
  const { currentUser } = useContext(AuthContext);
  const { pathname } = useLocation();
  const all = SECTIONS.flatMap((g) => g.items);
  const current = all.find((i) => pathname.startsWith(i.to)) || all[0];

  return (
    <div className="st-page">
      <header className="st-hero">
        <img className="st-avatar" src={avatar(currentUser)} alt="" width="64" height="64" />
        <div className="st-who">
          <p className="st-eyebrow">{t("Account settings")}</p>
          <h1>{t("Settings")}</h1>
          <p className="st-sub">
            <span><bdi>{userName(currentUser)}</bdi></span>
            {currentUser?.email && <span>{currentUser.email}</span>}
            {currentUser?.isIdVerified && (
              <span className="st-verified"><FiShield aria-hidden="true" />{t("Identity verified")}</span>
            )}
          </p>
        </div>
        <Link className="st-public" to={`/profile/${currentUser?._id}`}>
          {t("View public profile")} <FiArrowUpRight aria-hidden="true" />
        </Link>
      </header>
      <div className="st-grid">
        <Sidebar />
        <section className="st-main" aria-label={t(current.label)}>
          <Outlet />
        </section>
      </div>
    </div>
  );
};

export default Settings;
