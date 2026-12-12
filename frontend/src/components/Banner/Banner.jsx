import { useContext, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { GoSearch } from "react-icons/go";
import { AuthContext } from "../../context/AuthContext.jsx";
import { homePath } from "../../utils/format";
import { t } from "../../i18n";

export default function Banner() {
  const { currentUser } = useContext(AuthContext);
  const [target, setTarget] = useState("/findservice");
  const navigate = useNavigate();
  return (
    <section className="market-hero">
      <div>
        <h1>{t("Find the right people")} <em>{t("for your project.")}</em></h1>
        <p>{t("Describe your idea, compare professionals and build a team within your budget.")}</p>
        <form role="search" aria-label={t("Browse the marketplace")} onSubmit={event => {
          event.preventDefault();
          const query = event.currentTarget.elements.query.value.trim();
          navigate(query ? target + "?search=" + encodeURIComponent(query) : target);
        }}>
          <select aria-label={t("Search in")} value={target} onChange={event => setTarget(event.target.value)}>
            <option value="/findservice">{t("Services")}</option>
            <option value="/findtalent">{t("Talent")}</option>
            <option value="/findproduct">{t("Products")}</option>
            <option value="/findjob">{t("Projects")}</option>
          </select>
          <input type="search" name="query" aria-label={t("Search")} placeholder={t("Search…")} />
          <button aria-label={t("Search")}><GoSearch /></button>
        </form>
        <div className="hero-links">
          <Link to={currentUser ? homePath(currentUser) : "/signup"}>{currentUser ? t("Go to dashboard") : t("Get Started")}</Link>
          <Link to="/findservice">{t("Browse services")}</Link>
          <Link to="/findservice?mode=onsite">{t("Find a local professional")}</Link>
        </div>
      </div>
      <div className="hero-art">
        <img src="/images/banner.png" alt="" fetchPriority="high" />
      </div>
    </section>
  );
}
