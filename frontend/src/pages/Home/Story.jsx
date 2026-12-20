import { useEffect, useRef, useState } from "react";
import { FiArrowUpRight, FiPause, FiPlay, FiX } from "react-icons/fi";
import { langInfo, LANGUAGES, t } from "../../i18n";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import "./motion-story.css";

const film = "/film/in-the-right-hands.mp4";

// The reel is decorative. Do not fetch it for reduced motion or data saver,
// or keep a decoder playing when the film or another tab is in front.
function useReel(ref, blocked) {
  const [paused, setPaused] = useState(false);
  const [available, setAvailable] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const video = ref.current;
    const motion = matchMedia(MOTION_OK);
    let visible = false;
    let active = true;
    const sync = () => {
      const allowed = motion.matches && !navigator.connection?.saveData && !failed;
      setAvailable(allowed);
      if (!allowed || paused || blocked || !visible || document.hidden) {
        video.pause();
        return;
      }
      if (!video.hasAttribute("src")) video.src = "/film/studio-loop.mp4";
      video.muted = true;
      video.play().catch(error => {
        if (active && error.name !== "AbortError") setPaused(true);
      });
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(video.parentElement);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      observer.disconnect();
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      video.pause();
    };
  }, [ref, blocked, paused, failed]);
  return { available, paused, toggle: () => setPaused(p => !p), fail: () => setFailed(true) };
}

function Aperture() {
  return (
    <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" className="shutter">
      {Array.from({ length: 8 }, (_, i) =>
        <path key={i} d="M50 4A46 46 0 0 1 82.53 17.47L66 34L47 28Z" transform={`rotate(${i * 45} 50 50)`} />
      )}
    </svg>
  );
}

