import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { t } from "../i18n";

/** The browser tab (and the history) shows the page's own heading, in the current language. */
export default function useDocumentTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    let frame;
    const read = () => {
      const home = pathname === "/" || pathname === "/home";
      const heading = home ? "" : document.querySelector("main h1, h1")?.textContent?.replace(/\s+/g, " ").trim();
      const title = heading ? `${heading.slice(0, 90)} · FreelySlah` : home ? t("FreelySlah: freelancers, craftspeople and shops in Algeria") : "FreelySlah";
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
