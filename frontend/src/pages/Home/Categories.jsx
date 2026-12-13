import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiCode, FiPenTool, FiMusic, FiBriefcase, FiFeather, FiSun } from "react-icons/fi";
import { useReveal } from "../../motion";
import { t, N_ } from "../../i18n";

// The category names are the API's own values, so they stay in English in the URL.
const items = [
  [N_("Graphics & Design"), FiPenTool, N_("Logos, brand identity, illustration")],
  [N_("Programming & Tech"), FiCode, N_("Websites, apps, online stores")],
  [N_("Writing & Translation"), FiFeather, N_("Articles, translation, proofreading")],
  [N_("Music & Audio"), FiMusic, N_("Voice-over, mixing, jingles")],
  [N_("Business"), FiBriefcase, N_("Plans, accounting, market research")],
  [N_("Lifestyle"), FiSun, N_("Coaching, cooking, wellbeing")],
];

/** An index of trades: one row each, the highlighter sweeps across the row you point at. */
export default function Categories() {
  const scope = useRef(null);
  useReveal(scope);
  return (
    <section className="trade-index" ref={scope}>
      <div className="home-head" data-reveal>
        <h2>{t("Popular Categories")}</h2>
        <Link to="/findservice">{t("Browse services")} <FiArrowUpRight aria-hidden="true" /></Link>
      </div>
      <nav aria-label={t("Popular Categories")}>
        {items.map(([name, Icon, hint]) => (
          <Link key={name} to={`/findservice?category=${encodeURIComponent(name)}`} data-reveal>
            <span className="trade-icon"><Icon aria-hidden="true" /></span>
            <span className="trade-name">{t(name)}</span>
            <span className="trade-hint">{t(hint)}</span>
            <FiArrowUpRight className="trade-go" aria-hidden="true" />
          </Link>
        ))}
      </nav>
    </section>
  );
}
