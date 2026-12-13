import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FiArrowUpRight, FiSearch, FiPlus, FiCheck } from "react-icons/fi";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import Mosaic from "../Mosaic.jsx";
import { t } from "../../i18n";

// Each example role sits on a corner tile of the mosaic; choosing it lights that tile.
const ROLES = [
  { key: "Ceramic artist", tile: 5, at: "ne" },
  { key: "Photographer", tile: 30, at: "sw" },
  { key: "Web designer", tile: 35, at: "se" },
];

export default function Banner() {
  const [target, setTarget] = useState("/findservice");
  const [chosen, setChosen] = useState([]);
  const navigate = useNavigate();
  const scope = useRef(null);
  const toggle = (tile) => setChosen((old) => (old.includes(tile) ? old.filter((x) => x !== tile) : [...old, tile]));

  // The page's one orchestrated moment: the headline tightens from a light, wide cut into the heavy,
  // condensed one while the mosaic lays itself out (Mosaic runs its own half of the timeline).
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.timeline({ defaults: { ease: "expo.out" } })
          .from(".hero-line", { "--w": 100, "--g": 250, yPercent: 40, opacity: 0, duration: 1.4, stagger: 0.14 })
          .from(".hero-copy > :not(h1)", { y: 18, opacity: 0, duration: 0.8, stagger: 0.08 }, 0.6)
          .fromTo(".hero-role", { scale: 0, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.6, ease: "back.out(2.4)", stagger: 0.12 }, 1.2);
      });
      return () => mm.revert();
    },
    { scope }
  );

  const done = chosen.length === ROLES.length;
  return (
    <section className="hero" ref={scope}>
      <div className="hero-copy">
        <h1>
          <span className="hero-line">{t("Big ideas.")}</span>
          <span className="hero-line">{t("Right people.")}</span>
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
          <button aria-label={t("Search")}><FiSearch /></button>
        </form>
        <div className="hero-links">
          <Link to="/createproject">{t("Post a project")} <FiArrowUpRight aria-hidden="true" /></Link>
          <Link to="/findservice?mode=onsite">{t("Find a local professional")} <FiArrowUpRight aria-hidden="true" /></Link>
        </div>
      </div>

      <div className="hero-art">
        <Mosaic lit={chosen} />
        {ROLES.map((r) => (
          <button key={r.tile} type="button" className={`hero-role at-${r.at}`} aria-pressed={chosen.includes(r.tile)} onClick={() => toggle(r.tile)}>
            {chosen.includes(r.tile) ? <FiCheck aria-hidden="true" /> : <FiPlus aria-hidden="true" />}
            {t(r.key)}
          </button>
        ))}
        <p className="hero-caption" aria-live="polite">
          {done ? t("Example team") : t("Try building a team")} <bdi>{chosen.length}/{ROLES.length}</bdi>
        </p>
      </div>
    </section>
  );
}
