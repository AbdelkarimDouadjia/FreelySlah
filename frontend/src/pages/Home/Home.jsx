import { useRef } from "react";
import { Link } from "react-router-dom";
import { FiArrowUpRight } from "react-icons/fi";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

import Banner from "../../components/Banner/Banner";
import Categories from "./Categories";
import Services from "./Services";
import GigCard from "../../components/cards/GigCard.jsx";
import ProductCard from "../../components/cards/ProductCard.jsx";
import { Container } from "../../components/ui";
import useList from "../../hooks/useList";

import { t } from "../../i18n";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const SectionHead = ({ title, to }) => (
  <div className="home-head">
    <h2>{title}</h2>
    <Link to={to}>{t("Browse all")} <FiArrowUpRight aria-hidden="true" /></Link>
  </div>
);
SectionHead.propTypes = {};

/** The three real steps of a team project; the grout line between them is drawn by scrolling. */
const HowItWorks = () => {
  const scope = useRef(null);
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // The grout line is laid as the visitor scrolls; each step tile turns lime once the line reaches it.
        const steps = gsap.utils.toArray(".brief-steps li");
        const rtl = document.documentElement.dir === "rtl";
        gsap.from(".brief-grout i", {
          scaleX: 0, transformOrigin: rtl ? "100% 50%" : "0 50%", ease: "none",
          scrollTrigger: {
            trigger: scope.current, start: "top 70%", end: "bottom 60%", scrub: 0.6,
            onUpdate: (st) => steps.forEach((li, i) => li.classList.toggle("is-reached", st.progress >= i / steps.length + 0.02)),
          },
        });
      });
      return () => mm.revert();
    },
    { scope }
  );
  return (
    <section className="brief" ref={scope}>
      <div className="brief-intro">
        <h2>{t("One brief. A whole team.")}</h2>
        <Link to="/createproject" className="brief-cta">{t("Post a project")}</Link>
      </div>
      <div className="brief-grout" aria-hidden="true"><i /></div>
      <ol className="brief-steps">
        <li>{t("Describe the result you want, your budget and your deadline.")}</li>
        <li>{t("Review suggested skills and compare teams by price and schedule.")}</li>
        <li>{t("Choose who to hire, review deliveries and approve payments yourself.")}</li>
      </ol>
    </section>
  );
};

export const PopularServices = ({ title = t("Popular services") }) => {
  const list = useList("gigs", "/gigs", { sort: "sales", limit: 8 });
  if (!list.items.length) return null;
  return (
    <Container className="py-12 home-shelf">
      <SectionHead title={t(title)} to="/findservice" />
      <div className="grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        {list.items.map((g) => (
          <GigCard key={g._id} gig={g} />
        ))}
      </div>
    </Container>
  );
};
PopularServices.propTypes = {};

export const LatestProducts = () => {
  const list = useList("products", "/products", { sort: "newest", limit: 8 });
  if (!list.items.length) return null;
  return (
    <Container className="py-12 home-shelf">
      <SectionHead title={t("Fresh in the shop")} to="/findproduct" />
      <div className="grid gap-5 grid-cols-2 lg:grid-cols-4">
        {list.items.map((p) => (
          <ProductCard key={p._id} product={p} />
        ))}
      </div>
    </Container>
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
    <Link className="studio-closing" to="/become-seller">{t("Bring your skills to FreelySlah")} <FiArrowUpRight aria-hidden="true" /></Link>

  </div>
);

export default Home;
