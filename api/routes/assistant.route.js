import express from "express";
import { z } from "zod";
import { optionalAuth } from "../middleware/jwt.js";
import { assistantLimiter } from "../middleware/security.js";
import { validate } from "../utils/helpers.js";
import { assistantStatus, cleanLinks, reply } from "../services/assistant.js";
import { cardsFor } from "../services/assistantCards.js";
import { log } from "../services/log.js";

const router = express.Router();

const schema = z.object({
  messages: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(2000) }))
    .min(1)
    .max(16)
    .refine((list) => list.at(-1)?.role === "user","The last message must be the visitor's"),
  lang: z.enum(["en", "fr", "ar"]).optional().default("en"),
  // only a plain site path reaches the prompt; anything else is replaced by "/"
  page: z.string().max(200).optional().default("/").transform((p) => (/^\/[\w\-/.?=&%]*$/.test(p) ? p : "/")),
});

router.get("/status", (req, res) => res.json(assistantStatus()));

// POST /api/assistant/chat – streams the reply as server-sent events:
//   data: {"cards":[…]}    what the site shows under the reply (services/assistantCards.js), when there is something
//   data: {"delta":"…"}   pieces of text as they arrive
//   data: {"done":true,"text":"…","provider":"…"}   the whole reply, links limited to site pages
router.post("/chat", optionalAuth, assistantLimiter, async (req, res, next) => {
  let data;
  try {
    data = validate(schema, req.body);
  } catch (err) {
    return next(err);
  }
  const user = req.user ? { fname: req.user.fname, isSeller: !!req.user.isSeller, role: req.user.role } : null;

  res.status(200).set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
    Connection: "keep-alive",
  });
  res.flushHeaders?.();
  const send = (obj) => {
    res.write(`data: ${JSON.stringify(obj)}\n\n`);
    res.flush?.(); // compression would otherwise hold the stream back
  };

  const abort = new AbortController();
  res.on("close", () => abort.abort());
  try {
    // The cards are an extra: without them the assistant still answers
    const cards = await cardsFor({ question: data.messages.at(-1).content, lang: data.lang, userId: req.userId, home: req.user?.state }).catch((err) => {
      log.warn("assistant cards failed", { err: err.message });
      return [];
    });
    if (cards.length) send({ cards });
    const result = await reply({ ...data, user, cards }, (delta) => send({ delta }), { signal: abort.signal });
    send({ done: true, text: cleanLinks(result.text), provider: result.provider });
  } catch {
    send({ done: true, error: true });
  }
  res.end();
});

export default router;
