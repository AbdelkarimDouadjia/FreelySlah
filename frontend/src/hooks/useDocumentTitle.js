import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/** The browser tab (and the history) shows the page's own heading, in the current language. */
export default function useDocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    let frame;
    const read = () => {
      const heading = pathname === "/" ? "" : document.querySelector("main h1, h1")?.textContent?.replace(/\s+/g, " ").trim();
      const title = heading ? `${heading.slice(0, 90)} · FreelySlah` : "FreelySlah";
      if (document.title !== title) document.title = title;
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    };
    later();
    const seen = new MutationObserver(later); // the heading often arrives with the data
    seen.observe(document.getElementById("root"), { childList: true, subtree: true });
    return () => {
      seen.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [pathname]);
}
