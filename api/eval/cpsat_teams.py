"""Reference solver for the team-formation evaluation: OR-Tools CP-SAT.

Reads instances (JSON) and writes, per instance, the optimal total quality of a complete team
within the budget (or null when none exists) and the minimal cost of a complete team (no budget).

    python3 eval/cpsat_teams.py in.json out.json
"""
import json
import sys

from ortools.sat.python import cp_model


def solve(inst, objective, use_budget=True):
    m = cp_model.CpModel()
    x = {c["id"]: m.NewBoolVar(c["id"]) for c in inst["candidates"]}
    for r in inst["roles"]:
        m.Add(sum(x[c["id"]] for c in inst["candidates"] if c["roleId"] == r["id"]) == 1)
    by_f = {}
    for c in inst["candidates"]:
        by_f.setdefault(c["freelancerId"], []).append(x[c["id"]])
    for xs in by_f.values():
        m.Add(sum(xs) <= 1)
    if use_budget:
        m.Add(sum(c["price"] * x[c["id"]] for c in inst["candidates"]) <= inst["budget"])
    if objective == "quality":
        m.Maximize(sum(c["quality"] * x[c["id"]] for c in inst["candidates"]))
    else:
        m.Minimize(sum(c["price"] * x[c["id"]] for c in inst["candidates"]))
    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = 10
    s.parameters.num_workers = 1
    st = s.Solve(m)
    if st == cp_model.OPTIMAL:
        return int(round(s.ObjectiveValue())), True
    if st == cp_model.INFEASIBLE:
        return None, True
    return None, False


def main():
    instances = json.load(open(sys.argv[1]))
    out = {}
    for inst in instances:
        q, q_ok = solve(inst, "quality")
        c, c_ok = solve(inst, "cost", use_budget=False)
        out[inst["id"]] = {"quality": q, "minCost": c, "proven": q_ok and c_ok}
    json.dump(out, open(sys.argv[2], "w"))


if __name__ == "__main__":
    main()
