import { useRef } from "react";
import { Link } from "react-router-dom";
import LanguageSwitcher from "../LanguageSwitcher.jsx";
import { t } from "../../i18n";
import { Wordmark } from "../ui";
import { gsap, useGSAP, MOTION_OK } from "../../motion";

export default function Footer() {
  const scope = useRef(null);
  // The logo, set large, rises out of the footer's lower edge as you reach the end of the page.
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from(".footer-giant .wordmark", {
          yPercent: 60, opacity: 0, ease: "none",
          scrollTrigger: { trigger: scope.current, start: "top bottom", end: "bottom bottom", scrub: 0.6 },
        });
      });
      return () => mm.revert();
    },
    { scope }
  );
  return (
    <footer className="market-footer" ref={scope}>
      <div>
        <p className="market-footer-brand">{t("Freelancers, local professionals and makers in Algeria.")}</p>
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
      <div className="footer-giant" aria-hidden="true"><Wordmark inverse /></div>
      <p className="footer-legal" dir="ltr">© {new Date().getFullYear()} {t("FreelySlah")}</p>
    </footer>
  );
}
