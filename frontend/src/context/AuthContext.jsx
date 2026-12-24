import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useQueryClient } from "@tanstack/react-query";
import newRequest from "../utils/newRequest";
import { announce, leftElsewhere, personIs } from "../utils/drafts";
import { toast } from "react-toastify";
import i18n, { t } from "../i18n";

export const AuthContext = createContext();

const RENEW_AFTER_MS = 6 * 3600_000;

const read = () => {
  try {
    return JSON.parse(localStorage.getItem("currentUser")) || null;
  } catch {
    return null;
  }
};

export const AuthContextProvider = ({ children }) => {
  const [currentUser, setCurrentUser] = useState(read);
  // true until the session cookie has been checked against the server once
  const [checking, setChecking] = useState(true);
  // the session ended by itself: the sign-in page says so
  const [ended, setEnded] = useState(false);

  const shownId = useRef(null);
  useEffect(() => {
    shownId.current = currentUser?._id || null;
  }, [currentUser]);

  const [currentProject, setCurrentProject] = useState({
    _id: "",
    userId: "",
    title: "",
    description: "",
    budgetType: "",
    hourlyRateFrom: null,
    hourlyRateTo: null,
    fixedPrice: null,
    scopeDuration: "",
    scopeLevel: "",
    scopeHiring: "",
    attachments: [],
    tierPrice: null,
  });

  /** Nobody asked to leave: what was being written waits for the same person (see utils/drafts.js). */
  const sessionEnded = useCallback(() => {
    if (read()) setEnded(true);
    setCurrentUser(null);
  }, []);
  /** Someone signed in, or chose to leave (null). */
  const updateUser = useCallback((data) => {
    personIs(data?._id || null);
    announce(data?._id, read()?._id);
    setEnded(false);
    setCurrentUser(data || null);
  }, []);
  const updateProject = (data) => setCurrentProject(data);

  const refreshUser = useCallback(async () => {
    try {
      const res = await newRequest.get("/auth/session", { skipAuthRedirect: true });
      if (res.data.user) updateUser(res.data.user);
      else sessionEnded(); // a visitor, or someone whose session is over
      return res.data.user;
    } catch (err) {
      if ([401, 403].includes(err?.response?.status)) sessionEnded();
      return null;
    } finally {
      setChecking(false);
    }
  }, [updateUser, sessionEnded]);

  const logout = useCallback(async () => {
    try {
      await newRequest.post("/auth/logout", null, { skipAuthRedirect: true });
    } catch (err) {
      // the cookie is still there: saying "signed out" would leave the account open on a shared computer
      if (err?.response?.status !== 401) {
        toast.error(t("You're still signed in: we couldn't reach the server. Try again."));
        return false;
      }
    }
    updateUser(null);
    return true;
  }, [updateUser]);

  // The httpOnly cookie is the source of truth: validate the session once on load
  useEffect(() => {
    // a tab opened again later: what it kept is only for the person still signed in
    const known = read()?._id;
    if (known) personIs(known);
    else if (leftElsewhere()) personIs(null);
    refreshUser();
  }, [refreshUser]);

  // The cookie is shared by every tab: signing out, or in as someone else, in one of them counts in all
  useEffect(() => {
    const onStorage = (e) => {
      if (leftElsewhere()) {
        personIs(null);
        setEnded(false);
        setCurrentUser(null);
      } else if (e.key === "currentUser") {
        const now = read();
        if (!now?._id || now._id === shownId.current) return;
        // someone else: nothing the previous person had open may stay on the page
        if (shownId.current) window.location.reload();
        else updateUser(now);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [updateUser]);

  // Any 401 from the API means the cookie expired: drop the local session
  useEffect(() => {
    window.addEventListener("auth:expired", sessionEnded);
    return () => window.removeEventListener("auth:expired", sessionEnded);
  }, [sessionEnded]);

  // The server keeps the language for the emails it sends. The answer isn't used: forms on the page
  // hold what the person is typing.
  const signedIn = !!currentUser?._id;
  useEffect(() => {
    if (!signedIn) return undefined;
    const tell = () => newRequest.get("/auth/session", { skipAuthRedirect: true }).catch(() => {});
    i18n.on("languageChanged", tell);
    return () => i18n.off("languageChanged", tell);
  }, [signedIn]);

  // The session check also renews the session. A tab can stay open for days: it asks again when someone comes back to it
  useEffect(() => {
    if (!signedIn) return undefined;
    let last = Date.now();
    const onReturn = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < RENEW_AFTER_MS) return;
      newRequest.get("/auth/session", { skipAuthRedirect: true }).then(() => {
        last = Date.now();
      }, () => {}); // offline: next time
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [signedIn]);

  // Cached queries belong to whoever was signed in (wallet, conversations, payout details…).
  // When the identity changes (log out, log in as someone else, session expired) none of it may
  // be shown to the next person, so the whole cache goes; public data simply refetches.
  const queryClient = useQueryClient();
  const identity = useRef(currentUser?._id || null);
  useEffect(() => {
    const id = currentUser?._id || null;
    if (id === identity.current) return;
    identity.current = id;
    queryClient.cancelQueries();
    queryClient.clear();
  }, [currentUser, queryClient]);

  useEffect(() => {
    localStorage.setItem("currentUser", JSON.stringify(currentUser));
    window.dispatchEvent(new CustomEvent("currentUserUpdated", { detail: currentUser }));
  }, [currentUser]);

  return (
    <AuthContext.Provider
      value={{ currentUser, updateUser, refreshUser, logout, checking, ended, currentProject, updateProject }}
    >
      {children}
    </AuthContext.Provider>
  );
};

AuthContextProvider.propTypes = { children: PropTypes.node };

export const useAuth = () => useContext(AuthContext);
