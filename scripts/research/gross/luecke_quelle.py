"""Welche Zahlen meldet eine Firma ohne Berichts-Score bei der SEC wirklich? Nur Zaehlung, oeffentliche SEC-Daten, keine Kurse.

  python3 scripts/research/gross/luecke_quelle.py --companyfacts companyfacts.zip --fsds a.zip,b.zip --out luecke-quelle.json

Aktien mit Berichtskarte (aktie/berichte), aber ohne Score (aktie/berichte-score). Je Firma: steht sie in der Sammeldatei, welche Meldungen kennt
nur die zweite SEC-Quelle, von welchen gibt es nur das Deckblatt (dei), und unter welchen Namen stehen umsatzartige Posten der letzten zwei Jahre.
"""
import argparse
import json
import re
import sys
import zipfile
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "scripts"))
from quant.sec import fsds  # noqa: E402

UMSATZ = re.compile(r"revenue|sales|premium|interest(and\w*)?income|income\w*interest|noninterestincome|operatingincome|beforeincometax|beforetax|netincomeloss$|^profitloss", re.I)


def ohne_score(root=ROOT):
    karten = json.loads((root / "aktie/berichte/index.json").read_text(encoding="utf-8"))["ticker"]
    da = set()
    for f in (root / "aktie/berichte-score").glob("*.json"):
        da |= set(json.loads(f.read_text(encoding="utf-8")).get("firmen") or {})
    nummern = json.loads((root / "quant/data/universe/cik-map.json").read_text(encoding="utf-8"))["byTicker"]
    return {t: (nummern.get(t) or {}).get("cik") for t in karten if t not in da}


def posten(facts, ab):
    """{Taxonomie:Name:Einheit: [Zahl Jahre, Zahl Quartale, letztes Ende, letzter Wert]} fuer Zeitraumwerte ab `ab`."""
    out = {}
    for tax, cs in facts.items():
        for c, body in cs.items():
            if tax == "dei" or not UMSATZ.search(c):
                continue
            for u, l in ((body or {}).get("units") or {}).items():
                j, q, letzte = 0, 0, None
                for f in l:
                    if not f.get("start") or not f.get("end") or f["end"] < ab:
                        continue
                    d = (date.fromisoformat(f["end"]) - date.fromisoformat(f["start"])).days
                    j, q = j + (350 <= d <= 380), q + (70 <= d <= 125)
                    if letzte is None or f["end"] > letzte[0]:
                        letzte = (f["end"], f["val"])
                if letzte:
                    out[f"{tax}:{c}:{u}"] = [j, q, *letzte]
    return out


def main():
    ap = argparse.ArgumentParser()
    for x in ("--companyfacts", "--out"):
        ap.add_argument(x, required=True)
    ap.add_argument("--fsds", default="")
    a = ap.parse_args()
    titel, ab, aus = ohne_score(), (date.today() - timedelta(800)).isoformat(), {}
    zusatz = fsds.load_supplement([x for x in a.fsds.split(",") if x], [c for c in titel.values() if c])
    with zipfile.ZipFile(a.companyfacts) as z:
        da = set(z.namelist())
        for t, c in sorted(titel.items()):
            if not c:
                aus[t] = {"cik": None}
                continue
            facts = json.loads(z.read(f"CIK{c}.json")).get("facts") or {} if f"CIK{c}.json" in da else {}
            voll, deck = set(), set()
            for tax, cs in facts.items():
                for body in cs.values():
                    for l in ((body or {}).get("units") or {}).values():
                        for f in l:
                            (deck if tax == "dei" else voll).add(f.get("accn"))
            m = zusatz.get(c) or {}
            nur2 = {k: [v.form, v.filed, len(v.values), k in deck] for k, v in m.items() if k not in voll}
            f2 = {}
            for k in nur2:
                for tax, con, unit, e in m[k].entries():
                    f2.setdefault(tax, {}).setdefault(con, {"units": {}})["units"].setdefault(unit, []).append(e)
            aus[t] = {"cik": c, "archiv": f"CIK{c}.json" in da, "monatsende": fsds.month_end_calendar({"facts": facts}), "nurZweiteQuelle": nur2, "posten": posten(facts, ab), "postenZweiteQuelle": posten(f2, ab)}
    Path(a.out).write_text(json.dumps({"schema": "vu-luecke-quelle-1", "stand": date.today().isoformat(), "aktien": aus}, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"aktien": len(aus), "ohneNummer": sum(v["cik"] is None for v in aus.values()), "nichtImArchiv": sum(v.get("archiv") is False for v in aus.values()), "nurZweiteQuelle": sum(bool(v.get("nurZweiteQuelle")) for v in aus.values())}))


if __name__ == "__main__":
    main()
