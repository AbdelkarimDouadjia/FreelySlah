import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { io } from "socket.io-client";
import { toast } from "react-toastify";
import { AuthContext } from "./AuthContext.jsx";
import newRequest from "../utils/newRequest";

export const SocketContext = createContext({ socket: null, notifications: [], unread: 0, unreadMessages: 0 });

// Same origin as the API (Vite proxy in dev, nginx in production) unless VITE_SOCKET_URL is set
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || undefined;

export const SocketProvider = ({ children }) => {
  const { currentUser } = useContext(AuthContext);
  const [socket, setSocket] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const userId = currentUser?._id;
  const listeners = useRef(new Set());

  const loadNotifications = useCallback(async () => {
    try {
      const res = await newRequest.get("/notifications?limit=20", { skipAuthRedirect: true });
      setNotifications(res.data.items);
      setUnread(res.data.unread);
    } catch {
      /* not logged in */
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
      setUnread(0);
      setUnreadMessages(0);
      return undefined;
    }
    loadNotifications();
    loadUnreadMessages();
    const s = io(SOCKET_URL, { withCredentials: true, transports: ["websocket", "polling"] });
    s.on("notification:new", (n) => {
      setNotifications((prev) => [n, ...prev].slice(0, 50));
      setUnread((u) => u + 1);
      if (n.type !== "message") toast.info(n.title, { position: "bottom-right", autoClose: 4000 });
    });
    s.on("message:new", ({ message }) => {
      if (message.userId !== userId) setUnreadMessages((c) => c + 1);
      listeners.current.forEach((fn) => fn(message));
    });
    setSocket(s);
    return () => {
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
    setUnread(0);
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
        markAllRead,
        markRead,
        clearAll,
        onMessage,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

SocketProvider.propTypes = { children: PropTypes.node };

export const useSocket = () => useContext(SocketContext);
