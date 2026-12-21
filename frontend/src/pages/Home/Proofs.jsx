import PropTypes from "prop-types";
import { useRef, useState } from "react";
import { FiArrowLeft, FiArrowRight, FiMaximize2, FiX } from "react-icons/fi";
import { gsap, useGSAP, MOTION_OK, isRtl } from "../../motion";
import { t, N_ } from "../../i18n";

const frames = [
  ["fitting", N_("A stylist adjusts the jacket before the shoot.")],
  ["red", N_("The finished red suit in the studio.")],
  ["set", N_("A full-length view of the set.")],
];

export default function Proofs({ ready }) {
  const panel = useRef(null);
  const position = useRef(null);
  const start = useRef(null);
  const [photo, setPhoto] = useState(0);
  const [open, setOpen] = useState(false);

  function inspect(index, element) {
    position.current = element.getBoundingClientRect();
    setPhoto(index);
    panel.current.showModal();
    setOpen(true);
  }

  function turn(direction) {
    position.current = direction;
    setPhoto(index => (index + direction + frames.length) % frames.length);
  }

  function onKey(event) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    turn((event.key === "ArrowRight" ? 1 : -1) * (isRtl() ? -1 : 1));
  }

  function swipe(event) {
    const pointer = start.current;
    start.current = null;
    if (!pointer || event.pointerId !== pointer.id) return;
    const dx = event.clientX - pointer.x;
    if (Math.abs(dx) < 44 || Math.abs(dx) < 1.5 * Math.abs(event.clientY - pointer.y)) return;
    turn((dx < 0 ? 1 : -1) * (isRtl() ? -1 : 1));
  }

  useGSAP(() => {
    if (!open) return;
    const image = panel.current.querySelector("figure img");
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const startAt = position.current;
      if (typeof startAt === "number") {
        const forward = startAt * (isRtl() ? -1 : 1) > 0;
        gsap.from(image, {
          xPercent:forward ? 7 : -7,
          clipPath:forward ? "inset(0 0 0 98%)" : "inset(0 98% 0 0)",
          duration:.48, ease:"power3.out", clearProps:"transform,clipPath",
        });
      } else {
        const box = image.getBoundingClientRect();
        gsap.from(image, {
          x:startAt.left + startAt.width/2 - box.left - box.width/2,
          y:startAt.top + startAt.height/2 - box.top - box.height/2,
          scale:Math.max(.15, startAt.width / box.width), rotation:-3,
          duration:.58, ease:"power3.inOut", clearProps:"transform",
        });
      }
    });
    return () => mm.revert();
  }, {scope:panel, dependencies:[photo,open], revertOnUpdate:true});

  return (
    <>
      <div className="wd-strip" aria-label={t("Photos to review")} role="group">
        {frames.map(([image, alt], index) =>
          <button type="button" key={image} disabled={!ready} aria-haspopup="dialog"
            onClick={event => inspect(index, event.currentTarget)} aria-label={t("Inspect photo {{number}}", {number:index+1})}>
            <img src={"/film/"+image+".webp"} alt={t(alt)} loading="lazy" width="1280" height="720" />
            {ready && <span><FiMaximize2 aria-hidden="true" /></span>}
          </button>
        )}
        <span className="wd-scan" aria-hidden="true" hidden={ready} />
      </div>
      <dialog ref={panel} className="wd-proof" aria-labelledby="proof-title" onKeyDown={onKey}
        onClose={() => setOpen(false)} onClick={e => { if (e.target === panel.current) panel.current.close(); }}>
        <div>
          <div className="proof-bar">
            <span id="proof-title">{t("Photos to review")}</span>
            <button type="button" aria-label={t("Close")} onClick={() => panel.current.close()}><FiX /></button>
          </div>
          {open && <figure onPointerDown={e => {
            if (!e.isPrimary || e.button !== 0) return;
            start.current = { id:e.pointerId, x:e.clientX, y:e.clientY };
            e.currentTarget.setPointerCapture(e.pointerId);
          }} onPointerUp={swipe} onPointerCancel={() => { start.current = null; }}>
            <img src={"/film/"+frames[photo][0]+".webp"} draggable="false" alt={t(frames[photo][1])}
              width="1280" height="720" />
          </figure>}
          <div className="proof-rail">
            <button type="button" aria-label={t("Previous photo")} onClick={() => turn(-1)}><FiArrowLeft /></button>
            <p aria-live="polite" aria-atomic="true">
              <b dir="ltr">0{photo+1} / 03</b> {t(frames[photo][1])}
            </p>
            <button type="button" aria-label={t("Next photo")} onClick={() => turn(1)}><FiArrowRight /></button>
          </div>
        </div>
      </dialog>
    </>
  );
}
Proofs.propTypes = { ready: PropTypes.bool.isRequired };
