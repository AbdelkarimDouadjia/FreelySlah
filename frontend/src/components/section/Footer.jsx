import useSiteInfo from "../../hooks/useSiteInfo";
import PropTypes from "prop-types";
import "./closing.css";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiArrowUp, FiGlobe } from "react-icons/fi";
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
      [N_("Shop products"), "/findproduct"],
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
      [N_("Help centre"), "/help"],
      [N_("Contact us"), "/contactus"],
      [N_("Terms of use"), "/terms"],
      [N_("Privacy policy"), "/privacy"],
    ],
  },
];

const PREVIEW_LINKS = [
  [N_("Brand film"), "#film"], [N_("People and agents"), "#ways"], [N_("Project studio"), "#studio"],
  [N_("How it works"), "#how"], [N_("Collaborative workspace"), "#workspace"],
  [N_("Availability by country"), "#global"], [N_("Trust and control"), "#trust"],
];

function toTop() {
  const logo = Array.from(document.querySelectorAll(".studio-brand")).find(link => link.getClientRects().length);
  logo?.focus({preventScroll:true});
  window.scrollTo({top:0, behavior:window.matchMedia(MOTION_OK).matches ? "smooth" : "instant"});
}

/** Says plainly what kind of site this is, so nobody takes sample profiles for real people. */
function VersionNote() {
  const { demo } = useSiteInfo();
  return demo ? t("Demo version: sample profiles and listings, simulated payments.") : t("Payments run in test mode in this version.");
}

export default function Footer({ showcase = false }) {
  const scope = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(scope);
      const tl = gsap.timeline({
        scrollTrigger:{trigger:q(".closing-call")[0], start:"top 99%",end:"center 55%",scrub:.38},
      });
      tl.from(q(".closing-print"), {
        yPercent:75, rotation:index => (2-index)*9, xPercent:index => (2-index)*49,
        scale:.78, stagger:.06, duration:.8, ease:"power2.out",
      }).from(q(".closing-type"), { yPercent:14, duration:.7, ease:"power1.out" },0);
    });
    return () => mm.revert();
  }, {scope});

  return (
    <footer className="closing" ref={scope}>
      <div className="closing-call">
        <div className="closing-type">
          <h2>{t("What’s your next idea?")}</h2>
          <div className="closing-actions">
            {showcase ? <a href="#studio">{t("Try the studio")} <FiArrowUpRight aria-hidden="true" /></a> : <>
              <Link to="/createproject">{t("Start a project")} <FiArrowUpRight aria-hidden="true" /></Link>
              <Link to="/become-seller">{t("Or offer your skills")}</Link>
            </>}
          </div>
        </div>
        <div className="closing-art" aria-hidden="true">
          {["tailor-hands","courier","remote","chef","painter"].map((item,i) => (
            <div className="closing-print" key={item} style={{ "--place": i-2 }}>
              <img src={`/scenes/${item}.webp`} width="1280" height="720" loading="lazy" alt="" />
            </div>
          ))}
        </div>
      </div>
      <div className="closing-base">
        <div className="closing-index">
          <div className="closing-sign">
            {showcase ? <a href="#content"><Wordmark /></a> : <Link to="/"><Wordmark /></Link>}
            <button type="button" onClick={toTop}><FiArrowUp aria-hidden="true" />{t("Back to top")}</button>
          </div>
          {showcase ? (
            <nav aria-label={t("Site map")} className="closing-tour">
              {PREVIEW_LINKS.map(([label,anchor]) => <a key={anchor} href={anchor}>{t(label)}</a>)}
            </nav>
          ) : (
            <nav aria-label={t("Site map")}>
              {GROUPS.map(g => <div key={g.title}>
                <h3>{t(g.title)}</h3>
                <ul>{g.links.map(([label,to]) => <li key={label}><Link to={to}>{t(label)}</Link></li>)}</ul>
              </div>)}
            </nav>
          )}
        </div>
        {!showcase && <section className="closing-region" aria-labelledby="region-title">
          <h3 id="region-title"><FiGlobe aria-hidden="true" />{t("Region and language")}</h3>
          <PreferenceFields />
        </section>}
        <div className="closing-legal">
          <span dir="ltr">© {new Date().getFullYear()} {t("FreelySlah")}</span>
          <span>{showcase ? t("Interactive preview. No accounts or payments.") : <VersionNote />}</span>
        </div>
      </div>
    </footer>
  );
}

Footer.propTypes = { showcase: PropTypes.bool };
