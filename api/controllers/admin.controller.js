import { z } from "zod";
import bcrypt from "bcryptjs";
import User from "../models/user.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Project from "../models/project.model.js";
import Order from "../models/order.model.js";
import Payment from "../models/payment.model.js";
import Withdrawal from "../models/withdrawal.model.js";
import Contact from "../models/contact.model.js";
import { assertPassword } from "../services/passwordPolicy.js";
import { deleteAccount } from "../services/accounts.js";
import { closeConnections } from "../services/socket.js";
import { sellerChanged } from "../services/sellerIndex.js";
import AdminAudit from "../models/adminAudit.model.js";
import Report, { REPORT_STATUSES } from "../models/report.model.js";
import { resolveCountry } from "../config/countries.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, escapeRegex, paginate, roundMoney, validate } from "../utils/helpers.js";
import { completeOrder, refundOrder, settleRefund } from "../services/orders.js";
import { settlePartialRefund } from "../services/returns.js";
import { withTransaction } from "../services/db.js";
import { postEntry } from "../services/ledger.js";
import { reconcilePayments } from "../services/reconciliation.js";
import env from "../config/env.js";
import { mailEnabled, mailProblem } from "../services/mailer.js";
import { notify } from "../services/notify.js";
import Problem from "../models/problem.model.js";
import QuarantinedFile from "../models/quarantinedFile.model.js";
import { eraseQuarantined } from "../services/storage.js";

export const getStats = asyncHandler(async (req, res) => {
  const since = new Date(Date.now() - 30 * 86400000);
  const [
    users,
    freelancers,
    suspended,
    newUsers,
    gigs,
    products,
    openProjects,
    ordersByStatus,
    revenue,
    pendingWithdrawals,
    newContacts,
    signupsByDay,
    errors,
  ] = await Promise.all([
    User.countDocuments({ role: "user" }),
    User.countDocuments({ role: "user", isSeller: true }),
    User.countDocuments({ isSuspended: true }),
    User.countDocuments({ createdAt: { $gte: since } }),
    Gig.countDocuments(),
    Product.countDocuments(),
    Project.countDocuments({ status: "open" }),
    Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 }, amount: { $sum: "$price" } } }]),
    Order.aggregate([
      { $match: { status: "completed" } },
      { $group: { _id: null, gmv: { $sum: "$price" }, fees: { $sum: "$platformFee" } } },
    ]),
    Withdrawal.aggregate([{ $match: { status: "pending" } }, { $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    Contact.countDocuments({ status: "new" }),
    User.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    Problem.countDocuments({ fixedAt: null }),
  ]);
  res.json({
    users,
    freelancers,
    clients: users - freelancers,
    suspended,
    newUsers,
    gigs,
    products,
    openProjects,
    orders: Object.fromEntries(ordersByStatus.map((o) => [o._id, { count: o.count, amount: roundMoney(o.amount) }])),
    gmv: roundMoney(revenue[0]?.gmv),
    platformRevenue: roundMoney(revenue[0]?.fees),
    pendingWithdrawals: { amount: roundMoney(pendingWithdrawals[0]?.amount), count: pendingWithdrawals[0]?.count || 0 },
    newContacts,
    signupsByDay,
    errors,
    mail: mailProblem() ? "refused" : mailEnabled() || !env.isProd ? "ok" : "off",
  });
});

// ----- Accounts -----
export const listUsers = asyncHandler(async (req, res) => {
  const q = req.query;
  const { limit, skip } = paginate(q, { defLimit: 25 });
  const filter = {};
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ fname: rx }, { lname: rx }, { email: rx }, { username: rx }];
  }
  if (q.role === "admin") filter.role = "admin";
  if (q.role === "freelancer") filter.isSeller = true;
  if (q.role === "client") filter.isSeller = false;
  if (q.status === "suspended") filter.isSuspended = true;
  if (q.status === "active") filter.isSuspended = { $ne: true };
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.json({ items, total });
});

const createSchema = z.object({
  fname: z.string().trim().min(1),
  lname: z.string().trim().min(1),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().max(128),
  role: z.enum(["user", "admin"]).optional().default("user"),
  isSeller: z.boolean().optional().default(false),
  country: z.string().optional().default("Algeria"),
  countryCode: z.string().optional(),
});

export const createUser = asyncHandler(async (req, res) => {
  const data = validate(createSchema, req.body);
  assertPassword(data.password, data);
  if (await User.exists({ email: data.email })) throw createError(409, "Email already in use.");
  const resolvedCountry = resolveCountry(data.countryCode || data.country);
  if (!resolvedCountry) throw createError(400, "Choose a valid country.");
  const base = `${data.fname}${data.lname}`.toLowerCase().replace(/[^a-z0-9]/g, "") || "user";
  const user = await User.create({
    ...data,
    country: resolvedCountry.name,
    countryCode: resolvedCountry.code,
    username: `${base}${Date.now().toString(36).slice(-5)}`,
    password: bcrypt.hashSync(data.password, 10),
    profileCompleted: true,
  });
  res.status(201).json(user);
});

