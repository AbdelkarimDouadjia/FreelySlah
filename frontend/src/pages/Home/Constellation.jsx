// "How it works" as one drawing that changes while you read: an idea, the needs around it, the
// team those needs call for, the schedule the team becomes, the deliveries at the end.
// The drawing sits in a sticky column; the steps scroll normally beside it (no pinning, no
// scroll capture). The markup is the finished state, so without motion (reduced motion, no JS
// animation) the reader sees the complete plan; GSAP rewinds it to the idea and scrubs forward.
import { useRef } from "react";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";

const STEPS = [
  [N_("It starts as one idea."), N_("Write what you want in your own words. No forms full of jargon, no need to know who you need yet.")],
  [N_("The needs appear around it."), N_("FreelySlah reads the brief and lists the skills, the budget and the deadline it implies, and asks about what is missing.")],
  [N_("They form a team."), N_("Each need is matched to a professional or an approved AI agent. Work that needs judgment, a signature or a visit stays with people.")],
  [N_("The team becomes a schedule."), N_("Who starts when, who waits for whom, and what it all costs, within your budget. Nothing starts until you approve it.")],
  [N_("The work comes back to you."), N_("Every delivery waits for your review, and an agent's output is always marked as such. Payment is released when you approve.")],
];

// four team members: humans are circles, agents are squares with a cut corner
const MEMBERS = [
  { kind: "human", label: N_("Brand designer"), ring: [150, 125], row: [105, 250], lane: [62, 128], bar: [235, 160] },
  { kind: "agent", label: N_("Research agent"), ring: [450, 125], row: [235, 250], lane: [62, 208], bar: [120, 110] },
  { kind: "human", label: N_("Developer"), ring: [150, 365], row: [365, 250], lane: [62, 288], bar: [300, 230] },
  { kind: "agent", label: N_("Content agent"), ring: [450, 365], row: [495, 250], lane: [62, 368], bar: [345, 120] },
];
const CENTER = [300, 245];

const Mark = ({ kind }) =>
  kind === "human" ? (
    <circle r="21" className="cx-human" />
  ) : (
    <path d="M-20 -20 H10 L20 -10 V20 H-20 Z" className="cx-agent" />
  );

