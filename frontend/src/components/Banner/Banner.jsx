import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiArrowUpRight, FiSearch } from "react-icons/fi";
import TeamStage from "../TeamStage.jsx";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";

// What people come for, each a real route. Shown under the search as quick starts.
const STARTS = [
  [N_("Logo design"), "/findservice?search=logo"],
  [N_("Web development"), "/findservice?search=web"],
  [N_("Services at home"), "/findservice?mode=onsite"],
  [N_("Translation"), "/findservice?category=Writing%20%26%20Translation"],
];

export default function Banner() {
  const [target, setTarget] = useState("/findservice");
  const navigate = useNavigate();
  const scope = useRef(null);

  // The page's opening: the headline rises line by line, then the logo's lime highlighter is
  // drawn under "Right people." - the same gesture as the block behind "Slah".
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.timeline({ defaults: { ease: "expo.out" } })
          .from(".hero-line > span", { yPercent: 105, duration: 1.1, stagger: 0.12 })
          .fromTo(".hero h1 .hl", { "--hl": "0%" }, { "--hl": "100%", duration: 0.7, ease: "power2.inOut" }, 0.75)
          .from(".hero-copy > :not(h1)", { y: 16, opacity: 0, duration: 0.8, stagger: 0.08 }, 0.5);
      });
      return () => mm.revert();
    },
    { scope }
  );

  return (
    <section className="hero" ref={scope}>
      <div className="hero-copy">
        <h1>
          <span className="hero-line"><span>{t("Big ideas.")}</span></span>
          <span className="hero-line"><span><span className="hl">{t("Right people.")}</span></span></span>
        </h1>
        <p>{t("Find freelancers, local experts and makers in Algeria. Hire one person or put together a whole team.")}</p>
        <form
          role="search"
          aria-label={t("Browse the marketplace")}
          onSubmit={(event) => {
            event.preventDefault();
            const q = event.currentTarget.elements.query.value.trim();
            navigate(q ? target + "?search=" + encodeURIComponent(q) : target);
          }}
        >
          <select aria-label={t("Search in")} value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="/findservice">{t("Services")}</option>
            <option value="/findtalent">{t("Talent")}</option>
            <option value="/findproduct">{t("Products")}</option>
            <option value="/findjob">{t("Projects")}</option>
          </select>
          <input type="search" name="query" aria-label={t("Search")} placeholder={t("What do you need?")} />
          <button aria-label={t("Search")}><FiSearch aria-hidden="true" /></button>
        </form>
        <nav className="hero-starts" aria-label={t("Popular searches")}>
          {STARTS.map(([label, to]) => (
            <Link key={to} to={to}>{t(label)}</Link>
          ))}
        </nav>
        <div className="hero-links">
          <Link className="btn-lime" to="/createproject">{t("Post a project")} <FiArrowUpRight aria-hidden="true" /></Link>
          <Link className="hero-link" to="/findservice?mode=onsite">{t("Find a local professional")} <FiArrowUpRight aria-hidden="true" /></Link>
        </div>
      </div>
      <TeamStage />
    </section>
  );
}