const updateSchema = z.object({
  isSuspended: z.boolean().optional(),
  suspendedReason: z.string().max(500).optional(),
  role: z.enum(["user", "admin"]).optional(),
  isIdVerified: z.boolean().optional(),
  isSeller: z.boolean().optional(),
});

export const updateUser = asyncHandler(async (req, res) => {
  assertId(req.params.id, "User");
  const data = validate(updateSchema, req.body);
  if (req.params.id === req.userId && (data.isSuspended || data.role === "user")) {
    throw createError(400, "You can't suspend or demote yourself.");
  }
  const user = await User.findByIdAndUpdate(req.params.id, data, { returnDocument: "after" });
  if (!user) throw createError(404, "User not found");
  if (data.isSuspended) closeConnections(user._id);
  await sellerChanged(user._id); // a suspension takes the seller out of matching at once
  if (data.isSuspended !== undefined) {
    notify(user._id, {
      type: "system",
      title: data.isSuspended ? "Account suspended" : "Account reactivated",
      message: data.isSuspended ? data.suspendedReason || "" : "You can use FreelySlah again.",
    });
  }
  res.json(user);
});

export const deleteUser = asyncHandler(async (req, res) => {
  assertId(req.params.id, "User");
  if (req.params.id === req.userId) throw createError(400, "You can't delete your own admin account here.");
  await deleteAccount(req.params.id, { by: req.userId });
  res.json({ message: "User deleted (anonymised; financial records kept)." });
});

// ----- Orders & disputes -----
export const listOrders = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 25 });
  const filter = {};
  if (req.query.status === "refund_pending") {
    // includes cancelled orders that were paid late and wait for their refund
    filter.paymentStatus = "refund_pending";
  } else if (req.query.status) filter.status = { $in: String(req.query.status).split(",") };
  if (req.query.type) filter.type = req.query.type;
  const [items, total] = await Promise.all([
    Order.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  const ids = [...new Set(items.flatMap((o) => [o.buyerId, o.sellerId]))];
  const users = await User.find({ _id: { $in: ids } }).select("fname lname username email img").lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  res.json({
    items: items.map((o) => ({ ...o.toObject(), buyer: byId.get(o.buyerId), seller: byId.get(o.sellerId) })),
    total,
  });
});

// POST /admin/orders/:id/resolve { action: "release" | "refund", note }
export const resolveOrder = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Order");
  const { action, note } = validate(
    z.object({ action: z.enum(["release", "refund"]), note: z.string().max(1000).optional().default("") }),
    req.body
  );
  const order = await Order.findById(req.params.id);
  if (!order) throw createError(404, "Order not found");
  const result =
    action === "release"
      ? await completeOrder(order, { by: `admin:${req.userId}` })
      : await refundOrder(order, { by: `admin:${req.userId}`, reason: note });
  if (note && result.dispute) {
    result.dispute.resolution = `${result.dispute.resolution || action}: ${note}`;
    await result.save();
  }
  res.json(result);
});

// POST /admin/orders/:id/refund { action: "confirm" | "retry" | "check", reference, note }
// confirm = the admin refunded the buyer outside the platform (e.g. Chargily) and records it
export const settleOrderRefund = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Order");
  const { action, reference, note } = validate(
    z.object({
      action: z.enum(["confirm", "retry", "check"]).optional().default("confirm"),
      reference: z.string().trim().max(200).optional().default(""),
      note: z.string().trim().max(1000).optional().default(""),
      // a partial refund (returned items) instead of the order's full refund
      partialId: z.string().optional(),
    }),
    req.body
  );
  const order = await Order.findById(req.params.id);
  if (!order) throw createError(404, "Order not found");
  if (req.body?.partialId) {
    assertId(req.body.partialId, "Refund");
    return res.json(await settlePartialRefund(order, req.body.partialId, { action, reference, by: `admin:${req.userId}` }));
  }
  res.json(await settleRefund(order, { action, reference, note, by: `admin:${req.userId}` }));
});

// GET /admin/reconciliation – payments, orders, fees, ledger, refunds and withdrawals cross-checked
export const getReconciliation = asyncHandler(async (req, res) => {
  res.json(await reconcilePayments());
});

export const listPayments = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 25 });
  const filter = req.query.status ? { status: req.query.status } : {};
  const [items, total] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Payment.countDocuments(filter),
  ]);
  res.json({ items, total });
});

