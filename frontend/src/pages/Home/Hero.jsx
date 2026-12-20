import { useRef } from "react";
import { FiArrowDown, FiArrowUpRight } from "react-icons/fi";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { t } from "../../i18n";

// Two interlocking pleated discs. Their folds echo the blades of the film iris.
function Folds() {
  return (
    <svg className="hero-folds" aria-hidden="true" viewBox="0 0 170 100" fill="none">
      {[0,1].map(side => (
        <g transform={`translate(${side ? 115 : 55} 50)`} key={side}>
          <g className={side ? "pleat-right" : "pleat-left"}>
            {Array.from({ length: 16 }, (_, i) =>
              <path key={i} transform={`rotate(${i * 22.5})`} d="M0 -47 L13 -47 L5 -8 L0 0 L-5 -14Z" />
            )}
            <circle r="16" />
          </g>
        </g>
      ))}
    </svg>
  );
}

export default function Hero() {
  const scope = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(scope);
      gsap.timeline({defaults:{ease:"power4.out"}})
        .from(q(".hero-row > span"), { yPercent:103, duration:.95, stagger:.12 })
        .from(q(".hero-folds"), {scale:0, rotation:-30, duration:.8, ease:"back.out(1.7)"}, .32)
        .from(q(".hero-aside > *"), {opacity:0, y:20, stagger:.08, duration:.8}, .28);
      gsap.to(q(".hero-folds g > g"), {
        rotation: i => i ? -190 : 190, transformOrigin:"center", ease:"none",
        scrollTrigger:{trigger:scope.current, start:"top 10%", end:"bottom top", scrub:.38}
      });
    });
    return () => mm.revert();
  }, {scope});

  return (
    <header className="opener" ref={scope}>
      <h1>
        <span className="hero-row"><span>{t("Good work")} <Folds /></span></span>{" "}
        <span className="hero-row"><span>{t("comes")} <em>{t("together.")}</em></span></span>
      </h1>
      <div className="hero-aside">
        <p>{t("Find specialists and AI agents. Bring them together on one project, from brief to delivery.")}</p>
        <div className="hero-actions">
          <a className="hero-action" href="#studio">{t("Start with an idea")}<FiArrowDown aria-hidden="true" /></a>
          <a className="hero-more" href="#how">{t("How it works")}<FiArrowUpRight aria-hidden="true" /></a>
        </div>
      </div>
    </header>
  );
}
