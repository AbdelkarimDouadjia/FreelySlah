// Stock changes that know about variants. A product's stock is the sum of its variants' stock, so
// a change to a variant moves both in one atomic update.
import Product from "../models/product.model.js";
import createError from "../utils/createError.js";

/** Take `qty` from stock, or return false when there isn't enough (nothing changed then). */
export const takeStock = async ({ productId, variantId = null, qty }, session = null) => {
  const filter = variantId
    ? { _id: productId, isActive: true, variants: { $elemMatch: { _id: variantId, stock: { $gte: qty } } } }
    : { _id: productId, isActive: true, stock: { $gte: qty }, "variants.0": { $exists: false } };
  const inc = variantId ? { "variants.$.stock": -qty, stock: -qty } : { stock: -qty };
  const r = await Product.updateOne(filter, { $inc: inc }, { session });
  return r.modifiedCount === 1;
};

/** Put `qty` back (cancelled, refunded or returned). `sales` also moves the sales counter. */
export const putBackStock = ({ productId, variantId = null, qty }, session = null, { sales = 0 } = {}) =>
  Product.updateOne(
    variantId ? { _id: productId, "variants._id": variantId } : { _id: productId },
    { $inc: { ...(variantId ? { "variants.$.stock": qty } : {}), stock: qty, ...(sales ? { sales } : {}) } },
    { session }
  );

/** What is left, for the error message when an item can't be reserved. */
export const stockLeft = async ({ productId, variantId = null }, session = null) => {
  const p = await Product.findById(productId).select("stock title variants").session(session).lean();
  if (!p) return { left: 0, title: "" };
  const v = variantId ? p.variants?.find((x) => String(x._id) === String(variantId)) : null;
  return { left: Math.max(0, variantId ? v?.stock || 0 : p.stock || 0), title: v ? `${p.title} (${v.label})` : p.title };
};

/** Clean the variants a seller sends; keeps the ids of existing ones. Throws 400 on nonsense. */
export const cleanVariants = (list) => {
  if (!Array.isArray(list)) throw createError(400, "Variants must be a list.");
  if (list.length > 50) throw createError(400, "A product has at most 50 variants.");
  const seen = new Set();
  return list.map((v) => {
    const label = String(v?.label || "").trim().slice(0, 80);
    if (!label) throw createError(400, "Each variant needs a name (for example: Red / M).");
    if (seen.has(label.toLowerCase())) throw createError(400, `Two variants are called "${label}".`);
    seen.add(label.toLowerCase());
    const stock = Number(v.stock ?? 0);
    if (!Number.isInteger(stock) || stock < 0) throw createError(400, `The stock of "${label}" must be a whole number of 0 or more.`);
    const price = v.price === null || v.price === undefined || v.price === "" ? null : Number(v.price);
    if (price !== null && !(price >= 0)) throw createError(400, `The price of "${label}" must be 0 or more.`);
    return { ...(v._id && { _id: v._id }), label, sku: String(v.sku || "").slice(0, 60), price, stock };
  });
};
