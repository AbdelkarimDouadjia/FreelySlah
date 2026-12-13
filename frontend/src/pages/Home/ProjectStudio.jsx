// The home page's product stage: a visitor writes an idea, picks People, AI agents or a hybrid
// team, and watches an example plan re-form. It never hires or runs anything: the plans are
// prepared examples, matched to the idea by keywords, and the stage says so.
// Rules it demonstrates (the same ones the real planner keeps):
//   - a task an agent can't do (judgment, accountability, on-site work) stays with a person, and says why
//   - in a hybrid team every agent's output is checked by a named person before it reaches you
import { useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link } from "react-router-dom";
import { FiArrowUpRight, FiCheckCircle, FiClipboard, FiCpu, FiGitMerge, FiLayers, FiShield, FiUser, FiUsers } from "react-icons/fi";
import { gsap, Flip, useGSAP, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";
import "./project-studio.css";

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
const PHASE_ICONS = [FiClipboard, FiLayers, FiCheckCircle];
const MODES = [
  { id: "people", label: N_("People"), Icon: FiUsers },
  { id: "agents", label: N_("AI agents"), Icon: FiCpu },
  { id: "hybrid", label: N_("Hybrid team"), Icon: FiGitMerge },
];

function moveMode(event, index) {
  const forward = document.documentElement.dir === "rtl" ? -1 : 1;
  const targets = {
    ArrowRight: index + forward, ArrowLeft: index - forward,
    ArrowDown: index + 1, ArrowUp: index - 1,
    Home: 0, End: MODES.length - 1,
  };
  if (!Object.hasOwn(targets, event.key)) return;
  event.preventDefault();
  const next = event.currentTarget.parentElement.children[(targets[event.key] + MODES.length) % MODES.length];
  next.focus();
  next.click();
}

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
  const Icon = r.kind === "human" ? FiUser : FiCpu;
  return (
    <li className={`ps-card is-${r.kind}${r.note ? " is-flagged" : ""}`}>
      <span className="ps-assignee" aria-hidden="true"><Icon /></span>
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
  const plan = PRESETS[preset];

  const motionOk = () => typeof window !== "undefined" && window.matchMedia(MOTION_OK).matches;
  // record where every card is, then change: the layout effect below animates from there
  const change = (fn) => {
    if (motionOk() && scope.current) flipState.current = Flip.getState(scope.current.querySelectorAll(".ps-card, .ps-count b"));
    fn();
  };

  function updateIdea(value, key = matchPreset(value)) {
    setText(value);
    if (key && key !== preset) change(() => setPreset(key));
  }

  // first appearance: the phases lay down left to right, the cards drop into them
  useGSAP(
    () => {
      const state = flipState.current;
      flipState.current = null;
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const select = gsap.utils.selector(scope);
        if (state) Flip.from(state, {
          targets: select(".ps-card, .ps-count b"),
          duration: 0.52, ease: "power3.out", stagger: 0.03,
          onEnter: (els) => gsap.from(els, { y: 18, scale: 0.94, duration: 0.5, ease: "back.out(1.6)", stagger: 0.06 }),
        });
        const sequence = gsap.timeline(state ? {} : {
          scrollTrigger: { trigger: select(".ps-phases")[0], start: "top 90%", once: true },
        });
        sequence.from(select(".ps-modes [aria-checked=true] svg"), { rotation: -32, scale: 0.6, duration: 0.45, ease: "back.out(2)" });
        select(".ps-phase").forEach((phase, index) => {
          const at = index * 0.19;
          sequence
            .from(phase.querySelector(".ps-rail i"), { scaleX: 0, duration: 0.48, ease: "power2.inOut" }, at)
            .from(phase.querySelectorAll(".ps-assignee"), { scale: 0.45, rotation: -45, stagger: 0.07, duration: 0.48, ease: "back.out(2)" }, at + 0.12);
          if (!state) sequence.from(phase.querySelectorAll(".ps-card"), { y: 20, scale: 0.95, stagger: 0.07, duration: 0.6, ease: "power3.out" }, at);
        });
        sequence.from(select(".ps-approve svg"), { scale: 0.6, y: -6, ease: "back.out(2)", duration: 0.45 }, 0.78);
      });
      return () => mm.revert();
    },
    { scope, dependencies: [preset, mode], revertOnUpdate: true }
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
          <textarea id={inputId} dir="auto" rows={3} maxLength={300} value={text} onChange={(e) => updateIdea(e.target.value)} />
          <div className="ps-examples" role="group" aria-label={t("Examples")}>
            {Object.entries(PRESETS).map(([k, p]) => (
              <button key={k} type="button" aria-pressed={preset === k} onClick={() => updateIdea(t(p.idea), k)}>
                {t(p.title)}
              </button>
            ))}
          </div>
          <p className="ps-label" id="ps-mode">{t("Who does the work?")}</p>
          <div className="ps-modes" role="radiogroup" aria-labelledby="ps-mode">
            {MODES.map((m, index) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id}
                tabIndex={mode === m.id ? 0 : -1} onKeyDown={(event) => moveMode(event, index)}
                onClick={() => mode !== m.id && change(() => setMode(m.id))}>
                <m.Icon size={20} aria-hidden="true" />
                {t(m.label)}
              </button>
            ))}
          </div>
          <Link className="ps-go" to={`/createproject?${new URLSearchParams({ idea: text.slice(0, 300) })}`}>
            {t("Turn this into a real plan")} <FiArrowUpRight aria-hidden="true" />
          </Link>
          <p className="ps-fine">{t("The real planner reads your words when you post the project, and you approve every hire.")}</p>
        </div>

        <div className="ps-plan">
          <div className="ps-plan-head" aria-live="polite" aria-atomic="true">
            <h3>{t(plan.title)}</h3>
            <p className="ps-count">
              <b>{t("{{count}} people", { count: people })}</b>
              <b>{t("{{count}} agents", { count: agents })}</b>
            </p>
          </div>
          <div className="ps-phases">
            {PHASES.map((ph, i) => {
              const PhaseIcon = PHASE_ICONS[i];
              return (
              <div className="ps-phase" key={ph}>
                <h4><PhaseIcon aria-hidden="true" />{t(ph)}</h4>
                <div className="ps-rail"><i /></div>
                <ul>
                  {plan.packages.map((p, j) => p.phase === i && <Card key={`${preset}-${j}`} p={p} mode={mode} />)}
                </ul>
              </div>
              );
            })}
          </div>
          <p className="ps-approve"><FiShield aria-hidden="true" /> {t("You approve the plan before any work begins.")}</p>
        </div>
      </div>
    </section>
  );
}
