import PropTypes from "prop-types";
import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiCheck } from "react-icons/fi";

import Banner from "../../components/Banner/Banner";
import Categories from "./Categories";
import Services from "./Services";
import GigCard from "../../components/cards/GigCard.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import { Container } from "../../components/ui";
import useList from "../../hooks/useList";
import { gsap, ScrollTrigger, useGSAP, useReveal, MOTION_OK, isRtl } from "../../motion";
import { formatDZD } from "../../utils/format";
import { t, N_ } from "../../i18n";

const SectionHead = ({ title, to }) => (
  <div className="home-head" data-reveal>
    <h2>{title}</h2>
    <Link to={to}>{t("Browse all")} <FiArrowUpRight aria-hidden="true" /></Link>
  </div>
);
SectionHead.propTypes = { title: PropTypes.string.isRequired, to: PropTypes.string.isRequired };

const STEPS = [
  [N_("Describe the result"), N_("Describe the result you want, your budget and your deadline.")],
  [N_("Compare whole teams"), N_("Review suggested skills and compare teams by price and schedule.")],
  [N_("Stay in control"), N_("Choose who to hire, review deliveries and approve payments yourself.")],
];

/** What the screen shows at each step: a brief, a comparison of teams, the shared workspace. */
const StoryScreens = () => (
  <div className="story-screen" aria-hidden="true">
    <div className="story-panel" data-panel="0">
      <p className="panel-title">{t("New project")}</p>
      <div className="panel-field"><span>{t("Result")}</span><b>{t("Online store for a caftan brand")}</b></div>
      <div className="panel-row">
        <div className="panel-field"><span>{t("Budget")}</span><b><bdi>{formatDZD(180000)}</bdi></b></div>
        <div className="panel-field"><span>{t("Deadline")}</span><b>{t("6 weeks")}</b></div>
      </div>
      <p className="panel-sub">{t("Suggested skills")}</p>
      <ul className="panel-chips">
        {[N_("Brand designer"), N_("Web developer"), N_("Photographer")].map((x) => <li key={x}><FiCheck aria-hidden="true" />{t(x)}</li>)}
      </ul>
    </div>
    <div className="story-panel" data-panel="1">
      <p className="panel-title">{t("Compare teams")}</p>
      {[
        [N_("Best team"), 151000, 84, true],
        [N_("Lowest cost"), 107000, 60, false],
        [N_("Earliest finish"), 136000, 76, false],
      ].map(([name, cost, fill, chosen]) => (
        <div key={name} className={"panel-plan" + (chosen ? " is-chosen" : "")}>
          <span className="panel-plan-name">{chosen ? <span className="hl">{t(name)}</span> : t(name)}</span>
          <span className="panel-plan-bar"><i style={{ inlineSize: fill + "%" }} /></span>
          <b><bdi>{formatDZD(cost)}</bdi></b>
        </div>
      ))}
    </div>
    <div className="story-panel" data-panel="2">
      <p className="panel-title">{t("Workspace")}</p>
      <div className="panel-board">
        {[
          [N_("To do"), [N_("Product photos")]],
          [N_("In review"), [N_("Logo and visual identity")]],
          [N_("Done"), [N_("Shop catalogue and cart")]],
        ].map(([col, cards]) => (
          <div key={col}>
            <span>{t(col)}</span>
            {cards.map((c) => <p key={c}>{t(c)}</p>)}
          </div>
        ))}
      </div>
      <p className="panel-paid"><FiCheck aria-hidden="true" /> {t("Payment released after your approval")}</p>
    </div>
  </div>
);

/**
 * How a team project works, told while the section is pinned: each step lights up with the
 * highlighter and the screen beside it changes. Below 960px it is a plain list with all three screens.
 */
