"""Reference solver for the scheduling evaluation: OR-Tools CP-SAT.

Reads scheduling instances (JSON, from `node eval/run-schedule.js --export f.json`) and writes, per
instance, the optimal total quality of a complete team within the budget that finishes by the
deadline (null when none exists), and the earliest possible finish of a complete team within the
budget (no deadline).

The model is independent of the branch and bound: one start variable per role; each candidate's
finish is looked up in a table indexed by the start day (absences make it non-linear), chosen with
an element constraint; dependencies are finish-to-start; one role per freelancer.

    python3 eval/cpsat_schedule.py in.json out.json
    python3 eval/cpsat_schedule.py in.json out.json --quality-only --time 120   # stress instances
"""
import json
import sys

from ortools.sat.python import cp_model


def finish_at(c, start):
    t, remaining = start, c["duration"]
    for a, b in sorted(c.get("absences") or []):
        if b <= t:
            continue
        if a >= t + remaining:
            break
        remaining -= max(0, a - t)
        t = max(t, b)
    return t + remaining


TIME_LIMIT = 20


def solve(inst, objective, use_deadline=True):
    cands = [c for c in inst["candidates"] if c.get("schedulable", True) is not False]
    horizon = inst["deadline"] if use_deadline else sum(
        max([c["release"] + c["duration"] + sum(b - a for a, b in c.get("absences") or []) for c in cands if c["roleId"] == r["id"]] or [0])
        for r in inst["roles"]
    ) + 1
    m = cp_model.CpModel()
    x = {c["id"]: m.NewBoolVar(c["id"]) for c in cands}
    start = {r["id"]: m.NewIntVar(0, horizon, "s" + r["id"]) for r in inst["roles"]}
    finish = {r["id"]: m.NewIntVar(0, horizon, "f" + r["id"]) for r in inst["roles"]}
    for r in inst["roles"]:
        mine = [c for c in cands if c["roleId"] == r["id"]]
        m.Add(sum(x[c["id"]] for c in mine) == 1)
        for c in mine:
            table = [min(finish_at(c, t), horizon + 1) for t in range(horizon + 1)]
            f = m.NewIntVar(0, horizon + 1, "fc" + c["id"])
            m.AddElement(start[r["id"]], table, f)
            m.Add(finish[r["id"]] == f).OnlyEnforceIf(x[c["id"]])
            m.Add(start[r["id"]] >= c["release"]).OnlyEnforceIf(x[c["id"]])
        for d in r.get("dependsOn") or []:
            m.Add(start[r["id"]] >= finish[d])
    by_f = {}
    for c in cands:
        by_f.setdefault(c["freelancerId"], []).append(x[c["id"]])
    for xs in by_f.values():
        m.Add(sum(xs) <= 1)
    m.Add(sum(c["price"] * x[c["id"]] for c in cands) <= inst["budget"])
    if objective == "quality":
        m.Maximize(sum(c["quality"] * x[c["id"]] for c in cands))
    else:
        mk = m.NewIntVar(0, horizon + 1, "mk")
        m.AddMaxEquality(mk, list(finish.values()))
        m.Minimize(mk)
    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = TIME_LIMIT
    s.parameters.num_workers = 1
    st = s.Solve(m)
    if st == cp_model.OPTIMAL:
        return int(round(s.ObjectiveValue())), True
    if st == cp_model.INFEASIBLE:
        return None, True
    return None, False


def main():
    global TIME_LIMIT
    if "--time" in sys.argv:
        TIME_LIMIT = float(sys.argv[sys.argv.index("--time") + 1])
    quality_only = "--quality-only" in sys.argv
    instances = json.load(open(sys.argv[1]))
    out = {}
    for inst in instances:
        q, q_ok = solve(inst, "quality")
        if quality_only:
            out[inst["id"]] = {"quality": q, "proven": q_ok}
            continue
        e, e_ok = solve(inst, "earliest", use_deadline=False)
        out[inst["id"]] = {"quality": q, "earliest": e, "proven": q_ok and e_ok}
    json.dump(out, open(sys.argv[2], "w"))


if __name__ == "__main__":
    main()
