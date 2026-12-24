import { useSyncExternalStore } from "react";

/** Whether a media query matches now; follows the window as it is resized. */
export default function useMedia(query) {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", changed);
      return () => list.removeEventListener("change", changed);
    },
    () => window.matchMedia(query).matches
  );
}
