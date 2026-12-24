import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { dropDraft, readDraft, writeDraft } from "../utils/drafts";

// `key` is a random row id made on the page: it differs between two identical forms
const text = (v) => JSON.stringify(v, (k, x) => (k === "key" ? undefined : x));

/**
 * useState for a form, kept in this tab until it is sent.
 *   first    what an untouched form holds (a value or a function)
 *   loading  true for a form that edits something saved: call draft.load(value) once it is read
 *   saved    the first values are the saved ones already (nothing to wait for): an edit, so always strict
 *   strict   only bring back a draft that started from the same values (always so for an edit:
 *            a draft of an older version must not undo what was saved since)
 *   files    chosen files, which a browser can't keep: the notice asks for them again
 */
export default function useDraft(name, first, { loading = false, saved = false, strict = saved, files = 0 } = {}) {
  const { currentUser } = useAuth();
  const userId = currentUser?._id;
  const find = (start, same) => {
    const old = userId ? readDraft(userId, name) : null;
    return old && (!same || old.from === text(start)) ? old : null;
  };
  const [start, setStart] = useState(first);
  const [found, setFound] = useState(() => (loading ? null : find(start, strict)));
  const [value, setValue] = useState(() => found?.value ?? start);
  const live = useRef(!loading);
  // The same form for something else (another order): its own text, not the previous one's
  const [shownFor, setShownFor] = useState(name);
  if (shownFor !== name) {
    const fresh = typeof first === "function" ? first() : first;
    const old = loading ? null : find(fresh, strict);
    setShownFor(name);
    setStart(fresh);
    setFound(old);
    setValue(old?.value ?? fresh);
  }
  const hadFiles = found?.files || 0;

  useEffect(() => {
    if (!live.current) return;
    // chosen files alone are worth remembering: the notice asks for them again
    if (text(value) === text(start) && !files && !hadFiles) dropDraft(userId, name);
    else writeDraft(userId, name, { from: text(start), value, files: files || hadFiles });
  }, [userId, name, value, start, files, hadFiles]);

  const load = (now) => {
    const old = find(now, true);
    live.current = true;
    setStart(now);
    setFound(old);
    setValue(old?.value ?? now);
  };
  /** Saved, and the form stays open: `now` is what the server keeps of `sent`. What was typed while saving stays. */
  const savedAs = (now, sent) => {
    setStart(now);
    setFound(null);
    setValue((typed) => Object.fromEntries(Object.keys(now).map((k) => [k, text(typed[k]) === text(sent[k]) ? now[k] : typed[k]])));
  };
  const undo = useCallback(() => {
    setFound(null);
    setValue(start);
  }, [start]);
  /** Once it is sent: nothing typed before may come back. */
  const sent = () => {
    live.current = false;
    dropDraft(userId, name);
  };

  return [value, setValue, { kept: Boolean(found), files: hadFiles, editing: loading || saved, load, savedAs, undo, sent }];
}
