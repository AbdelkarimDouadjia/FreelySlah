import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiArrowRight, FiCompass, FiEye, FiMapPin } from "react-icons/fi";
import newRequest from "../../utils/newRequest";
import { t, N_ } from "../../i18n";
import { formatCount } from "../../utils/format";
import { gsap, useGSAP, ScrollTrigger, MOTION_OK } from "../../motion";
import "../Company/company.css";

const VALUES = [
  { icon: <FiCompass />, title: N_("The client stays in control"), text: N_("Every team is a proposal, never a decision made for you. You approve each person, each agent, each milestone and each payment.") },
  { icon: <FiEye />, title: N_("People and agents, honestly labelled"), text: N_("An AI agent always says it is one, what it can do, what it cannot, and what it costs. Humans review and accept the work.") },
  { icon: <FiMapPin />, title: N_("Local first, ready for the world"), text: N_("Built in Algeria with wilayas, dinars, Arabic, French and Darija in mind, and designed to work across countries and time zones.") },
];

const STORY = [
  { when: N_("The beginning"), title: N_("A Bachelor's thesis in Algeria"), text: N_("FreelySlah started as a final-year project: a place where Algerian freelancers could sell services and shops could sell products, with payments that fit the country.") },
  { when: N_("Marketplace"), title: N_("Services, products and local visits"), text: N_("Fixed-price services online or at your door, a products shop, bookings for on-site visits, reviews and disputes handled in one place.") },
  { when: N_("Project studio"), title: N_("Teams of people and AI agents"), text: N_("Describe a project in your own words and receive a team proposal with a schedule and a budget split, then work together in a shared workspace.") },
  { when: N_("Next"), title: N_("Opening to the first real users"), text: N_("A closed group of clients, freelancers and shops will use FreelySlah first, so we can learn from real projects before opening widely."), now: true },
];

const MANIFESTO = N_("We believe great work happens when the right people meet the right tools, and when the person paying stays in charge. FreelySlah brings freelancers, local professionals and AI agents into one team, shows you exactly who does what, and only releases money when you're happy with the result.");
const LIME_WORDS = new Set(["right", "people", "tools", "charge.", "team,", "happy"]);

function CountUp({ value }) {
  const el = useRef(null);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value == null) return undefined;
    if (!window.matchMedia(MOTION_OK).matches) {
      setShown(value);
      return undefined;
    }
    const obj = { v: 0 };
    const st = ScrollTrigger.create({
      trigger: el.current,
      start: "top 90%",
      once: true,
      onEnter: () => gsap.to(obj, { v: value, duration: 1.6, ease: "power3.out", onUpdate: () => setShown(Math.round(obj.v)) }),
    });
    return () => st.kill();
  }, [value]);
  return <b ref={el}>{value == null ? "—" : formatCount(shown)}</b>;
}
CountUp.propTypes = {};

