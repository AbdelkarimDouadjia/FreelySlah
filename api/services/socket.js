import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import env from "../config/env.js";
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

  io.use((socket, next) => {
    try {
      const token =
        parseCookies(socket.handshake.headers.cookie)[COOKIE_NAME] || socket.handshake.auth?.token;
      if (!token) return next(new Error("unauthorized"));
      const payload = jwt.verify(token, env.JWT_KEY);
      socket.userId = String(payload.id);
      next();
    } catch {
      next(new Error("unauthorized"));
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

    socket.on("typing", ({ conversationId, to } = {}) => {
      if (to) io.to(`user:${to}`).emit("typing", { conversationId, from: uid });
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
