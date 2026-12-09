// Seeded random scheduling instances for the evaluation (synthetic: no real data involved).
// Built on the 300 budget instances (eval/team-instances.js, seed 42) so the money side is the same
// benchmark; each gets role dependencies (a random DAG), and each candidate a start day, a duration,
// sometimes an absence, a risk, and in ~8 % of cases unknown availability. Deadlines range from tight
// to loose around the critical path of a typical team.
import { makeInstances } from "./team-instances.js";

const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

export const makeScheduleInstances = ({ count = 300, seed = 7 } = {}) => {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  return makeInstances({ count }).map((inst) => {
    // Dependencies only point to earlier roles, so the graph is acyclic
    const roles = inst.roles.map((role, i) => ({
      ...role,
      dependsOn: inst.roles.slice(0, i).filter(() => r() < 0.3).map((x) => x.id),
    }));
    const typical = new Map(roles.map((x) => [x.id, int(5, 30)])); // typical working days per role
    const candidates = inst.candidates.map((c) => {
      const unknown = r() < 0.08;
      const duration = Math.max(2, Math.round(typical.get(c.roleId) * (0.6 + r() * 0.9)));
      const release = r() < 0.6 ? 0 : int(1, 20);
      const absences = r() < 0.15 ? [[release + int(0, duration), release + int(0, duration) + int(3, 10)]].map(([a, b]) => [a, Math.max(a + 1, b)]) : [];
      const risk = [0.1, 0.25, 0.35][int(0, 2)];
      return unknown ? { ...c, schedulable: false, risk: null } : { ...c, release, duration, absences, risk };
    });
    // Reference length: the critical path when every role takes its typical time
    const finish = new Map();
    for (const role of roles) finish.set(role.id, Math.max(0, ...role.dependsOn.map((d) => finish.get(d))) + typical.get(role.id));
    const path = Math.max(...finish.values());
    const deadline = Math.round(path * (0.8 + r() * 1.0));
    return { ...inst, roles, candidates, deadline };
  });
};
