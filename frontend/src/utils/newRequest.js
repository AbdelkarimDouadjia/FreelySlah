import axios from "axios";
import i18n from "../i18n";

// In development Vite proxies /api to the backend (see vite.config.js), so the
// frontend and API share one origin and the auth cookie just works.
// In production nginx does the same. Override with VITE_API_URL if the API lives elsewhere.
export const API_URL = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

const newRequest = axios.create({
  baseURL: `${API_URL}/`,
  withCredentials: true,
  timeout: 30000,
});

/** Human readable message for any axios error. */
// API messages are English; the ones with a translation (same text as the key) are shown translated.
export const getErrorMessage = (err, fallback = "Something went wrong. Please try again.") => {
  const data = err?.response?.data;
  const tr = (m) => i18n.t(m);
  if (typeof data === "string" && data) return tr(data);
  if (data?.message) return tr(data.message);
  if (err?.code === "ECONNABORTED") return tr("The server took too long to respond.");
  if (err?.message === "Network Error") return tr("Cannot reach the server. Check your connection.");
  return tr(fallback);
};

// The API can answer in the interface language (AI analysis questions, later emails)
newRequest.interceptors.request.use((config) => {
  config.headers["Accept-Language"] = i18n.language;
  return config;
});

newRequest.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response) {
      // Keep backwards compatibility: many pages do toast.error(err.response.data)
      err.details = err.response.data?.details;
      err.response.data = getErrorMessage(err);
      if (err.response.status === 401 && !err.config?.skipAuthRedirect) {
        window.dispatchEvent(new CustomEvent("auth:expired"));
      }
    }
    return Promise.reject(err);
  }
);

export default newRequest;
