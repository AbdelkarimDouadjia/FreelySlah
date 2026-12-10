import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { IoSend, IoAttach, IoArrowBack } from "react-icons/io5";
import { AuthContext } from "../../context/AuthContext.jsx";
import { useSocket } from "../../context/SocketContext.jsx";
import { Spinner } from "../../components/ui";
import CustomOfferButton from "../../components/CustomOfferButton.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { uploadMany } from "../../utils/upload";
import { avatar, formatDateTime, timeAgo, userName } from "../../utils/format";
import { t as tr } from "../../i18n";

const convName = (c) => (c?.isGroup ? c.title : userName(c?.otherUser));

const GroupAvatar = ({ members = [], size = "w-11 h-11" }) => (
  <div className={`${size} relative shrink-0`}>
    {members.slice(0, 2).map((m, i) => (
      <img
        key={m._id}
        src={avatar(m)}
        alt=""
        className={`absolute w-[70%] h-[70%] rounded-full object-cover border-2 border-white ${i ? "bottom-0 end-0" : "top-0 start-0"}`}
      />
    ))}
  </div>
);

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
  const bottom = useRef(null);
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
            newRequest.put(`/conversations/${active}`).then(refreshUnreadMessages);
          }
        }
        qc.invalidateQueries({ queryKey: ["conversations"] });
      }),
    [onMessage, active, qc, currentUser._id, refreshUnreadMessages]
  );

  useEffect(() => {
    if (!socket) return undefined;
    let t;
    const onTyping = ({ conversationId }) => {
      if (conversationId !== active) return;
      setTyping(true);
      clearTimeout(t);
      t = setTimeout(() => setTyping(false), 2500);
    };
    socket.on("typing", onTyping);
    return () => {
      socket.off("typing", onTyping);
      clearTimeout(t);
    };
  }, [socket, active]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs.data, typing]);

  const open = (id) => {
    setActive(id);
    navigate(`/message/${id}`, { replace: true });
  };

  const onType = (v) => {
    setText(v);
    if (socket && active && Date.now() - lastTyping.current > 1500) {
      lastTyping.current = Date.now();
      socket.emit("typing", { conversationId: active });
    }
  };

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim() && !files.length) return;
    setSending(true);
    try {
      const attachments = await uploadMany(files, "messages");
      const res = await newRequest.post("/messages", { conversationId: active, desc: text.trim(), attachments });
      qc.setQueryData(["messages", active], (old = []) => (old.some((x) => x._id === res.data._id) ? old : [...old, res.data]));
      qc.invalidateQueries({ queryKey: ["conversations"] });
      setText("");
      setFiles([]);
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(tr("Delete this conversation from your inbox?"))) return;
    await newRequest.delete(`/conversations/${active}`);
    setActive(null);
    navigate("/message", { replace: true });
    qc.invalidateQueries({ queryKey: ["conversations"] });
  };

  const list = (convs.data || []).filter((c) => !search || convName(c).toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="h-[calc(100vh-72px)] flex bg-white border-t border-[#E9E9E9]">
      <aside className={`w-full md:w-[340px] border-e border-[#E9E9E9] flex flex-col ${active ? "hidden md:flex" : "flex"}`}>
        <div className="p-4 border-b">
          <h1 className="text-xl font-semibold mb-3">{tr("Messages")}</h1>
          <input className="form-input" placeholder={tr("Search conversations")} value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex-1 overflow-y-auto">
          {convs.isLoading ? (
            <Spinner />
          ) : list.length === 0 ? (
            <p className="p-6 text-sm text-gray-500 text-center">
              {tr("No conversations yet. Contact a seller from their service or profile page.")}
            </p>
          ) : (
            list.map((c) => (
              <button
                key={c.id}
                onClick={() => open(c.id)}
                className={`w-full text-start flex items-center gap-3 px-4 py-3 border-b border-gray-50 hover:bg-gray-50 ${
                  c.id === active ? "bg-green-50" : ""
                }`}
              >
                {c.isGroup ? (
                  <GroupAvatar members={c.members} />
                ) : (
                  <div className="relative shrink-0">
                    <img src={avatar(c.otherUser)} alt="" className="w-11 h-11 rounded-full object-cover" />
                    {c.otherUser?.isOnline && <span className="absolute bottom-0 end-0 w-3 h-3 bg-green-500 border-2 border-white rounded-full" />}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2">
                    <p className={`truncate ${c.unreadCount ? "font-semibold" : "font-medium"}`}>{convName(c)}</p>
                    <span className="text-[11px] text-gray-400 shrink-0">{timeAgo(c.lastMessageAt || c.updatedAt)}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <p className="text-sm text-gray-500 truncate">{c.lastMessage || tr("Say hello 👋")}</p>
                    {c.unreadCount > 0 && (
                      <span className="bg-[#5BBB7B] text-white text-[11px] rounded-full min-w-[20px] h-5 px-1.5 flex items-center justify-center">
                        {c.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </aside>

      <section className={`flex-1 flex flex-col min-w-0 ${active ? "flex" : "hidden md:flex"}`}>
        {!active || !conversation ? (
          <div className="flex-1 flex items-center justify-center text-gray-400">
            {active && convs.isLoading ? <Spinner /> : tr("Select a conversation")}
          </div>
        ) : (
          <>
            <header className="flex items-center gap-3 px-4 py-3 border-b">
              <button className="md:hidden text-xl" onClick={() => { setActive(null); navigate("/message"); }} aria-label={tr("Back")}>
                <IoArrowBack />
              </button>
              {conversation.isGroup ? (
                <Link to={`/project/${conversation.projectId}`} className="flex items-center gap-3 min-w-0">
                  <GroupAvatar members={conversation.members} size="w-10 h-10" />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{conversation.title}</p>
                    <p className="text-xs text-gray-500 truncate">
                      {typing ? tr("someone is typing…") : (conversation.members || []).map((m) => (m._id === currentUser._id ? "You" : userName(m))).join(", ")}
                    </p>
                  </div>
                </Link>
              ) : (
                <Link to={`/profile/${other?._id}`} className="flex items-center gap-3 min-w-0">
                  <img src={avatar(other)} alt="" className="w-10 h-10 rounded-full object-cover" />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{userName(other)}</p>
                    <p className="text-xs text-gray-500">
                      {typing ? tr("typing…") : other?.isOnline ? tr("Online") : other?.lastSeenAt ? tr("Last seen {{when}}", { when: timeAgo(other.lastSeenAt) }) : ""}
                    </p>
                  </div>
                </Link>
              )}
              {!conversation.isGroup && currentUser.isSeller && other?._id && (
                <span className="ms-auto">
                  <CustomOfferButton to={other._id} />
                </span>
              )}
              <button onClick={remove} className={`${!conversation.isGroup && currentUser.isSeller ? "" : "ms-auto "}text-sm text-gray-400 hover:text-red-500`}>
                {tr("Delete")}
              </button>
            </header>
            <div className="flex-1 overflow-y-auto px-4 py-6 space-y-3 bg-[#FAFAFA]">
              {msgs.isLoading ? (
                <Spinner />
              ) : (
                (msgs.data || []).map((m) => {
                  const mine = m.userId === currentUser._id;
                  return (
                    <div key={m._id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${
                          mine ? "bg-[#5BBB7B] text-white rounded-ee-sm" : "bg-white border border-[#E9E9E9] rounded-es-sm"
                        }`}
                        title={formatDateTime(m.createdAt)}
                      >
                        {conversation.isGroup && !mine && (
                          <p className="text-xs font-semibold text-[#1F4B3F] mb-0.5">{userName(membersById.get(String(m.userId)))}</p>
                        )}
                        {m.desc && <p className="whitespace-pre-line break-words">{m.desc}</p>}
                        {m.attachments?.map((a) =>
                          /^image\//.test(a.fileType || "") ? (
                            <a key={a.url} href={a.url} target="_blank" rel="noreferrer">
                              <img src={a.url} alt={a.fileName} className="mt-2 rounded-lg max-h-60" />
                            </a>
                          ) : (
                            <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="block underline mt-1 break-all">
                              📎 {a.fileName}
                            </a>
                          )
                        )}
                        <p className={`text-[10px] mt-1 ${mine ? "text-white/70" : "text-gray-400"}`}>{timeAgo(m.createdAt)}</p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottom} />
            </div>
            <form onSubmit={send} className="border-t p-3">
              {files.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-2">
                  {files.map((f) => (
                    <span key={f.name} className="text-xs bg-gray-100 rounded px-2 py-1">
                      {f.name}
                    </span>
                  ))}
                  <button type="button" className="text-xs text-red-500" onClick={() => setFiles([])}>
                    {tr("clear")}
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <label className="p-2 text-2xl text-gray-500 cursor-pointer hover:text-[#5BBB7B]" title={tr("Attach files")}>
                  <IoAttach />
                  <input type="file" multiple hidden onChange={(e) => setFiles(Array.from(e.target.files))} />
                </label>
                <textarea
                  rows={1}
                  value={text}
                  onChange={(e) => onType(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) send(e);
                  }}
                  placeholder={tr("Write a message…")}
                  className="form-input resize-none max-h-32"
                />
                <button className="btn-primary !px-4" disabled={sending} aria-label={tr("Send")}>
                  <IoSend />
                </button>
              </div>
            </form>
          </>
        )}
      </section>
    </div>
  );
};

export default Message;
