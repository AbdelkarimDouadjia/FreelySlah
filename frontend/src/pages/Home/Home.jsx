// The public home page. One story, in order:
//   search -> the film -> the categories and real services -> three ways to work -> the project studio -> how a brief becomes
//   a team, a schedule and deliveries -> the shared workspace -> remote and local -> who stays in charge.
// The closing statement and the footer are the site footer's (components/section/Footer.jsx).
import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { FiPlus } from "react-icons/fi";

import WorldClock from "./WorldClock";
import Hero from "./Hero";
import Story from "./Story";
import Approaches from "./Approaches";
import ProjectStudio from "./ProjectStudio";
import Lookbook from "./Lookbook";
import WorkspaceDemo from "./WorkspaceDemo";
import { gsap, useGSAP, useReveal, ScrollTrigger, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";

function refreshLayout(event) {
  if (event.propertyName === "grid-template-rows") ScrollTrigger.refresh();
}

const PROMISES = [
  [N_("You approve the plan before anyone starts."), N_("Compare the proposed teams and choose whom to hire.")],
  [N_("Review each milestone before release."), N_("In this demo, accepting a milestone releases its simulated payment.")],
  [N_("Agents can't hire, pay or publish for you."), N_("They read only what you allow, for the task you approved, within a spending cap.")],
  [N_("Agent work is always labelled."), N_("You can tell what a person made and what an agent made, and review both.")],
];

const Trust = () => {
  const scope = useRef(null);
  useReveal(scope);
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

// `search` and `explore` need the API, so the page that has one passes them in (HomePage.jsx);
// the standalone review build (showcase.jsx) must not even import them.
const Home = ({ showcase = false, search, explore }) => {
  const [mode, setMode] = useState("hybrid");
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
      gsap.from(q(".gl-facts button"), {
        xPercent:5, stagger:.1, duration:.65, ease:"power2.out",
        scrollTrigger:{trigger:q(".gl-facts")[0], start:"top 88%", once:true}
      });
    });
    return () => mm.revert();
  }, {scope:page});
  return (
  <div className="gx" ref={page}>
    <Hero />
    {search}
    <Story />
    {explore}
    <Approaches showcase={showcase} chooseMode={setMode} />
    <div id="studio" className="gx-studio">
      <div className="studio-call">
        <h2>{t("Try your own brief.")}</h2>
        <p>{t("Switch the team, compare the roles and keep a copy of the plan. Nothing starts until you decide.")}</p>
      </div>
      <ProjectStudio mode={mode} setMode={setMode} showcase={showcase} />
    </div>
    <Lookbook />
    <WorkspaceDemo />
    <WorldClock />
    <Trust />
  </div>
  );
};

Home.propTypes = { showcase: PropTypes.bool, search: PropTypes.node, explore: PropTypes.node };
export default Home;