const HowItWorks = () => {
  const scope = useRef(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(`${MOTION_OK} and (min-width: 960px)`, () => {
        const steps = gsap.utils.toArray(".story-steps li");
        const panels = gsap.utils.toArray(".story-panel");
        const x = isRtl() ? -40 : 40;
        gsap.set(panels.slice(1), { opacity: 0, x, scale: 0.97 });
        const tl = gsap.timeline({
          defaults: { ease: "power2.inOut", duration: 1 },
          scrollTrigger: {
            trigger: scope.current, start: "top top", end: "+=160%", pin: true, scrub: 0.7,
            onUpdate: (st) => {
              const at = Math.min(steps.length - 1, Math.floor(st.progress * steps.length * 0.999));
              steps.forEach((li, i) => li.classList.toggle("is-active", i === at));
            },
          },
        });
        // one panel leaves completely before the next arrives: no translucent overlap
        tl.to(panels[0], { opacity: 0, x: -x, scale: 0.97, duration: 0.45 }, 0.7)
          .to(panels[1], { opacity: 1, x: 0, scale: 1, duration: 0.55 }, 1.15)
          .from(".story-panel[data-panel='1'] .panel-plan-bar i", { scaleX: 0, transformOrigin: isRtl() ? "100% 50%" : "0 50%", stagger: 0.1, duration: 0.6 }, 1.3)
          .to(panels[1], { opacity: 0, x: -x, scale: 0.97, duration: 0.45 }, 2.1)
          .to(panels[2], { opacity: 1, x: 0, scale: 1, duration: 0.55 }, 2.55)
          .to({}, { duration: 0.5 });
        steps[0].classList.add("is-active");
      });
      return () => mm.revert();
    },
    { scope }
  );
  // ScrollTrigger wraps a pinned element in a spacer div. The stable wrapper keeps that DOM change away
  // from the siblings React inserts later (the shelves load asynchronously).
  return (
    <div className="story-wrap">
    <section className="story" ref={scope}>
      <div className="story-copy">
        <h2>{t("One brief. A whole team.")}</h2>
        <ol className="story-steps">
          {STEPS.map(([title, text]) => (
            <li key={title}>
              <h3><span className="hl">{t(title)}</span></h3>
              <p>{t(text)}</p>
            </li>
          ))}
        </ol>
        <Link to="/createproject" className="btn-lime">{t("Post a project")} <FiArrowUpRight aria-hidden="true" /></Link>
      </div>
      <StoryScreens />
    </section>
    </div>
  );
};

const Shelf = ({ title, to, items, render, className }) => {
  const scope = useRef(null);
  useReveal(scope, [items.length]);
  if (!items.length) return null;
  return (
    <Container className="home-shelf">
      <div ref={scope}>
        <SectionHead title={title} to={to} />
        <div className={className}>
          {items.map((x) => <div key={x._id} data-reveal>{render(x)}</div>)}
        </div>
      </div>
    </Container>
  );
};
Shelf.propTypes = { title: PropTypes.string, to: PropTypes.string, items: PropTypes.array, render: PropTypes.func, className: PropTypes.string };

export const PopularServices = ({ title = N_("Popular services") }) => {
  const list = useList("gigs", "/gigs", { sort: "sales", limit: 8 });
  return <Shelf title={t(title)} to="/findservice" items={list.items} className="grid gap-x-5 gap-y-8 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4" render={(g) => <GigCard gig={g} />} />;
};
PopularServices.propTypes = { title: PropTypes.string };

export const LatestProducts = () => {
  const list = useList("products", "/products", { sort: "newest", limit: 8 });
  return <Shelf title={t("Fresh in the shop")} to="/findproduct" items={list.items} className="grid gap-x-5 gap-y-8 grid-cols-2 lg:grid-cols-4" render={(p) => <ProductCard product={p} />} />;
};

const TRADES = [N_("Brand designer"), N_("Plumber"), N_("Web developer"), N_("Tailor"), N_("Photographer"), N_("Translator"), N_("Electrician"), N_("Video editor")];

/** Closing: the trades of the platform run past; the line stops when you hover it. */
const Closing = () => {
  const scope = useRef(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const track = scope.current.querySelector(".marquee-track");
        const loop = gsap.to(track, { xPercent: isRtl() ? 50 : -50, ease: "none", duration: 38, repeat: -1 });
        const st = ScrollTrigger.create({ trigger: scope.current, onToggle: (self) => (self.isActive ? loop.play() : loop.pause()) });
        const pause = () => gsap.to(loop, { timeScale: 0, duration: 0.6 });
        const play = () => gsap.to(loop, { timeScale: 1, duration: 0.6 });
        scope.current.addEventListener("pointerenter", pause);
        scope.current.addEventListener("pointerleave", play);
        return () => { st.kill(); scope.current?.removeEventListener("pointerenter", pause); scope.current?.removeEventListener("pointerleave", play); };
      });
      return () => mm.revert();
    },
    { scope }
  );
  const row = TRADES.map((x) => <span key={x}>{t(x)}</span>);
  return (
    <section className="closing" ref={scope}>
      <div className="marquee" aria-hidden="true">
        <div className="marquee-track">{row}{row}</div>
      </div>
      <div className="closing-cta">
        <h2>{t("Bring your skills to FreelySlah")}</h2>
        <p>{t("Offer a service, sell what you make or join a team. You set your prices.")}</p>
        <Link className="btn-lime" to="/become-seller">{t("Start selling")} <FiArrowUpRight aria-hidden="true" /></Link>
      </div>
    </section>
  );
};

const Home = () => (
  <div className="market-home">
    <Banner />
    <Categories />
    <PopularServices />
    <HowItWorks />
    <Services />
    <LatestProducts />
    <Closing />
  </div>
);

export default Home;
