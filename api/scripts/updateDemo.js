/**
 * Brings a demo that is already online up to date, without deleting anything:
 *   npm run demo:update
 * It corrects the texts of the seeded demo products and news, and adds the newer demo people,
 * services, products and projects. Running it again changes nothing. Accounts and content created
 * by visitors are never touched: every change is limited to the "@demo.freelyslah.com" accounts.
 * New demo people get a random password (nobody signs in as them).
 */
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import env from "../config/env.js";
import Gig from "../models/gig.model.js";
import News from "../models/news.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Proposal from "../models/proposal.model.js";
import User from "../models/user.model.js";
import { MORE_GIGS, MORE_PEOPLE, MORE_PRODUCTS, MORE_PROJECTS, NEWS, SHOP_PRODUCTS } from "./demoContent.js";

if (env.isProd && (!env.DEMO_MODE || env.LIVE_PAYMENTS_APPROVED)) {
  console.error("Refusing: only a server with DEMO_MODE=true (and no live payments) can hold demo data.");
  process.exit(1);
}
const mail = (key) => `${key}@demo.freelyslah.com`;
const OLD_NEWS = { "Welcome to FreelySlah 🎉": NEWS[0], "Secure payments with escrow": NEWS[1] };

async function addGig(user, g) {
  if (await Gig.exists({ userId: String(user._id), title: g.title })) return 0;
  await Gig.create({
    userId: String(user._id), title: g.title, category: g.category, subCategory: g.sub, serviceSearchTags: g.tags,
    serviceDescription: `<p>${g.desc}</p>`, serviceImages: [g.img], coverImage: 0, maxProjects: 3, location: user.state,
    pricingTiers: g.tiers.map(([title, price, deliveryDays], i) => ({ title, price, deliveryDays, revisions: i ? 1 : 0, description: title })),
    ...(g.mode && { serviceMode: g.mode, serviceRadiusKm: g.radius, priceOnQuote: Boolean(g.quote) }),
  });
  return 1;
}

export async function updateDemo() {
  const count = { corrected: 0, people: 0, services: 0, products: 0, projects: 0, news: 0 };
  const client = await User.findOne({ email: mail("client") });
  const shops = { ahmed: await User.findOne({ email: mail("ahmed") }), yasmine: await User.findOne({ email: mail("yasmine") }) };
  if (!client || !shops.ahmed || !shops.yasmine) throw new Error("This database holds no demo data. Run `npm run seed` first.");

  for (const { shop, img, ...text } of SHOP_PRODUCTS) {
    const { title, desc, category, price } = text;
    const r = await Product.updateOne(
      { userId: String(shops[shop]._id), "images.0": img, title: { $ne: title } },
      { $set: { title, description: desc, category, price } }
    );
    count.corrected += r.modifiedCount;
  }
  for (const [old, now] of Object.entries(OLD_NEWS)) count.corrected += (await News.updateOne({ title: old }, { $set: now })).modifiedCount;
  await User.updateOne({ _id: shops.yasmine._id, "userStore.storeCat": "Bags & Accessories" }, { $set: { "userStore.storeCat": "Fashion & Clothing" } });

  for (const p of MORE_PEOPLE) {
    let user = await User.findOne({ email: mail(p.key) });
    if (!user) {
      user = await User.create({
        username: `${p.fname}${p.lname}`.toLowerCase(), fname: p.fname, lname: p.lname, displayName: `${p.fname} ${p.lname[0]}.`,
        email: mail(p.key), password: await bcrypt.hash(crypto.randomBytes(24).toString("base64url"), 10),
        emailVerified: true, emailVerifiedAt: new Date(), country: "Algeria", city: p.city, state: p.city, img: p.img, desc: p.bio,
        userOccupation: p.occupation, profileTitle: p.occupation, isSeller: true, freelancerType: "service", profileCompleted: true,
        hourlyRateFrom: p.rate[0], hourlyRateTo: p.rate[1], availability: "More than 30 hrs/week", experienceLevel: "intermediate",
        userProfile: [{
          userSkills: p.skills.map((skill) => ({ skill })),
          userLanguages: [{ language: "Arabic", proficiency: "Native" }, { language: "French", proficiency: "Fluent" }],
        }],
      });
      count.people += 1;
    }
    for (const g of p.gigs) count.services += await addGig(user, g);
  }
  for (const { who, ...g } of MORE_GIGS) {
    const user = await User.findOne({ email: mail(who) });
    if (user) count.services += await addGig(user, g);
  }

  for (const p of MORE_PRODUCTS) {
    const userId = String(shops[p.shop]._id);
    if (await Product.exists({ userId, title: p.title })) continue;
    await Product.create({ userId, title: p.title, description: p.desc, images: [p.img], category: p.category, price: p.price, stock: 10, location: shops[p.shop].city, shippingFee: 500, deliveryDays: 3 });
    count.products += 1;
  }

  for (const p of MORE_PROJECTS) {
    if (await Project.exists({ userId: client._id, title: p.title })) continue;
    const project = await Project.create({
      userId: client._id, title: p.title, description: p.desc, category: p.category, subCategory: p.sub, skills: p.skills,
      budgetType: "fixed", fixedPrice: p.fixedPrice, scopeLevel: p.level, scopeDuration: p.duration, scopeHiring: p.roles ? "Team" : "One freelancer", location: p.place,
      ...(p.roles && { isTeam: true, budget: p.fixedPrice, roles: p.roles.map(({ after, ...r }) => r) }),
    });
    if (p.roles) {
      project.roles.forEach((r, i) => (r.dependsOn = (p.roles[i].after || []).map((j) => String(project.roles[j]._id))));
      for (const { who, role, price, days, hours, letter } of p.proposals) {
        const seller = await User.findOne({ email: mail(who) });
        if (!seller) continue;
        await Proposal.create({
          projectId: String(project._id), sellerId: String(seller._id), buyerId: String(client._id), roleId: String(project.roles[role]._id),
          coverLetter: letter, hourlyPrice: price, totalPrice: price, plan: { durationDays: days, weeklyHours: hours },
        });
        project.proposalsCount += 1;
      }
      await project.save();
    }
    await Project.collection.updateOne({ _id: project._id }, { $set: { createdAt: new Date(Date.now() - p.age * 86400000) } });
    count.projects += 1;
  }

  for (const n of NEWS) {
    if (await News.exists({ title: n.title })) continue;
    await News.create(n);
    count.news += 1;
  }
  return count;
}

if (process.argv[1]?.endsWith("updateDemo.js")) {
  try {
    await mongoose.connect(env.MONGO);
    console.log("Demo updated:", JSON.stringify(await updateDemo()));
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
