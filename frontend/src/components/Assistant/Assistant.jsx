// The site assistant: a help chat on every page. It streams answers from /api/assistant/chat and
// renders a small, safe subset of markdown (bold, lists, links to site pages) as React elements:
// no HTML from the model ever reaches the DOM. Under an answer, the site adds its own cards (Cards.jsx).
import { Fragment, useContext, useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { FiArrowUp, FiRotateCcw, FiSquare, FiX } from "react-icons/fi";
import { AuthContext } from "../../context/AuthContext.jsx";
import i18n, { t, N_ } from "../../i18n";
import { CHAT, PERSON_LEFT } from "../../utils/drafts";
import Cards from "./Cards.jsx";
import "./assistant.css";

// The only paths a link in an answer may open: the same list the server keeps in
// api/services/assistant.js (SITE_PAGES). The server filters the final message, but streamed
// text is shown before that, so links are checked here too; anything else stays plain text.
const SITE_PAGES = new Set([
  "/createproject", "/findtalent", "/services", "/saved", "/findservice", "/findservice?mode=onsite", "/agents", "/supervisors", "/findjob", "/findproduct", "/become-seller", "/createservice", "/manageprojects", "/manageservices", "/orders", "/appointments", "/message", "/notifications", "/wallet", "/settings", "/settings/password-security", "/settings/billing-payments", "/shopcart", "/signup", "/login", "/forgot-password", "/help", "/contactus", "/aboutus", "/terms", "/privacy",
]);

const MAX_TURNS = 12;

const suggestionsFor = (user, path) => {
  if (path.startsWith("/message")) return [N_("How do I send a custom offer?"), N_("How do payments work?")];
  if (user?.isSeller) return [N_("What is waiting for me?"), N_("How do I get my first client?"), N_("When do I get paid?"), N_("How do I publish a service?")];
  if (user) return [N_("What is waiting for me?"), N_("How do I post a project?"), N_("How do I choose between people and AI agents?"), N_("How do payments work?")];
  return [N_("What is FreelySlah?"), N_("How do I post a project?"), N_("How do I start selling?"), N_("Find a plumber near me")];
};

// ---------- safe markdown subset ----------
const inline = (text, key) => {
  const out = [];
  const rx = /\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = rx.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[1]) out.push(<strong key={`${key}-b${i}`}>{inline(m[1], `${key}-b${i++}`)}</strong>);
    else if (SITE_PAGES.has(m[3])) out.push(<Link key={`${key}-l${i++}`} to={m[3]} data-assistant-link>{m[2]}</Link>);
    else out.push(m[2]);
    last = rx.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
};

export function Markdown({ text }) {
  const blocks = String(text).replace(/\r/g, "").split(/\n{2,}/);
  return blocks.map((block, b) => {
    const lines = block.split("\n").filter((l) => l.trim());
    if (!lines.length) return null;
    if (lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
      const ordered = /^\s*\d/.test(lines[0]);
      const Tag = ordered ? "ol" : "ul";
      return (
        <Tag key={b}>
          {lines.map((l, i) => <li key={i}>{inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, ""), `${b}-${i}`)}</li>)}
        </Tag>
      );
    }
    return (
      <p key={b}>
        {lines.map((l, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {inline(l.replace(/^#{1,4}\s+/, "").replace(/^>\s?/, ""), `${b}-${i}`)}
          </Fragment>
        ))}
      </p>
    );
  });
}

const load = () => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CHAT)) || [];
    return saved.map((m) => (Array.isArray(m.cards) ? { ...m, cards: m.cards.map((c) => (c.kind === "waiting" ? { kind: c.kind } : c)) } : m));
  } catch {
    return [];
  }
};

