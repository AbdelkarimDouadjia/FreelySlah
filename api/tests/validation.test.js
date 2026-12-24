// What a person reads when a form is refused: a sentence, never a field code or zod's own wording.
import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { validate } from "../utils/helpers.js";

const refused = (schema, data) => {
  try {
    validate(schema, data);
  } catch (err) {
    return err;
  }
  return assert.fail("it was accepted");
};

test("refused fields are explained in plain words", () => {
  const schema = z.object({
    title: z.string().min(3), coverLetter: z.string().max(5).optional(), price: z.number().min(1).max(10).optional(),
    files: z.array(z.string()).min(1).optional(), email: z.string().email("Please enter a valid email").optional(), kind: z.enum(["a", "b"]).optional(),
  });
  const say = (data) => refused(schema, { title: "A good title", ...data }).message;
  assert.equal(say({ title: "ab" }), "“title” needs at least 3 characters.");
  assert.equal(say({ title: undefined }), "Fill in the “title” field.");
  assert.equal(say({ coverLetter: "too long" }), "“cover letter” can have at most 5 characters.");
  assert.equal(say({ price: 0 }), "“price” can't be less than 1.");
  assert.equal(say({ price: 11 }), "“price” can't be more than 10.");
  assert.equal(say({ files: [] }), "Fill in the “files” field.");
  assert.equal(say({ kind: "c" }), "Check the “kind” field.");
  assert.equal(say({ email: "x" }), "Please enter a valid email", "the schema's own sentence, without the field's code");
  assert.equal(refused(schema, { title: "ab" }).details[0].field, "title");
  assert.equal(refused(z.string(), 3).message, "Check the “form” field.");
});
