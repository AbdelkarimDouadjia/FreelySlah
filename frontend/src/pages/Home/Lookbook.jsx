import { useRef, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiArrowDownRight } from "react-icons/fi";
import { gsap, useGSAP, MOTION_OK } from "../../motion";
import { N_, t } from "../../i18n";
import "./lookbook.css";

// Each page has two real faces. Only the current spread is needed to understand
// the plan. The parallel HTML chapter controls carry all the information.
const chapters = [
  {
    label: N_("The brief"), heading: N_("Start with a sentence."),
    body: N_("“I need a lookbook for my new collection.” A planning agent can flag what’s missing, like a deadline or the number of photos."),
    image: "paper", caption: N_("The first sketch"), index: "01",
  },
  {
    label: N_("The team"), heading: N_("Put a name to each role."),
    body: N_("Compare people by skill, price and availability. Choose who directs the shoot, who takes the photos and who reviews the agent’s notes."),
    image: "fitting", caption: N_("On set"), index: "02",
  },
  {
    label: N_("The schedule"), heading: N_("See what depends on what."),
    body: N_("Approve the direction before the shoot. Leave time for editing and review. If the team can’t meet your date or budget, adjust the plan before you hire."),
    image: "set", caption: N_("Shoot day"), index: "03",
  },
  {
    label: N_("The handoff"), heading: N_("Keep the final say."),
    body: N_("Compare the delivery with the brief. Ask for changes or accept the finished lookbook. Agents can point out a gap. Only you can approve the work."),
    image: "red", caption: N_("The final frame"), index: "04",
  },
];

const schedule = [N_("Art direction"), N_("Photo shoot"), N_("Editing"), N_("Your review")];
const scrollable = MOTION_OK + " and (min-width: 930px) and (min-height: 640px)";

export default function Lookbook() {
  const section = useRef(null);
  const control = useRef(null);
  const [chapter, setChapter] = useState(0);

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add({ all: "all", scroll: scrollable, motion: MOTION_OK }, context => {
      const q = gsap.utils.selector(section);
      const tl = gsap.timeline({ paused:true });
      const sheets = q(".book-sheet");
      const last = sheets.length - 1;
      const rtl = document.documentElement.dir === "rtl";
      let current = 0;
      const sync = () => {
        const elapsed = tl.time();
        const active = Math.max(0, Math.min(last, Math.round(elapsed)));
        if (active !== current) {
          current = active;
          setChapter(active);
        }
        // At the spine, the just-turned leaf must sit on top of the left stack.
        sheets.forEach((sheet, i) => {
          const z = i < active ? i+1 : sheets.length-i;
          sheet.style.zIndex = String(z);
        });
      };
      tl.eventCallback("onUpdate", sync);
      for (let i=0; i<last; i++) {
        const sheet = sheets[i];
        tl.to(sheet, { rotationY: rtl ? 180 : -180, duration: 1, ease: "power1.inOut" }, i)
          .to(sheet.querySelector(".book-front"), { "--shadow": .45, duration: .55 }, i)
          .fromTo(sheet.querySelector(".book-back"), { "--shadow": .43 }, { "--shadow": 0, duration: .52 }, i + .48);
      }
      let scrollTrigger;
      let target;
      if (context.conditions.scroll) {
        scrollTrigger = gsap.timeline({
          scrollTrigger: {
            trigger: section.current, start: "top top", end: "bottom bottom", scrub: .26,
            invalidateOnRefresh:true, onRefresh: () => sync(),
          }
        }).to(tl, { time:last, ease:"none", duration:last }).scrollTrigger;
        gsap.from(q(".book-desk"), {
          rotation: rtl ? -8 : 8, scale: .8, yPercent:10, ease: "none",
          scrollTrigger: {trigger:section.current,start:"top 95%",end:"top 10%",scrub:.38}
        });
      } else {
        const active = q(".book-index [aria-current]")[0];
        tl.time(Math.max(0, q(".book-index button").indexOf(active)));
        sync();
      }
      control.current = index => {
        if (scrollTrigger) {
          const { start, end } = scrollTrigger;
          window.scrollTo({ top:start+(end-start)*index/last, behavior:"smooth" });
        } else {
          target?.kill();
          if (context.conditions.motion) target = tl.tweenTo(index, {duration:.6 + Math.abs(tl.time()-index)*.14,ease:"power2.inOut"});
          else tl.time(index);
          sync();
        }
      };
      return () => {
        target?.kill();
        control.current = null;
        sheets.forEach(sheet => sheet.style.removeProperty("z-index"));
      };
    });
    return () => mm.revert();
  }, {scope:section});

  return (
    <section className="book" id="how" ref={section} aria-labelledby="book-title">
      <div className="book-room">
        <div className="book-body">
          <div className="book-intro">
            <p className="book-label"><span />{t("How it works")}</p>
            <h2 id="book-title">{t("From idea to handoff.")}</h2>
            <div className="book-index" role="group" aria-label={t("Example project")}>
              {chapters.map(({label,index}, i) => (
                <button key={label} type="button" aria-current={i===chapter ? "step" : undefined}
                  onClick={() => control.current?.(i)}>
                  <b dir="ltr">{index}</b> {t(label)}
                </button>
              ))}
            </div>
          </div>

          <div className="book-desk" aria-hidden="true">
            <div className="book-page book-opening">
              <small>{t("Example project")}</small>
              <strong>{t("Lookbook")}</strong>
              <img src="/film/hand.webp" alt="" loading="lazy" width="1280" height="720" />
              <b dir="ltr">01 — 04</b>
            </div>
            {chapters.map((c,i) => (
              <div className="book-sheet" key={c.label}>
                <div className="book-page book-front">
                  <img src={`/film/${c.image}.webp`} loading="lazy" alt="" width="1280" height="720" />
                  <div><small>{t(c.caption)}</small><b dir="ltr">{c.index}</b></div>
                </div>
                <div className={"book-page book-back back-"+i}>
                  {i===0 && <>
                    <small>{t("The team")}</small>
                    <div className="book-cast">
                      <img src="/film/designer.webp" alt="" loading="lazy" width="1280" height="720" />
                      <img src="/film/photographer.webp" alt="" loading="lazy" width="1280" height="720" />
                    </div>
                    <strong>{t("Made together.")}</strong>
                  </>}
                  {i===1 && <>
                    <small>{t("The schedule")}</small>
                    <ul>{schedule.map((task,j) => <li key={task}>{t(task)}<span style={{marginInlineStart: j * 20 + "%"}} /></li>)}</ul>
                  </>}
                  {i===2 && <>
                    <small>{t("The handoff")}</small>
                    <img src="/film/wardrobe.webp" alt="" loading="lazy" width="1280" height="720" />
                    <strong>{t("Ready for review")}</strong>
                  </>}
                </div>
              </div>
            ))}
          </div>

          <div className="book-guide">
            <div aria-live="polite" aria-atomic="true">
              <div key={chapter} className="book-text">
                <h3>{t(chapters[chapter].heading)}</h3>
                <p>{t(chapters[chapter].body)}</p>
              </div>
            </div>
            <div className="book-actions">
              <button type="button" aria-label={t("Previous page")} disabled={chapter===0}
                onClick={() => control.current?.(chapter-1)}><FiArrowLeft /></button>
              <button type="button" aria-label={t("Next page")} disabled={chapter===chapters.length-1}
                onClick={() => control.current?.(chapter+1)}><FiArrowRight /></button>
              <a href="#workspace">{t("Try the review")} <FiArrowDownRight aria-hidden="true" /></a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
