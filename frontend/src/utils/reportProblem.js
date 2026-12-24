import { API_URL } from "./newRequest";

// A page that breaks tells the server, so someone can fix it: what the error was, on which page and in
// which browser, never who saw it (api/services/problems.js). Admin → Errors lists them.
const MAX_PER_VISIT = 5;
const sent = new Set();

/** Our own code is in the stack: not a browser extension, an injected script or a lost connection. */
const isOurs = (error) => error instanceof Error && !error.isAxiosError && error.name !== "AbortError" && [`${window.location.origin}/assets/`, `${window.location.origin}/src/`].some((at) => (error.stack || "").includes(at));

export const reportProblem = (error) => {
  const message = `${error?.name || "Error"}: ${error?.message || error}`.slice(0, 1000);
  if (sent.has(message) || sent.size >= MAX_PER_VISIT) return;
  sent.add(message);
  fetch(`${API_URL}/meta/problems`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true, // it still leaves when the visitor closes the page
    body: JSON.stringify({ path: window.location.pathname.slice(0, 500), message, stack: String(error?.stack || "").slice(0, 3000) }),
  }).catch(() => { /* offline: nothing to do */ });
};

/** Errors no page caught: a click that throws, a promise nobody waits for. */
export const watchProblems = () => {
  window.addEventListener("error", (e) => { if (isOurs(e.error)) reportProblem(e.error); });
  window.addEventListener("unhandledrejection", (e) => { if (isOurs(e.reason)) reportProblem(e.reason); });
};
