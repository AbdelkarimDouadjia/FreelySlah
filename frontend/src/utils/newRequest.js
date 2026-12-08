import axios from "axios";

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
export const getErrorMessage = (err, fallback = "Something went wrong. Please try again.") => {
  const data = err?.response?.data;
  if (typeof data === "string" && data) return data;
  if (data?.message) return data.message;
  if (err?.code === "ECONNABORTED") return "The server took too long to respond.";
  if (err?.message === "Network Error") return "Cannot reach the server. Check your connection.";
  return fallback;
};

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
