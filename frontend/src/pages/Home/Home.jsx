// The public home page. One story, in order:
//   the proposition -> try it (project studio) -> three ways to get work done -> how a brief becomes
//   a team, a schedule and deliveries -> the shared workspace -> remote and local -> who stays in charge.
// The closing statement and the footer are the site footer's (components/section/Footer.jsx).
import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiPlus, FiArrowDown, FiUsers, FiCpu, FiLayers } from "react-icons/fi";

import Story from "./Story";
import ProjectStudio from "./ProjectStudio";
import Constellation from "./Constellation";
import WorkspaceDemo from "./WorkspaceDemo";
import { gsap, useGSAP, useReveal, ScrollTrigger, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";

/* Two strands of work join the project studio. Each SVG keeps its own coordinate system. */
function Strands() {
  return (
    <div className="strands" aria-hidden="true">
      <svg viewBox="0 0 300 440" fill="none">
        <path className="thread" pathLength="1" strokeDasharray="1" d="M-5 40C202 52 208 253 106 229S125 63 187 220S90 357 25 452"/>
        <g transform="translate(109 87) rotate(-17)">
          <g className="stamp">
            <rect x="-43" y="-38" width="86" height="86" rx="18" fill="currentColor"/>
            <rect x="-43" y="-43" width="86" height="86" rx="18" fill="var(--lime)"/>
            <path d="M-25 23 -15 -10 7 -20 21 -6 11 16Z" fill="#ffffec"/>
            <path d="m-25 23 19-19m8-24 8-8L28-10l-8 8" />
            <circle r="6" cx="-2" cy="0" fill="var(--lime)"/>
          </g>
        </g>
        <g transform="translate(168 324) rotate(12)">
          <g className="stamp">
            <circle r="34" cy="4" fill="currentColor"/>
            <circle r="34" fill="#ffb489"/>
            <path d="M-20 1Q-4-1 0-23Q2-3 20 1Q2 4 0 22Q-3 4-20 1" fill="currentColor"/>
          </g>
        </g>
      </svg>
      <svg viewBox="0 0 300 440" fill="none">
        <path className="thread" pathLength="1" strokeDasharray="1" d="M306 8C230 86 119 23 108 171S278 367 235 239S-26 330 158 455"/>
        <g transform="translate(130 100) rotate(14)">
          <g className="stamp">
            <circle r="38" cy="4" fill="currentColor"/>
            <circle r="38" fill="#ffda75"/>
            <path d="M-24 10 0-2 24 10 0 23Z" fill="currentColor"/>
            <path d="M-24 0 0-12 24 0 0 13Z" fill="#fffdf3"/>
            <path d="M-24-10 0-22 24-10 0 3Z" fill="#fffdf3"/>
          </g>
        </g>
        <g transform="translate(169 279) rotate(-12)">
          <g className="stamp">
            <path d="m-28-39 76 41-34 7 19 29-19 10-17-31-25 23Z" fill="currentColor"/>
            <path d="m-31-44 76 41-34 7 19 29-19 10-17-31-25 23Z" fill="var(--lime)"/>
          </g>
        </g>
      </svg>
    </div>
  );
}

/** Headline lines rise out of their own line box, then the rest settles in. */
const Hero = () => {
  const scope = useRef(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(scope);
        const stamps = q(".stamp");
        gsap.from(q(".thread"), {strokeDashoffset:1, duration:2.2, ease:"power2.inOut"});
        gsap.from(stamps, {scale:0, rotation:-50, transformOrigin:"center", ease:"back.out(1.8)", duration:.85, stagger:.18, delay:.32});
        gsap.to(stamps, {y:-14, rotation:10, transformOrigin:"center", duration:.74, stagger:.12, yoyo:true, repeat:3, ease:"sine.inOut", delay:1.38});
        const float = stamps.map(el => gsap.quickTo(el, "x", {duration:.6, ease:"power3.out"}));
        const hero = scope.current;
        gsap.to(q(".strands svg"), {yPercent:-24, rotation:i=>i ? 12 : -12, ease:"none",
          scrollTrigger:{trigger:hero,start:"top top",end:"bottom top",scrub:.55}});
        const drift = e => {
          if (e.pointerType === "touch") return;
          const offset = e.type === "pointerleave" ? 0 : (e.clientX / window.innerWidth - .5) * 36;
          float.forEach((move,i) => move(i % 2 ? offset : -offset));
        };
        hero.addEventListener("pointermove", drift);
        hero.addEventListener("pointerleave", drift);
        gsap.timeline({ defaults: { ease: "expo.out" } })
          .from(".gx-line > span", { yPercent: 110, duration: 1.1, stagger: 0.12 })
          .from(".gx-sub, .gx-actions, .gx-ways", { opacity: 0, y: 16, duration: 0.8, stagger: 0.08 }, "-=0.7");
        return () => {
          hero.removeEventListener("pointermove", drift);
          hero.removeEventListener("pointerleave", drift);
        };
      });
      return () => mm.revert();
    },
    { scope }
  );
  return (
    <header className="gx-hero" ref={scope}>
      <Strands />
      <h1>
        <span className="gx-line"><span>{t("Good work comes")}</span></span>
        <span className="gx-line"><span className="gx-together">{t("together.")}</span></span>
      </h1>
      <p className="gx-sub">{t("Find specialists, put AI agents to work and build a team around your idea.")}</p>
      <div className="gx-actions">
        <a className="btn-ink" href="#studio">{t("Start with an idea")} <FiArrowDown aria-hidden="true" /></a>
        <a className="btn-ghost" href="#how">{t("See how it works")}</a>
      </div>
      <div className="gx-ways">
        <Link to="/findtalent"><FiUsers aria-hidden="true"/>{t("People")}</Link>
        <Link to="/agents"><FiCpu aria-hidden="true"/>{t("AI agents")}</Link>
        <a href="#studio"><FiLayers aria-hidden="true"/>{t("Hybrid team")}</a>
      </div>
    </header>
  );
};

