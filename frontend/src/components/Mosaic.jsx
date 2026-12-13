// Zellige mosaic: square tiles with Maghreb tile motifs around an eight-point khatam star that frames
// the portrait. On first paint GSAP lays the tiles from the centre outwards and turns the star into
// place; tiles named in `lit` (a role chosen in the hero's example team) turn lime.
import PropTypes from "prop-types";
import { useMemo, useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

const N = 6, CELL = 100, GAP = 6, C = (N * CELL) / 2;
const COLORS = { chalk: "#ffffff", mist: "#dce3f5", cobalt: "#1f3fd1", night: "#0d1640", lime: "#c8f25a", saffron: "#f0b23e" };
// background / motif pairs; the rare ones (lime, saffron) are spent sparingly
const SCHEMES = [
  ["chalk", "cobalt"], ["mist", "cobalt"], ["cobalt", "chalk"], ["night", "mist"], ["chalk", "night"],
  ["mist", "night"], ["cobalt", "mist"], ["chalk", "cobalt"], ["night", "saffron"], ["mist", "cobalt"],
];
const MOTIFS = ["petal", "diamond", "arc", "split", "ring", "petal", "diamond", "arc"];

const motif = (kind, s) => {
  const h = s / 2;
  switch (kind) {
    case "petal": // four quarter-circles meeting in the middle: the classic tile
      return `M0 0h${h * 0.9}A${h * 0.9} ${h * 0.9} 0 0 1 0 ${h * 0.9}Z M${s} 0v${h * 0.9}A${h * 0.9} ${h * 0.9} 0 0 1 ${s - h * 0.9} 0Z M${s} ${s}h-${h * 0.9}A${h * 0.9} ${h * 0.9} 0 0 1 ${s} ${s - h * 0.9}Z M0 ${s}v-${h * 0.9}A${h * 0.9} ${h * 0.9} 0 0 1 ${h * 0.9} ${s}Z`;
    case "diamond":
      return `M${h} ${s * 0.12}L${s * 0.88} ${h}L${h} ${s * 0.88}L${s * 0.12} ${h}Z`;
    case "arc":
      return `M0 0H${s * 0.8}A${s * 0.8} ${s * 0.8} 0 0 1 0 ${s * 0.8}Z`;
    case "split":
      return `M0 0H${s}L0 ${s}Z`;
    default: // ring
      return `M${h} ${s * 0.18}a${h * 0.64} ${h * 0.64} 0 1 0 .01 0Zm0 ${s * 0.16}a${h * 0.48} ${h * 0.48} 0 1 1 -.01 0Z`;
  }
};

/** Eight-point star from two overlapping squares: outer points at R, inner corners at R·cos45/cos22.5. */
const khatam = (R) =>
  Array.from({ length: 16 }, (_, i) => {
    const a = (Math.PI / 8) * i - Math.PI / 2;
    const r = i % 2 ? R * 0.7654 : R;
    return `${(C + r * Math.cos(a)).toFixed(1)},${(C + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");

export default function Mosaic({ lit = [], intro = true, className = "", image = "/studio/atelier.webp" }) {
  const scope = useRef(null);
  const tiles = useMemo(
    () =>
      Array.from({ length: N * N }, (_, i) => {
        const x = i % N, y = Math.floor(i / N);
        const [bg, fg] = SCHEMES[(x * 7 + y * 3 + ((x * y) % 4)) % SCHEMES.length];
        return { i, x, y, bg, fg, kind: MOTIFS[(x * 5 + y * 2) % MOTIFS.length], turn: ((x + y * 3) % 4) * 90, d: Math.hypot(x - 2.5, y - 2.5) };
      }),
    []
  );

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        if (!intro) return;
        const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
        tl.from(".mz-tile", { scale: 0, rotation: -90, transformOrigin: "50% 50%", duration: 0.7, stagger: { each: 0.025, from: "center", grid: [N, N] } })
          .from(".mz-star", { rotation: -45, scale: 0.7, opacity: 0, transformOrigin: "50% 50%", duration: 1.1, ease: "expo.out" }, 0.35)
          .from(".mz-photo", { scale: 1.18, opacity: 0, transformOrigin: "50% 60%", duration: 1.2 }, 0.55);
      });
      return () => mm.revert();
    },
    { scope, dependencies: [intro] }
  );

  // A chosen role lights its tile: the change answers the visitor's click, so it plays even when intro is off
  useGSAP(
    () => {
      for (const t of tiles) {
        const on = lit.includes(t.i);
        const el = scope.current?.querySelector(`[data-tile="${t.i}"]`);
        if (!el) continue;
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        gsap.to(el.querySelector(".mz-bg"), { fill: on ? COLORS.lime : COLORS[t.bg], duration: reduce ? 0 : 0.45 });
        gsap.to(el.querySelector(".mz-fg"), { fill: on ? COLORS.night : COLORS[t.fg], duration: reduce ? 0 : 0.45 });
        if (on && !reduce) gsap.fromTo(el, { scale: 0.86 }, { scale: 1, transformOrigin: "50% 50%", duration: 0.6, ease: "back.out(3)" });
      }
    },
    { scope, dependencies: [lit.join(",")] }
  );

  return (
    <svg ref={scope} className={`mosaic ${className}`} viewBox={`0 0 ${N * CELL} ${N * CELL}`} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="mz-khatam"><polygon points={khatam(212)} /></clipPath>
      </defs>
      {tiles.map((t) => (
        <g key={t.i} className="mz-tile" data-tile={t.i} transform={`translate(${t.x * CELL + GAP / 2} ${t.y * CELL + GAP / 2})`}>
          <rect className="mz-bg" width={CELL - GAP} height={CELL - GAP} rx="3" fill={COLORS[t.bg]} />
          <path className="mz-fg" d={motif(t.kind, CELL - GAP)} fill={COLORS[t.fg]} fillRule="evenodd" transform={`rotate(${t.turn} ${(CELL - GAP) / 2} ${(CELL - GAP) / 2})`} />
        </g>
      ))}
      <g className="mz-star">
        <polygon points={khatam(232)} fill={COLORS.chalk} />
        <polygon points={khatam(224)} fill="none" stroke={COLORS.cobalt} strokeWidth="5" />
        <g clipPath="url(#mz-khatam)">
          <rect x={C - 240} y={C - 240} width="480" height="480" fill={COLORS.mist} />
          <image className="mz-photo" href={image} x={C - 200} y={C - 210} width="400" height="500" preserveAspectRatio="xMidYMin slice" />
        </g>
      </g>
    </svg>
  );
}
Mosaic.propTypes = { lit: PropTypes.arrayOf(PropTypes.number), intro: PropTypes.bool, className: PropTypes.string, image: PropTypes.string };