// ----- Withdrawals -----
export const listWithdrawals = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 25 });
  const filter = req.query.status ? { status: req.query.status } : {};
  const [items, total] = await Promise.all([
    Withdrawal.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Withdrawal.countDocuments(filter),
  ]);
  const users = await User.find({ _id: { $in: items.map((w) => w.userId) } }).select("fname lname email username").lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  res.json({ items: items.map((w) => ({ ...w.toObject(), user: byId.get(w.userId) })), total });
});

// PUT /admin/withdrawals/:id { status: "paid" | "rejected", adminNote }
export const processWithdrawal = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Withdrawal");
  const { status, adminNote } = validate(
    z.object({ status: z.enum(["paid", "rejected"]), adminNote: z.string().max(500).optional().default("") }),
    req.body
  );
  const w = await withTransaction(async (session) => {
    const claimed = await Withdrawal.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      { status, adminNote, processedAt: new Date(), processedBy: req.userId },
      { returnDocument: "after", session }
    );
    if (!claimed) throw createError(400, "This withdrawal was already processed.");
    if (status === "rejected") {
      await postEntry(
        {
          userId: claimed.userId,
          amount: claimed.amount,
          type: "withdrawal_reversal",
          key: `withdrawal_reversal:${claimed._id}`,
          withdrawalId: String(claimed._id),
          description: `Withdrawal rejected${adminNote ? ": " + adminNote : ""}`,
        },
        session
      );
    }
    return claimed;
  });
  notify(w.userId, {
    type: "payment",
    title: status === "paid" ? "Withdrawal sent" : "Withdrawal rejected",
    message: status === "paid" ? `${w.amount} DZD was sent to your ${w.method.toUpperCase()} account.` : adminNote || "The amount was returned to your balance.",
    link: "/settings/get-paid",
  });
  res.json(w);
});

// ----- Content moderation -----
export const listGigs = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 25 });
  const filter = req.query.search ? { title: new RegExp(escapeRegex(req.query.search), "i") } : {};
  const [items, total] = await Promise.all([Gig.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), Gig.countDocuments(filter)]);
  res.json({ items, total });
});

export const setGigActive = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Gig");
  const gig = await Gig.findByIdAndUpdate(req.params.id, { isActive: !!req.body.isActive }, { returnDocument: "after" });
  if (!gig) throw createError(404, "Gig not found");
  await sellerChanged(gig.userId);
  res.json(gig);
});

export const listProducts = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 25 });
  const filter = req.query.search ? { title: new RegExp(escapeRegex(req.query.search), "i") } : {};
  const [items, total] = await Promise.all([Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), Product.countDocuments(filter)]);
  res.json({ items, total });
});

export const setProductActive = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Product");
  const p = await Product.findByIdAndUpdate(req.params.id, { isActive: !!req.body.isActive }, { returnDocument: "after" });
  if (!p) throw createError(404, "Product not found");
  res.json(p);
});

export const listProjects = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 25 });
  const filter = req.query.search ? { title: new RegExp(escapeRegex(req.query.search), "i") } : {};
  const [items, total] = await Promise.all([Project.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit), Project.countDocuments(filter)]);
  res.json({ items, total });
});

export const setProjectStatus = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Project");
  const { status } = validate(z.object({ status: z.enum(["open", "closed"]) }), req.body);
  const p = await Project.findOneAndUpdate({ _id: req.params.id, status: { $in: ["open", "closed"] } }, { status }, { returnDocument: "after" });
  if (!p) throw createError(400, "Only open/closed projects can be changed.");
  res.json(p);
});

// ----- Audit log -----
export const listAudit = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 50 });
  const filter = {};
  if (req.query.actorId) filter.actorId = String(req.query.actorId);
  if (req.query.targetId) filter.targetId = String(req.query.targetId);
  if (req.query.action) filter.action = new RegExp(escapeRegex(String(req.query.action)), "i");
  const [items, total] = await Promise.all([
    AdminAudit.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AdminAudit.countDocuments(filter),
  ]);
  const actors = await User.find({ _id: { $in: [...new Set(items.map((i) => i.actorId))] } }).select("email fname lname").lean();
  const byId = Object.fromEntries(actors.map((a) => [String(a._id), a]));
  res.set("X-Total-Count", String(total));
  res.json(items.map((i) => ({ ...i, actor: byId[i.actorId] || null })));
});

// ----- What broke for visitors (services/problems.js) -----
export const listProblems = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 25 });
  const filter = { fixedAt: req.query.status === "fixed" ? { $ne: null } : null };
  const [items, total] = await Promise.all([
    Problem.find(filter).sort({ lastAt: -1 }).skip(skip).limit(limit).lean(),
    Problem.countDocuments(filter),
  ]);
  res.json({ items, total });
});

