import { useContext, useEffect, useMemo, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FiArrowLeft, FiArrowUp, FiCheck, FiFile, FiInfo, FiMessageCircle, FiPaperclip, FiSearch, FiSmile, FiTrash2, FiUser, FiUsers, FiX, FiShoppingBag, FiBriefcase,
} from "react-icons/fi";
import { AuthContext } from "../../context/AuthContext.jsx";
import { useSocket } from "../../context/SocketContext.jsx";
import { ErrorState, Modal, Stars } from "../../components/ui";
import CustomOfferButton from "../../components/CustomOfferButton.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { uploadMany } from "../../utils/upload";
import { dropDraft, readDraft, writeDraft } from "../../utils/drafts";
import { avatar, formatDate, timeAgo, userName, jobTitle } from "../../utils/format";
import { placeLabel } from "../../constants/countries";
import i18n, { langInfo, t as tr, N_ } from "../../i18n";
import "./message.css";

const convName = (c) => (c?.isGroup ? String(c.title || "").replace(/^Team ·/, tr("Team ·")) : userName(c?.otherUser));
const time = (d) => new Date(d).toLocaleTimeString(langInfo(i18n.language).intl, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayKey = (d) => new Date(d).toDateString();
const dayLabel = (d) => {
  const day = new Date(d);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (day.toDateString() === today.toDateString()) return tr("Today");
  if (day.toDateString() === yesterday.toDateString()) return tr("Yesterday");
  return formatDate(d, { weekday: "long", day: "numeric", month: "long", year: day.getFullYear() === today.getFullYear() ? undefined : "numeric" });
};
const EMOJI = ["👍", "🙏", "😊", "🎉", "👌", "🔥", "✅", "❤️", "😅", "🤝", "👀", "💡"];
const QUICK_BUYER = [N_("Hi! Are you available for this?"), N_("Could you share more details?"), N_("When could you deliver?"), N_("Thank you!")];
const QUICK_SELLER = [N_("Hi! Thanks for reaching out."), N_("Could you tell me more about the project?"), N_("I can send you a custom offer."), N_("Thank you!")];
const isImage = (a) => /^image\//.test(a.fileType || "") || /\.(png|jpe?g|webp|gif)$/i.test(a.url || "");

const Avatar = ({ conv, size = 44 }) =>
  conv?.isGroup ? (
    <span className="ms-av ms-av-group" style={{ inlineSize: size, blockSize: size }} aria-hidden="true">
      {(conv.members || []).slice(0, 3).map((m) => <img key={m._id} src={avatar(m)} alt="" />)}
    </span>
  ) : (
    <span className="ms-av" style={{ inlineSize: size, blockSize: size }} aria-hidden="true">
      <img src={avatar(conv?.otherUser)} alt="" />
      {conv?.otherUser?.isOnline && <i className="ms-online" />}
    </span>
  );
Avatar.propTypes = { conv: PropTypes.object, size: PropTypes.number };

// Messages on their way are kept until the server has them: [{ id, body }] for each conversation.
// This set knows the ones this tab is still sending; any other was cut off by a reload.
const onTheirWay = new Set();
const BACK = "message:back";
const waiting = (userId, conv) => readDraft(userId, `sending:${conv}`) || [];
const keepWaiting = (userId, conv, list) => (list.length ? writeDraft(userId, `sending:${conv}`, list) : dropDraft(userId, `sending:${conv}`));
/** Puts messages that didn't leave back in the box, in front of what was typed after them. */
const bringBack = (userId, conv) => {
  const all = waiting(userId, conv);
  const lost = all.filter((m) => !onTheirWay.has(m.id));
  if (!lost.length) return;
  writeDraft(userId, `message:${conv}`, [...lost.map((m) => m.body), readDraft(userId, `message:${conv}`)].filter(Boolean).join("\n"));
  keepWaiting(userId, conv, all.filter((m) => onTheirWay.has(m.id)));
  window.dispatchEvent(new CustomEvent(BACK, { detail: conv }));
};

const Message = () => {
  const { id: routeId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { currentUser } = useContext(AuthContext);
  const { socket, onMessage, refreshUnreadMessages } = useSocket();
  const [active, setActive] = useState(routeId || params.get("c") || null);
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [details, setDetails] = useState(false);
  const [emoji, setEmoji] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const log = useRef(null);
  const composer = useRef(null);
  const fileInput = useRef(null);
  const lastTyping = useRef(0);

  const convs = useQuery({
    queryKey: ["conversations"],
    queryFn: async () => (await newRequest.get("/conversations")).data,
  });

  // /message?to=<userId> opens (or creates) the conversation with that user
  useEffect(() => {
    const to = params.get("to");
    if (!to || to === currentUser._id) return;
    newRequest
      .post("/conversations", { to })
      .then((res) => {
        qc.invalidateQueries({ queryKey: ["conversations"] });
        setActive(res.data.id);
        navigate(`/message/${res.data.id}`, { replace: true });
      })
      .catch((err) => toast.error(getErrorMessage(err)));
  }, [params, currentUser._id, navigate, qc]);

  useEffect(() => {
    if (routeId) setActive(routeId);
  }, [routeId]);

  const conversation = useMemo(() => (convs.data || []).find((c) => c.id === active), [convs.data, active]);
  const other = conversation?.otherUser;
  const membersById = useMemo(() => new Map((conversation?.members || []).map((m) => [String(m._id), m])), [conversation]);

  const msgs = useQuery({
    queryKey: ["messages", active],
    queryFn: async () => (await newRequest.get(`/messages/${active}`)).data,
    enabled: !!active,
  });

  // mark as read when opening a conversation
  useEffect(() => {
    if (!active || !conversation?.unreadCount) return;
    newRequest.put(`/conversations/${active}`).then(() => {
      qc.invalidateQueries({ queryKey: ["conversations"] });
      refreshUnreadMessages();
    });
  }, [active, conversation?.unreadCount, qc, refreshUnreadMessages]);

  // live updates
  useEffect(
    () =>
      onMessage((m) => {
        if (m.conversationId === active) {
          qc.setQueryData(["messages", active], (old = []) => (old.some((x) => x._id === m._id) ? old : [...old, m]));
          if (m.userId !== currentUser._id) {
            setTyping(false);
            newRequest.put(`/conversations/${active}`).then(refreshUnreadMessages);
          }
        }
        qc.invalidateQueries({ queryKey: ["conversations"] });
      }),
    [onMessage, active, qc, currentUser._id, refreshUnreadMessages]
  );

  useEffect(() => {
    if (!socket) return undefined;
    let timer;
    const onTyping = ({ conversationId }) => {
      if (conversationId !== active) return;
      setTyping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 2500);
    };
    socket.on("typing", onTyping);
    return () => {
      socket.off("typing", onTyping);
      clearTimeout(timer);
    };
  }, [socket, active]);

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: msgs.isFetched ? "smooth" : "auto" });
  }, [msgs.data, typing, msgs.isFetched]);

  // each conversation keeps the message that wasn't sent yet
  const shown = useRef(active);
  useEffect(() => {
    shown.current = active;
    if (active) bringBack(currentUser._id, active);
    setText((active && readDraft(currentUser._id, `message:${active}`)) || "");
    setFiles([]);
    setEmoji(false);
    if (active) setTimeout(() => composer.current?.focus(), 50);
  }, [active, currentUser._id]);

  // it may come back to another page than the one it was sent from
  useEffect(() => {
    const onBack = (e) => e.detail === active && setText((now) => readDraft(currentUser._id, `message:${active}`) || now);
    window.addEventListener(BACK, onBack);
    return () => window.removeEventListener(BACK, onBack);
  }, [active, currentUser._id]);

  const type = (v) => {
    setText(v);
    keepText(active, v);
  };
  const keepText = (conv, v) => (v ? writeDraft(currentUser._id, `message:${conv}`, v) : dropDraft(currentUser._id, `message:${conv}`));

  const open = (id) => {
    setActive(id);
    navigate(`/message/${id}`, { replace: true });
  };

  const onType = (v) => {
    type(v);
    if (socket && active && Date.now() - lastTyping.current > 1500) {
      lastTyping.current = Date.now();
      socket.emit("typing", { conversationId: active });
    }
  };

  const send = async (e, override) => {
    e?.preventDefault();
    const body = (override ?? text).trim();
    if ((!body && !files.length) || sending) return;
    setSending(true);
    // the box is free for the next message at once; the text comes back if it can't be sent
    const conv = active;
    const message = { id: `${Date.now()}-${Math.random()}`, body };
    if (override === undefined && body) {
      onTheirWay.add(message.id);
      keepWaiting(currentUser._id, conv, [...waiting(currentUser._id, conv), message]);
      type("");
    }
    try {
      const attachments = await uploadMany(files, "messages");
      const res = await newRequest.post("/messages", { conversationId: active, desc: body, attachments });
      qc.setQueryData(["messages", active], (old = []) => (old.some((x) => x._id === res.data._id) ? old : [...old, res.data]));
      qc.invalidateQueries({ queryKey: ["conversations"] });
      keepWaiting(currentUser._id, conv, waiting(currentUser._id, conv).filter((m) => m.id !== message.id));
      if (shown.current === conv) {
        setFiles([]);
        composer.current?.focus();
      }
    } catch (err) {
      onTheirWay.delete(message.id);
      bringBack(currentUser._id, conv);
      toast.error(getErrorMessage(err));
    } finally {
      onTheirWay.delete(message.id);
      setSending(false);
    }
  };

  const addFiles = (list) => {
    const incoming = Array.from(list || []).slice(0, 10);
    if (incoming.length) setFiles((f) => [...f, ...incoming].slice(0, 10));
  };

  const remove = async () => {
    setConfirmDelete(false);
    try {
      await newRequest.delete(`/conversations/${active}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      return;
    }
    keepText(active, "");
    setActive(null);
    setDetails(false);
    navigate("/message", { replace: true });
    qc.invalidateQueries({ queryKey: ["conversations"] });
  };

  const previews = useMemo(() => files.map((f) => (/^image\//.test(f.type) ? URL.createObjectURL(f) : null)), [files]);
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  const all = convs.data || [];
  const counts = { all: all.length, unread: all.filter((c) => c.unreadCount).length, teams: all.filter((c) => c.isGroup).length };
  const list = all
    .filter((c) => (filter === "unread" ? c.unreadCount : filter === "teams" ? c.isGroup : true))
    .filter((c) => !search || convName(c).toLowerCase().includes(search.toLowerCase()) || (c.lastMessage || "").toLowerCase().includes(search.toLowerCase()));

  // group the thread by day, and consecutive messages by sender
  const thread = useMemo(() => {
    const out = [];
    let lastDay = null;
    let lastUser = null;
    let lastAt = 0;
    for (const m of msgs.data || []) {
      const dk = dayKey(m.createdAt);
      if (dk !== lastDay) {
        out.push({ type: "day", key: `d-${dk}`, label: dayLabel(m.createdAt) });
        lastDay = dk;
        lastUser = null;
      }
      const at = new Date(m.createdAt).getTime();
      const grouped = lastUser === m.userId && at - lastAt < 5 * 60 * 1000;
      out.push({ type: "msg", key: m._id, m, grouped });
      lastUser = m.userId;
      lastAt = at;
    }
    // the last message of each run shows its time
    for (let i = 0; i < out.length; i++) {
      if (out[i].type !== "msg") continue;
      const next = out[i + 1];
      out[i].tail = !next || next.type !== "msg" || !next.grouped;
    }
    return out;
  }, [msgs.data]);

  const lastMine = [...(msgs.data || [])].reverse().find((m) => m.userId === currentUser._id);
  const seen = !conversation?.isGroup && other && lastMine && conversation?.lastSenderId === currentUser._id && (conversation.unread?.[other._id] || 0) === 0;
  const sharedFiles = (msgs.data || []).flatMap((m) => m.attachments || []).slice(-12).reverse();
  const quick = currentUser.isSeller ? QUICK_SELLER : QUICK_BUYER;
  const status = typing
    ? tr("typing…")
    : conversation?.isGroup
      ? tr("{{count}} members", { count: (conversation.members || []).length })
      : other?.isOnline ? tr("Online") : other?.lastSeenAt ? tr("Last seen {{when}}", { when: timeAgo(other.lastSeenAt) }) : "";

  return (
    <div className={`ms ${active ? "has-active" : ""} ${details ? "has-details" : ""}`}>
      {/* ---------- inbox ---------- */}
      <aside className="ms-inbox" aria-label={tr("Conversations")}>
        <div className="ms-inbox-head">
          <div className="ms-title">
            <h1>{tr("Messages")}</h1>
            {counts.unread > 0 && <span className="ms-pill">{tr("{{count}} unread", { count: counts.unread })}</span>}
          </div>
          <label className="ms-search">
            <FiSearch aria-hidden="true" />
            <span className="sr-only">{tr("Search conversations")}</span>
            <input type="search" placeholder={tr("Search conversations")} value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <div className="ms-filters" role="tablist" aria-label={tr("Filter conversations")}>
            {[["all", N_("All")], ["unread", N_("Unread")], ["teams", N_("Teams")]].map(([k, label]) => (
              <button key={k} role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>
                {tr(label)} <span>{counts[k]}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="ms-list">
          {convs.isLoading ? (
            Array.from({ length: 6 }).map((_, i) => <div key={i} className="ms-skel" aria-hidden="true"><i /><span><b /><b /></span></div>)
          ) : convs.isLoadingError ? (
            <ErrorState error={convs.error} onRetry={convs.refetch} />
          ) : list.length === 0 ? (
            <div className="ms-list-empty">
              <FiMessageCircle aria-hidden="true" />
              <p>{search || filter !== "all" ? tr("Nothing matches this filter.") : tr("No conversations yet. Contact a seller from their service or profile page.")}</p>
              {!search && filter === "all" && (
                <Link to={currentUser.isSeller ? "/findjob" : "/findtalent"} className="ms-btn">{currentUser.isSeller ? tr("Browse projects") : tr("Find talent")}</Link>
              )}
            </div>
          ) : (
            list.map((c, i) => {
              const mineLast = c.lastSenderId === currentUser._id;
              return (
                <button key={c.id} onClick={() => open(c.id)} className={`ms-item ${c.id === active ? "is-active" : ""} ${c.unreadCount ? "is-unread" : ""}`}
                  aria-current={c.id === active ? "true" : undefined} style={{ "--i": Math.min(i, 12) }}>
                  <Avatar conv={c} />
                  <span className="ms-item-main">
                    <span className="ms-item-top">
                      <b dir="auto">{convName(c)}</b>
                      <time>{timeAgo(c.lastMessageAt || c.updatedAt)}</time>
                    </span>
                    <span className="ms-item-bottom">
                      <span className="ms-preview">
                        {c.isGroup && <FiUsers aria-hidden="true" />}
                        {mineLast && <span className="ms-you">{tr("You:")}</span>}
                        <span dir="auto" className="ms-preview-text">{c.lastMessage || tr("Say hello")}</span>
                      </span>
                      {c.unreadCount > 0 && <span className="ms-badge">{c.unreadCount}</span>}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* ---------- thread ---------- */}
      <section className="ms-thread" aria-label={conversation ? convName(conversation) : tr("Conversation")}
        onDragOver={(e) => { if (conversation) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget) || setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (conversation) addFiles(e.dataTransfer.files); }}>
        {!active || !conversation ? (
          <div className="ms-welcome">
            {active && convs.isLoading ? <span className="fs-spin" aria-hidden="true" /> : (
              <>
                <div className="ms-welcome-art" aria-hidden="true">
                  <span className="b1">{tr("Hi! Are you available for this?")}</span>
                  <span className="b2">{tr("Yes, I can start tomorrow.")}</span>
                  <span className="b3"><i /><i /><i /></span>
                </div>
                <h2>{tr("Your conversations live here")}</h2>
                <p>{tr("Pick a conversation, or start one from a service, a profile or a project. Team projects get a group chat automatically.")}</p>
                <ul className="ms-tips">
                  <li><FiPaperclip aria-hidden="true" />{tr("Drop files into a conversation to share them")}</li>
                  <li><FiShoppingBag aria-hidden="true" />{tr("Sellers can send custom offers from a chat")}</li>
                  <li><FiCheck aria-hidden="true" />{tr("“Seen” tells you when your message was read")}</li>
                </ul>
              </>
            )}
          </div>
        ) : (
          <>
            <header className="ms-thread-head">
              <button className="ms-icon ms-back" onClick={() => { setActive(null); navigate("/message"); }} aria-label={tr("Back")}><FiArrowLeft /></button>
              <button type="button" className="ms-who" onClick={() => setDetails((d) => !d)} aria-expanded={details}>
                <Avatar conv={conversation} size={42} />
                <span>
                  <b dir="auto">{convName(conversation)}</b>
                  <small className={typing ? "is-typing" : other?.isOnline ? "is-online" : ""}>{status}</small>
                </span>
              </button>
              <div className="ms-actions">
                {!conversation.isGroup && currentUser.isSeller && other?._id && <CustomOfferButton to={other._id} />}
                <button className="ms-icon" onClick={() => setDetails((d) => !d)} aria-label={tr("Conversation details")} aria-pressed={details}><FiInfo /></button>
              </div>
            </header>

            <div className="ms-log" ref={log} aria-live="polite">
              {msgs.isLoading ? (
                <div className="ms-log-loading"><span className="fs-spin" aria-hidden="true" /></div>
              ) : msgs.isLoadingError ? (
                <ErrorState error={msgs.error} onRetry={msgs.refetch} />
              ) : thread.length === 0 ? (
                <div className="ms-first">
                  <Avatar conv={conversation} size={72} />
                  <h3>{tr("Start the conversation with {{name}}", { name: convName(conversation) })}</h3>
                  <p>{tr("Introduce yourself and describe what you need. Keep payments and contact details on FreelySlah so you stay protected.")}</p>
                </div>
              ) : (
                thread.map((row) => {
                  if (row.type === "day") return <div key={row.key} className="ms-day"><span>{row.label}</span></div>;
                  const { m } = row;
                  const mine = m.userId === currentUser._id;
                  const author = conversation.isGroup ? membersById.get(String(m.userId)) : other;
                  return (
                    <div key={row.key} className={`ms-row ${mine ? "is-mine" : ""} ${row.grouped ? "is-grouped" : ""} ${row.tail ? "is-tail" : ""}`}>
                      {!mine && <span className="ms-row-av">{row.tail && <img src={avatar(author)} alt="" />}</span>}
                      <div className="ms-bubble-wrap">
                        {conversation.isGroup && !mine && !row.grouped && <span className="ms-author"><bdi>{userName(author)}</bdi></span>}
                        <div className="ms-bubble">
                          {m.desc && <p dir="auto">{m.desc}</p>}
                          {m.attachments?.length > 0 && (
                            <div className="ms-files">
                              {m.attachments.map((a) => isImage(a) ? (
                                <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="ms-img"><img src={a.url} alt={a.fileName || ""} loading="lazy" /></a>
                              ) : (
                                <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="ms-file"><FiFile aria-hidden="true" /><span>{a.fileName || tr("File")}</span></a>
                              ))}
                            </div>
                          )}
                        </div>
                        {row.tail && (
                          <span className="ms-meta">
                            {time(m.createdAt)}
                            {mine && lastMine?._id === m._id && seen && <> · <span className="ms-seen"><FiCheck aria-hidden="true" /><FiCheck aria-hidden="true" />{tr("Seen")}</span></>}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              {typing && (
                <div className="ms-row is-tail">
                  <span className="ms-row-av"><img src={avatar(other)} alt="" /></span>
                  <div className="ms-bubble ms-typing" aria-label={tr("typing…")}><i /><i /><i /></div>
                </div>
              )}
            </div>

            {dragging && <div className="ms-drop" aria-hidden="true"><FiPaperclip /><span>{tr("Drop files to attach them")}</span></div>}

            <form className="ms-compose" onSubmit={send}>
              {!text && !files.length && msgs.data?.length < 3 && (
                <div className="ms-quick">
                  {quick.map((q) => <button type="button" key={q} onClick={() => send(null, tr(q))}>{tr(q)}</button>)}
                </div>
              )}
              {files.length > 0 && (
                <div className="ms-chips">
                  {files.map((f, i) => (
                    <span key={`${f.name}-${i}`} className="ms-chip">
                      {previews[i] ? <img src={previews[i]} alt="" /> : <FiFile aria-hidden="true" />}
                      <span>{f.name}</span>
                      <button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} aria-label={tr("Remove {{name}}", { name: f.name })}><FiX /></button>
                    </span>
                  ))}
                </div>
              )}
              <div className="ms-compose-box">
                <button type="button" className="ms-icon" onClick={() => fileInput.current?.click()} aria-label={tr("Attach files")}><FiPaperclip /></button>
                <input ref={fileInput} type="file" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
                <div className="ms-emoji-wrap">
                  <button type="button" className="ms-icon" onClick={() => setEmoji((v) => !v)} aria-expanded={emoji} aria-label={tr("Emoji")}><FiSmile /></button>
                  {emoji && (
                    <div className="ms-emoji" role="menu">
                      {EMOJI.map((e) => <button type="button" role="menuitem" key={e} onClick={() => { type(text + e); setEmoji(false); composer.current?.focus(); }}>{e}</button>)}
                    </div>
                  )}
                </div>
                <label htmlFor="ms-input" className="sr-only">{tr("Write a message…")}</label>
                <textarea id="ms-input" ref={composer} rows={1} value={text} maxLength={5000}
                  onChange={(e) => onType(e.target.value)}
                  onPaste={(e) => e.clipboardData.files.length && addFiles(e.clipboardData.files)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e); }}
                  placeholder={tr("Write a message…")} />
                <button className="ms-send" disabled={sending || (!text.trim() && !files.length)} aria-label={tr("Send")}>
                  {sending ? <span className="fs-spin" aria-hidden="true" /> : <FiArrowUp />}
                </button>
              </div>
              <p className="ms-hint">{tr("Enter to send · Shift + Enter for a new line")}{text.length > 4500 && ` · ${5000 - text.length}`}</p>
            </form>
          </>
        )}
      </section>

      {/* ---------- details ---------- */}
      {conversation && details && (
        <aside className="ms-details" aria-label={tr("Conversation details")}>
          <div className="ms-details-head">
            <b>{tr("Details")}</b>
            <button className="ms-icon" onClick={() => setDetails(false)} aria-label={tr("Close")}><FiX /></button>
          </div>
          <div className="ms-card">
            <Avatar conv={conversation} size={84} />
            <h3>{convName(conversation)}</h3>
            {!conversation.isGroup && other && (
              <>
                {jobTitle(other) && <p><bdi>{jobTitle(other)}</bdi></p>}
                {(other.city || other.country || other.countryCode) && <p className="muted">{placeLabel(other)}</p>}
                {other.ratingCount > 0 && <Stars value={other.ratingSum / other.ratingCount} count={other.ratingCount} />}
              </>
            )}
          </div>
          <div className="ms-links">
            {conversation.isGroup ? (
              <>
                <Link to={`/project/${conversation.projectId}`}><FiBriefcase aria-hidden="true" />{tr("Open the project")}</Link>
                <Link to={`/project/${conversation.projectId}/workspace`}><FiUsers aria-hidden="true" />{tr("Team workspace")}</Link>
              </>
            ) : (
              <>
                <Link to={`/profile/${other?._id}`}><FiUser aria-hidden="true" />{tr("View profile")}</Link>
                <Link to="/orders"><FiShoppingBag aria-hidden="true" />{tr("Orders")}</Link>
              </>
            )}
          </div>
          {conversation.isGroup && (
            <div className="ms-section">
              <p className="ms-label">{tr("Members")}</p>
              {(conversation.members || []).map((m) => (
                <Link key={m._id} to={`/profile/${m._id}`} className="ms-member">
                  <img src={avatar(m)} alt="" /><span>{m._id === currentUser._id ? tr("You") : userName(m)}</span>
                  {m.isOnline && <i className="ms-dot" aria-label={tr("Online")} />}
                </Link>
              ))}
            </div>
          )}
          <div className="ms-section">
            <p className="ms-label">{tr("Shared files")}</p>
            {sharedFiles.length === 0 ? <p className="muted small">{tr("Files you share appear here.")}</p> : (
              <div className="ms-shared">
                {sharedFiles.map((a) => isImage(a)
                  ? <a key={a.url} href={a.url} target="_blank" rel="noreferrer"><img src={a.url} alt={a.fileName || ""} /></a>
                  : <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="is-file"><FiFile aria-hidden="true" /><span>{a.fileName}</span></a>)}
              </div>
            )}
          </div>
          <div className="ms-section ms-safety">
            <p>{tr("Keep payments and contact on FreelySlah: held payments and disputes only protect orders made here.")}</p>
          </div>
          <button type="button" className="ms-danger" onClick={() => setConfirmDelete(true)}><FiTrash2 aria-hidden="true" />{tr("Delete conversation")}</button>
        </aside>
      )}

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={tr("Delete this conversation?")}>
        <p className="text-fs-muted">{tr("It disappears from your inbox. The other person keeps their copy until they delete it too.")}</p>
        <div className="flex justify-end gap-2 mt-6">
          <button className="btn-outline px-4" onClick={() => setConfirmDelete(false)}>{tr("Cancel")}</button>
          <button className="btn-danger px-4" onClick={remove}>{tr("Delete")}</button>
        </div>
      </Modal>
    </div>
  );
};

export default Message;