export default function Story() {
  const scope = useRef(null);
  const dialog = useRef(null);
  const trailer = useRef(null);
  const reel = useRef(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const [caption, setCaption] = useState(langInfo().code);
  const preview = useReel(reel, open);

  // The dialog stays mounted for native focus return. The long film only gets
  // a source on a user gesture, which is also when browsers allow its audio.
  function watch() {
    const video = trailer.current;
    dialog.current.showModal();
    setOpen(true);
    setError(false);
    if (!video.hasAttribute("src")) video.src = film;
    video.currentTime = 0;
    video.play().catch(() => { if (video.error) setError(true); });
  }

  function close() {
    trailer.current.pause();
    setOpen(false);
  }

  useEffect(() => {
    const tracks = trailer.current.textTracks;
    const sync = () => setCaption(Array.from(tracks).find(track => track.mode === "showing")?.language || "");
    tracks.addEventListener("change", sync);
    return () => tracks.removeEventListener("change", sync);
  }, []);

  function switchCaption(code) {
    for (const track of trailer.current.textTracks) {
      track.mode = track.language === code ? "showing" : "disabled";
    }
    setCaption(code);
  }

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const q = gsap.utils.selector(scope);
      const stage = q(".story-window")[0];
      const shutter = gsap.timeline({
        defaults: { ease: "power1.inOut" },
        scrollTrigger: {
          trigger: scope.current, start: "top 48%", end: "bottom 98%",
          scrub: .32, invalidateOnRefresh: true,
        },
      });
      shutter.to(".reel-left", { xPercent: -103, duration: .6 }, 0)
        .to(".reel-right", { xPercent: 103, duration: .6 }, 0)
        .to(".reel-left img", { xPercent: 32, duration: .6 }, 0)
        .to(".reel-right img", { xPercent: -32, duration: .6 }, 0)
        .to(".reel-center", { scale: 1, duration: .9 }, 0)
        .to(".reel-mask", { "--iris-inset": "0%", "--iris-radius": "0px", duration: .6 }, 0)
        .to(".reel-copy", { yPercent: 0, opacity: 1, duration: .36 }, .45)
        .to(".reel-shade", { opacity: 1, duration: .4 }, .43)
        .to(".story-ticket", { top: "45%", left: "50%", duration: .76 }, 0)
        .to(".shutter", { rotate: 145, ease: "none", duration: 1 }, 0);
      // A restrained magnetic response within the play target, never a custom cursor.
      const trigger = q(".story-ticket")[0];
      const x = gsap.quickTo(".ticket-core", "x", { duration: .44, ease: "power3.out" });
      const y = gsap.quickTo(".ticket-core", "y", { duration: .44, ease: "power3.out" });
      const follow = event => {
        if (event.pointerType === "touch") return;
        const rect = trigger.getBoundingClientRect();
        x((event.clientX - rect.x - rect.width / 2) * .28);
        y((event.clientY - rect.y - rect.height / 2) * .28);
      };
      const reset = () => { x(0); y(0); };
      trigger.addEventListener("pointermove", follow);
      trigger.addEventListener("pointerleave", reset);
      gsap.fromTo(stage, { clipPath:"inset(12% 0% 0% 0%)" }, { clipPath:"inset(0% 0% 0% 0%)", duration:1.04, ease:"power4.out", clearProps:"clipPath" });
      return () => {
        trigger.removeEventListener("pointermove", follow);
        trigger.removeEventListener("pointerleave", reset);
      };
    });
    return () => mm.revert();
  }, {scope});

  return (
    <section className="story" id="film" aria-label={t("In the right hands")} ref={scope}>
      <div className="story-window">
        <div className="reel-mask">
          <div className="reel-pictures" aria-hidden="true">
            <video ref={reel} muted loop playsInline preload="none" poster="/film/red.webp" className="reel-center"
              onError={preview.fail} tabIndex={-1} />
            <div className="reel-left"><img src="/film/eyes.webp" alt="" width="1280" height="720" /></div>
            <div className="reel-right"><img src="/film/photographer.webp" alt="" width="1280" height="720" /></div>
            <div className="reel-shade" />
          </div>
          <div className="reel-tools">
            <span className="reel-slug"><i aria-hidden="true" />{t("Brand film")}<b dir="ltr">00:28</b></span>
            {preview.available && <button className="reel-toggle" type="button" onClick={preview.toggle}
              aria-label={preview.paused ? t("Resume preview") : t("Pause preview")}>
              {preview.paused ? <FiPlay /> : <FiPause />}
            </button>}
          </div>
          <button type="button" aria-haspopup="dialog" className="story-ticket" onClick={watch} aria-label={t("Play the film with sound")}>
            <span className="ticket-core">
              <Aperture />
              <svg className="ticket-play" viewBox="0 0 42 46" aria-hidden="true"><path fill="currentColor" d="M3 5.2C3 1.8 6.7.2 9.5 2L38 19.6Q42.9 23 38 26.4L9.5 44Q3 47.4 3 40.8Z"/></svg>
            </span>
          </button>
          <div className="reel-copy">
            <h2>{t("In the right hands")}</h2>
            <p>{t("A fashion shoot, from first sketch to final frame.")}</p>
          </div>
        </div>
      </div>
      <dialog ref={dialog} aria-labelledby="film-title" onClose={close}
        onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div className="film-content">
          <div className="film-head">
            <strong id="film-title">{t("In the right hands")}</strong>
            <button type="button" onClick={() => dialog.current.close()} aria-label={t("Close")}><FiX /></button>
          </div>
          <video ref={trailer} controls playsInline preload="none" aria-label={t("Brand film")} onError={() => setError(true)}
            poster={open ? "/film/red.webp" : undefined} onLoadedMetadata={() => switchCaption(caption)}>
            {LANGUAGES.map(l => <track key={l.code} kind="captions" src={`/film/${l.code}.vtt`}
              srcLang={l.code} label={l.label} default={l.code === langInfo().code} />)}
          </video>
          {error && <p className="film-error" role="alert">{t("The film could not play.")} <a download href={film}>{t("Download the film")}</a></p>}
          <div className="film-foot">
            <label>{t("Captions")}
              <select value={caption} onChange={event => switchCaption(event.target.value)}>
                <option value="">{t("Off")}</option>
                {LANGUAGES.map(l => <option key={l.code} value={l.code} lang={l.code}>{l.label}</option>)}
              </select>
            </label>
            <a href="#studio" className="story-link" onClick={() => dialog.current.close()}>{t("Start with an idea")} <FiArrowUpRight aria-hidden="true" /></a>
          </div>
        </div>
      </dialog>
    </section>
  );
}
