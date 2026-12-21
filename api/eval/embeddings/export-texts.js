// Writes the texts an embedding model must encode for the matching evaluation:
//   node eval/embeddings/export-texts.js [--out eval/embeddings/texts.json]
// Queries are the project briefs, passages the freelancer profiles, exactly as eval/run-matching.js
// builds them, so the vectors line up with what is scored.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { embeddingTexts } from "../run-matching.js";

const i = process.argv.indexOf("--out");
const out = i > 0 ? process.argv[i + 1] : fileURLToPath(new URL("./texts.json", import.meta.url));
const t = embeddingTexts();
writeFileSync(out, `${JSON.stringify(t, null, 1)}\n`);
console.log(`${t.queries.length} queries and ${t.passages.length} passages for ${t.dataset} → ${out}`);
