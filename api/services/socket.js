import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import Conversation from "../models/conversation.model.js";
import User from "../models/user.model.js";
import { COOKIE_NAME } from "../middleware/jwt.js";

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
      const payload = jwt.verify(token, env.JWT_KEY);
      if (payload.purpose) return next(new Error("unauthorized"));
      // Same checks as the HTTP middleware: revoked sessions, suspended or deleted accounts
      const user = await User.findById(payload.id).select("tokenVersion isSuspended deletedAt").lean();
      if (!user || user.isSuspended || user.deletedAt || (payload.v || 0) !== (user.tokenVersion || 0)) {
        return next(new Error("unauthorized"));
      }
      socket.userId = String(payload.id);
      return next();
    } catch {
      return next(new Error("unauthorized"));
    }
  });

  io.on("connection", async (socket) => {
    const uid = socket.userId;
    socket.join(`user:${uid}`);
    const count = (online.get(uid) || 0) + 1;
    online.set(uid, count);
    if (count === 1) {
      await User.updateOne({ _id: uid }, { isOnline: true }).catch(() => {});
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

/** Emit an event to every socket of the given user. Safe to call when sockets are disabled. */
export const emitToUser = (userId, event, payload) => {
  if (io && userId) io.to(`user:${userId}`).emit(event, payload);
};
