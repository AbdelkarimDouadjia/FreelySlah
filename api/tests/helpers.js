import mongoose from "mongoose";
import request from "supertest";
import { createApp } from "../app.js";
import User from "../models/user.model.js";

process.env.NODE_ENV = "test";
const MONGO = process.env.MONGO_TEST || "mongodb://127.0.0.1:27017/freelyslah_test";

export const app = createApp();

export const setupDb = async () => {
  await mongoose.connect(MONGO);
  await mongoose.connection.dropDatabase();
  await mongoose.syncIndexes();
};

export const teardownDb = async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
};

let n = 0;
/** Register a new user and return a cookie-carrying agent plus the user document. */
export const newUser = async ({ seller = false, admin = false, freelancerType = "service" } = {}) => {
  n += 1;
  const agent = request.agent(app);
  const email = `user${n}_${Date.now()}@test.dz`;
  const res = await agent
    .post("/api/auth/register")
    .send({ fname: `First${n}`, lname: `Last${n}`, email, password: "password123", country: "Algeria" });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  let user = res.body;
  if (seller || admin) {
    await User.updateOne(
      { _id: user._id },
      { ...(seller && { isSeller: true, freelancerType }), ...(admin && { role: "admin" }) }
    );
    user = (await agent.get("/api/auth/me")).body;
  }
  return { agent, user, email, password: "password123" };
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