const WAYS = [
  {
    id: "people",
    title: N_("Hire a specialist."),
    text: N_("Independent professionals for creative, technical and hands-on work, remote or near you."),
    links: [[N_("Find talent"), "/findtalent"], [N_("Services near you"), "/findservice?mode=onsite"]],
  },
  {
    id: "agents",
    title: N_("Hand a task to an agent."),
    text: N_("Platform-approved AI agents for bounded work, with clear inputs, outputs, permissions and a review step."),
    links: [[N_("Explore AI agents"), "/agents"]],
  },
  {
    id: "hybrid",
    title: N_("Assemble a team."),
    text: N_("Combine people and agents on one project, within one budget and one deadline, and review the work in one place."),
    links: [[N_("Post a project"), "/createproject"]],
  },
];

const WayArt = ({ id }) => {
  const Icon = { people: FiUsers, agents: FiCpu, hybrid: FiLayers }[id];
  return <span aria-hidden="true" className={`way-art is-${id}`}><Icon /></span>;
};
WayArt.propTypes = { id: PropTypes.string.isRequired };

function refreshLayout(event) {
  if (event.propertyName === "grid-template-rows") ScrollTrigger.refresh();
}

const Ways = () => {
  const [selected, setSelected] = useState("people");
  const scope = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.from(".way", {rotateX:-32, transformOrigin:"center bottom", y:36, duration:.75, stagger:.1, ease:"power3.out",
        scrollTrigger:{trigger:scope.current,start:"top 75%",once:true}});
    });
    return () => mm.revert();
  }, {scope});
  return (
    <section className="ways" ref={scope} aria-labelledby="ways-title">
      <div className="g-head">
        <h2 id="ways-title">{t("Start with the outcome. Choose how it gets done.")}</h2>
        <p>{t("Choose a specialist for hands-on work, an agent for a defined task, or a team for a larger project.")}</p>
      </div>
      <div className="folds" onTransitionEnd={refreshLayout}>
        {WAYS.map(w => {
          const active = selected === w.id;
          return <article key={w.id} className={"way fold-"+w.id} data-open={active}>
            <h3><button type="button" aria-expanded={active} aria-controls={"way-"+w.id}
              onClick={()=>setSelected(active ? "" : w.id)}>
              <WayArt id={w.id}/><span>{t(w.title)}</span><FiPlus aria-hidden="true"/>
            </button></h3>
            <div className="fold-body" id={"way-"+w.id} inert={active ? undefined : ""} aria-hidden={!active}>
              <div>
                <p>{t(w.text)}</p>
                <div className="way-links">
                  {w.links.map(([label, to]) => (
                    <Link key={to} to={to} tabIndex={active ? 0 : -1}>{t(label)} <FiArrowUpRight aria-hidden="true" /></Link>
                  ))}
                </div>
              </div>
            </div>
          </article>;
        })}
      </div>
    </section>
  );
};

