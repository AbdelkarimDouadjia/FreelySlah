import { z } from "zod";
import { claimFiles } from "../services/fileAccess.js";
import Order from "../models/order.model.js";
import Gig from "../models/gig.model.js";
import Product from "../models/product.model.js";
import Payment from "../models/payment.model.js";
import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler, assertId, paginate, roundMoney, validate } from "../utils/helpers.js";
import { notify, notifyAdmins } from "../services/notify.js";
import Project from "../models/project.model.js";
import { calcFees, closePayment, completeOrder, refundOrder, reservationEnd, reserveStock, startPayment } from "../services/orders.js";
import { withTransaction } from "../services/db.js";
import { answerReturn, markReturnShipped, receiveReturn, requestReturn } from "../services/returns.js";
import { OPEN_RETURN } from "../models/order.model.js";
import { SHIPMENT_MESSAGE, SHIPMENT_STEPS, SHIPPABLE_ORDER, canMoveShipment } from "../services/shipping.js";

const fileSchema = z.object({
  fileName: z.string(),
  fileType: z.string().optional(),
  url: z.string().url(),
  size: z.number().optional(),
});

const addressSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required"),
  phone: z.string().trim().min(6, "Phone number is required"),
  email: z.string().trim().email().optional().or(z.literal("")),
  address: z.string().trim().min(3, "Address is required"),
  city: z.string().trim().min(1, "City is required"),
  state: z.string().trim().optional(),
  country: z.string().trim().optional().default("Algeria"),
  zipCode: z.string().trim().optional(),
  notes: z.string().trim().max(1000).optional(),
});

const checkoutSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("gig"),
    gigId: z.string().min(1),
    tierIndex: z.coerce.number().int().min(0).optional().default(0),
    provider: z.string(),
    requirementsAnswers: z.array(z.object({ question: z.string(), answer: z.string() })).optional(),
  }),
  z.object({
    type: z.literal("product"),
    items: z
      .array(z.object({ productId: z.string().min(1), variantId: z.string().optional().nullable(), qty: z.coerce.number().int().min(1).max(100) }))
      .min(1, "Your cart is empty"),
    shippingAddress: addressSchema,
    provider: z.string(),
  }),
]);

// POST /orders/checkout
export const checkout = asyncHandler(async (req, res) => {
  const data = validate(checkoutSchema, req.body);

  if (data.type === "gig") {
    assertId(data.gigId, "Gig");
    const gig = await Gig.findById(data.gigId);
    if (!gig || !gig.isActive) throw createError(404, "This service is not available.");
    if (gig.userId === req.userId) throw createError(400, "You can't order your own service.");
    const tier = gig.pricingTiers[data.tierIndex] || gig.pricingTiers[0];
    if (!tier?.price) throw createError(400, "This package has no price.");
    const price = roundMoney(tier.price);
    const order = await Order.create({
      type: "gig",
      buyerId: req.userId,
      sellerId: gig.userId,
      gigId: String(gig._id),
      tier: { title: tier.title, deliveryDays: tier.deliveryDays, revisions: tier.revisions, price },
      requirementsAnswers: data.requirementsAnswers || [],
      title: gig.title,
      img: gig.serviceImages?.[gig.coverImage || 0] || gig.serviceImages?.[0],
      price,
      ...calcFees(price),
      paymentMethod: data.provider,
      reservedUntil: reservationEnd(),
    });
    const { payment, redirectUrl } = await startPayment({
      buyerId: req.userId,
      orders: [order],
      provider: data.provider,
      description: `FreelySlah – ${gig.title} (${tier.title || "package"})`,
    });
    return res.status(201).json({ orderIds: [order._id], paymentId: payment._id, redirectUrl });
  }

  // Product cart: one order per seller, one payment for the whole cart
  const ids = data.items.map((i) => i.productId);
  ids.forEach((id) => assertId(id, "Product"));
  const products = await Product.find({ _id: { $in: ids }, isActive: true });
  const byId = new Map(products.map((p) => [String(p._id), p]));
  const bySeller = new Map();
  for (const item of data.items) {
    const p = byId.get(item.productId);
    if (!p) throw createError(404, "A product in your cart is no longer available.");
    if (p.userId === req.userId) throw createError(400, `You can't buy your own product "${p.title}".`);
    // A product with variants is bought as one of them (its own stock and price)
    let variant = null;
    if (p.variants?.length) {
      if (!item.variantId) throw createError(400, `Choose a variant of "${p.title}".`);
      variant = p.variants.id(item.variantId);
      if (!variant) throw createError(400, `This variant of "${p.title}" no longer exists.`);
    } else if (item.variantId) throw createError(400, `"${p.title}" has no variants.`);
    if (!bySeller.has(p.userId)) bySeller.set(p.userId, []);
    bySeller.get(p.userId).push({ product: p, variant, qty: item.qty });
  }

  // Stock is reserved together with the orders, in one transaction: two buyers can't both get
  // the last item. Unpaid orders give their stock back when the payment fails or expires.
  const orders = await withTransaction(async (session) => {
    const created = [];
    for (const [sellerId, lines] of bySeller) {
      const items = lines.map(({ product, variant, qty }) => ({
        productId: String(product._id),
        title: product.title,
        image: product.images?.[0],
        price: roundMoney(variant?.price ?? product.price),
        qty,
        variantId: variant ? String(variant._id) : null,
        variantLabel: variant?.label || "",
      }));
      await reserveStock(items, session);
      const shippingFee = roundMoney(Math.max(...lines.map((l) => l.product.shippingFee || 0)));
      const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
      const price = roundMoney(subtotal + shippingFee);
      const [order] = await Order.create(
        [
          {
            type: "product",
            buyerId: req.userId,
            sellerId,
            items,
            shippingFee,
            shippingAddress: data.shippingAddress,
            title: items.length === 1 ? items[0].title : `${items[0].title} + ${items.length - 1} more`,
            img: items[0].image,
            price,
            ...calcFees(price),
            paymentMethod: data.provider,
            tier: { deliveryDays: Math.max(...lines.map((l) => l.product.deliveryDays || 3)) },
            reservedUntil: reservationEnd(),
          },
        ],
        { session }
      );
      created.push(order);
    }
    return created;
  });
  const { payment, redirectUrl } = await startPayment({
    buyerId: req.userId,
    orders,
    provider: data.provider,
    description: `FreelySlah – ${orders.length} order(s)`,
    forProducts: true,
  });
  res.status(201).json({ orderIds: orders.map((o) => o._id), paymentId: payment._id, redirectUrl });
});

