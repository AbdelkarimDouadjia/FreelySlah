import { useEffect, useState } from "react";

/** True once the page has scrolled past `max` pixels. One passive listener for the component's life. */
export default function useStickyMenu(max = 20) {
  const [isSticky, setIsSticky] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsSticky(window.scrollY > max);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [max]);

  return isSticky;
}
