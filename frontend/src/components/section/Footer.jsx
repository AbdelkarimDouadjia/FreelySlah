import { Link } from "react-router-dom";
import LanguageSwitcher from "../LanguageSwitcher.jsx";
import { t } from "../../i18n";
import { Wordmark } from "../ui";

export default function Footer() {
  return (
    <footer className="market-footer">
      <div>
        <strong className="market-footer-brand"><Wordmark inverse /> <small dir="ltr">© {new Date().getFullYear()}</small></strong>
        <nav aria-label={t("Explore")}>
          <Link to="/findservice">{t("Find services")}</Link>
          <Link to="/findtalent">{t("Find talent")}</Link>
          <Link to="/supervisors">{t("Find a supervisor")}</Link>
          <Link to="/findjob">{t("Find projects")}</Link>
          <Link to="/findproduct">{t("Shop products")}</Link>
        </nav>
        <nav aria-label={t("Support")}>
          <Link to="/aboutus">{t("About")}</Link>
          <Link to="/news">{t("News")}</Link>
          <Link to="/contactus">{t("Help & Support")}</Link>
        </nav>
        <LanguageSwitcher className="text-gray-900" />
      </div>
    </footer>
  );
}