const withParties = async (orders) => {
  const list = Array.isArray(orders) ? orders : [orders];
  const ids = [...new Set(list.flatMap((o) => [o.buyerId, o.sellerId]))];
  const users = await User.find({ _id: { $in: ids } }).select(USER_CARD_FIELDS + " email phone").lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const out = list.map((o) => ({
    ...(o.toObject ? o.toObject() : o),
    buyer: byId.get(o.buyerId) || null,
    seller: byId.get(o.sellerId) || null,
  }));
  return Array.isArray(orders) ? out : out[0];
};

// GET /orders?role=buyer|seller&status=…&type=…
export const getOrders = asyncHandler(async (req, res) => {
  const q = req.query;
  const { limit, skip } = paginate(q, { defLimit: 50 });
  const filter = {};
  if (q.role === "seller") filter.sellerId = req.userId;
  else if (q.role === "buyer") filter.buyerId = req.userId;
  else filter.$or = [{ buyerId: req.userId }, { sellerId: req.userId }];
  if (q.status) filter.status = { $in: String(q.status).split(",") };
  else if (q.includePending !== "true") filter.status = { $ne: "pending_payment" };
  if (q.type) filter.type = q.type;
  if (q.projectId) filter.projectId = q.projectId;

  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ updatedAt: -1 }).skip(skip).limit(limit),
    Order.countDocuments(filter),
  ]);
  res.set("X-Total-Count", String(total));
  res.json(await withParties(orders));
});

// GET /orders/stats – dashboard numbers for the current user
export const getOrderStats = asyncHandler(async (req, res) => {
  const rows = await Order.aggregate([
    { $match: { $or: [{ sellerId: req.userId }, { buyerId: req.userId }], status: { $ne: "pending_payment" } } },
    {
      $group: {
        _id: { role: { $cond: [{ $eq: ["$sellerId", req.userId] }, "seller", "buyer"] }, status: "$status" },
        count: { $sum: 1 },
        amount: { $sum: { $cond: [{ $eq: ["$sellerId", req.userId] }, "$sellerEarning", "$price"] } },
      },
    },
  ]);
  const stats = { seller: {}, buyer: {} };
  for (const r of rows) stats[r._id.role][r._id.status] = { count: r.count, amount: roundMoney(r.amount) };
  const user = await User.findById(req.userId).select("balance totalEarned pendingBalance");
  res.json({ ...stats, wallet: user });
});

