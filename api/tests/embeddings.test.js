// The embedding slot of the matching evaluation: vectors computed elsewhere (eval/embeddings/embed.py,
// e.g. on a GPU laptop) are checked before use, and the hybrid+emb weight is chosen on dev only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EMB_WEIGHTS, embeddingTexts, runMatching, vectorsEmbed } from "../eval/run-matching.js";

// A stand-in model: hashed bag of words (the same idea as embed.py --fake)
const fake = (text, dim = 64) => {
  const v = Array(dim).fill(0);
  for (const w of text.toLowerCase().match(/\p{L}+/gu) || []) {
    let h = 7;
    for (const c of w) h = (h * 31 + c.charCodeAt(0)) % 2147483647;
    v[h % dim] += 1;
  }
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
};
const write = (obj) => {
  const f = join(mkdtempSync(join(tmpdir(), "emb-")), "v.json");
  writeFileSync(f, JSON.stringify(obj));
  return f;
};
const vectorsFor = (t) => ({ dataset: t.dataset, model: "fake", device: "cpu", queries: Object.fromEntries(t.queries.map((q) => [q, fake(q)])), passages: Object.fromEntries(t.passages.map((p) => [p, fake(p)])) });

test("vectors are refused when made for another dataset or missing a text", async () => {
  const t = embeddingTexts();
  assert.ok(t.queries.length > 0 && t.passages.length > 0);
  assert.throws(() => vectorsEmbed(write({ ...vectorsFor(t), dataset: "matching.v0" })), /computed for matching\.v0/);
  const missing = vectorsFor(t);
  delete missing.passages[t.passages[0]];
  const { embed } = vectorsEmbed(write(missing));
  await assert.rejects(runMatching({ embed }), /no vector for/);
});

test("with vectors, embedding and hybrid+emb are evaluated; the weight comes from the dev split", async () => {
  const { embed, model } = vectorsEmbed(write(vectorsFor(embeddingTexts())));
  assert.equal(model, "fake");
  const r = await runMatching({ embed });
  assert.ok(r.summary.embedding && r.summary["hybrid+emb"]);
  assert.ok(EMB_WEIGHTS.includes(r.embeddingWeight));
  // Weight 0 means hybrid+emb is exactly the hybrid; the dev split may choose it (a weak model should be ignored)
  if (r.embeddingWeight === 0) assert.deepEqual(r.summary["hybrid+emb"].test, r.summary.hybrid.test);
  // The choice is deterministic (the dev-only selection itself is in runMatching: it scores `dev` briefs only)
  const again = await runMatching({ embed });
  assert.equal(again.embeddingWeight, r.embeddingWeight);
});

// The GPU check's verdict (eval/embeddings/gpu_check.py --assess): no GPU needed to test it
test("gpu check: an RTX 50-series (sm_120) needs CUDA 12.8 wheels; a real computation must pass", async () => {
  const { spawnSync } = await import("node:child_process");
  const python = ["python3", "python"].find((p) => spawnSync(p, ["--version"]).status === 0);
  assert.ok(python, "Python is needed for the embedding tools");
  const verdict = (info) => {
    const r = spawnSync(python, ["eval/embeddings/gpu_check.py", "--assess", write(info)], { encoding: "utf8" });
    return [r.status, JSON.parse(r.stdout).verdict];
  };
  const rtx5060 = { torch: "2.7.1+cu128", cuda_build: "12.8", available: true, device: "NVIDIA GeForce RTX 5060", capability: [12, 0], arch_list: ["sm_75", "sm_80", "sm_86", "sm_90", "sm_100", "sm_120", "compute_120"], tensor_test: { ok: true } };
  assert.deepEqual(verdict(rtx5060), [0, "ok"]);
  // Older wheels on the same card: refused before anything runs
  assert.deepEqual(verdict({ ...rtx5060, torch: "2.5.1+cu124", cuda_build: "12.4", arch_list: ["sm_50", "sm_80", "sm_86", "sm_90"] }), [3, "cuda_build_too_old"]);
  // A build that claims CUDA 12.8 but has no kernels (nor PTX) for sm_120
  assert.deepEqual(verdict({ ...rtx5060, arch_list: ["sm_80", "sm_86", "sm_90"] }), [3, "arch_not_in_build"]);
  // The tensor test is the last word
  assert.deepEqual(verdict({ ...rtx5060, tensor_test: { ok: false, error: "no kernel image is available for execution on the device" } }), [4, "tensor_test_failed"]);
  assert.deepEqual(verdict({ torch: "2.7.1+cpu", cuda_build: null, available: false }), [2, "cpu_build"]);
  assert.deepEqual(verdict({ torch: "2.7.1+cu128", cuda_build: "12.8", available: false }), [2, "no_gpu"]);
  assert.deepEqual(verdict({ torch: null }), [5, "torch_missing"]);
  // An older card (RTX 3060, sm_86) is fine on older wheels
  assert.deepEqual(verdict({ torch: "2.5.1+cu124", cuda_build: "12.4", available: true, capability: [8, 6], arch_list: ["sm_80", "sm_86", "sm_90"], tensor_test: { ok: true } }), [0, "ok"]);
});
