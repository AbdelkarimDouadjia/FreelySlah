// Seeded random team-formation instances for the evaluation (no real data involved).
// Prices are spread around each role's planned budget; quality loosely follows price, with noise;
// budgets range from tight to loose; some freelancers bid on two roles; some roles get no proposal.

const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

export const makeInstances = ({ count = 300, seed = 42 } = {}) => {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const out = [];
  for (let k = 0; k < count; k++) {
    const nRoles = int(2, 6);
    const roles = Array.from({ length: nRoles }, (_, i) => ({ id: `r${i}`, title: `Role ${i}`, plannedBudget: int(10, 80) * 1000 }));
    const candidates = [];
    let f = 0;
    for (const role of roles) {
      const n = r() < 0.05 ? 0 : int(1, 15); // ~5 % of roles without any proposal
      for (let j = 0; j < n; j++) {
        const price = Math.max(2000, Math.round((role.plannedBudget * (0.5 + r() * 1.1)) / 500) * 500);
        const quality = Math.max(1, Math.min(100, Math.round(30 + 50 * (price / role.plannedBudget - 0.5) + (r() - 0.5) * 60)));
        // ~10 % of bids come from a freelancer who also bid on another role
        const freelancerId = candidates.length && r() < 0.1 ? candidates[int(0, candidates.length - 1)].freelancerId : `f${f++}`;
        candidates.push({ id: `${role.id}c${j}`, roleId: role.id, freelancerId, price, quality });
      }
    }
    const planned = roles.reduce((s, x) => s + x.plannedBudget, 0);
    const budget = Math.round((planned * (0.6 + r() * 0.8)) / 1000) * 1000;
    out.push({ id: `i${k}`, roles, candidates, budget });
  }
  return out;
};
