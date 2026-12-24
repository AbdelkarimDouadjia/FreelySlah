import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { toast } from "react-toastify";
import { useAuth } from "./AuthContext.jsx";
import newRequest, { getErrorMessage } from "../utils/newRequest";
import { t } from "../i18n";

const KEY = "saved";
const none = () => ({ gigs: [], products: [], users: [] });
const readLocal = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY)) || {};
    return Object.fromEntries(Object.keys(none()).map((k) => [k, Array.isArray(v[k]) ? v[k].filter((id) => /^[a-f0-9]{24}$/i.test(id)) : []]));
  } catch {
    return none();
  }
};
const writeLocal = (v) => {
  try {
    if (v) localStorage.setItem(KEY, JSON.stringify(v));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
};
const count = (v) => v.gigs.length + v.products.length + v.users.length;

const SavedContext = createContext(null);

/**
 * Services, products and professionals kept for later. A visitor's list lives in the browser and
 * joins their account when they sign in.
 */
export function SavedProvider({ children }) {
  const { currentUser, checking } = useAuth();
  const userId = currentUser?._id || null;
  const [saved, setSaved] = useState(readLocal);
  const [failed, setFailed] = useState(null); // the account's list could not be read
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(saved);
  const put = useCallback((v) => {
    latest.current = v;
    setSaved(v);
  }, []);

  useEffect(() => {
    if (checking) return undefined;
    if (!userId) {
      setFailed(null);
      put(readLocal());
      return undefined;
    }
    let live = true;
    const local = readLocal();
    const ask = count(local) ? newRequest.post("/users/me/saved", local) : newRequest.get("/users/me/saved");
    ask.then(({ data }) => {
      writeLocal(null);
      if (!live) return;
      setFailed(null);
      put(data);
    }).catch((err) => { if (live) setFailed(err); }); // the local list stays and is tried again at the next sign-in
    return () => { live = false; };
  }, [userId, checking, put, attempt]);

  const toggle = async (kind, id) => {
    const before = latest.current;
    const on = !before[kind].includes(id);
    const next = { ...before, [kind]: on ? [...before[kind], id] : before[kind].filter((x) => x !== id) };
    put(next); // at once; put back if the server refuses
    if (!userId) writeLocal(next);
    else {
      try {
        const url = `/users/me/saved/${kind}/${id}`;
        await (on ? newRequest.put(url) : newRequest.delete(url));
      } catch (err) {
        put(before);
        toast.error(getErrorMessage(err));
        return;
      }
    }
    if (on) toast.success(t("Saved for later"), { autoClose: 1500 });
  };

  return <SavedContext.Provider value={{ saved, savedError: failed, reloadSaved: () => setAttempt((n) => n + 1), count: count(saved), isSaved: (kind, id) => saved[kind].includes(id), toggle }}>{children}</SavedContext.Provider>;
}
SavedProvider.propTypes = { children: PropTypes.node };

export const useSaved = () => useContext(SavedContext);