export default function Assistant() {
  const { currentUser } = useContext(AuthContext);
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(load);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(null);
  const abort = useRef(null);
  const list = useRef(null);
  const input = useRef(null);
  const launcher = useRef(null);
  const titleId = useId();

  useEffect(() => {
    try {
      sessionStorage.setItem(CHAT, JSON.stringify(messages.slice(-MAX_TURNS * 2)));
    } catch {
      /* private mode */
    }
  }, [messages]);

  // someone else uses this browser now: the conversation isn't theirs to read
  useEffect(() => {
    const forget = () => {
      abort.current?.abort();
      abort.current = null;
      setBusy(false);
      setMessages([]);
      setDraft("");
      setOpen(false);
    };
    window.addEventListener(PERSON_LEFT, forget);
    return () => window.removeEventListener(PERSON_LEFT, forget);
  }, []);

  useEffect(() => {
    if (!open || live !== null) return;
    fetch("/api/assistant/status").then((r) => r.json()).then((s) => setLive(s.model === "live")).catch(() => setLive(false));
  }, [open, live]);

  useEffect(() => {
    if (open) setTimeout(() => input.current?.focus(), 60);
  }, [open]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  // other parts of the site can open the assistant with a question: dispatchEvent(new CustomEvent("fs-assistant", {detail}))
  useEffect(() => {
    const onAsk = (e) => {
      setOpen(true);
      if (typeof e.detail === "string") setTimeout(() => ask(e.detail), 80);
    };
    window.addEventListener("fs-assistant", onAsk);
    return () => window.removeEventListener("fs-assistant", onAsk);
  });

  const close = () => {
    setOpen(false);
    launcher.current?.focus();
  };

  const stop = () => abort.current?.abort();

  async function ask(question) {
    const q = question.trim();
    if (!q || busy) return;
    const history = [...messages, { role: "user", content: q }];
    setMessages([...history, { role: "assistant", content: "", pending: true }]);
    setDraft("");
    setBusy(true);
    const ctrl = new AbortController();
    abort.current = ctrl;
    let text = "";
    let cards;
    // an answer still arriving after "start over" has no conversation to go to
    const update = (content, done) =>
      abort.current === ctrl && setMessages((old) => [...old.slice(0, -1), { role: "assistant", content, cards, pending: !done }]);
    try {
      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: history.filter((m) => m.content).slice(-MAX_TURNS).map(({ role, content }) => ({ role, content: content.slice(0, 2000) })),
          lang: i18n.language,
          page: pathname,
        }),
        signal: ctrl.signal,
      });
      if (res.status === 429) throw new Error(t("You've asked a lot of questions. Please wait a few minutes."));
      if (!res.ok || !res.body) throw new Error(t("The assistant is unavailable right now."));
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop();
        for (const part of parts) {
          if (!part.startsWith("data: ")) continue;
          const ev = JSON.parse(part.slice(6));
          if (Array.isArray(ev.cards)) {
            // What waits on a person is not kept in the chat: the card reads it from their account
            cards = ev.cards.map((c) => (c.kind === "waiting" ? { kind: c.kind } : c));
            update(text, false);
          }
          if (ev.delta) {
            text += ev.delta;
            update(text, false);
          }
          if (ev.done) {
            if (ev.provider) setLive(ev.provider !== "help-topics");
            text = ev.text || text;
            update(text, true);
          }
        }
      }
      update(text || t("Sorry, I couldn't answer that. Try rephrasing, or see the help centre."), true);
    } catch (err) {
      if (ctrl.signal.aborted) update(text || t("Stopped."), true);
      else update(err.message || t("The assistant is unavailable right now."), true);
    } finally {
      if (abort.current === ctrl) {
        setBusy(false);
        abort.current = null;
      }
    }
  }

  const submit = (e) => {
    e.preventDefault();
    ask(draft);
  };

  const reset = () => {
    stop();
    abort.current = null;
    setBusy(false);
    setMessages([]);
    input.current?.focus();
  };

  const suggestions = suggestionsFor(currentUser, pathname);
  const name = currentUser?.fname;

  // On a phone the round button steps aside while the page is being read (scrolled down) and comes back on the way up
  const [reading, setReading] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - last) < 12) return;
      setReading(y > last && y > 160);
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className={`fs-assist ${open ? "is-open" : ""} ${reading ? "is-away" : ""} ${pathname.startsWith("/message") ? "on-inbox" : ""}`}>
      {open && (
        <section className="fs-assist-panel" role="dialog" aria-modal="false" aria-labelledby={titleId}
          onKeyDown={(e) => e.key === "Escape" && close()}>
          <header className="fs-assist-head">
            <span className="fs-assist-orb" aria-hidden="true"><i /><i /><i /></span>
            <div>
              <h2 id={titleId}>{t("FreelySlah assistant")}</h2>
              <p>
                <span className={`dot ${live === false ? "is-off" : ""}`} aria-hidden="true" />
                {live === false ? t("Answers from the help centre") : t("AI answers, checked against our help pages")}
              </p>
            </div>
            {messages.length > 0 && (
              <button type="button" onClick={reset} aria-label={t("New conversation")} title={t("New conversation")}><FiRotateCcw /></button>
            )}
            <button type="button" onClick={close} aria-label={t("Close the assistant")}><FiX /></button>
          </header>

          <div className="fs-assist-log" ref={list} aria-live="polite" aria-busy={busy}
            onClick={(e) => e.target.closest("[data-assistant-link]") && window.matchMedia("(max-width: 640px)").matches && setOpen(false)}>
            <div className="fs-assist-msg is-bot fs-assist-hello">
              <p>{name ? t("Hi {{name}}! What can I help you with?", { name }) : t("Hi! I can help you find talent, post a project, start selling or understand payments.")}</p>
            </div>
            {messages.length === 0 && (
              <div className="fs-assist-chips">
                {suggestions.map((s) => (
                  <button type="button" key={s} onClick={() => ask(t(s))}>{t(s)}</button>
                ))}
              </div>
            )}
            {messages.map((m, i) => (
              <Fragment key={i}>
                <div className={`fs-assist-msg ${m.role === "user" ? "is-me" : "is-bot"}`}>
                  {m.role === "user" ? <p>{m.content}</p> : m.content ? <Markdown text={m.content} /> : (
                    <span className="fs-assist-typing" aria-label={t("The assistant is writing")}><i /><i /><i /></span>
                  )}
                </div>
                {m.cards && <Cards cards={m.cards} />}
              </Fragment>
            ))}
          </div>

          <form className="fs-assist-form" onSubmit={submit}>
            <label className="sr-only" htmlFor="fs-assist-input">{t("Ask the assistant")}</label>
            <textarea
              id="fs-assist-input" ref={input} rows={1} value={draft} maxLength={2000}
              placeholder={t("Ask anything about FreelySlah…")}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
              }}
            />
            {busy ? (
              <button type="button" onClick={stop} aria-label={t("Stop")}><FiSquare /></button>
            ) : (
              <button type="submit" disabled={!draft.trim()} aria-label={t("Send")}><FiArrowUp /></button>
            )}
          </form>
          <p className="fs-assist-note">{t("The AI can't see your account or act for you. Never share passwords or card numbers.")}</p>
        </section>
      )}

      <button ref={launcher} type="button" className="fs-assist-launch" aria-expanded={open}
        aria-label={open ? t("Close the assistant") : t("Ask FreelySlah")} onClick={() => (open ? close() : setOpen(true))}>
        <span className="fs-assist-orb" aria-hidden="true"><i /><i /><i /></span>
        <span className="fs-assist-label">{open ? t("Close") : t("Ask FreelySlah")}</span>
      </button>
    </div>
  );
}
