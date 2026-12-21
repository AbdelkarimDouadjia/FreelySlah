// Payment reconciliation: checks that providers' payments, orders, fees, the wallet ledger,
// refunds and withdrawals agree with each other. Anything that can't be explained is returned as
// an exception for an admin (Admin → Reconciliation, or `npm run reconcile`).
import Payment from "../models/payment.model.js";
import Order from "../models/order.model.js";
import Transaction from "../models/transaction.model.js";
import Withdrawal from "../models/withdrawal.model.js";
import Contract from "../models/contract.model.js";
import User from "../models/user.model.js";
import { reconcileWallets } from "./ledger.js";

const STARTED = ["active", "delivered", "completed", "disputed", "refund_pending", "refunded"];

export const reconcilePayments = async ({ stalePendingMinutes = 120 } = {}) => {
  const exceptions = [];
  const add = (kind, ref, detail, severity = "high") => exceptions.push({ kind, ref: String(ref), detail, severity });

  // 1. Provider payments vs orders
  const paid = await Payment.find({ status: { $in: ["paid", "refunded"] }, provider: { $ne: "cod" } }).lean();
  const orderIds = paid.flatMap((p) => p.orderIds);
  const orders = await Order.find({ _id: { $in: orderIds } }).lean();
  const byId = new Map(orders.map((o) => [String(o._id), o]));
  for (const p of paid) {
    const its = p.orderIds.map((id) => byId.get(id)).filter(Boolean);
    const total = its.reduce((s, o) => s + o.price, 0);
    if (total !== p.amount) add("payment_amount_mismatch", p._id, `payment ${p.amount} DZD, its orders ${total} DZD`);
    const unexplained = its.filter((o) => !STARTED.includes(o.status) && o.paymentStatus !== "refund_pending");
    if (unexplained.length || !p.fulfilledAt) {
      add("paid_not_fulfilled", p._id, `paid ${p.amount} DZD but ${unexplained.length || "some"} order(s) never started and no refund is queued`, "critical");
    }
  }
  // 2. Payments needing a person
  for (const p of await Payment.find({ status: "review" }).lean()) add("payment_in_review", p._id, p.reviewReason || "provider data didn't match");
  for (const p of await Payment.find({ needsRefund: true }).lean()) add("refund_needed", p._id, `${p.amount} DZD paid for orders that couldn't start`);
  const stale = new Date(Date.now() - stalePendingMinutes * 60000);
  for (const p of await Payment.find({ status: "pending", provider: { $in: ["chargily", "stripe"] }, createdAt: { $lt: stale } }).lean()) {
    add("pending_too_long", p._id, `pending since ${p.createdAt.toISOString()}; the checkout may still be payable`, "medium");
  }

  // 3. Orders: fee split, money held without a payment, releases without earnings, refunds
  const moneyOrders = await Order.find({ paymentStatus: { $in: ["held", "released", "refund_pending", "refunded"] } }).lean();
  const payments = new Map((await Payment.find({ _id: { $in: moneyOrders.map((o) => o.paymentId).filter(Boolean) } }).lean()).map((p) => [String(p._id), p]));
  const earnings = new Map(
    (await Transaction.find({ type: "earning", orderId: { $in: moneyOrders.map((o) => String(o._id)) } }).lean()).map((t) => [t.orderId, t])
  );
  for (const o of moneyOrders) {
    const partRefunded = o.refundedAmount || 0;
    if (o.platformFee + o.sellerEarning + partRefunded !== o.price) {
      add("fee_split_mismatch", o._id, `fee ${o.platformFee} + earning ${o.sellerEarning} + refunded ${partRefunded} ≠ price ${o.price}`);
    }
    const parts = o.partialRefunds || [];
    const partSum = parts.reduce((s, r) => s + (r.amount || 0), 0);
    if (partSum !== partRefunded) add("partial_refund_mismatch", o._id, `partial refunds ${partSum} DZD ≠ refunded amount ${partRefunded} DZD`, "critical");
    for (const r of parts) {
      if (["failed", "manual_required"].includes(r.status)) add("refund_waiting", o._id, `partial refund of ${r.amount} DZD ${r.status}${r.error ? `: ${r.error}` : ""}`, "medium");
    }
    const returned = (o.items || []).reduce((s, i) => s + (i.returnedQty || 0) * i.price, 0);
    if (returned !== partRefunded) add("return_refund_mismatch", o._id, `returned items worth ${returned} DZD, refunded ${partRefunded} DZD`);
    const pay = o.paymentId && payments.get(o.paymentId);
    if (o.paymentMethod !== "cod" && (!pay || !["paid", "refunded"].includes(pay.status))) {
      add("held_without_payment", o._id, `order money is ${o.paymentStatus} but its payment is ${pay?.status || "missing"}`, "critical");
    }
    const e = earnings.get(String(o._id));
    // (returns can leave nothing to earn: a 0 DZD release has no entry)
    if (o.paymentStatus === "released" && !e && o.sellerEarning > 0) add("released_without_earning", o._id, `released ${o.sellerEarning} DZD with no ledger entry`, "critical");
    if (e && e.amount !== o.sellerEarning) add("earning_amount_mismatch", o._id, `ledger ${e.amount} ≠ order earning ${o.sellerEarning}`, "critical");
    if (e && o.paymentStatus !== "released") add("earning_on_unreleased_order", o._id, `seller credited but order is ${o.paymentStatus}`, "critical");
    if (o.paymentStatus === "refunded" && o.refund?.status !== "succeeded" && o.paymentMethod !== "mock") {
      add("refund_without_evidence", o._id, "marked refunded without a confirmed refund");
    }
    if (o.paymentStatus === "refund_pending" && ["failed", "manual_required"].includes(o.refund?.status)) {
      add("refund_waiting", o._id, `refund ${o.refund.status}${o.refund.error ? `: ${o.refund.error}` : ""}`, "medium");
    }
  }

  // 4. Withdrawals vs ledger
  const withdrawals = await Withdrawal.find().lean();
  const wEntries = await Transaction.find({ withdrawalId: { $in: withdrawals.map((w) => String(w._id)) } }).lean();
  for (const w of withdrawals) {
    const mine = wEntries.filter((t) => t.withdrawalId === String(w._id));
    const debit = mine.filter((t) => t.type === "withdrawal").reduce((s, t) => s + t.amount, 0);
    const back = mine.filter((t) => t.type === "withdrawal_reversal").reduce((s, t) => s + t.amount, 0);
    if (debit !== -w.amount) add("withdrawal_ledger_mismatch", w._id, `withdrawal ${w.amount} DZD, ledger debit ${-debit} DZD`, "critical");
    if (w.status === "rejected" && back !== w.amount) add("rejected_withdrawal_not_returned", w._id, `returned ${back} of ${w.amount} DZD`, "critical");
    if (w.status !== "rejected" && back) add("withdrawal_reversed_but_open", w._id, `status ${w.status} but ${back} DZD returned`, "critical");
  }

  // 5. Milestone contracts: the agreed amount is the sum of live milestones, each funding
  // order matches its milestone, and no milestone has two live funding orders.
  const contracts = await Contract.find({ status: { $in: ["pending", "active", "completed", "ended"] } }).lean();
  const cOrders = await Order.find({ contractId: { $in: contracts.map((c) => String(c._id)) } })
    .select("contractId milestoneId price status paymentStatus")
    .lean();
  for (const c of contracts) {
    const live = c.milestones.filter((m) => !m.cancelled);
    const sum = live.reduce((s, m) => s + m.amount, 0);
    if (sum !== c.amount) add("contract_amount_mismatch", c._id, `contract ${c.amount} DZD, milestones ${sum} DZD`);
    const mine = cOrders.filter((o) => o.contractId === String(c._id));
    for (const m of c.milestones) {
      const funded = mine.filter((o) => o.milestoneId === String(m._id) && !(o.status === "cancelled" && o.paymentStatus === "unpaid"));
      const kept = funded.filter((o) => !["refund_pending", "refunded"].includes(o.paymentStatus) && o.status !== "cancelled");
      if (kept.length > 1) add("milestone_funded_twice", c._id, `milestone "${m.title}" has ${kept.length} live funding orders`, "critical");
      for (const o of kept) if (o.price !== m.amount) add("milestone_amount_mismatch", o._id, `order ${o.price} DZD, milestone ${m.amount} DZD`);
    }
  }

  // 6. Cash on delivery: the seller collected the whole price, so each collected order owes its
  // platform fee as a ledger debit (which may leave the seller's balance below zero)
  const collected = await Order.find({ paymentStatus: "cod_collected", platformFee: { $gt: 0 } }).select("platformFee").lean();
  const codFees = new Map(
    (await Transaction.find({ type: "cod_fee", orderId: { $in: collected.map((o) => String(o._id)) } }).lean()).map((t) => [t.orderId, t])
  );
  for (const o of collected) {
    const fee = codFees.get(String(o._id));
    if (!fee) add("cod_fee_missing", o._id, `cash order collected, platform fee ${o.platformFee} DZD never charged`, "critical");
    else if (fee.amount !== -o.platformFee) add("cod_fee_mismatch", o._id, `charged ${-fee.amount} DZD, fee is ${o.platformFee} DZD`, "critical");
  }
  const owing = await User.find({ balance: { $lt: 0 } }).select("balance").lean();

  // 7. Wallet balances vs ledger
  for (const d of await reconcileWallets()) add("wallet_drift", d.userId, `balance ${d.balance} ≠ ledger ${d.ledger}`, "critical");

  // Totals for the admin overview (whole DZD)
  const sumOf = (rows, f) => rows.reduce((s, r) => s + (r[f] || 0), 0);
  const released = moneyOrders.filter((o) => o.paymentStatus === "released");
  return {
    checkedAt: new Date(),
    totals: {
      paidIn: sumOf(paid, "amount"),
      heldInEscrow: moneyOrders.filter((o) => o.paymentStatus === "held").reduce((s, o) => s + o.price - (o.refundedAmount || 0), 0),
      releasedToSellers: sumOf(released, "sellerEarning"),
      platformFees: sumOf(released, "platformFee"),
      refunded:
        moneyOrders.filter((o) => o.paymentStatus === "refunded").reduce((s, o) => s + (o.refund?.amount ?? o.price), 0) +
        moneyOrders.flatMap((o) => o.partialRefunds || []).filter((r) => r.status === "succeeded").reduce((s, r) => s + r.amount, 0),
      refundsPending:
        moneyOrders.filter((o) => o.paymentStatus === "refund_pending").reduce((s, o) => s + (o.refund?.amount ?? o.price), 0) +
        moneyOrders.flatMap((o) => o.partialRefunds || []).filter((r) => r.status !== "succeeded").reduce((s, r) => s + r.amount, 0),
      codFeesCharged: collected.reduce((s, o) => s + o.platformFee, 0),
      owedBySellers: -owing.reduce((s, u) => s + u.balance, 0),
      sellersOwing: owing.length,
      withdrawalsPaid: sumOf(withdrawals.filter((w) => w.status === "paid"), "amount"),
      withdrawalsPending: sumOf(withdrawals.filter((w) => w.status === "pending"), "amount"),
    },
    exceptions,
  };
};
