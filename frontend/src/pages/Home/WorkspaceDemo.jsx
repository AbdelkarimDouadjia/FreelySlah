import { useRef, useState } from "react";
import { FiArrowUpRight, FiCheck, FiPause, FiPlay, FiRotateCcw } from "react-icons/fi";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { t, N_ } from "../../i18n";
import "./workspace-demo.css";

const decisions = {
  approve: N_("You accepted this example delivery."),
  revise: N_("You requested a revision. The photographer would receive your note."),
};

// A local illustration, deliberately separate from real agent runs, project
// approvals, messages and payment controls. Playback never makes the decision.
export default function WorkspaceDemo() {
  const scope = useRef(null);
  const playback = useRef(null);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(true);
  const [choice, setChoice] = useState("");
  const [revision, setRevision] = useState("");
  const [run, setRun] = useState(0);
  const manuallyPaused = useRef(false);
  const response = useRef(null);

  function togglePlayback() {
    manuallyPaused.current = !manuallyPaused.current;
    setPaused(manuallyPaused.current);
    playback.current?.paused(manuallyPaused.current);
  }
  function finish() {
    playback.current?.progress(1);
    requestAnimationFrame(() => response.current?.focus({preventScroll:true}));
    setReady(true);
  }
  function decide(value) {
    setChoice(value);
    requestAnimationFrame(() => response.current?.focus({preventScroll:true}));
  }
  function restart() {
    setChoice("");
    setRevision("");
    setPaused(false);
    manuallyPaused.current = false;
    setRun(n => n+1);
    requestAnimationFrame(() => scope.current?.querySelector(".wd-preview")?.focus({preventScroll:true}));
  }

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(scope);
      if (scope.current.querySelector(".wd-result form, .wd-result [role=status]")) return;
      setReady(false);
      const tl = gsap.timeline({
        paused: true,
        onComplete: () => { setReady(true); },
        scrollTrigger: {
          trigger: scope.current, start: "top 75%", end: "bottom top",
          onToggle: self => {
            const player = playback.current;
            if (self.isActive && !manuallyPaused.current && player?.progress() < 1) player.play();
            else player?.pause();
          },
        },
      });
      playback.current = tl;
      tl.fromTo(q(".wd-progress i"), {scaleX:0}, {scaleX:1, duration:4.7,ease:"power1.inOut"}, 0)
        .fromTo(q(".wd-strip img"), {clipPath:"inset(0 100% 0 0)"}, {
          clipPath:"inset(0 0% 0 0)", duration:.75, stagger:.75, ease:"power2.out"}, .14)
        .fromTo(q(".wd-scan"), {xPercent:-100}, {xPercent:620,duration:3.85,ease:"power1.inOut"}, .25)
        .to(q(".wd-scan"), {opacity:0,duration:.32}, 3.96);
      if (tl.scrollTrigger?.isActive && !manuallyPaused.current) tl.play();
      return () => {
        playback.current = null;
        setReady(true);
      };
    });
    return () => mm.revert();
  }, {scope,dependencies:[run],revertOnUpdate:true});

  return (
    <section className="wd" id="workspace" ref={scope} aria-labelledby="wd-title">
      <div className="wd-copy">
        <p className="wd-kicker">{t("Collaborative workspace")}</p>
        <h2 id="wd-title">{t("Would you sign off?")}</h2>
        <p>{t("The photographer has sent the lookbook. A delivery checker compares the handoff note with the brief. Only you can judge the photos.")}</p>
        <p>{t("Try a decision here. No messages are sent and no money moves.")}</p>
      </div>
      <div className="wd-board">
        <div className="wd-preview" tabIndex={-1}>
          <div className="wd-bar"><b>{t("Lookbook")}</b><span>{t("Example project")}</span></div>
          <div className="wd-strip" aria-label={t("Photos to review")} role="group">
            <img src="/film/fitting.webp" loading="lazy" alt={t("A stylist adjusts the jacket before the shoot.")} width="1280" height="720" />
            <img src="/film/red.webp" loading="lazy" alt={t("The finished red suit in the studio.")} width="1280" height="720" />
            <img src="/film/set.webp" loading="lazy" alt={t("A full-length view of the set.")} width="1280" height="720" />
            <span className="wd-scan" aria-hidden="true" hidden={ready} />
          </div>
        </div>
        <div className="wd-sheet">
          <div className="wd-status">
            <b>{t("Delivery checker")}</b>
            <span role="status">{!ready ? t("Running") : choice === "approve" ? t("Accepted") :
              choice === "revise" ? t("Revision requested") : t("Awaiting review")}</span>
          </div>
          <div className="wd-progress" aria-hidden="true"><i /></div>
          <div className="wd-result">
            {!ready ? (
              <>
                <p>{t("Checking the delivery note for the requested shots…")}</p>
                <div className="wd-actions">
                  <button type="button" className="wd-toggle" onClick={togglePlayback}>
                    {paused ? <FiPlay aria-hidden="true" /> : <FiPause aria-hidden="true" />}
                    {paused ? t("Resume animation") : t("Pause animation")}
                  </button>
                  <button type="button" onClick={finish}>{t("Skip to review")} <FiArrowUpRight aria-hidden="true" /></button>
                </div>
              </>
            ) : choice === "note" ? (
              <form onSubmit={event => {
                event.preventDefault();
                if (revision.trim()) decide("revise");
              }}>
                <label htmlFor="wd-note">{t("What would you change?")}</label>
                <textarea id="wd-note" dir="auto" ref={response} required maxLength={400}
                  value={revision} onChange={event => setRevision(event.target.value)} />
                <div className="wd-actions">
                  <button type="submit" className="wd-confirm" disabled={!revision.trim()}>{t("Request revision")}</button>
                  <button type="button" onClick={() => decide("")}>{t("Cancel")}</button>
                </div>
              </form>
            ) : choice ? (
              <>
                <p role="status" tabIndex={-1} ref={response}>{t(decisions[choice])}</p>
                {choice === "revise" && <blockquote dir="auto">{revision}</blockquote>}
                <div className="wd-actions">
                  <button type="button" className="wd-confirm" onClick={restart}><FiRotateCcw aria-hidden="true" />{t("Try again")}</button>
                </div>
              </>
            ) : (
              <>
                <p>{t("The note lists all three shots. Review the photos before accepting.")}</p>
                <div className="wd-actions">
                  <button ref={response} type="button" className="wd-confirm" onClick={() => decide("approve")}><FiCheck aria-hidden="true" />{t("Accept")}</button>
                  <button type="button" onClick={() => decide("note")}>{t("Ask for changes")}</button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
