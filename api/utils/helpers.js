import mongoose from "mongoose";
import createError from "./createError.js";

/** Wrap an async express handler so rejected promises reach the error middleware. */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export const isValidId = (id) => mongoose.Types.ObjectId.isValid(String(id || ""));

export const assertId = (id, what = "Resource") => {
  if (!isValidId(id)) throw createError(404, `${what} not found!`);
};

/** Escape a user string so it can be used literally inside a RegExp. */
export const escapeRegex = (s = "") => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Keep only the listed keys of an object (for mass-assignment protection). */
export const pick = (obj = {}, keys = []) => {
  const out = {};
  for (const k of keys) if (obj[k] !== undefined) out[k] = obj[k];
  return out;
};

export const paginate = (q, { defLimit = 20, maxLimit = 100 } = {}) => {
  const limit = Math.min(Math.max(parseInt(q.limit, 10) || defLimit, 1), maxLimit);
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  return { limit, page, skip: (page - 1) * limit };
};

/** ?ids=a,b,c: at most 100 valid ids (undefined when the parameter is absent). */
export const idList = (v) => (v === undefined ? undefined : String(v).split(",").filter((id) => /^[a-f0-9]{24}$/i.test(id)).slice(0, 100));

export const toNumber = (v) => {
  if (v === undefined || v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};

// Money is kept in whole Algerian dinars (integers). DZD centimes are not used in practice and
// Chargily only accepts integer DZD amounts, so integers avoid floating-point drift entirely.
export const roundMoney = (n) => Math.round(Number(n || 0));

/** Validate a request part against a zod schema, throwing a 400 with readable details. */
export const validate = (schema, data) => {
  const r = schema.safeParse(data);
  if (!r.success) {
    const details = r.error.issues.map((i) => ({
      field: i.path.join("."),
      message: i.message,
    }));
    const first = details[0];
    throw createError(400, first ? `${first.field ? first.field + ": " : ""}${first.message}` : "Invalid input", details);
  }
  return r.data;
};
