// An illustration of the shared workspace: people and agents on one project, an agent run going
// through its states (queued, running, awaiting review, completed) and the client's approval.
// It plays on a loop while visible; with reduced motion it shows the run waiting for review.
import { useRef, useState } from "react";
import { FiCheck, FiPause, FiPlay } from "react-icons/fi";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";

const TEAM = [
  { kind: "human", name: N_("Brand designer"), state: N_("In progress") },
  { kind: "agent", name: N_("Research agent"), state: N_("Awaiting review"), live: true },
  { kind: "human", name: N_("Commerce developer"), state: N_("Waiting for the brand") },
  { kind: "agent", name: N_("Content agent"), state: N_("Draft") },
];
const RUN_STATES = [N_("Queued"), N_("Running"), N_("Awaiting review"), N_("Completed")];

export default function WorkspaceDemo() {
  const scope = useRef(null);
  const playback = useRef(null);
  const [paused, setPaused] = useState(false);
  const manuallyPaused = useRef(false);

  function togglePlayback() {
    manuallyPaused.current = !manuallyPaused.current;
    setPaused(manuallyPaused.current);
    playback.current?.paused(manuallyPaused.current);
  }

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const q = gsap.utils.selector(scope);
        const chip = q(".wd-run .wd-state")[0];
        const teamChip = q(".wd-member.is-live .wd-state")[0];
        const labels = RUN_STATES.map((s) => t(s));
        const say = (i) => () => {
          [chip, teamChip].forEach((el) => {
            if (el?.firstChild) el.firstChild.nodeValue = labels[i];
            el?.setAttribute("data-state", String(i));
          });
        };
        const tl = gsap.timeline({ repeat: -1, repeatDelay: 1.2, paused: true });
        playback.current = tl;
        tl.call(say(0))
          .set(q(".wd-progress i"), { scaleX: 0 })
          .set(q(".wd-output"), { opacity: 0, y: 12 })
          .set(q(".wd-approve"), { opacity: 0.35, scale: 1 })
          .set(q(".wd-log li"), { opacity: 0, x: -8 })
          .to(q(".wd-log li")[0], { opacity: 1, x: 0, duration: 0.4 }, 0.3)
          .call(say(1), null, 1.1)
          .to(q(".wd-log li")[1], { opacity: 1, x: 0, duration: 0.4 }, 1.1)
          .to(q(".wd-progress i"), { scaleX: 1, duration: 2.4, ease: "power1.inOut" }, 1.1)
          .to(q(".wd-log li")[2], { opacity: 1, x: 0, duration: 0.4 }, 2.4)
          .call(say(2), null, 3.6)
          .to(q(".wd-output"), { opacity: 1, y: 0, duration: 0.6, ease: "expo.out" }, 3.6)
          .to(q(".wd-approve"), { opacity: 1, duration: 0.3 }, 3.9)
          .to(q(".wd-approve"), { scale: 0.94, duration: 0.12, yoyo: true, repeat: 1 }, 5.4)
          .call(say(3), null, 5.7)
          .to(q(".wd-log li")[3], { opacity: 1, x: 0, duration: 0.4 }, 5.7)
          .to({}, { duration: 1.6 });
        const st = gsap.timeline({ scrollTrigger: { trigger: scope.current, start: "top 75%", end: "bottom top", onToggle: (s) => (s.isActive && !manuallyPaused.current ? tl.play() : tl.pause()) } });
        return () => {
          playback.current = null;
          say(2)();
          st.kill();
        };
      });
      return () => mm.revert();
    },
    { scope }
  );

  return (
    <section className="wd" id="workspace" ref={scope} aria-labelledby="wd-title">
      <div className="wd-copy">
        <h2 id="wd-title">{t("One workspace for everyone on the project.")}</h2>
        <p>{t("People and agents work from the same plan. You see what each one is doing, what it costs, and what is waiting for your decision.")}</p>
        <ul className="wd-points">
          <li><span className="wd-dot is-human" aria-hidden="true" />{t("People deliver files, updates and milestones.")}</li>
          <li><span className="wd-dot is-agent" aria-hidden="true" />{t("Agents run only the tasks you approved, within a spending cap.")}</li>
          <li><FiCheck aria-hidden="true" />{t("Nothing is final until you accept it.")}</li>
        </ul>
        <button type="button" className="wd-toggle" onClick={togglePlayback}>
          {paused ? <FiPlay aria-hidden="true" /> : <FiPause aria-hidden="true" />}
          {paused ? t("Resume animation") : t("Pause animation")}
        </button>
      </div>

      <figure className="wd-board">
        <figcaption className="sr-only">{t("Illustration: a research agent finishes a run and waits for the client to approve its report.")}</figcaption>
        <div aria-hidden="true">
          <div className="wd-top">
            <b>{t("Launch your online store")}</b>
            <span>{t("Illustration")}</span>
          </div>
          <div className="wd-cols">
            <ul className="wd-team">
              {TEAM.map((m) => (
                <li key={m.name} className={`wd-member is-${m.kind}${m.live ? " is-live" : ""}`}>
                  <span className="wd-mark" />
                  <span className="wd-who">{t(m.name)}</span>
                  <span className="wd-state" data-state={m.live ? "2" : undefined}>{t(m.state)}</span>
                </li>
              ))}
            </ul>
            <div className="wd-run">
              <div className="wd-run-head">
                <span className="wd-mark is-agent" />
                <div>
                  <b>{t("Research agent")}</b>
                  <small>{t("Compare similar stores and prices")}</small>
                </div>
                <span className="wd-state" data-state="2">{t("Awaiting review")}</span>
              </div>
              <div className="wd-progress"><i /></div>
              <ol className="wd-log">
                <li>{t("Approved by you: read the brief, no other access")}</li>
                <li>{t("Started, spending cap set")}</li>
                <li>{t("12 stores compared")}</li>
                <li>{t("Report accepted")}</li>
              </ol>
              <div className="wd-output">
                <p className="wd-file">{t("Competitor report")} <small>{t("Made by an agent")}</small></p>
                <div className="wd-actions">
                  <span className="wd-reject">{t("Ask for changes")}</span>
                  <span className="wd-approve">{t("Accept")}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </figure>
    </section>
  );
}
