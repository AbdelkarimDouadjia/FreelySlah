// Shared motion for the site. Two primitives so pages don't invent their own:
//   useReveal(scope)  - children marked data-reveal rise in once as they scroll into view
//   usePageEnter(key) - the page content settles in after a route change
// Every animation checks prefers-reduced-motion, and only opacity/transform are animated:
// nothing is ever left hidden (visibility) if a trigger never fires.
import { useLayoutEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Flip } from "gsap/Flip";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, Flip, useGSAP);

export const MOTION_OK = "(prefers-reduced-motion: no-preference)";
export const isRtl = () => document.documentElement.dir === "rtl";

/** Batches every [data-reveal] element inside scope: they rise in, a few at a time, when they enter the viewport. */
export function useReveal(scope, deps = []) {
  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add(MOTION_OK, () => {
        const items = gsap.utils.toArray("[data-reveal]", scope.current);
        if (!items.length) return;
        gsap.set(items, { opacity: 0, y: 28 });
        ScrollTrigger.batch(items, {
          start: "top 92%",
          once: true,
          onEnter: (batch) => gsap.to(batch, { opacity: 1, y: 0, duration: 0.8, ease: "expo.out", stagger: 0.08, overwrite: true }),
        });
        // anything already on screen, or above it after a jump, must not wait for a scroll
        ScrollTrigger.refresh();
      });
      return () => mm.revert();
    },
    { scope, dependencies: deps }
  );
}

/** Settles the route's content in. Keyed on the pathname, so query-string changes (tabs, filters) don't replay it. */
export function usePageEnter(ref, key) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !window.matchMedia(MOTION_OK).matches) return;
    const tween = gsap.fromTo(el, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.55, ease: "power3.out", clearProps: "transform,opacity" });
    return () => tween.kill();
  }, [ref, key]);
}

export { gsap, ScrollTrigger, Flip, useGSAP };
