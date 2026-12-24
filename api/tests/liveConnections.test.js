// Live connections (messages, notifications) end with the session they were opened with.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import request from "supertest";
import { app, setupDb, teardownDb, newUser, PASSWORD } from "./helpers.js";
import User from "../models/user.model.js";
import EndedSession from "../models/endedSession.model.js";
import { initSocket, isOnline } from "../services/socket.js";

let server;
let io;
before(async () => {
  await setupDb();
  server = http.createServer(app);
  io = initSocket(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
});
after(async () => {
  await io.close();
  await teardownDb();
});

const until = async (check, what) => {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 30));
  }
  assert.fail(`never happened: ${what}`);
};
const tokenOf = (res) => res.headers["set-cookie"].find((c) => c.startsWith("accessToken=")).match(/^accessToken=([^;]*)/)[1];
const login = async (user) => tokenOf(await request(app).post("/api/auth/login").send({ email: user.email, password: PASSWORD }));
const as = (token) => ({ Cookie: `accessToken=${token}` });

/** Speaks just enough of the Socket.IO protocol: "0" opened, "40" joined, "44" refused, "2" ping. */
const connect = (token) =>
  new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=websocket`);
    const line = { open: false, refused: false, close: () => ws.close() };
    ws.onclose = () => {
      line.open = false;
      resolve(line);
    };
    ws.onmessage = ({ data }) => {
      if (data === "2") ws.send("3");
      else if (data.startsWith("0")) ws.send(`40${JSON.stringify({ token })}`);
      else if (data.startsWith("44")) {
        line.refused = true;
        resolve(line);
      } else if (data.startsWith("40")) {
        line.open = true;
        resolve(line);
      }
    };
  });
/** Opened, and past the second check on the server. */
const connected = async (user, token) => {
  const line = await connect(token);
  assert.ok(line.open, "connected");
  await until(() => isOnline(user._id), "online");
  await new Promise((r) => setTimeout(r, 50));
  return line;
};

test("signing out closes that session's connection and no other", async () => {
  const { user } = await newUser();
  const [phone, laptop] = [await login(user), await login(user)];
  const [a, b] = [await connected(user, phone), await connected(user, laptop)];
  await request(app).post("/api/auth/logout").set(as(phone));
  await until(() => !a.open, "the phone's connection closed");
  assert.ok(b.open, "the laptop stays connected");
  assert.ok((await connect(phone)).refused, "the old cookie can't connect again");
  b.close();
  await until(() => !isOnline(user._id), "offline once both are gone");
});

test("a new password closes the other connections; the new cookie connects", async () => {
  const { user } = await newUser();
  const [mine, other] = [await login(user), await login(user)];
  const line = await connected(user, other);
  const res = await request(app).put("/api/auth/change-password").set(as(mine)).send({ currentPassword: PASSWORD, newPassword: "a completely new sentence" });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await until(() => !line.open, "closed");
  assert.ok((await connect(other)).refused);
  const again = await connect(tokenOf(res));
  assert.ok(again.open);
  again.close();
});

test("a suspension closes the person's connections at once", async () => {
  const { user } = await newUser();
  const admin = await newUser({ admin: true });
  const line = await connected(user, await login(user));
  assert.equal((await admin.agent.put(`/api/admin/users/${user._id}`).send({ isSuspended: true, suspendedReason: "test" })).status, 200);
  await until(() => !line.open, "closed");
});

test("a session that ends while its connection is opening does not get one", async (t) => {
  const { user } = await newUser();
  const token = await login(user);
  const exists = EndedSession.exists.bind(EndedSession);
  let checks = 0;
  t.mock.method(EndedSession, "exists", (q) => {
    checks += 1;
    return checks === 2 ? Promise.resolve({ _id: q._id }) : exists(q); // ended just after the first check
  });
  const line = await connect(token);
  await until(() => !line.open, "closed by the second check");
  assert.equal(checks, 2);
  assert.equal(isOnline(user._id), false);
});

test("a connection that drops while it is being registered is not counted as online", async (t) => {
  const { user } = await newUser();
  const token = await login(user);
  const update = User.updateOne.bind(User);
  t.mock.method(User, "updateOne", (f, u, ...rest) => (u.isOnline === true ? new Promise((r) => setTimeout(() => r({}), 300)) : update(f, u, ...rest)));
  const line = await connect(token);
  await until(() => isOnline(user._id), "online");
  line.close();
  await until(() => !isOnline(user._id), "offline again");
});