const loadOrder = async (req, { allow = ["buyer", "seller", "admin"] } = {}) => {
  assertId(req.params.id, "Order");
  const order = await Order.findById(req.params.id);
  if (!order) throw createError(404, "Order not found!");
  let role = order.sellerId === req.userId ? "seller" : order.buyerId === req.userId ? "buyer" : req.isAdmin ? "admin" : null;
  // The project's supervisor follows the work orders (never their own supervision order's money)
  if (!role && allow.includes("supervisor") && order.type === "project" && order.seat?.kind !== "supervisor") {
    const project = await Project.findById(order.projectId).select("supervisor").lean();
    if (project?.supervisor?.userId === req.userId) role = "supervisor";
  }
  if (!role || !allow.includes(role)) throw createError(403, "You don't have access to this order.");
  return { order, role };
};

/**
 * Move an order between states only if it is still in the state we read. Plain
 * `order.save()` here let a dispute reopen an order that a concurrent request had
 * just completed and paid out, after which a refund would pay the money twice.
 */
const transition = async (order, from, update, message) => {
  const next = await Order.findOneAndUpdate({ _id: order._id, status: { $in: from } }, update, { returnDocument: "after" });
  if (!next) {
    const now = await Order.findById(order._id).select("status");
    throw createError(409, message || `This order is now ${now?.status}. Reload the page.`);
  }
  return next;
};

export const getOrder = asyncHandler(async (req, res) => {
  const { order, role } = await loadOrder(req, { allow: ["buyer", "seller", "admin", "supervisor"] });
  const payment =
    order.paymentId && role !== "supervisor" ? await Payment.findById(order.paymentId).select("provider status amount paidAt chargedAmount chargedCurrency") : null;
  const view = await withParties(order);
  if (role === "supervisor") {
    // the supervisor advises on the work; the freelancer's earning and the payout are not theirs to see
    for (const k of ["platformFee", "sellerEarning", "payout", "paymentId", "refund"]) delete view[k];
  }
  res.json({ ...view, payment, myRole: role });
});

// POST /orders/:id/advice { recommendation, note } – the project supervisor advises the client on a
// delivery (accept | changes) or advises the admin on a dispute (release | refund). Advisory only.
export const adviseOrder = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["supervisor"] });
  const { recommendation, note } = validate(
    z.object({ recommendation: z.enum(["accept", "changes", "release", "refund"]), note: z.string().trim().min(3, "Explain your advice").max(3000) }),
    req.body
  );
  const allowed = { delivered: ["accept", "changes"], disputed: ["release", "refund"] }[order.status];
  if (!allowed) throw createError(400, "You can advise on a delivered or disputed order.");
  if (!allowed.includes(recommendation)) throw createError(400, `On a ${order.status} order, advise: ${allowed.join(" or ")}.`);
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { $push: { supervisorAdvice: { by: req.userId, recommendation, note } } },
    { returnDocument: "after" }
  );
  if (!updated) throw createError(409, "This order changed meanwhile. Reload the page.");
  const label = { accept: "accept the delivery", changes: "ask for changes", release: "release the payment", refund: "refund the client" }[recommendation];
  notify(order.buyerId, {
    type: "order",
    title: "Your supervisor reviewed a delivery",
    message: `Advice on "${order.title}": ${label}. ${note}`.slice(0, 300),
    link: `/orders/${order._id}`,
  });
  if (order.status === "disputed") {
    notifyAdmins({ title: "Supervisor advice on a dispute", message: `"${order.title}": ${label}.`, link: `/admin?tab=orders` });
  }
  res.json(updated);
});

// PUT /orders/:id/progress { progress, note }
export const updateProgress = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["seller"] });
  if (order.status !== "active") throw createError(400, "Progress can only be updated on active orders.");
  const { progress, note } = validate(
    z.object({ progress: z.coerce.number().min(0).max(100), note: z.string().max(1000).optional() }),
    req.body
  );
  const updated = await transition(order, ["active"], { progress, ...(note !== undefined && { progressNote: note }) });
  notify(order.buyerId, {
    type: "order",
    title: "Progress update",
    message: `"${order.title}" is now ${progress}% complete.${note ? " " + note : ""}`,
    link: `/orders/${order._id}`,
  });
  res.json(updated);
});

