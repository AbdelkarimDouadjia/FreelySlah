import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { io } from "socket.io-client";
import { toast } from "react-toastify";
import { AuthContext } from "./AuthContext.jsx";
import newRequest from "../utils/newRequest";
import { NotificationToast } from "../components/Notifications/NotificationList.jsx";

export const SocketContext = createContext({ socket: null, notifications: [], unread: 0, unreadMessages: 0 });

// Same origin as the API (Vite proxy in dev, nginx in production) unless VITE_SOCKET_URL is set
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;
const PAGE = 20;

export const SocketProvider = ({ children }) => {
  const { currentUser } = useContext(AuthContext);
  const [socket, setSocket] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [failed, setFailed] = useState(null); // why the first notifications could not be loaded
  const [hasMore, setHasMore] = useState(false);
  const page = useRef(1);
  const userId = currentUser?._id;
  const listeners = useRef(new Set());

  const loadNotifications = useCallback(async () => {
    try {
      const res = await newRequest.get(`/notifications?limit=${PAGE}`, { skipAuthRedirect: true });
      page.current = 1;
      setNotifications(res.data.items);
      setHasMore(res.data.items.length === PAGE);
      setUnread(res.data.unread);
      setFailed(null);
    } catch (err) {
      if (err?.response?.status !== 401) setFailed(err);
    }
  }, []);

  const loadUnreadMessages = useCallback(async () => {
    try {
      const res = await newRequest.get("/conversations/unread", { skipAuthRedirect: true });
      setUnreadMessages(res.data.total);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setNotifications([]);
      setFailed(null);
      setUnread(0);
      setUnreadMessages(0);
      return undefined;
    }
    loadNotifications();
    loadUnreadMessages();
    const s = io(SOCKET_URL, { withCredentials: true, transports: ["websocket", "polling"] });
    s.on("notification:new", (n) => {
      setNotifications((prev) => [n, ...prev.filter((x) => x._id !== n._id)]);
      setUnread((u) => u + 1);
      if (n.type !== "message") toast(<NotificationToast n={n} />, { position: "bottom-right", autoClose: 5000, icon: false, className: "nt-toast-wrap" });
    });
    // The server closes the connection when a session ends (new password, two-factor…). A browser that is
    // still signed in has its new cookie a moment later; for any other, this attempt is refused.
    let again;
    s.on("disconnect", (why) => {
      if (why === "io server disconnect") again = setTimeout(() => s.connect(), 3000);
    });
    // what arrived while the connection was down (the computer slept, the network changed)
    let before = false;
    s.on("connect", () => {
      if (before) {
        loadNotifications();
        loadUnreadMessages();
      }
      before = true;
    });
    s.on("message:new", ({ message }) => {
      if (message.userId !== userId) setUnreadMessages((c) => c + 1);
      listeners.current.forEach((fn) => fn(message));
    });
    setSocket(s);
    return () => {
      clearTimeout(again);
      s.disconnect();
      setSocket(null);
    };
  }, [userId, loadNotifications, loadUnreadMessages]);

  /** Subscribe to incoming chat messages. Returns an unsubscribe function. */
  const onMessage = useCallback((fn) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);

  const markAllRead = async () => {
    await newRequest.put("/notifications/read-all");
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
  };

  const markRead = async (id) => {
    const n = notifications.find((x) => x._id === id);
    if (!n || n.read) return;
    await newRequest.put(`/notifications/${id}/read`);
    setNotifications((prev) => prev.map((x) => (x._id === id ? { ...x, read: true } : x)));
    setUnread((u) => Math.max(0, u - 1));
  };

  const clearAll = async () => {
    await newRequest.delete("/notifications");
    setNotifications([]);
    setHasMore(false);
    setUnread(0);
  };

  const removeOne = async (id) => {
    const n = notifications.find((x) => x._id === id);
    await newRequest.delete(`/notifications/${id}`);
    setNotifications((prev) => prev.filter((x) => x._id !== id));
    if (n && !n.read) setUnread((u) => Math.max(0, u - 1));
  };

  /** Appends the next page of older notifications. */
  const loadOlder = async () => {
    const next = page.current + 1;
    const res = await newRequest.get(`/notifications?limit=${PAGE}&page=${next}`);
    page.current = next;
    setNotifications((prev) => {
      const seen = new Set(prev.map((x) => x._id));
      return [...prev, ...res.data.items.filter((x) => !seen.has(x._id))];
    });
    setHasMore(res.data.items.length === PAGE);
  };

  return (
    <SocketContext.Provider
      value={{
        socket,
        notifications,
        unread,
        unreadMessages,
        refreshUnreadMessages: loadUnreadMessages,
        reloadNotifications: loadNotifications,
        notificationsError: failed,
        markAllRead,
        markRead,
        clearAll,
        removeOne,
        loadOlder,
        hasMore,
        onMessage,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

SocketProvider.propTypes = { children: PropTypes.node };

export const useSocket = () => useContext(SocketContext);
