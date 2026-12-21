import { useContext } from "react";
import { Link } from "react-router-dom";
import { FiArrowRight } from "react-icons/fi";
import { AuthContext } from "../../context/AuthContext.jsx";
import { homePath } from "../../utils/format";
import { t } from "../../i18n";
import "../Company/company.css";

const NotFound = () => {
  const { currentUser } = useContext(AuthContext);
  return (
    <div className="co nf">
      <div className="co-wrap" style={{ display: "grid", justifyItems: "center" }}>
        <p className="nf-digits" aria-hidden="true">
          <span>4</span>
          <span className="nf-zero"><i /><b /></span>
          <span>4</span>
        </p>
        <h1>{t("Page not found")}</h1>
        <p className="co-lede">{t("The page you are looking for doesn't exist or was moved.")}</p>
        <div className="co-hero-actions" style={{ justifyContent: "center" }}>
          <Link to={homePath(currentUser)} className="co-btn">{t("Back to home")}<FiArrowRight aria-hidden="true" /></Link>
          <Link to="/help" className="co-btn is-light">{t("Help centre")}</Link>
        </div>
        <nav className="nf-links" aria-label={t("Popular pages")}>
          <Link to="/findtalent"><b>{t("Find talent")}<FiArrowRight aria-hidden="true" /></b><span>{t("Freelancers by skill and wilaya")}</span></Link>
          <Link to="/createproject"><b>{t("Start a project")}<FiArrowRight aria-hidden="true" /></b><span>{t("Get a team of people and agents")}</span></Link>
          <Link to="/findservice"><b>{t("Find services")}<FiArrowRight aria-hidden="true" /></b><span>{t("Fixed prices, online or on site")}</span></Link>
        </nav>
      </div>
    </div>
  );
};

export default NotFound;
