import mongoose from "mongoose";

let txnSupport;

/** True when MongoDB runs as a replica set (or sharded), which multi-document transactions need. */
export const supportsTransactions = async () => {
  if (txnSupport !== undefined) return txnSupport;
  try {
    const hello = await mongoose.connection.db.admin().command({ hello: 1 });
    txnSupport = Boolean(hello.setName || hello.msg === "isdbgrid");
  } catch {
    txnSupport = false;
  }
  return txnSupport;
};

/**
 * Run fn(session) in a MongoDB transaction. Transient conflicts (two requests touching the same
 * document) are retried by the driver, so fn must only change the database and have no other
 * side effects (send notifications after it returns).
 * Without replica-set support (local dev without one) fn runs with a null session: each step is
 * still guarded by conditional updates, but not atomic as a whole. Production refuses to start
 * in that mode (see server.js).
 */
export const withTransaction = async (fn) => {
  if (!(await supportsTransactions())) return fn(null);
  const session = await mongoose.startSession();
  try {
    let out;
    await session.withTransaction(async () => {
      out = await fn(session);
    });
    return out;
  } finally {
    await session.endSession();
  }
};