// POST /orders/:id/deliver { message, files }
export const deliverOrder = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["seller"] });
  if (order.status !== "active") throw createError(400, "Only active orders can be delivered.");
  const { message, files } = validate(
    z.object({ message: z.string().trim().max(5000).optional().default(""), files: z.array(fileSchema).optional().default([]) }),
    req.body
  );
  if (order.type !== "product" && !message && !files.length) {
    throw createError(400, "Add a message or files to your delivery.");
  }
  const delivery = await claimFiles(files, req.userId, { kind: "order", id: order._id });
  const product = order.type === "product";
  const shipNow = product && canMoveShipment(order.shipment?.status, "shipped");
  const delivered = await transition(order, ["active"], {
    $push: {
      deliveries: { message: message || (product ? "Order shipped" : ""), files: delivery, createdAt: new Date() },
      ...(shipNow && { "shipment.events": { status: "shipped", at: new Date(), note: message } }),
    },
    $set: { status: "delivered", deliveredAt: new Date(), ...(!product && { progress: 100 }), ...(shipNow && { "shipment.status": "shipped" }) },
  });
  notify(order.buyerId, {
    type: "order",
    title: order.type === "product" ? "Your order was shipped" : "Your order was delivered",
    message: `Review "${order.title}" and confirm to release the payment.`,
    link: `/orders/${order._id}`,
  });
  res.json(delivered);
});

// POST /orders/:id/shipment { status, carrier, trackingNumber, note } – the seller tracks the parcel
export const updateShipment = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["seller"] });
  if (order.type !== "product") throw createError(400, "Only product orders are shipped.");
  const data = validate(
    z.object({
      status: z.enum(SHIPMENT_STEPS),
      carrier: z.string().trim().max(80).optional(),
      trackingNumber: z.string().trim().max(80).optional(),
      note: z.string().trim().max(500).optional().default(""),
    }),
    req.body
  );
  if (!SHIPPABLE_ORDER.includes(order.status)) throw createError(400, `This order is ${order.status}; its parcel can't be updated.`);
  const from = order.shipment?.status || "";
  if (!canMoveShipment(from, data.status)) {
    throw createError(400, from ? `A parcel that is ${from.replace(/_/g, " ")} can't become ${data.status.replace(/_/g, " ")}.` : "Mark the parcel as preparing or shipped first.");
  }
  const set = {
    "shipment.status": data.status,
    ...(data.carrier !== undefined && { "shipment.carrier": data.carrier }),
    ...(data.trackingNumber !== undefined && { "shipment.trackingNumber": data.trackingNumber }),
  };
  // Shipping an active order is its delivery: the buyer then confirms reception (or COD is collected)
  if (data.status === "shipped" && order.status === "active") {
    Object.assign(set, { status: "delivered", deliveredAt: new Date() });
  }
  // Conditional on the parcel state we read: two updates at once can't both apply
  const next = await Order.findOneAndUpdate(
    { _id: order._id, status: { $in: SHIPPABLE_ORDER }, "shipment.status": order.shipment?.status ?? "" },
    {
      $set: set,
      $push: {
        "shipment.events": { status: data.status, at: new Date(), note: data.note },
        ...(set.status === "delivered" && { deliveries: { message: data.note || "Order shipped", files: [], createdAt: new Date() } }),
      },
    },
    { returnDocument: "after" }
  );
  if (!next) throw createError(409, "This order changed meanwhile. Reload the page.");

  if (data.status === "returned_to_sender") {
    // Nothing reached the buyer: COD is cancelled, a prepaid order is refunded; stock goes back
    const done = await refundOrder(next, { by: "seller", reason: data.note || "The parcel was returned to the seller." });
    return res.json(done);
  }
  notify(order.buyerId, {
    type: "order",
    title: SHIPMENT_MESSAGE[data.status],
    message: `"${order.title}"${next.shipment.trackingNumber ? ` – tracking ${next.shipment.trackingNumber}` : ""}${data.note ? `. ${data.note}` : ""}`.slice(0, 300),
    link: `/orders/${order._id}`,
  });
  res.json(next);
});

// POST /orders/:id/complete – buyer accepts the delivery
export const confirmOrder = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["buyer"] });
  if (!["active", "delivered"].includes(order.status)) {
    throw createError(400, `This order is ${order.status} and can't be completed.`);
  }
  if (OPEN_RETURN.includes(order.returnRequest?.status)) throw createError(400, "A return is open on this order: finish it first.");
  res.json(await completeOrder(order, { by: "buyer" }));
});

// Returns of product items before completion (see services/returns.js)
// POST /orders/:id/return { items: [{ index, qty }], reason } – buyer
export const createReturn = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["buyer"] });
  const data = validate(
    z.object({
      items: z.array(z.object({ index: z.coerce.number().int().min(0), qty: z.coerce.number().int().min(1) })).min(1, "Choose at least one item to return.").max(100),
      reason: z.string().trim().min(5, "Explain why you return these items").max(1000),
    }),
    req.body
  );
  res.json(await requestReturn(order, data));
});

