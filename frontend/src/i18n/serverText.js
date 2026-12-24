// Sentences written by the API (errors, notifications, the activity log), in the reader's language.
// The API sends English; server.<lang>.json holds each sentence, with {{1}}, {{2}}… where the API puts
// a value ("Only {{1}} left in stock"). scripts/i18n-check.mjs fails when api/ says something new.
import { useSyncExternalStore } from "react";
import i18n from "./index.js";
import { typeset } from "./typeset.js";

const FILES = { fr: () => import("./server.fr.json"), ar: () => import("./server.ar.json") };
const books = {};
const waiting = new Set();

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Sentences whose value is a category or a wilaya, not something a person wrote
const LISTED = /^(offers|based in|in the category|in the wilaya of) /;
const compile = ({ texts, values }) => ({
  texts, values,
  // the sentence with the most words of its own is tried first
  patterns: Object.keys(texts).filter((k) => k.includes("{{")).map((k) => ({ key: k, own: k.replace(/\{\{\d\}\}/g, "").length }))
    .sort((a, b) => b.own - a.own)
    // a value at the end can be empty ("… was cancelled. {{2}}", with no reason given)
    .map(({ key }) => ({ to: texts[key], inList: LISTED.test(key), rx: new RegExp(`^${escape(key).replace(/\\\{\\\{\d\\\}\\\}/g, "(.+?)").replace(/([.:]) \(\.\+\?\)$/, "$1(?: (.+?))?")}$`, "s") })),
});

/** Loads the sentences of the language in use; called at start and at each change of language. */
export const loadServerTexts = async (code = i18n.language) => {
  if (!FILES[code] || books[code]) return;
  try {
    const { texts, values } = (await FILES[code]()).default;
    books[code] = compile({ texts: typeset(code, texts), values });
    waiting.forEach((fn) => fn());
  } catch {
    /* offline: the English sentences show, and the next page tries again */
  }
};
i18n.on("languageChanged", loadServerTexts);

const isIn = (o, k) => Object.hasOwn(o, k);
/** One sentence of the book with its values put back, or null when the book doesn't hold it. */
const fromBook = (book, message) => {
  if (isIn(book.texts, message)) return book.texts[message];
  if (i18n.exists(message, { lng: i18n.language, fallbackLng: [] })) return i18n.t(message);
  const value = (v = "", inList = false) => {
    if (isIn(book.values, v)) return book.values[v];
    if (isIn(book.texts, v)) return book.texts[v];
    return inList && i18n.exists(v, { lng: i18n.language, fallbackLng: [] }) ? i18n.t(v) : v;
  };
  for (const { rx, to, inList } of book.patterns) {
    const m = rx.exec(message);
    if (m) return to.replace(/\{\{(\d)\}\}/g, (_, n) => value(m[n], inList)).trim();
  }
  return null;
};
// Notifications can carry people's own words: a long text is not searched for our sentences (each
// search tries hundreds of patterns), and an answer is kept, as lists render often.
const LONGEST = 700;
const MOST_SENTENCES = 12;
const answers = new Map();
export const serverText = (message) => {
  if (typeof message !== "string" || !message) return message;
  const key = `${i18n.language}|${message}`;
  if (answers.has(key)) return answers.get(key);
  const said = translate(message);
  if (books[i18n.language]) {
    if (answers.size > 500) answers.clear();
    answers.set(key, said);
  }
  return said;
};
function translate(message) {
  const book = books[i18n.language];
  if (!book) return i18n.t(message.replaceAll("DZD", "DA"), { defaultValue: message.replaceAll("DZD", "DA") });
  if (message.length > LONGEST) return book.texts[message] || message;
  const whole = fromBook(book, message);
  if (whole !== null) return whole;
  // Several reasons said one after the other ("2 task(s) are not done yet. A dispute is open…"):
  // the longest known start is translated, then what follows it.
  const parts = message.split(/(?<=[.!?]) /);
  if (parts.length > MOST_SENTENCES) return message;
  for (let i = parts.length - 1; i > 0; i -= 1) {
    const start = fromBook(book, parts.slice(0, i).join(" "));
    if (start !== null) return `${start} ${translate(parts.slice(i).join(" "))}`;
  }
  return message;
}

/** Renders again once the sentences are there. */
export const useServerText = () => {
  useSyncExternalStore((fn) => {
    waiting.add(fn);
    return () => waiting.delete(fn);
  }, () => books[i18n.language]);
  return serverText;
};
