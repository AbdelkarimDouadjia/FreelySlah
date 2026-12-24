# Writes the eight sample tables and, from the same numbers, the figures a correct analysis must give.
# The figures come from Python's decimal arithmetic on the original values, before they are written
# in each file's own format: this script shares no code with the agent it checks.
#   python make-tables.py      (from api/eval/agents; the output is committed, so CI does not run it)
import json, random
from collections import defaultdict
from datetime import date, timedelta
from decimal import Decimal as D
from pathlib import Path

OUT = Path(__file__).parent / "tables"
random.seed(20261224)
CITIES = ["Alger", "Oran", "Constantine", "Tlemcen", "Sétif"]
AR = {"Alger": "الجزائر", "Oran": "وهران", "Constantine": "قسنطينة", "Tlemcen": "تلمسان", "Sétif": "سطيف"}
EASTERN = str.maketrans("0123456789.", "٠١٢٣٤٥٦٧٨٩٫")

def fr(x):  # 12 500,50
    whole, cents = f"{x:.2f}".split(".")
    return f"{int(whole):,}".replace(",", " ") + "," + cents
def us(x): return f"{x:,.2f}"              # 12,500.50
def german(x): return us(x).translate(str.maketrans(",.", ".,"))  # 12.500,50

SPECS = [
    # name, delimiter, number format, date format, rows, city names, extras
    dict(id="us-comma", sep=",", num=us, day="%Y-%m-%d", n=40, quote=True),
    dict(id="fr-semicolon", sep=";", num=fr, day="%d/%m/%Y", n=60, blanks=4),
    dict(id="fr-currency", sep=";", num=lambda x: fr(x) + " DA", day="%d/%m/%Y", n=30, repeats=2),
    dict(id="dots-comma", sep="\t", num=german, day="%d.%m.%Y", n=25),
    dict(id="arabic-digits", sep=",", num=lambda x: f"{x:.2f}".translate(EASTERN), day="%Y-%m-%d", n=20, arabic=True),
    dict(id="spelling", sep=",", num=lambda x: f"{x:.2f}", day="%Y-%m-%d", n=36, messy=True),
    dict(id="small", sep=";", num=fr, day="%d/%m/%Y", n=6),
    dict(id="negative", sep=",", num=lambda x: f"({-x:.2f})" if x < 0 else f"{x:.2f}", day="%Y-%m-%d", n=48, refunds=True),
]
reference = {}
for s in SPECS:
    rows = []
    for i in range(s["n"]):
        amount = D(random.randint(50000, 2500000)) / 100
        if s.get("refunds") and random.random() < 0.15: amount = -amount
        rows.append([date(2026, 1, 13) + timedelta(days=random.randint(0, 200)), random.choice(CITIES), random.randint(1, 9), amount, f"05{random.randint(10**7, 10**8 - 1)}"])
    for k in range(s.get("repeats", 0)): rows.append(list(rows[k * 3]))
    blanks = set(random.sample(range(len(rows)), s.get("blanks", 0)))
    total, by_city, by_month = D(0), defaultdict(D), defaultdict(D)
    lines = [["Date", "Wilaya", "Quantité", "Montant", "Téléphone"]]
    if s.get("arabic"): lines = [["التاريخ", "الولاية", "الكمية", "المبلغ", "الهاتف"]]
    for i, (when, city, qty, amount, phone) in enumerate(rows):
        shown = AR[city] if s.get("arabic") else city
        if s.get("messy") and i % 4 == 0: shown = [city.upper(), city.lower(), f" {city} "][i // 4 % 3]
        text = s["num"](amount)
        if i in blanks: text = ""
        else:
            total += amount
            by_city[AR[city] if s.get("arabic") else city] += amount
        by_month[when.strftime("%Y-%m")] += D(0) if i in blanks else amount
        if s.get("quote"): text = f'"{text}"'
        lines.append([when.strftime(s["day"]), shown, str(qty), text, phone])
    (OUT / f"{s['id']}.csv").write_text("\n".join(s["sep"].join(l) for l in lines) + "\n", encoding="utf-8", newline="\n")
    reference[s["id"]] = dict(
        rows=len(rows), empty=len(blanks), repeated=s.get("repeats", 0),
        quantity=sum(r[2] for r in rows), amount=float(total),
        byCity={k: float(v) for k, v in by_city.items()}, byMonth={k: float(v) for k, v in by_month.items()},
        first=min(r[0] for r in rows).isoformat(), last=max(r[0] for r in rows).isoformat())
(OUT / "reference.json").write_text(json.dumps(reference, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
