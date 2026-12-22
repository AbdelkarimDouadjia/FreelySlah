import { drainMatchNotifications } from "../services/matching.js";
import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import User from "../models/user.model.js";
import { capturedMail } from "../services/mailer.js";
import os from "node:os";
import path from "node:path";
import env from "../config/env.js";

process.env.NODE_ENV = "test";
// Test uploads go to a throwaway folder, never into the working tree
const TMP = path.join(os.tmpdir(), `freelyslah-test-${process.pid}`);
env.UPLOAD_DIR = path.join(TMP, "uploads");
env.PRIVATE_UPLOAD_DIR = path.join(TMP, "private");
const MONGO = process.env.MONGO_TEST || "mongodb://127.0.0.1:27017/freelyslah_test";

export const app = createApp();

export const setupDb = async () => {
  await mongoose.connect(MONGO);
  await mongoose.connection.dropDatabase();
  await mongoose.syncIndexes();
};

export const teardownDb = async () => {
  await drainMatchNotifications();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
};

export const PASSWORD = "correct horse battery";

/** The token from the last captured email sent to `to` (dev mail capture). */
export const lastMailToken = (to, subjectRx = /./) => {
  const mail = capturedMail().find((m) => m.to === to && subjectRx.test(m.subject));
  return mail?.text.match(/token=([a-f0-9]{64})/)?.[1];
};

let n = 0;
/**
 * Register a new user and return a cookie-carrying agent plus the user document.
 * The email is verified through the real link unless `verified: false`.
 */
export const SUPERVISOR_PROFILE = {
  enabled: true,
  headline: "Project manager for web and mobile projects",
  categories: ["Programming & Tech"],
  skills: ["Project Management", "Scrum"],
  yearsExperience: 6,
  minFeePercent: 5,
  maxFeePercent: 15,
};

export const newUser = async ({ seller = false, admin = false, supervisor = false, freelancerType = "service", verified = true } = {}) => {
  if (supervisor) seller = true;
  n += 1;
  const agent = request.agent(app);
  const email = `user${n}_${Date.now()}@test.dz`;
  const res = await agent
    .post("/api/auth/register")
    .send({ fname: `First${n}`, lname: `Last${n}`, email, password: PASSWORD, country: "Algeria" });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  let user = res.body;
  if (verified) {
    const v = await request(app).post("/api/auth/verify-email").send({ token: lastMailToken(email, /Verify/) });
    if (v.status !== 200) throw new Error(`verify failed: ${v.status} ${JSON.stringify(v.body)}`);
    user = (await agent.get("/api/auth/me")).body;
  }
  if (seller || admin) {
    await User.updateOne(
      { _id: user._id },
      { ...(seller && { isSeller: true, freelancerType, userOccupation: "Test professional" }), ...(admin && { role: "admin" }) }
    );
    user = (await agent.get("/api/auth/me")).body;
  }
  if (supervisor) {
    const r = await agent.put("/api/supervisors/me").send(SUPERVISOR_PROFILE);
    if (r.status !== 200) throw new Error(`supervisor profile failed: ${r.status} ${JSON.stringify(r.body)}`);
  }
  return { agent, user, email, password: PASSWORD };
};

export const gigPayload = (overrides = {}) => ({
  title: "I will build your React website",
  serviceDescription: "Professional responsive React websites with clean code.",
  category: "Programming & Tech",
  subCategory: "Web Development",
  maxProjects: 3,
  serviceImages: ["https://example.com/a.png"],
  serviceSearchTags: ["react", "website"],
  pricingTiers: [
    { title: "Basic", description: "1 page", deliveryDays: 3, revisions: 1, price: 5000 },
    { title: "Standard", description: "3 pages", deliveryDays: 5, revisions: 2, price: 12000 },
  ],
  ...overrides,
});

export const PDF = Buffer.from("%PDF-1.4\n% FreelySlah test file\n%%EOF\n");
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);

/** Upload a file as this user (private folders by default) and return { url, fileName, fileType, size, id }. */
export const uploadFile = async (agent, { folder = "misc", name = "doc.pdf", buffer = PDF, type = "application/pdf" } = {}) => {
  const r = await agent.post(`/api/uploads?folder=${folder}`).attach("file", buffer, { filename: name, contentType: type });
  if (r.status !== 201) throw new Error(`upload failed: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.files[0];
};
