import { Server } from "socket.io";
import env from "../config/env.js";
import Conversation from "../models/conversation.model.js";
import User from "../models/user.model.js";
import { COOKIE_NAME, loadUser, sessionId } from "../middleware/jwt.js";

let io = null;
const online = new Map(); // userId -> number of open sockets

const parseCookies = (header = "") =>
  Object.fromEntries(
    header
      .split(";")
      .map((p) => p.trim().split("="))
      .filter(([k]) => k)
      .map(([k, ...v]) => [k, decodeURIComponent(v.join("="))])
  );

export const initSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    path: "/socket.io",
  });

  io.use(async (socket, next) => {
    try {
      const token =
        parseCookies(socket.handshake.headers.cookie)[COOKIE_NAME] || socket.handshake.auth?.token;
      if (!token) return next(new Error("unauthorized"));
      // Same checks as the HTTP middleware: ended sessions, suspended or deleted accounts
      const { payload } = await loadUser(token);
      socket.userId = String(payload.id);
      socket.sessionId = sessionId(payload);
      socket.data.token = token;
      socket.data.expiresIn = payload.exp * 1000 - Date.now();
      return next();
    } catch {
      return next(new Error("unauthorized"));
    }
  });

  io.on("connection", async (socket) => {
    const uid = socket.userId;
    socket.join([`user:${uid}`, `session:${socket.sessionId}`]);
    // The session may have ended between the first check and joining: from here on, closing the room reaches it too
    try {
      await loadUser(socket.data.token);
    } catch {
      return socket.disconnect(true);
    }
    if (!socket.connected) return undefined;
    const expiry = setTimeout(() => socket.disconnect(true), Math.min(socket.data.expiresIn, 2 ** 31 - 1));
    expiry.unref();
    const count = (online.get(uid) || 0) + 1;
    online.set(uid, count);
    if (count === 1) {
      // not awaited: "disconnect" must be listened to before anything else can happen
      User.updateOne({ _id: uid }, { isOnline: true }).catch(() => {});
      io.emit("presence", { userId: uid, online: true });
    }

    // Only members of a conversation can signal typing, and every other member sees it
    socket.on("typing", async ({ conversationId } = {}) => {
      if (typeof conversationId !== "string") return;
      const conv = await Conversation.findOne({ id: conversationId }).select("participants").lean().catch(() => null);
      if (!conv?.participants?.includes(uid)) return;
      conv.participants.filter((p) => p !== uid).forEach((p) => io.to(`user:${p}`).emit("typing", { conversationId, from: uid }));
    });

    socket.on("disconnect", async () => {
      clearTimeout(expiry);
      const left = (online.get(uid) || 1) - 1;
      if (left <= 0) {
        online.delete(uid);
        await User.updateOne({ _id: uid }, { isOnline: false, lastSeenAt: new Date() }).catch(() => {});
        io.emit("presence", { userId: uid, online: false });
      } else online.set(uid, left);
    });
  });

  return io;
};

export const isOnline = (userId) => online.has(String(userId));

/**
 * Closes the live connections of one session, or of everything an account has open: call it after whatever
 * ends them (sign-out, new password, suspension…). A browser that is still signed in connects again by itself.
 */
export const closeSession = (id) => io?.in(`session:${id}`).disconnectSockets(true);
export const closeConnections = (userId) => io?.in(`user:${userId}`).disconnectSockets(true);

/** Emit an event to every socket of the given user. Safe to call when sockets are disabled. */
export const emitToUser = (userId, event, payload) => {
  if (io && userId) io.to(`user:${userId}`).emit(event, payload);
};
