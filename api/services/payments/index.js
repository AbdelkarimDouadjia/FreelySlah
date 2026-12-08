import env from "../../config/env.js";
import createError from "../../utils/createError.js";
import * as chargily from "./chargily.js";
import * as stripe from "./stripe.js";

export { chargily, stripe };

/** Which payment methods can be offered right now (depends on configured keys). */
export const availableProviders = ({ forProducts = false } = {}) => {
  const list = [];
  if (chargily.enabled()) list.push("chargily");
  if (stripe.enabled()) list.push("stripe");
  if (env.ENABLE_COD && forProducts) list.push("cod");
  if (env.ENABLE_MOCK_PAYMENTS) list.push("mock");
  return list;
};

export const assertProvider = (provider, opts) => {
  const ok = availableProviders(opts);
  if (!ok.includes(provider)) {
    throw createError(
      400,
      ok.length
        ? `Payment method "${provider}" is not available. Choose one of: ${ok.join(", ")}.`
        : "No payment method is configured on this server yet."
    );
  }
};

export const resultUrls = (payment) => {
  const base = `${env.FRONTEND_URL}/payment/result?paymentId=${payment._id}`;
  return { successUrl: `${base}&status=success`, failureUrl: `${base}&status=failed` };
};
