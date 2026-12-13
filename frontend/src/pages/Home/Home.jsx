// The public home page. One story, in order:
//   the proposition -> try it (project studio) -> three ways to get work done -> how a brief becomes
//   a team, a schedule and deliveries -> the shared workspace -> remote and local -> who stays in charge.
// The closing statement and the footer are the site footer's (components/section/Footer.jsx).
import PropTypes from "prop-types";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiArrowDown } from "react-icons/fi";

import ProjectStudio from "./ProjectStudio";
import Constellation from "./Constellation";
import WorkspaceDemo from "./WorkspaceDemo";
import { gsap, useGSAP, useReveal, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";

/** Headline lines rise out of their own line box, then the rest settles in. */
const Hero = () => {
  const scope = useRef(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.timeline({ defaults: { ease: "expo.out" } })
          .from(".gx-line > span", { yPercent: 110, duration: 1.1, stagger: 0.12 })
          .from(".gx-sub, .gx-actions, .gx-ways", { opacity: 0, y: 16, duration: 0.8, stagger: 0.08 }, "-=0.7");
      });
      return () => mm.revert();
    },
    { scope }
  );
  return (
    <header className="gx-hero" ref={scope}>
      <h1>
        <span className="gx-line"><span>{t("Good work comes")}</span></span>
        <span className="gx-line"><span className="gx-together">{t("together.")}</span></span>
      </h1>
      <p className="gx-sub">{t("Find the right people, put AI agents to work, and bring them together around one project, from the first idea to the final delivery.")}</p>
      <div className="gx-actions">
        <a className="btn-ink" href="#studio">{t("Start with an idea")} <FiArrowDown aria-hidden="true" /></a>
        <a className="btn-ghost" href="#how">{t("See how it works")}</a>
      </div>
      <p className="gx-ways">{t("One expert, a digital teammate, or a whole team. You decide.")}</p>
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

/** Pictograms: people are round, agents are square with a cut corner, a team is both, joined. */
const WayArt = ({ id }) => (
  <svg viewBox="0 0 120 64" className={`way-art is-${id}`} aria-hidden="true">
    {id === "people" && (
      <>
        <circle cx="34" cy="22" r="11" /><path d="M14 60 a20 20 0 0 1 40 0" />
        <circle className="way-pop" cx="80" cy="26" r="9" /><path className="way-pop" d="M64 60 a16 16 0 0 1 32 0" />
      </>
    )}
    {id === "agents" && (
      <>
        <path d="M14 12 H40 L48 20 V46 H14 Z" />
        <path className="way-flow" d="M48 29 H70" />
        <path className="way-pop" d="M70 16 H96 L104 24 V44 H70 Z" />
        <path className="way-tick" d="M80 31 l5 5 l9 -10" />
      </>
    )}
    {id === "hybrid" && (
      <>
        <circle cx="22" cy="32" r="12" />
        <path className="way-flow" d="M34 32 H50 M70 32 H86" />
        <circle className="way-hub" cx="60" cy="32" r="9" />
        <path d="M86 18 H106 L112 24 V46 H86 Z" />
      </>
    )}
  </svg>
);
WayArt.propTypes = { id: PropTypes.string.isRequired };

const Ways = () => {
  const scope = useRef(null);
  useReveal(scope);
  return (
    <section className="ways" ref={scope} aria-labelledby="ways-title">
      <div className="g-head" data-reveal>
        <h2 id="ways-title">{t("Start with the outcome. Choose how it gets done.")}</h2>
        <p>{t("Not every job needs the same kind of teammate. Bring in human judgment, bounded automation, or a team that combines both.")}</p>
      </div>
      <div className="ways-grid">
        {WAYS.map((w) => (
          <article key={w.id} className="way" data-reveal>
            <WayArt id={w.id} />
            <h3>{t(w.title)}</h3>
            <p>{t(w.text)}</p>
            <p className="way-links">
              {w.links.map(([label, to]) => (
                <Link key={to} to={to}>{t(label)} <FiArrowUpRight aria-hidden="true" /></Link>
              ))}
            </p>
          </article>
        ))}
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
        gsap.to(".gl-spin", { rotate: 360, svgOrigin: "160 160", duration: 120, ease: "none", repeat: -1 });
      });
      return () => mm.revert();
    },
    { scope }
  );
  return (
    <section className="gl" id="global" ref={scope} aria-labelledby="gl-title">
      <div className="gl-copy">
        <h2 id="gl-title" data-reveal>{t("Remote work has no border. Local work needs a neighbour.")}</h2>
        <p data-reveal>{t("Remote specialists and agents can work with you from anywhere. Services at your door, like repairs or photography, are offered country by country, starting with Algeria.")}</p>
        <dl className="gl-facts" data-reveal>
          <div><dt>{t("Remote work")}</dt><dd>{t("Open to clients and professionals anywhere")}</dd></div>
          <div><dt>{t("Local services and payments")}</dt><dd>{t("Algeria, in Algerian dinars")}</dd></div>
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
  [N_("You approve the plan before anyone starts."), N_("Suggested teams are suggestions. Hiring is always your click.")],
  [N_("Your payment waits for your approval."), N_("Money for a milestone is held and released when you accept the work.")],
  [N_("Agents can't hire, pay or publish for you."), N_("They read only what you allow, for the task you approved, within a spending cap.")],
  [N_("Agent work is always labelled."), N_("You can tell what a person made and what an agent made, and review both.")],
];

const Trust = () => {
  const scope = useRef(null);
  useReveal(scope);
  return (
    <section className="trust" id="trust" ref={scope} aria-labelledby="trust-title">
      <h2 id="trust-title" data-reveal>{t("You stay in charge.")}</h2>
      <ol className="trust-list">
        {PROMISES.map(([h, p]) => (
          <li key={h} data-reveal>
            <h3>{t(h)}</h3>
            <p>{t(p)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
};

const Home = () => (
  <div className="gx">
    <Hero />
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

export default Home;
