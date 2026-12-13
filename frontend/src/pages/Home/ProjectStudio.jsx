// The home page's product stage: a visitor writes an idea, picks People, AI agents or a hybrid
// team, and watches an example plan re-form. It never hires or runs anything: the plans are
// prepared examples, matched to the idea by keywords, and the stage says so.
// Rules it demonstrates (the same ones the real planner keeps):
//   - a task an agent can't do (judgment, accountability, on-site work) stays with a person, and says why
//   - in a hybrid team every agent's output is checked by a named person before it reaches you
import { useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiCheck } from "react-icons/fi";
import { gsap, Flip, useGSAP, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";

const PRESETS = {
  store: {
    idea: N_("Launch an online store for my clothing brand"),
    title: N_("Launch your online store"),
    words: ["store", "shop", "boutique", "commerce", "clothing", "brand", "vêtement", "magasin", "متجر", "ملابس", "علامة"],
    packages: [
      { phase: 0, human: N_("Market researcher"), agent: N_("Research agent"), task: N_("Compare similar stores and prices") },
      { phase: 1, human: N_("Brand designer"), why: N_("Brand choices need human judgment"), task: N_("Create the brand and visuals") },
      { phase: 1, human: N_("Commerce developer"), why: N_("Payment setup needs an accountable person"), task: N_("Build the storefront") },
      { phase: 1, human: N_("Copywriter"), agent: N_("Content agent"), task: N_("Write the product descriptions") },
      { phase: 2, human: N_("QA tester"), agent: N_("Quality check agent"), task: N_("Check every page before launch") },
    ],
  },
  study: {
    idea: N_("A market study on electric scooters in North Africa"),
    title: N_("Deliver a market study"),
    words: ["study", "research", "report", "market", "analysis", "survey", "étude", "rapport", "marché", "دراسة", "تقرير", "سوق"],
    packages: [
      { phase: 0, human: N_("Research analyst"), agent: N_("Research agent"), task: N_("Gather sources and figures") },
      { phase: 1, human: N_("Data analyst"), agent: N_("Data analysis agent"), task: N_("Turn the figures into charts") },
      { phase: 1, human: N_("Industry expert"), why: N_("Conclusions need an expert who signs them"), task: N_("Interpret the market") },
      { phase: 2, human: N_("Editor"), agent: N_("Translation agent"), task: N_("Edit and translate the report") },
    ],
  },
  home: {
    idea: N_("Renovate my bathroom in Oran"),
    title: N_("Renovate a bathroom"),
    words: ["renovat", "bathroom", "kitchen", "plumb", "tile", "paint", "rénov", "salle de bain", "plomb", "cuisine", "حمام", "ترميم", "سباك", "مطبخ"],
    packages: [
      { phase: 0, human: N_("Project planner"), agent: N_("Planning agent"), task: N_("List the work and materials") },
      { phase: 1, human: N_("Plumber"), why: N_("On-site work is done by people"), task: N_("Replace pipes and fittings") },
      { phase: 1, human: N_("Tiler"), why: N_("On-site work is done by people"), task: N_("Lay the floor and wall tiles") },
      { phase: 2, human: N_("Site supervisor"), why: N_("On-site checks need a person"), task: N_("Inspect the finished work") },
    ],
  },
};
const PHASES = [N_("Prepare"), N_("Create"), N_("Review and deliver")];
const MODES = [
  { id: "people", label: N_("People") },
  { id: "agents", label: N_("AI agents") },
  { id: "hybrid", label: N_("Hybrid team") },
];

/** Who does a work package in a mode. An agent never silently takes a task it can't do. */
const resolve = (p, mode) => {
  if (mode === "people" || !p.agent) return { kind: "human", name: p.human, note: mode === "agents" && p.why ? p.why : null };
  return { kind: "agent", name: p.agent, reviewer: mode === "hybrid" ? p.human : null };
};

const matchPreset = (text) => {
  const s = text.toLowerCase();
  let best = null;
  let score = 0;
  for (const [key, p] of Object.entries(PRESETS)) {
    const n = p.words.filter((w) => s.includes(w)).length;
    if (n > score) [best, score] = [key, n];
  }
  return best;
};

const Card = ({ p, mode }) => {
  const r = resolve(p, mode);
  return (
    <li className={`ps-card is-${r.kind}${r.note ? " is-flagged" : ""}`}>
      <span className="ps-mark" aria-hidden="true" />
      <div>
        <p className="ps-name">{t(r.name)}</p>
        <p className="ps-task">{t(p.task)}</p>
        <p className="ps-meta">
          {r.kind === "agent"
            ? r.reviewer
              ? t("Checked by: {{role}}", { role: t(r.reviewer) })
              : t("You review the output")
            : r.note
              ? t(r.note)
              : t("Independent professional")}
        </p>
      </div>
    </li>
  );
};
Card.propTypes = { p: PropTypes.object.isRequired, mode: PropTypes.string.isRequired };

export default function ProjectStudio() {
  const scope = useRef(null);
  const flipState = useRef(null);
  const [text, setText] = useState(t(PRESETS.store.idea));
  const [preset, setPreset] = useState("store");
  const [mode, setMode] = useState("hybrid");
  const deferred = useDeferredValue(text);
  const plan = PRESETS[preset];

  const motionOk = () => typeof window !== "undefined" && window.matchMedia(MOTION_OK).matches;
  // record where every card is, then change: the layout effect below animates from there
  const change = (fn) => {
    if (motionOk() && scope.current) flipState.current = Flip.getState(scope.current.querySelectorAll(".ps-card, .ps-count b"));
    fn();
  };

  useEffect(() => {
    const k = matchPreset(deferred);
    if (k && k !== preset) change(() => setPreset(k));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reacts to the text only
  }, [deferred]);

  useLayoutEffect(() => {
    const state = flipState.current;
    if (!state || !scope.current) return;
    flipState.current = null;
    Flip.from(state, {
      targets: scope.current.querySelectorAll(".ps-card, .ps-count b"),
      duration: 0.7,
      ease: "expo.out",
      stagger: 0.03,
      onEnter: (els) => gsap.fromTo(els, { opacity: 0, y: 18, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.55, ease: "back.out(1.6)", stagger: 0.06 }),
    });
    gsap.fromTo(scope.current.querySelectorAll(".ps-rail i"), { scaleX: 0 }, { scaleX: 1, duration: 0.9, ease: "power3.inOut", stagger: 0.18 });
  }, [mode, preset]);

  // first appearance: the phases lay down left to right, the cards drop into them
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        gsap.timeline({ scrollTrigger: { trigger: scope.current, start: "top 85%", once: true } })
          .from(".ps-phase h4", { opacity: 0, y: 10, stagger: 0.12, duration: 0.5, ease: "power3.out" })
          .from(".ps-rail i", { scaleX: 0, stagger: 0.18, duration: 0.8, ease: "power3.inOut" }, "<")
          .from(".ps-card", { opacity: 0, y: 26, scale: 0.94, stagger: 0.07, duration: 0.6, ease: "back.out(1.5)" }, "-=0.6");
      });
      return () => mm.revert();
    },
    { scope }
  );

  const resolved = plan.packages.map((p) => resolve(p, mode));
  const people = resolved.filter((r) => r.kind === "human").length + resolved.filter((r) => r.reviewer).length;
  const agents = resolved.filter((r) => r.kind === "agent").length;
  const inputId = "studio-idea";

  return (
    <section className="ps" ref={scope} aria-labelledby="ps-title">
      <header className="ps-bar">
        <p id="ps-title">{t("Project studio")}</p>
        <p className="ps-honest"><span aria-hidden="true" />{t("Example plans. Nothing is hired or run here.")}</p>
      </header>
      <div className="ps-body">
        <div className="ps-brief">
          <label htmlFor={inputId} className="ps-label">{t("What are you building?")}</label>
          <textarea id={inputId} rows={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />
          <div className="ps-examples" role="group" aria-label={t("Examples")}>
            {Object.entries(PRESETS).map(([k, p]) => (
              <button key={k} type="button" aria-pressed={preset === k} onClick={() => { setText(t(p.idea)); change(() => setPreset(k)); }}>
                {t(p.title)}
              </button>
            ))}
          </div>
          <p className="ps-label" id="ps-mode">{t("Who does the work?")}</p>
          <div className="ps-modes" role="radiogroup" aria-labelledby="ps-mode">
            {MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} onClick={() => mode !== m.id && change(() => setMode(m.id))}>
                <span className={`ps-glyph is-${m.id}`} aria-hidden="true" />
                {t(m.label)}
              </button>
            ))}
          </div>
          <Link className="ps-go" to={`/createproject?idea=${encodeURIComponent(text.slice(0, 300))}`}>
            {t("Turn this into a real plan")} <FiArrowUpRight aria-hidden="true" />
          </Link>
          <p className="ps-fine">{t("The real planner reads your words when you post the project, and you approve every hire.")}</p>
        </div>

        <div className="ps-plan" aria-live="polite">
          <div className="ps-plan-head">
            <h3>{t(plan.title)}</h3>
            <p className="ps-count">
              <b>{t("{{count}} people", { count: people })}</b>
              <b>{t("{{count}} agents", { count: agents })}</b>
            </p>
          </div>
          <div className="ps-phases">
            {PHASES.map((ph, i) => (
              <div className="ps-phase" key={ph}>
                <h4>{t(ph)}</h4>
                <div className="ps-rail"><i /></div>
                <ul>
                  {plan.packages.map((p, j) => p.phase === i && <Card key={`${preset}-${j}`} p={p} mode={mode} />)}
                </ul>
              </div>
            ))}
          </div>
          <p className="ps-approve"><FiCheck aria-hidden="true" /> {t("You approve the plan before any work begins.")}</p>
        </div>
      </div>
    </section>
  );
}