// POST /orders/:id/return/approve|refuse { note } – seller
export const answerOrderReturn = (approve) =>
  asyncHandler(async (req, res) => {
    const { order } = await loadOrder(req, { allow: ["seller"] });
    const { note } = validate(z.object({ note: z.string().trim().max(1000).optional().default("") }), req.body || {});
    res.json(await answerReturn(order, { approve, note }));
  });

// POST /orders/:id/return/shipped { trackingNumber } – buyer
export const shipOrderReturn = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["buyer"] });
  const { trackingNumber } = validate(z.object({ trackingNumber: z.string().trim().max(80).optional().default("") }), req.body || {});
  res.json(await markReturnShipped(order, { trackingNumber }));
});

// POST /orders/:id/return/received – seller: restock and partial refund
export const receiveOrderReturn = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["seller"] });
  res.json(await receiveReturn(order));
});

// POST /orders/:id/revision { message } – buyer asks for changes
export const requestRevision = asyncHandler(async (req, res) => {
  const { order } = await loadOrder(req, { allow: ["buyer"] });
  if (order.status !== "delivered") throw createError(400, "You can only request changes on a delivered order.");
  const { message } = validate(z.object({ message: z.string().trim().min(3).max(2000) }), req.body);
  const revised = await transition(order, ["delivered"], {
    $set: { status: "active", progressNote: `Revision requested: ${message}`, lastRevisionAt: new Date() },
    $inc: { revisionCount: 1 },
  });
  notify(order.sellerId, { type: "order", title: "Revision requested", message, link: `/orders/${order._id}` });
  res.json(revised);
});

// POST /orders/:id/dispute { reason }
export const openDispute = asyncHandler(async (req, res) => {
  const loaded = await loadOrder(req, { allow: ["buyer", "seller"] });
  let { order } = loaded;
  const { role } = loaded;
  if (!["active", "delivered"].includes(order.status)) throw createError(400, "This order can't be disputed.");
  const { reason } = validate(z.object({ reason: z.string().trim().min(10, "Please describe the problem (10+ characters)").max(3000) }), req.body);
  const set = { status: "disputed", dispute: { reason, openedBy: role, openedAt: new Date() } };
  // A project order's dispute is written with a bump of the project's work counter, in one
  // transaction: an acceptance checking at the same moment fails and sees the dispute
  order = order.projectId
    ? await withTransaction(async (session) => {
        const next = await Order.findOneAndUpdate({ _id: order._id, status: { $in: ["active", "delivered"] } }, set, { returnDocument: "after", session });
        if (!next) throw createError(409, "This order changed meanwhile. Reload the page.");
        await Project.updateOne({ _id: order.projectId }, { $inc: { workRev: 1 } }, { session });
        return next;
      })
    : await transition(order, ["active", "delivered"], set);
  const other = role === "buyer" ? order.sellerId : order.buyerId;
  notify(other, {
    type: "order",
    title: "Dispute opened",
    message: `A dispute was opened on "${order.title}". Our team will review it.`,
    link: `/orders/${order._id}`,
  });
  const admins = await User.find({ role: "admin" }).select("_id");
  admins.forEach((a) =>
    notify(a._id, { type: "system", title: "New dispute", message: order.title, link: `/admin?tab=orders&status=disputed` })
  );
  res.json(order);
});

// POST /orders/:id/cancel
export const cancelOrder = asyncHandler(async (req, res) => {
  const { order, role } = await loadOrder(req, { allow: ["buyer", "seller", "admin"] });
  const reason = String(req.body?.reason || "").slice(0, 500);
  if (order.status === "pending_payment") {
    // Close the checkout at the provider too, so it can't be paid later
    const payment = order.paymentId && (await Payment.findById(order.paymentId));
    if (payment) await closePayment(payment, "canceled");
    else await Order.updateOne({ _id: order._id, status: "pending_payment" }, { status: "cancelled", cancelledAt: new Date() });
    return res.json(await Order.findById(order._id));
  }
  // Buyers can cancel cash-on-delivery orders before shipping; sellers can cancel (refund) active orders
  const buyerCodCancel = role === "buyer" && order.status === "active" && order.paymentStatus === "cod_pending";
  if (role === "seller" || role === "admin" || buyerCodCancel) {
    if (order.status !== "active") throw createError(400, "Only active orders can be cancelled. Open a dispute instead.");
    return res.json(await refundOrder(order, { by: role, reason }));
  }
  throw createError(400, "Paid orders can't be cancelled by the buyer. Open a dispute if there is a problem.");
});
