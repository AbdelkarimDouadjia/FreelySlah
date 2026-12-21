// Stripe refunds: converted at the rate actually charged, never above what is left on the charge.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import * as stripe from "../services/payments/stripe.js";

after(() => stripe.useClient(undefined));

// 1,000 DZD charged as 690 cents (the default EUR rate)
const payment = { providerPaymentId: "pi_test", amount: 1000, chargedAmount: 690 };

const fakeStripe = (charge) => {
  const calls = [];
  return {
    calls,
    paymentIntents: { retrieve: async () => ({ amount: 690, amount_received: 690, latest_charge: charge }) },
    refunds: {
      create: async (params, opts) => {
        calls.push({ params, opts });
        charge.amount_refunded += params.amount ?? charge.amount_captured - charge.amount_refunded;
        return { id: `re_${calls.length}`, status: "succeeded" };
      },
    },
  };
};

test("a small partial refund is not inflated to the checkout minimum", () => {
  assert.equal(stripe.convert(10), 50, "checkout keeps Stripe's minimum charge");
  assert.equal(stripe.refundAmount(payment, 10), 7, "10 DZD of a 1,000 DZD payment is 7 of its 690 cents");
  assert.equal(stripe.refundAmount(payment, 1000), 690);
});

test("partial refunds add up to the charge and the last one is capped at what is left", async () => {
  const charge = { amount_captured: 690, amount_refunded: 0 };
  const client = fakeStripe(charge);
  stripe.useClient(client);
  await stripe.refund(payment, 10, "k1");
  await stripe.refund(payment, 990, "k2");
  assert.deepEqual(client.calls.map((c) => c.params.amount), [7, 683]);
  assert.equal(charge.amount_refunded, 690, "never more than the original charge");
  await assert.rejects(stripe.refund(payment, 5, "k3"), /Nothing is left to refund/);
  assert.equal(client.calls[0].opts.idempotencyKey, "k1");
});

test("a whole refund sends no amount, so Stripe refunds what remains", async () => {
  const client = fakeStripe({ amount_captured: 690, amount_refunded: 0 });
  stripe.useClient(client);
  await stripe.refund(payment, undefined, "all");
  assert.equal(client.calls[0].params.amount, undefined);
  await assert.rejects(stripe.refund({ amount: 1000 }, 10), /No Stripe payment intent/);
});