/** Remote and local. The drawing is a sketch of reach, not a coverage map, and says so. */
const Global = () => {
  const scope = useRef(null);
  useReveal(scope);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.from(".gl-arc", {
          strokeDashoffset: 1, duration: 1.6, ease: "power2.inOut", stagger: 0.2,
          scrollTrigger: { trigger: scope.current, start: "top 70%", once: true },
        });
        gsap.to(".gl-spin", { rotation: 35, svgOrigin: "160 160", ease: "none", scrollTrigger: { trigger: scope.current, start: "top bottom", end: "bottom top", scrub: .6 } });
      });
      return () => mm.revert();
    },
    { scope }
  );
  return (
    <section className="gl" id="global" ref={scope} aria-labelledby="gl-title">
      <div className="gl-copy">
        <h2 id="gl-title" data-reveal>{t("Remote work has no border. Local work needs a neighbour.")}</h2>
        <p data-reveal>{t("Explore remote specialists and try the available agents. For work that needs a visit, find local professionals in Algeria.")}</p>
        <dl className="gl-facts" data-reveal>
          <div><dt>{t("Remote work")}</dt><dd>{t("Browse across borders")}</dd></div>
          <div><dt>{t("Local services and test payments")}</dt><dd>{t("Algeria, in Algerian dinars")}</dd></div>
          <div><dt>{t("Languages")}</dt><dd>{t("English, French and Arabic")}</dd></div>
        </dl>
      </div>
      <figure className="gl-art">
        <svg viewBox="0 0 320 320" aria-hidden="true">
          <g className="gl-spin">
            <circle cx="160" cy="160" r="118" />
            <ellipse cx="160" cy="160" rx="54" ry="118" />
            <ellipse cx="160" cy="160" rx="98" ry="118" />
            <path d="M42 160 H278 M58 100 H262 M58 220 H262" />
          </g>
          <path className="gl-arc" pathLength="1" d="M92 120 Q160 40 236 112" />
          <path className="gl-arc" pathLength="1" d="M236 112 Q262 190 196 236" />
          <path className="gl-arc" pathLength="1" d="M196 236 Q120 260 92 120" />
          <circle className="gl-node is-human" cx="92" cy="120" r="9" />
          <rect className="gl-node is-agent" x="227" y="103" width="18" height="18" />
          <circle className="gl-node is-human" cx="196" cy="236" r="9" />
        </svg>
        <figcaption>{t("A sketch, not a coverage map.")}</figcaption>
      </figure>
    </section>
  );
};

const PROMISES = [
  [N_("You approve the plan before anyone starts."), N_("Compare the proposed teams and choose whom to hire.")],
  [N_("Review each milestone before release."), N_("In this demo, accepting a milestone releases its simulated payment.")],
  [N_("Agents can't hire, pay or publish for you."), N_("They read only what you allow, for the task you approved, within a spending cap.")],
  [N_("Agent work is always labelled."), N_("You can tell what a person made and what an agent made, and review both.")],
];

const Trust = () => {
  const scope = useRef(null);
  const [opened, setOpened] = useState(0);
  return (
    <section className="trust" id="trust" ref={scope} aria-labelledby="trust-title">
      <h2 id="trust-title" data-reveal>{t("You stay in charge.")}</h2>
      <ol className="trust-list" onTransitionEnd={refreshLayout}>
        {PROMISES.map(([h,p],i) => (
          <li key={h}>
            <h3><button type="button" aria-expanded={opened===i} aria-controls={"promise-"+i} onClick={()=>setOpened(opened===i ? -1 : i)}>
              {t(h)} <FiPlus aria-hidden="true"/>
            </button></h3>
            <div id={"promise-"+i} className="fold-body" aria-hidden={opened!==i}><div><p>{t(p)}</p></div></div>
          </li>
        ))}
      </ol>
    </section>
  );
};

const Home = () => {
  const page = useRef(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(page);
      gsap.from(q(".ps"), {
        transformPerspective:1300, rotationX:10, scale:.92, transformOrigin:"center top",
        ease:"none", scrollTrigger:{trigger:q(".gx-studio")[0], start:"top bottom", end:"top 47%", scrub:.4}
      });
      gsap.from(q(".wd-board"), {
        rotation:4, y:48, ease:"none",
        scrollTrigger:{trigger:q(".wd-board")[0], start:"top bottom", end:"center 55%", scrub:.4}
      });
      gsap.from(q(".gl-facts div"), {
        clipPath:"inset(0 0 100% 0)", stagger:.15, duration:.7, ease:"power2.out",
        scrollTrigger:{trigger:q(".gl-facts")[0], start:"top 88%", once:true}
      });
    });
    return () => mm.revert();
  }, {scope:page});
  return (
  <div className="gx" ref={page}>
    <Hero />
    <Story />
    <div id="studio" className="gx-studio">
      <ProjectStudio />
    </div>
    <Ways />
    <Constellation />
    <WorkspaceDemo />
    <Global />
    <Trust />
  </div>
  );
};

export default Home;
