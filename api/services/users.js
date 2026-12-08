import User, { USER_CARD_FIELDS } from "../models/user.model.js";
import { isValidId } from "../utils/helpers.js";

/**
 * Attach a small public user card to each document under `as`, using the id in `field`.
 * Avoids N+1 requests from the frontend when listing gigs, products, projects…
 */
export const attachUsers = async (docs, { field = "userId", as = "seller" } = {}) => {
  const list = (Array.isArray(docs) ? docs : [docs]).filter(Boolean);
  const ids = [...new Set(list.map((d) => String(d[field] || "")).filter(isValidId))];
  if (!ids.length) return Array.isArray(docs) ? list.map((d) => d.toObject?.() ?? d) : docs?.toObject?.() ?? docs;
  const users = await User.find({ _id: { $in: ids } }).select(USER_CARD_FIELDS).lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const out = list.map((d) => {
    const obj = d.toObject ? d.toObject() : { ...d };
    obj[as] = byId.get(String(obj[field])) || null;
    return obj;
  });
  return Array.isArray(docs) ? out : out[0];
};
