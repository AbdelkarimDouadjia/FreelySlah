import env from "../../config/env.js";
import createError from "../../utils/createError.js";
import * as chargily from "./chargily.js";
import * as stripe from "./stripe.js";

export { chargily, stripe };

/** True when this provider would move real money with the configured keys. */
export const isLive = (provider) =>
  provider === "chargily"
    ? env.CHARGILY_MODE === "live"
    : provider === "stripe"
      ? !/^(sk|rk)_test_/.test(env.STRIPE_SECRET_KEY)
      : false;

/** Live providers need an explicit commercial approval, not just a key. Demo servers never go live. */
const allowed = (provider) =>
  !isLive(provider) || (env.LIVE_PAYMENTS_APPROVED && !env.DEMO_MODE && env.LIVE_PAYMENT_PROVIDERS.includes(provider));

/** Which payment methods can be offered right now (configured keys + release gate). */
export const availableProviders = ({ forProducts = false } = {}) => {
  const list = [];
  if (chargily.enabled() && allowed("chargily")) list.push("chargily");
  if (stripe.enabled() && allowed("stripe")) list.push("stripe");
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
