// The quality weights are injectable for the sensitivity study without changing production scores.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PRIOR_MEAN, PRIOR_WEIGHT, QUALITY_WEIGHTS, qualityParts } from "../services/teamOptions.js";
import { VARIANTS, population, study } from "../eval/team-sensitivity.js";

test("default options give the production quality; options change it as specified", () => {
  const c = { fit: 0.8, ratingSum: 45, ratingCount: 10, completed: 12, recommended: true };
  assert.deepEqual(qualityParts(c), qualityParts(c, { weights: QUALITY_WEIGHTS, priorMean: PRIOR_MEAN, priorWeight: PRIOR_WEIGHT }));
  assert.equal(qualityParts(c, { weights: { fit: 1, rating: 0, experience: 0, recommended: 0 } }).quality, 80);
  // A newcomer's rating part is the prior mean
  assert.equal(qualityParts({ fit: 0.5 }).parts.rating, Math.round((PRIOR_MEAN / 5) * 100) / 100);
  assert.equal(qualityParts({ fit: 0.5 }, { priorMean: 4 }).parts.rating, 0.8);
});

test("the study compares every variant with the production team on the same instances", () => {
  const rows = study(population({ count: 40 }));
  assert.equal(rows.length, VARIANTS.length);
  const prod = rows[0];
  assert.equal(prod.name, "production");
  assert.equal(prod.teamChanged, 0);
  assert.equal(prod.regretOfProduction.mean, 0);
  for (const r of rows) {
    assert.equal(r.instances, prod.instances);
    assert.ok(r.regretOfProduction.mean >= 0 && r.regretOfProduction.max <= 1);
    assert.ok(r.newcomerShareOfPicks >= 0 && r.newcomerShareOfPicks <= 1);
  }
});

test("control: when quality is fit alone, newcomers and experienced freelancers of equal fit are picked alike", () => {
  // Guards the synthetic population itself (a biased generator once tied fit to being a newcomer)
  const fitOnly = study(population({ count: 400 })).find((r) => r.name === "fit only");
  for (const ratio of fitOnly.newcomerSelectionRatioByFit.slice(1)) assert.ok(ratio > 0.75 && ratio < 1.33, `ratio ${ratio}`);
});