export default function Constellation() {
  const scope = useRef(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(scope);
        const stage = q(".cx-stage")[0];
        const members = q(".cx-member");
        const steps = q(".cx-step");
        // rewind to the idea alone
        gsap.set(q(".cx-idea"), { x: CENTER[0], y: CENTER[1], scale: 1.25, opacity: 1 });
        members.forEach((m) => gsap.set(m, { x: CENTER[0], y: CENTER[1], scale: 0, opacity: 0 }));
        gsap.set(q(".cx-link"), { strokeDashoffset: 1, opacity: 1 });
        gsap.set(q(".cx-need"), { opacity: 0, y: 10 });
        gsap.set(q(".cx-bar"), { scaleX: 0, transformOrigin: "0% 50%" });
        gsap.set(q(".cx-axis, .cx-done, .cx-approved, .cx-bracket"), { opacity: 0 });
        gsap.set(q(".cx-member text"), { y: 0 });

        // One unit of timeline per step. The change into step k plays over [k - 0.7, k], so the
        // drawing lands as that step becomes the active one; the rest of the unit is a hold.
        const tl = gsap.timeline({
          defaults: { ease: "power2.inOut", duration: 0.7 },
          scrollTrigger: {
            trigger: q(".cx-steps")[0],
            start: "top 60%",
            end: "bottom 70%",
            scrub: 0.6,
            onUpdate: (self) => {
              stage.style.setProperty("--story-progress", self.progress);
              const active = Math.min(steps.length - 1, Math.floor(self.progress * steps.length + 0.15));
              steps.forEach((s, i) => s.classList.toggle("is-active", i === active));
            },
          },
        });
        const at = (k) => k - 0.7;
        // into 2: needs appear on a ring, joined to the idea
        tl.to(q(".cx-idea"), { scale: 1 }, at(1))
          .to(q(".cx-link"), { strokeDashoffset: 0, stagger: 0.05 }, at(1))
          .to(members, { x: (i) => MEMBERS[i].ring[0], y: (i) => MEMBERS[i].ring[1], scale: 1, opacity: 1, stagger: 0.05, ease: "back.out(1.4)" }, at(1) + 0.1)
          .to(q(".cx-need"), { opacity: 1, y: 0, stagger: 0.08, duration: 0.4 }, at(1) + 0.25)
          // into 3: the needs close ranks into a team under the brief
          .to(q(".cx-link"), { opacity: 0, duration: 0.3 }, at(2))
          .to(q(".cx-idea"), { y: 105, scale: 0.8 }, at(2))
          .to(q(".cx-need"), { opacity: 0, duration: 0.3 }, at(2))
          .to(members, { x: (i) => MEMBERS[i].row[0], y: (i) => MEMBERS[i].row[1], stagger: 0.04 }, at(2))
          .to(q(".cx-bracket"), { opacity: 1, duration: 0.3 }, at(2) + 0.4)
          // into 4: the team lines up on a calendar, approved
          .to(q(".cx-idea, .cx-bracket"), { opacity: 0, duration: 0.3 }, at(3))
          .to(members, { x: (i) => MEMBERS[i].lane[0], y: (i) => MEMBERS[i].lane[1], scale: 0.85, stagger: 0.04, duration: 0.5 }, at(3))
          .to(q(".cx-axis"), { opacity: 1, duration: 0.3 }, at(3) + 0.2)
          .to(q(".cx-bar"), { scaleX: 1, stagger: 0.08, duration: 0.4, ease: "power3.out" }, at(3) + 0.3)
          .to(q(".cx-approved"), { opacity: 1, duration: 0.2 }, at(3) + 0.5)
          // into 5: deliveries come back for review
          .to(q(".cx-done"), { opacity: 1, stagger: 0.1, duration: 0.3, ease: "back.out(2)" }, at(4))
          .to({}, { duration: 0.3 }, 4.7);
      });
      return () => mm.revert();
    },
    { scope }
  );

  return (
    <section className="cx" id="how" ref={scope} aria-labelledby="cx-title">
      <div className="cx-intro">
        <span className="cx-caption">{t("Illustration")}</span>
        <h2 id="cx-title">{t("From a sentence to a finished project.")}</h2>
        <p>{t("How a brief turns into a team of people and agents, a schedule, and work you approve.")}</p>
      </div>
      <div className="cx-grid">
        <ol className="cx-steps">
          {STEPS.map(([h, p], i) => (
            <li key={h} className={`cx-step${i === 0 ? " is-active" : ""}`}>
              <span className="cx-n" aria-hidden="true">{i + 1}</span>
              <h3>{t(h)}</h3>
              <p>{t(p)}</p>
            </li>
          ))}
        </ol>
        <div className="cx-stage" aria-hidden="true">
          <svg viewBox="0 0 600 470" dir="ltr">
            <g className="cx-axis">
              {[N_("Week 1"), N_("Week 3"), N_("Week 5")].map((w, i) => (
                <text key={w} x={130 + i * 160} y="70" className="cx-week">{t(w)}</text>
              ))}
              {[0, 1, 2, 3].map((i) => <line key={i} x1={120 + i * 160} x2={120 + i * 160} y1="84" y2="405" className="cx-grid-line" />)}
            </g>
            {MEMBERS.map((m) => (
              <line key={m.label} className="cx-link" pathLength="1" x1={CENTER[0]} y1={CENTER[1]} x2={m.ring[0]} y2={m.ring[1]} />
            ))}
            {MEMBERS.map((m) => (
              <g key={`bar-${m.label}`}>
                <rect className={`cx-bar is-${m.kind}`} x={m.bar[0]} y={m.lane[1] - 13} width={m.bar[1]} height="26" rx="3" />
                <g className="cx-done" transform={`translate(${m.bar[0] + m.bar[1] + 18} ${m.lane[1]})`}>
                  <circle r="11" />
                  <path d="M-5 0 L-1 4 L5 -4" />
                </g>
              </g>
            ))}
            <path className="cx-bracket" d="M80 205 V195 H520 V205 M300 195 V150" />
            <g className="cx-idea" transform={`translate(${CENTER[0]} ${CENTER[1]})`} style={{ opacity: 0 }}>
              <rect x="-62" y="-24" width="124" height="48" rx="24" />
              <text y="5">{t("Your idea")}</text>
            </g>
            <g className="cx-need" transform="translate(300 60)" style={{ opacity: 0 }}>
              <rect x="-70" y="-15" width="140" height="30" rx="15" />
              <text y="5">{t("Budget and deadline")}</text>
            </g>
            <g className="cx-need" transform="translate(300 430)" style={{ opacity: 0 }}>
              <rect x="-70" y="-15" width="140" height="30" rx="15" />
              <text y="5">{t("Skills it needs")}</text>
            </g>
            {MEMBERS.map((m) => (
              <g key={m.label} className="cx-member" transform={`translate(${m.lane[0]} ${m.lane[1]}) scale(.85)`}>
                <Mark kind={m.kind} />
                <text y="42">{t(m.label)}</text>
              </g>
            ))}
            <g className="cx-approved" transform="translate(478 32)">
              <rect x="-80" y="-16" width="160" height="32" rx="16" />
              <text y="5">{t("Plan approved by you")}</text>
            </g>
          </svg>
        </div>
      </div>
    </section>
  );
}
