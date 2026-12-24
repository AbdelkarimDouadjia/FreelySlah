// A picture that can't be loaded (deleted, or moved by another site) is replaced by the person's
// initials, or by a plain picture sign, instead of the browser's broken-image icon.
import { initialsOfPhoto } from "./format";

const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice"><rect width="160" height="120" fill="#EAF1E4"/><g fill="none" stroke="#7C9A86" stroke-width="3" stroke-linejoin="round"><rect x="58" y="42" width="44" height="36" rx="5"/><path d="m60 74 13-14 9 9 7-7 12 12"/></g><circle cx="89" cy="53" r="3.5" fill="#7C9A86"/></svg>'
)}`;

/** Image errors don't bubble, so they are caught on their way down. */
export const watchMissingImages = () =>
  document.addEventListener("error", ({ target }) => {
    if (target.tagName !== "IMG") return;
    const src = target.getAttribute("src") || "";
    if (!src || src.startsWith("data:")) return; // nothing left to fall back to
    target.removeAttribute("srcset");
    target.src = initialsOfPhoto(src) || PICTURE;
  }, true);
