import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiPlus } from "react-icons/fi";
import { gsap, useGSAP, ScrollTrigger, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";
import "./approaches.css";

const WAYS = [
  {
    id: "people",
    title: N_("People"),
    text: N_("Find someone with the right eye for your brand, the right skills for your build or the tools to help on site."),
    links: [[N_("Find talent"), "/findtalent"], [N_("Services near you"), "/findservice?mode=onsite"]],
  },
  {
    id: "agents",
    title: N_("AI agents"),
    text: N_("Check a brief for gaps or compare a delivery note with your requirements. You choose the input and review the result."),
    links: [[N_("Explore AI agents"), "/agents"]],
  },
  {
    id: "hybrid",
    title: N_("Hybrid team"),
    text: N_("Let an agent check the brief. Pick the people who will make the work, set the budget and sign off each delivery."),
    links: [[N_("Post a project"), "/createproject"]],
  },
];

// A contact sheet, a scanning field, and a contact sheet interlaced with that field.
// All information and actions are outside the artwork.
// each way of working gets its own contact sheet: craftspeople, desk work an agent can help with, a mixed team
const PRINTS = {
  people: ["sanding", "chef", "carpenter"],
  agents: ["blueprint", "typing", "coder"],
  hybrid: ["remote", "review", "team"],
};

function Artwork({ id }) {
  const panel = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(panel);
      const tl = gsap.timeline({defaults:{duration:.85, ease:"power3.out"}});
      tl.from(q(".way-print"), { yPercent:75, rotation:-24, stagger:.095, scale:.72 }, 0)
        .from(q(".wave-line"), { strokeDashoffset:1, stagger:.028, ease:"power2.inOut", duration:1.04 }, .1)
        .from(q(".way-swatches i"), { yPercent:170, scaleY:.5, stagger:.06 }, .24);
      if (id !== "people") {
        gsap.fromTo(q(".wave-box"), { rotation:-14 }, {
          rotation: 28, ease:"none",
          scrollTrigger:{trigger:panel.current,start:"top bottom",end:"bottom top",scrub:.35},
        });
      }
    });
    return () => mm.revert();
  }, {scope:panel, dependencies:[id], revertOnUpdate:true});

  return (
    <div className={`way-scene art-${id}`} ref={panel} aria-hidden="true">
      <div className="print-plane"><div className="print-layer">
        {PRINTS[id].map((src, i) => (
          <figure key={src} className={`way-print contact-${["back", "mid", "front"][i]}`}><img loading="lazy" src={`/scenes/${src}.webp`} alt="" width="1280" height="720" /></figure>
        ))}
      </div></div>
      <div className="wave-box">
      <svg viewBox="-250 -250 500 500" className="wave-field" fill="none">
        {Array.from({ length: 28 }, (_, i) =>
          <path key={i} pathLength="1" strokeDasharray="1" className="wave-line"
            transform={`rotate(${i * 6.43})`} d="M-199 -37C-206 -68 -160 -139 -114 -131C-39 -118 -2 -32 118 -50C207 -65 241 10 181 85C115 168 41 59 -36 66C-134 75 -185 25 -199 -37Z" />
        )}
      </svg>
      </div>
      <div className="way-swatches"><i /><i /><i /><i /></div>
    </div>
  );
}
Artwork.propTypes = { id: PropTypes.string.isRequired };

export default function Approaches({ showcase = false, chooseMode }) {
  const [selected, setSelected] = useState("people");
  const scope = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(scope);
      gsap.timeline({
        scrollTrigger:{ trigger:scope.current, start:"top 92%",end:"center 55%",scrub:.32 }
      }).from(q(".art-frame"), { clipPath:"inset(5% 13% round 60px)", rotation:-3, ease:"none", duration:.8 }, 0)
        .from(q(".way"), { xPercent:9, stagger:.11, duration:.55 }, 0)
        .from(q(".print-plane"), { rotation:16, scale:.62, ease:"power2.out", duration:1 }, 0);
    });
    return () => mm.revert();
  }, {scope});

  return (
    <section className="ways" id="ways" ref={scope} aria-labelledby="ways-title">
      <div className="ways-head">
        <h2 id="ways-title">{t("Who’s on your team?")}</h2>
        <p>{t("Start with one specialist. Add an agent for a specific task, or bring a whole team together.")}</p>
      </div>
      <div className="way-index">
        <div className="art-frame">
          <Artwork id={selected || "people"} />
        </div>
        <div className="folds" onTransitionEnd={event => {
          if (event.propertyName === "grid-template-rows") ScrollTrigger.refresh();
        }}>
          {WAYS.map((w, index) => {
            const active = selected === w.id;
            return (
              <article key={w.id} className={"way fold-"+w.id} data-open={active}>
                <h3>
                  <button type="button" aria-expanded={active} aria-controls={"way-"+w.id}
                    onClick={() => setSelected(active ? "" : w.id)}>
                    <small aria-hidden="true" dir="ltr">{String(index+1).padStart(2, "0")}</small>
                    <span>{t(w.title)}</span><FiPlus aria-hidden="true" />
                  </button>
                </h3>
                <div className="fold-body" id={"way-"+w.id} inert={active ? undefined : ""} aria-hidden={!active}>
                  <div>
                    <p>{t(w.text)}</p>
                    <div className="way-links">
                      {showcase ? <a href="#studio" onClick={() => chooseMode(w.id)} tabIndex={active ? 0 : -1}>
                        {t("Try this plan")} <FiArrowUpRight aria-hidden="true" /></a> :
                        w.links.map(([label, to]) => <Link key={to} to={to} tabIndex={active ? 0 : -1}>
                          {t(label)} <FiArrowUpRight aria-hidden="true" /></Link>)}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}

Approaches.propTypes = { showcase: PropTypes.bool, chooseMode: PropTypes.func.isRequired };
