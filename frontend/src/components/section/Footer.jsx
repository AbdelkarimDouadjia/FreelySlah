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
      [N_("Contact and help"), "/contactus"],
    ],
  },
];

export default function Footer() {
  const scope = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(scope);
      const tl = gsap.timeline({
        scrollTrigger: { trigger: scope.current, start: "top 94%", toggleActions: "restart none none reverse" },
      });
      tl.from(q(".flight-lines path"), {strokeDashoffset: 1, stagger: .045, ease:"power2.inOut", duration:1.55})
        .from(q(".paper-plane"), {x:-176, y:96, rotation:26, opacity:0, duration:1.35, svgOrigin:"402 92", ease:"power3.out"}, .6);
    });
    return () => mm.revert();
  }, {scope});

  return (
    <footer className="closing" ref={scope}>
      <div className="flight">
        <div>
          <h2>{t("What's your next move?")}</h2>
          <div className="flight-actions">
            <Link className="btn-lime" to="/createproject">{t("Start with an idea")} <FiArrowUpRight aria-hidden="true" /></Link>
            <Link to="/become-seller">{t("Or offer your skills")}</Link>
          </div>
        </div>
        <svg className="flight-art" viewBox="0 0 540 260" aria-hidden="true">
          <g className="flight-lines" fill="none" stroke="currentColor">
            {Array.from({ length: 14 }, (_, i) =>
              <path key={i} pathLength="1" strokeDasharray="1" d={`M-12 ${259 + i * 6} C100 ${40+i*10} 280 ${274+i*3} 257 ${131+i*3} C235 ${10+i*4} ${40+i*7} ${194-i*5} 222 ${187-i*3} Q319 ${184-i*2} 390 99`}/>
            )}
          </g>
          <g className="paper-plane" fill="var(--lime)" stroke="var(--forest)" strokeLinejoin="round" strokeWidth="3">
            <path d="M325 54 512 15 426 161 391 96Z"/>
            <path d="m391 96-3 44 31-20 93-105Z" fill="#86bf45"/>
            <path d="M512 15 391 96l-3 44 30-45Z" fill="#f3ffd9"/>
          </g>
        </svg>
      </div>
      <div className="closing-index">
        <div className="closing-sign">
          <Link to="/"><Wordmark /></Link>
          <button type="button" onClick={()=>{
            Array.from(document.querySelectorAll(".studio-brand")).find(link => link.getClientRects().length)?.focus({preventScroll:true});
            window.scrollTo({top:0,behavior:window.matchMedia(MOTION_OK).matches?"smooth":"instant"});
          }}><FiArrowUp aria-hidden="true"/>{t("Back to top")}</button>
        </div>
        <nav aria-label={t("Site map")}>
          {GROUPS.map(g => <div key={g.title}>
            <h3>{t(g.title)}</h3>
            <ul>{g.links.map(([label, to]) => <li key={label}><Link to={to}>{t(label)}</Link></li>)}</ul>
          </div>)}
        </nav>
      </div>
      <section className="closing-region" aria-labelledby="region-title">
        <h3 id="region-title"><FiGlobe aria-hidden="true"/>{t("Region and language")}</h3>
        <PreferenceFields />
      </section>
      <div className="closing-legal">
        <span dir="ltr">© {new Date().getFullYear()} {t("FreelySlah")}</span>
        <span>{t("Payments run in test mode in this version.")}</span>
      </div>
    </footer>
  );
}
