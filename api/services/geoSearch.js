// Listing search ordered or bounded by distance between wilayas.
//
// ?near=<wilaya>            every result gets distanceKm; nearest first unless another sort is asked
// ?near=<wilaya>&radius=km  only results whose wilaya seat is within km of the origin's seat
//
// The query runs as an aggregation that returns ids, distances and order; the
// documents are then loaded with the model's usual projection, so callers keep
// their field selection and Mongoose documents.
import { distanceStage, parseNear, wilayaIn } from "../config/geo.js";

/**
 * @param Model       Mongoose model
 * @param filter      the listing's usual filter (cast to the schema here)
 * @param q           request query (near, radius, sort)
 * @param fields      document field(s) holding the wilaya, tried in order
 * @param sort        the sort the listing would use without distance
 * @param select      optional projection for the final load
 * @returns null when q has no usable `near`, else { docs, total, origin, radius }
 */
export async function findNear(Model, filter, q, { fields, sort, skip, limit, select, after = [] }) {
  const near = parseNear(q);
  if (!near) return null;
  const fieldList = [].concat(fields);

  const match = Model.find(filter).cast(Model, filter);
  if (near.radius !== null) {
    const rx = wilayaIn(near.names);
    const within = { $or: fieldList.map((f) => ({ [f]: rx })) };
    match.$and = [...(match.$and || []), within];
  }
  // Distance first (unknown last), then the listing's own order, unless the
  // client explicitly asked for another sort, in which case distance only
  // filters and annotates.
  const byDistance = !q.sort || q.sort === "distance";
  const order = byDistance ? { _geoUnknown: 1, distanceKm: 1, ...sort, _id: 1 } : { ...sort, _id: 1 };

  // `after`: extra stages that need distanceKm (e.g. "within the seller's travel radius")
  const head = [{ $match: match }, ...distanceStage(near.origin, fieldList), ...after];
  const [rows, counted] = await Promise.all([
    Model.aggregate([...head, { $sort: order }, { $skip: skip }, { $limit: limit }, { $project: { _id: 1, distanceKm: 1 } }]),
    after.length ? Model.aggregate([...head, { $count: "n" }]) : Model.countDocuments(match),
  ]);
  const total = typeof counted === "number" ? counted : counted[0]?.n || 0;

  const ids = rows.map((r) => r._id);
  const query = Model.find({ _id: { $in: ids } });
  if (select) query.select(select);
  const found = new Map((await query).map((d) => [String(d._id), d]));
  const docs = rows
    .map((r) => {
      const d = found.get(String(r._id));
      if (!d) return null;
      // toJSON, not toObject: the model's own serialisation rules (hidden fields) apply
      const obj = d.toJSON();
      obj.distanceKm = r.distanceKm;
      return obj;
    })
    .filter(Boolean);
  return { docs, total, origin: near.origin, radius: near.radius };
}
