// The site footer, in four levels: a closing statement, the site map by audience, the region
// preferences, and the brand closure. Every link goes to a page that exists; there are no social
// links or newsletter until real ones exist. The logo sits on a light plate so it keeps its
// original colours (it is never recoloured).
import { Fragment, useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight } from "react-icons/fi";
import { PreferenceFields } from "../Preferences.jsx";
import { t, N_ } from "../../i18n";
import { Wordmark } from "../ui";
import { gsap, useGSAP, MOTION_OK } from "../../motion";

const GROUPS = [
  {
    title: N_("For clients"),
    links: [
      [N_("Find human talent"), "/findtalent"],
      [N_("Explore AI agents"), "/agents"],
      [N_("Build a team"), "/createproject"],
      [N_("Find local services"), "/findservice?mode=onsite"],
      [N_("How it works"), "/#how"],
    ],
  },
  {
    title: N_("For professionals"),
    links: [
      [N_("Become a freelancer"), "/become-seller"],
      [N_("Publish a service"), "/createservice"],
      [N_("Find opportunities"), "/findjob"],
      [N_("Find a supervisor"), "/supervisors"],
    ],
  },
  {
    title: N_("Platform"),
    links: [
      [N_("Project studio"), "/#studio"],
      [N_("Team formation"), "/#how"],
      [N_("Collaborative workspace"), "/#workspace"],
      [N_("Trust and control"), "/#trust"],
      [N_("Availability by country"), "/#global"],
    ],
  },
  {
    title: N_("Company"),
    links: [
      [N_("About"), "/aboutus"],
      [N_("News"), "/news"],
      [N_("Contact and help"), "/contactus"],
    ],
  },
];

export default function Footer() {
  const scope = useRef(null);
  // the closing line writes itself in as the footer arrives; the wordmark rises onto its plate
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from(".ft-move span", {
          yPercent: 100, opacity: 0, stagger: 0.06, duration: 0.9, ease: "expo.out",
          scrollTrigger: { trigger: ".ft-close", start: "top 85%", once: true },
        });
        gsap.from(".ft-plate .wordmark", {
          yPercent: 45, ease: "none",
          scrollTrigger: { trigger: ".ft-plate", start: "top bottom", end: "bottom bottom", scrub: 0.6 },
        });
      });
      return () => mm.revert();
    },
    { scope }
  );
  const move = t("What's your next move?").split(" ");
  return (
    <footer className="ft" ref={scope}>
      <div className="ft-close">
        <h2 className="ft-move" aria-label={t("What's your next move?")}>
          {move.map((w, i) => <Fragment key={i}>{i > 0 && " "}<span aria-hidden="true">{w}</span></Fragment>)}
        </h2>
        <div className="ft-close-actions">
          <Link className="btn-lime" to="/createproject">{t("Start with an idea")} <FiArrowUpRight aria-hidden="true" /></Link>
          <Link className="ft-quiet" to="/become-seller">{t("Or offer your skills")}</Link>
        </div>
      </div>

      <nav className="ft-map" aria-label={t("Site map")}>
        {GROUPS.map((g) => (
          <div key={g.title}>
            <h3>{t(g.title)}</h3>
            <ul>
              {g.links.map(([label, to]) => (
                <li key={label}><Link to={to}>{t(label)}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <section className="ft-prefs" aria-labelledby="ft-prefs-title">
        <h3 id="ft-prefs-title">{t("Region and language")}</h3>
        <PreferenceFields />
      </section>

      <div className="ft-plate">
        <Link to="/" aria-label={t("FreelySlah home")} className="ft-mark"><Wordmark /></Link>
        <p>
          <span dir="ltr">© {new Date().getFullYear()} {t("FreelySlah")}</span>
          <span>{t("Payments run in test mode in this version.")}</span>
        </p>
      </div>
    </footer>
  );
}
