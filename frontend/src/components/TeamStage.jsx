// The hero's live example of what FreelySlah does differently: a team put together for one brief,
// within its budget. Candidates are compared, the chosen ones travel into their seats, the budget
// fills, and the team is marked ready with the logo's lime highlighter. It loops while on screen.
//
// Seats already contain their person (hidden); a candidate chip travels to the seat's measured
// position and hands over at arrival. React's tree never changes, only transform and opacity.
import PropTypes from "prop-types";
import { useMemo, useRef, useState, useEffect } from "react";
import { gsap, ScrollTrigger, useGSAP, MOTION_OK, isRtl } from "../motion";
import { formatDZD, formatDate } from "../utils/format";
import { t, N_ } from "../i18n";

const BUDGET = 180000;
const SEATS = [
  { role: N_("Brand designer"), name: "Sara B.", photo: "/studio/people/p10.webp", price: 38000 },
  { role: N_("Photographer"), name: "Leila M.", photo: "/studio/people/p7.webp", price: 28000 },
  { role: N_("Web developer"), name: "Yacine H.", photo: "/studio/people/p16.webp", price: 85000 },
];
// The pool, in the order it is shown. `seat` is where a chosen candidate goes; others are compared and passed over.
const POOL = [
  { name: "Nadia R.", photo: "/studio/people/p2.webp", price: 120000, compare: 2 },
  { seat: 0 },
  { name: "Karim B.", photo: "/studio/people/p11.webp", price: 45000, compare: 1 },
  { seat: 2 },
  { seat: 1 },
];

const Person = ({ p, small }) => (
  <span className={"stage-person" + (small ? " is-small" : "")}>
    <img src={p.photo} alt="" width="48" height="48" loading="lazy" />
    <span>
      <b><bdi>{p.name}</bdi></b>
      <small><bdi>{formatDZD(p.price)}</bdi></small>
    </span>
  </span>
);
Person.propTypes = { p: PropTypes.object.isRequired, small: PropTypes.bool };

