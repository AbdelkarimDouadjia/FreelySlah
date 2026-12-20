import { useRef, useState, useEffect } from "react";
import { FiPlay, FiPause, FiX, FiArrowUpRight, FiCheck, FiCpu, FiUser, FiRotateCcw } from "react-icons/fi";
import { t, N_ } from "../../i18n";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import "./motion-story.css";

const frames = [
  [N_("The brief"), N_("Launch an online store for my clothing brand")],
  [N_("The team"), N_("Create the brand and visuals")],
  [N_("The handoff"), N_("Write the product descriptions")],
  [N_("Your decision"), N_("Check every page before launch")],
];

function Film() {
  const root = useRef(null);
  const [chapter, setChapter] = useState(0);
  const [playing, setPlaying] = useState(() => matchMedia(MOTION_OK).matches);
  const ended = chapter === frames.length - 1 && !playing;
  useEffect(() => {
    if (!playing) return;
    const motion = matchMedia(MOTION_OK);
    const stop = () => setPlaying(false);
    motion.addEventListener("change", stop);
    const timer = setTimeout(() => {
      if (chapter === frames.length - 1) setPlaying(false);
      else setChapter(chapter + 1);
    }, 4200);
    return () => { clearTimeout(timer); motion.removeEventListener("change", stop); };
  }, [chapter, playing]);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const tl = gsap.timeline({defaults:{ease:"power3.out"}})
        .from(".cut-title", { yPercent:85, rotation:3, duration:.75 })
        .from(".cut-sheet", { y:130, rotation:-30, scale:.7, stagger:.13, duration:.8 }, .12);
      if (!playing) tl.progress(1);
    });
    return () => mm.revert();
  }, {scope:root, dependencies:[chapter,playing], revertOnUpdate:true});

  return <div ref={root} className="story-film">
    <div key={chapter} className={"story-cut cut-"+chapter}>
      <div aria-live="polite">
        <p>{t(frames[chapter][0])}</p>
        <div className="cut-mask"><h2 className="cut-title">{t(frames[chapter][1])}</h2></div>
      </div>
      <div className="cut-stack" aria-hidden="true">
        <div className="cut-sheet"><FiUser/>{t("Brand designer")}</div>
        <div className="cut-sheet"><FiCpu/>{t("Content agent")}</div>
        <div className="cut-sheet"><FiCheck/>{t("Awaiting review")}</div>
      </div>
    </div>
    <div className="cut-controls">
      <button type="button" aria-label={ended ? t("Replay") : playing ? t("Pause animation") : t("Resume animation")}
        onClick={() => { if (ended) setChapter(0); setPlaying(!playing); }}>
        {ended ? <FiRotateCcw/> : playing ? <FiPause/> : <FiPlay/>}
      </button>
      {frames.map(([title], i) => <button key={title} aria-label={t(title)} aria-current={chapter===i?"step":undefined}
        onClick={()=>{setPlaying(false);setChapter(i);}}><span/></button>)}
      <b dir="ltr">0{chapter+1} / 04</b>
    </div>
  </div>;
}

export default function Story() {
  const scope = useRef(null);
  const dialog = useRef(null);
  const [open, setOpen] = useState(false);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const timeline = gsap.timeline({scrollTrigger:{
        trigger:scope.current, start:"top 99%", end:"top 18%", scrub:.45
      }});
      timeline.from(".story-window", {clipPath:"inset(0 11% 0 11% round 160px)",ease:"none"},0)
        .from(".story-photo", {scale:1.16, yPercent:5,ease:"none"},0)
        .from(".story-ticket", {scale:.88,rotation:5,ease:"power2.out"},.08)
        .from(".story-path", {strokeDashoffset:1,ease:"none"},0);
    });
    return () => mm.revert();
  }, {scope});
  return <div className="story" ref={scope}>
    <div className="story-window">
      <img className="story-photo" src="/studio-print.webp" alt="" width="1536" height="1024" />
      <svg className="story-flourish" viewBox="0 0 400 240" fill="none" aria-hidden="true">
        <path className="story-path" pathLength="1" strokeDasharray="1" d="M-25 210Q160 32 162 122C165 219 8 75 225 67Q335 65 354 25L314 33M354 25L339 67"/>
      </svg>
      <button className="story-ticket" type="button" aria-haspopup="dialog" onClick={()=>{setOpen(true);dialog.current.showModal();}}>
        <span><FiPlay aria-hidden="true"/></span>{t("Watch the story")}
      </button>
    </div>
    <dialog ref={dialog} aria-label={t("Example project")} onClose={()=>setOpen(false)} onClick={e=>{if(e.target===dialog.current) dialog.current.close();}}>
      <div className="film-head"><span>{t("Example project")}</span>
        <button type="button" onClick={()=>dialog.current.close()} aria-label={t("Close")}><FiX/></button>
      </div>
      {open && <Film/>}
      <a href="#studio" className="story-link" onClick={()=>dialog.current.close()}>{t("Start with an idea")} <FiArrowUpRight aria-hidden="true"/></a>
    </dialog>
  </div>;
}
