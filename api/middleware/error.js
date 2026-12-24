import env from "../config/env.js";
import { log } from "../services/log.js";
import { placeOf, recordProblem } from "../services/problems.js";
import { redactUrl } from "../services/redact.js";

export const notFound = (req, res) =>
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });

// eslint-disable-next-line no-unused-vars
export const errorHandler = (err, req, res, next) => {
  let status = err.status || err.statusCode || 500;
  let message = err.message || "Something went wrong!";
  let details = err.details;

  if (err.name === "ValidationError" && err.errors) {
    status = 400;
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    message = details[0]?.message || "Invalid data";
  } else if (err.name === "CastError") {
    status = 400;
    message = `Invalid value for ${err.path}`;
  } else if (err.code === 11000) {
    status = 409;
    const field = Object.keys(err.keyValue || err.keyPattern || {})[0] || "value";
    message = `This ${field} is already in use.`;
  } else if (err.type === "entity.too.large" || err.code === "LIMIT_FILE_SIZE") {
    status = 413;
    message = `File too large (max ${env.MAX_UPLOAD_MB} MB).`;
  } else if (err.type === "entity.parse.failed") {
    status = 400;
    message = "Malformed JSON body.";
  }

  if (status >= 500) {
    log.error("request failed", { reqId: req.id, method: req.method, url: redactUrl(req.originalUrl), status, err });
    recordProblem({ kind: "server", place: `${req.method} ${req.routeTemplate || placeOf(req.originalUrl)}`, message: err.message, stack: err.stack, userAgent: req.get("user-agent") });
    if (env.isProd) message = "Something went wrong! Please try again later.";
  }

  res.status(status).json({ message, ...(details && { details }), ...(status >= 500 && req.id && { requestId: req.id }) });
};
