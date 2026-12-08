// Ranking metrics over graded relevance labels (0–3). `ranking` is a list of ids, best first;
// `labels` maps id → grade. "Relevant" means grade ≥ 2 for precision, recall and MRR.

const REL = 2;

export const precisionAt = (ranking, labels, k) => ranking.slice(0, k).filter((id) => (labels.get(id) || 0) >= REL).length / k;

export const recallAt = (ranking, labels, k) => {
  const total = [...labels.values()].filter((g) => g >= REL).length;
  if (!total) return null;
  return ranking.slice(0, k).filter((id) => (labels.get(id) || 0) >= REL).length / total;
};

const dcg = (grades) => grades.reduce((s, g, i) => s + (2 ** g - 1) / Math.log2(i + 2), 0);

export const ndcgAt = (ranking, labels, k) => {
  const ideal = dcg([...labels.values()].sort((a, b) => b - a).slice(0, k));
  if (!ideal) return null;
  return dcg(ranking.slice(0, k).map((id) => labels.get(id) || 0)) / ideal;
};

export const reciprocalRank = (ranking, labels) => {
  const i = ranking.findIndex((id) => (labels.get(id) || 0) >= REL);
  return i < 0 ? 0 : 1 / (i + 1);
};

export const mean = (xs) => {
  const v = xs.filter((x) => x !== null && x !== undefined);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};

/** Paired bootstrap: the share of resamples where system A's mean beats B's (per-query scores). */
export const bootstrapWin = (a, b, { rounds = 2000, seed = 7 } = {}) => {
  let s = seed;
  const rand = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  let wins = 0;
  for (let r = 0; r < rounds; r++) {
    let d = 0;
    for (let i = 0; i < a.length; i++) {
      const j = Math.floor(rand() * a.length);
      d += a[j] - b[j];
    }
    if (d > 0) wins++;
  }
  return wins / rounds;
};
