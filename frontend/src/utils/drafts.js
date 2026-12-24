// What someone is writing, kept in this tab until it is sent: a session that ends, a reload or a
// lost page must not cost them their text. Each draft belongs to one account.
const PREFIX = "draft:";
const PERSON = "person";
const LEFT = "person-left"; // in localStorage: tells the other tabs who signed out
/** The conversation with the site's assistant. */
export const CHAT = "fs-assistant";
/** Sent when what the previous person left in this tab has to go. */
export const PERSON_LEFT = "person:left";

const keyOf = (userId, name) => `${PREFIX}${userId}:${name}`;

// not Object.keys: storage kept in memory (safeStorage.js) has no such keys
const draftKeys = () => Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i)).filter((k) => k.startsWith(PREFIX));
export const hasDrafts = () => draftKeys().length > 0;

export const readDraft = (userId, name) => {
  try {
    return JSON.parse(sessionStorage.getItem(keyOf(userId, name)));
  } catch {
    return null;
  }
};

export const writeDraft = (userId, name, draft) => {
  // an answer that arrives after signing out must not bring the text back
  if (!userId || sessionStorage.getItem(PERSON) !== userId) return;
  try {
    sessionStorage.setItem(keyOf(userId, name), JSON.stringify(draft));
  } catch {
    /* the storage is full: the text is still on the page */
  }
};

export const dropDraft = (userId, name) => sessionStorage.removeItem(keyOf(userId, name));

/**
 * Someone signed in (their id) or chose to leave (null). A session that merely ended is neither:
 * its drafts wait for the same person, and go when anyone else signs in.
 */
export const personIs = (userId) => {
  const last = sessionStorage.getItem(PERSON);
  for (const key of draftKeys()) {
    if (!key.startsWith(keyOf(userId, ""))) sessionStorage.removeItem(key);
  }
  if (last && last !== userId) {
    sessionStorage.removeItem(CHAT);
    window.dispatchEvent(new Event(PERSON_LEFT));
  }
  if (userId) sessionStorage.setItem(PERSON, userId);
  else sessionStorage.removeItem(PERSON);
};

/** Someone signed in here, or chose to leave: every tab has to know. */
export const announce = (userId, before) => {
  if (userId) localStorage.removeItem(LEFT);
  else if (before) localStorage.setItem(LEFT, before);
};
/** This tab still holds what the person who signed out in another tab was writing. */
export const leftElsewhere = () => {
  const left = localStorage.getItem(LEFT);
  return Boolean(left) && left === sessionStorage.getItem(PERSON);
};