export default function TeamStage({ compact = false }) {
  const scope = useRef(null);
  const [size, setSize] = useState(0);
  const pool = useMemo(() => POOL.map((x) => (x.seat != null ? { ...SEATS[x.seat], seat: x.seat } : x)), []);
  const total = SEATS.reduce((sum, s) => sum + s.price, 0);
  const done = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 45);
    return d;
  }, []);

  // Positions are measured, so rebuild the loop when the stage changes size.
  useEffect(() => {
    const el = scope.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setSize(Math.round(el.getBoundingClientRect().width)));
    });
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, []);

  useGSAP(
    () => {
      const root = scope.current;
      const q = gsap.utils.selector(root);
      const totalNode = q(".stage-total bdi")[0]?.firstChild;
      const setTotal = (v) => { if (totalNode) totalNode.nodeValue = formatDZD(Math.round(v)); };
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: reduce)", () => {
        // The finished team, still.
        gsap.set(q(".seat-person"), { opacity: 1, scale: 1 });
        q(".seat").forEach((el) => el.classList.add("is-filled"));
        gsap.set(q(".stage-bar i"), { scaleX: total / BUDGET });
        gsap.set(q(".stage-cand[data-seat]"), { opacity: 0 });
        gsap.set(q(".stage-ready"), { opacity: 1 });
        gsap.set(q(".stage-ready .hl"), { "--hl": "100%" });
        setTotal(total);
      });

      mm.add(MOTION_OK, () => {
        const rtl = isRtl();
        const origin = rtl ? "100% 50%" : "0% 50%";
        const box = root.getBoundingClientRect();
        const center = (el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left + r.width / 2 - box.left, y: r.top + r.height / 2 - box.top };
        };
        const reset = () => {
          gsap.set(q(".seat-person"), { opacity: 0, scale: 0.6 });
          q(".seat").forEach((el) => el.classList.remove("is-filled"));
          q(".stage-cand").forEach((el) => el.classList.remove("is-looking", "is-passed"));
          gsap.set(q(".stage-cand"), { x: 0, y: 0, opacity: 1, scale: 1 });
          gsap.set(q(".stage-bar i"), { scaleX: 0, transformOrigin: origin });
          gsap.set(q(".stage-ready"), { opacity: 0, y: 8 });
          gsap.set(q(".stage-ready .hl"), { "--hl": "0%" });
          gsap.set(q(".stage-check path"), { strokeDashoffset: 24 });
          setTotal(0);
        };
        reset();

        const mark = (el, add, remove) => () => { if (remove) el.classList.remove(remove); el.classList.add(add); };
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 0.4, paused: true, defaults: { ease: "power3.inOut" }, onRepeat: reset });
        // the candidates step in at the start of every round
        tl.from(q(".stage-cand"), { y: 18, opacity: 0, stagger: 0.07, duration: 0.6, ease: "back.out(1.6)" }, 0.1);

        let spent = 0;
        SEATS.forEach((seat, i) => {
          const chip = q(`.stage-cand[data-seat="${i}"]`)[0];
          const slot = q(`.seat[data-seat="${i}"] .seat-slot`)[0];
          const rival = q(`.stage-cand[data-compare="${i}"]`)[0];
          const from = center(chip.querySelector("img"));
          const to = center(slot);
          const at = `step${i}`;
          tl.addLabel(at, "+=0.35");
          // Compare: the rival (if any) and the chosen candidate are both looked at…
          if (rival) {
            tl.call(mark(rival, "is-looking"), null, at)
              .call(mark(rival, "is-passed", "is-looking"), null, `${at}+=0.55`);
          }
          tl.call(mark(chip, "is-looking"), null, rival ? `${at}+=0.55` : at)
            // …then the chosen one travels into the seat
            .to(chip, { x: to.x - from.x, y: to.y - from.y, scale: 0.9, duration: 0.75 }, rival ? `${at}+=1.05` : `${at}+=0.5`)
            .to(chip, { opacity: 0, duration: 0.15 }, ">-0.12")
            .to(q(`.seat[data-seat="${i}"] .seat-person`), { opacity: 1, scale: 1, duration: 0.45, ease: "back.out(2)" }, "<")
            .call(mark(q(`.seat[data-seat="${i}"]`)[0], "is-filled"), null, "<");
          const before = spent;
          spent += seat.price;
          const counter = { v: before };
          tl.to(q(".stage-bar i"), { scaleX: spent / BUDGET, duration: 0.6, ease: "power2.out" }, "<")
            .to(counter, { v: spent, duration: 0.6, ease: "power2.out", onUpdate: () => setTotal(counter.v) }, "<");
        });

        tl.to(q(".stage-ready"), { opacity: 1, y: 0, duration: 0.4, ease: "power2.out" }, "+=0.2")
          .to(q(".stage-ready .hl"), { "--hl": "100%", duration: 0.55, ease: "power2.inOut" }, "<0.1")
          .to(q(".stage-check path"), { strokeDashoffset: 0, duration: 0.4, ease: "power1.out" }, "<0.2")
          .to({}, { duration: 2.6 })
          .to(q(".seat-person, .stage-ready, .stage-cand[data-compare]"), { opacity: 0, duration: 0.35, ease: "power1.in" });

        // Run only while someone can see it.
        const st = ScrollTrigger.create({ trigger: root, start: "top bottom", end: "bottom top", onToggle: (self) => (self.isActive ? tl.play() : tl.pause()) });
        return () => { st.kill(); tl.kill(); };
      });
      return () => mm.revert();
    },
    { scope, dependencies: [size] }
  );

  return (
    <figure className={"stage" + (compact ? " is-compact" : "")} ref={scope}>
      <figcaption className="sr-only">{t("Example: three freelancers chosen for an online store, within a {{budget}} budget.", { budget: formatDZD(BUDGET) })}</figcaption>
      <div className="stage-board" aria-hidden="true">
        <article className="stage-brief">
          <p className="stage-kicker">{t("Example project")}</p>
          <h3>{t("Online store for a caftan brand")}</h3>
          <div className="stage-budget">
            <span>{t("Budget")}</span>
            <span className="stage-total"><bdi>{formatDZD(total)}</bdi> <small>/ <bdi>{formatDZD(BUDGET)}</bdi></small></span>
          </div>
          <div className="stage-bar"><i /></div>
          <ol className="stage-seats">
            {SEATS.map((s, i) => (
              <li key={s.role} className="seat" data-seat={i}>
                <span className="seat-role">{t(s.role)}</span>
                <span className="seat-slot">
                  <span className="seat-person"><img src={s.photo} alt="" width="56" height="56" loading="lazy" /></span>
                </span>
                <span className="seat-name"><bdi>{s.name}</bdi></span>
              </li>
            ))}
          </ol>
          <p className="stage-ready">
            <svg className="stage-check" viewBox="0 0 20 20" width="20" height="20"><path d="M4 10.5l4 4L16 6" pathLength="24" strokeDasharray="24" /></svg>
            <span className="hl">{t("Team ready")}</span>
            <span className="stage-date">{t("Done by {{date}}", { date: formatDate(done) })}</span>
          </p>
        </article>
        <ul className="stage-pool">
          {pool.map((p, i) => (
            <li key={i} className="stage-cand" data-seat={p.seat} data-compare={p.compare}>
              <Person p={p} small={compact} />
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
TeamStage.propTypes = { compact: PropTypes.bool };