const AboutUs = () => {
  const scope = useRef(null);
  const stats = useQuery({ queryKey: ["public-stats"], queryFn: async () => (await newRequest.get("/meta/stats")).data });

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const words = gsap.utils.toArray(".ab-manifesto .word", scope.current);
        if (words.length) {
          gsap.fromTo(words, { opacity: 0.16 }, {
            opacity: 1, stagger: 0.08, ease: "none",
            scrollTrigger: { trigger: ".ab-manifesto", start: "top 75%", end: "bottom 60%", scrub: 0.6 },
          });
        }
        const fill = scope.current.querySelector(".ab-timeline .fill");
        if (fill) {
          gsap.fromTo(fill, { "--p": 0 }, { "--p": 1, ease: "none", scrollTrigger: { trigger: ".ab-timeline", start: "top 70%", end: "bottom 65%", scrub: true } });
        }
        gsap.from(".ab-value", { y: 60, opacity: 0, stagger: 0.12, duration: 1, ease: "expo.out", clearProps: "transform,opacity", scrollTrigger: { trigger: ".ab-values", start: "top 85%", once: true } });
      });
      return () => mm.revert();
    },
    { scope }
  );

  const words = t(MANIFESTO).split(" ");

  return (
    <div className="co" ref={scope}>
      <section className="co-hero co-wrap ab-hero">
        <div>
          <span className="co-eyebrow">{t("About FreelySlah")}</span>
          <h1>{t("Work gets better when the")} <span className="hl">{t("right people")}</span> {t("meet.")}</h1>
          <p className="co-lede">{t("FreelySlah is a marketplace where clients build teams of human freelancers and AI agents, hire local professionals and buy from independent shops, with payments released only when the work is accepted.")}</p>
          <div className="co-hero-actions">
            <Link to="/createproject" className="co-btn">{t("Start a project")}<FiArrowRight aria-hidden="true" /></Link>
            <Link to="/become-seller" className="co-btn is-light">{t("Offer your skills")}</Link>
          </div>
        </div>
        <div className="ab-collage" aria-hidden="true">
          <figure><img src="/scenes/meeting.webp" alt="" width="1280" height="720" /><figcaption>{t("Client team")}</figcaption></figure>
          <figure><img src="/scenes/plumber.webp" alt="" width="1280" height="720" /><figcaption>{t("Plumber")}</figcaption></figure>
          <figure><img src="/scenes/coder.webp" alt="" width="1280" height="720" /><figcaption>{t("Web developer")}</figcaption></figure>
          <span className="ab-sticker">{t("People + agents, one team")}</span>
        </div>
      </section>

      <section className="ab-manifesto" aria-labelledby="ab-why">
        <div className="co-wrap">
          <span className="co-eyebrow" id="ab-why">{t("Why we exist")}</span>
          <p className="big">
            {words.map((w, i) => (
              <span key={i} className={`word ${LIME_WORDS.has(w.toLowerCase()) ? "lime" : ""}`}>{w}{i < words.length - 1 ? " " : ""}</span>
            ))}
          </p>
        </div>
      </section>

      <section className="co-section co-wrap" aria-labelledby="ab-values">
        <div className="co-section-head">
          <h2 id="ab-values">{t("What we hold on to")}</h2>
          <p>{t("Three rules shape every screen, from the first brief to the last payment.")}</p>
        </div>
        <div className="ab-values">
          {VALUES.map((v, i) => (
            <article key={v.title} className="ab-value">
              <span className="num" data-n={`0${i + 1}`} aria-hidden="true" />
              <span className="ico" aria-hidden="true">{v.icon}</span>
              <h3>{t(v.title)}</h3>
              <p>{t(v.text)}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="co-wrap" aria-label={t("FreelySlah today")}>
        <div className="ab-stats">
          <div className="ab-stat"><CountUp value={stats.data?.freelancers} /><span>{t("Freelancers and sellers")}</span></div>
          <div className="ab-stat"><CountUp value={stats.data?.gigs} /><span>{t("Services listed")}</span></div>
          <div className="ab-stat"><CountUp value={stats.data?.products} /><span>{t("Products in the shop")}</span></div>
          <div className="ab-stat"><CountUp value={stats.data?.projects} /><span>{t("Open projects")}</span></div>
        </div>
      </section>

      <section className="co-section co-wrap" aria-labelledby="ab-story">
        <div className="co-section-head">
          <h2 id="ab-story">{t("How we got here")}</h2>
          <p>{t("From a university project to a platform for teams of people and AI agents.")}</p>
        </div>
        <ol className="ab-timeline">
          <span className="fill" aria-hidden="true" />
          {STORY.map((s) => (
            <li key={s.title} className={`ab-step ${s.now ? "is-now" : ""}`}>
              <small>{t(s.when)}</small>
              <h3>{t(s.title)}</h3>
              <p>{t(s.text)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="co-cta" aria-labelledby="ab-cta">
        <div>
          <h2 id="ab-cta">{t("Have an idea? Let's build the team.")}</h2>
          <p>{t("Describe it in a few words. You'll see who could do it, how long it takes and what it costs, before you commit to anything.")}</p>
        </div>
        <Link to="/createproject" className="co-btn">{t("Start a project")}<FiArrowRight aria-hidden="true" /></Link>
      </section>
    </div>
  );
};

export default AboutUs;