// PUT /admin/errors/:id: marked as fixed. It comes back by itself if it happens again.
export const fixProblem = asyncHandler(async (req, res) => {
  const problem = await Problem.findByIdAndUpdate(String(req.params.id), { fixedAt: new Date() }, { returnDocument: "after" });
  if (!problem) throw createError(404, "This error is no longer listed.");
  res.json(problem);
});

// ----- Moderation reports -----
export const listReports = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 50 });
  const filter = REPORT_STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
  const [items, total] = await Promise.all([
    Report.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    Report.countDocuments(filter),
  ]);
  const ids = [...new Set(items.flatMap((r) => [r.reporterId, r.targetOwnerId]).filter(Boolean))];
  const users = await User.find({ _id: { $in: ids } }).select("email fname lname username isSuspended").lean();
  const byId = Object.fromEntries(users.map((u) => [String(u._id), u]));
  // How many open reports each target has (repeat offenders stand out)
  const counts = await Report.aggregate([
    { $match: { status: "open", targetId: { $in: items.map((r) => r.targetId) } } },
    { $group: { _id: "$targetId", n: { $sum: 1 } } },
  ]);
  const openByTarget = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  res.set("X-Total-Count", String(total));
  res.json(
    items.map((r) => ({ ...r, reporter: byId[r.reporterId] || null, owner: byId[r.targetOwnerId] || null, openReports: openByTarget[r.targetId] || 0 }))
  );
});

const handleSchema = z.object({
  status: z.enum(["actioned", "dismissed"]),
  action: z.enum(["none", "hide_content", "suspend_user"]).optional().default("none"),
  resolution: z.string().trim().max(1000).optional().default(""),
});

export const handleReport = asyncHandler(async (req, res) => {
  assertId(req.params.id, "Report");
  const data = validate(handleSchema, req.body);
  const report = await Report.findById(req.params.id);
  if (!report) throw createError(404, "Report not found");
  if (report.status !== "open") throw createError(409, "This report was already handled.");
  if (data.action === "hide_content") {
    const models = { gig: Gig, product: Product };
    if (models[report.targetType]) await models[report.targetType].updateOne({ _id: report.targetId }, { isActive: false });
    if (report.targetType === "gig" && report.targetOwnerId) await sellerChanged(report.targetOwnerId);
    else if (report.targetType === "project") await Project.updateOne({ _id: report.targetId }, { status: "closed" });
    else throw createError(400, "This kind of content can't be hidden from here; suspend the user instead.");
  }
  if (data.action === "suspend_user") {
    if (!report.targetOwnerId) throw createError(400, "No user to suspend for this report.");
    if (report.targetOwnerId === req.userId) throw createError(400, "You can't suspend yourself.");
    await User.updateOne({ _id: report.targetOwnerId, role: { $ne: "admin" } }, { isSuspended: true, suspendedReason: data.resolution || `Report: ${report.reason}` });
    closeConnections(report.targetOwnerId);
    await sellerChanged(report.targetOwnerId);
  }
  // Close every open report on the same target with the same decision, and tell each reporter
  const reporters = await Report.distinct("reporterId", { targetType: report.targetType, targetId: report.targetId, status: "open" });
  await Report.updateMany(
    { targetType: report.targetType, targetId: report.targetId, status: "open" },
    { status: data.status, action: data.action, resolution: data.resolution, handledBy: req.userId, handledAt: new Date() }
  );
  await Promise.all(
    reporters.map((id) =>
      notify(id, {
        type: "system",
        title: "Your report was reviewed",
        message: data.status === "actioned" ? "Thank you. We took action." : "Thank you. We reviewed it and took no action this time.",
      })
    )
  );
  res.json(await Report.findById(report._id));
});

// ---- Malware quarantine: flagged uploads, kept unreachable until an admin erases them ----
export const listQuarantine = asyncHandler(async (req, res) => {
  const { limit, skip } = paginate(req.query, { defLimit: 50 });
  const filter = req.query.status === "erased" ? { erasedAt: { $ne: null } } : { erasedAt: null };
  const [items, total] = await Promise.all([
    QuarantinedFile.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    QuarantinedFile.countDocuments(filter),
  ]);
  const owners = await User.find({ _id: { $in: [...new Set(items.map((i) => i.ownerId).filter(Boolean))] } }).select("email fname lname").lean();
  const byId = Object.fromEntries(owners.map((o) => [String(o._id), o]));
  res.set("X-Total-Count", String(total));
  // the bytes are never sent: only what the scanner found and where it came from
  res.json(items.map(({ key: _key, ...q }) => ({ ...q, owner: byId[q.ownerId] || null })));
});

export const eraseQuarantinedFile = asyncHandler(async (req, res) => {
  assertId(req.params.id);
  const rec = await QuarantinedFile.findById(req.params.id);
  if (!rec) throw createError(404, "Quarantined file not found.");
  await eraseQuarantined(rec);
  res.status(200).send({ erased: true });
});
