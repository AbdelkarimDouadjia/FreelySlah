import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiMapPin, FiCalendar, FiStar } from "react-icons/fi";
import { useReveal } from "../../motion";
import { t } from "../../i18n";

/** Local professionals: the part of FreelySlah that comes to your door. */
export default function Services() {
  const scope = useRef(null);
  useReveal(scope);
  return (
    <section className="local-band" ref={scope}>
      <div className="local-copy">
        <h2 data-reveal>{t("Find a local professional")}</h2>
        <p data-reveal>{t("Compare services, prices and travel areas before booking.")}</p>
        <ul data-reveal>
          <li><FiMapPin aria-hidden="true" />{t("See who travels to your area")}</li>
          <li><FiCalendar aria-hidden="true" />{t("Pick a time that suits you")}</li>
          <li><FiStar aria-hidden="true" />{t("Read reviews from earlier clients")}</li>
        </ul>
        <Link data-reveal className="btn-lime" to="/findservice?mode=onsite">{t("Browse services")} <FiArrowUpRight aria-hidden="true" /></Link>
      </div>
      <img data-reveal loading="lazy" src="/images/sevice.jpg" alt="" width="1062" height="1028" />
    </section>
  );
}
