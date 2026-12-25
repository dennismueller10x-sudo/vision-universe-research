#!/usr/bin/env python3
"""Sperre vor dem Veröffentlichen der Hedgefonds-Daten (content.yml, Job hedgefonds).

Vergleicht den neuen Stand in hedgefonds/data mit dem zuletzt committeten (git HEAD). Fällt der Bestand stark (weniger als 70 % der
Fonds, Institutionen oder kuratierten Investoren), endet der Lauf rot und nichts wird committet: Der letzte gute Stand bleibt stehen.
Anlass: Am 07.12.2026 verschwanden 920 Fonds still, weil der SEC-Sammeldatensatz nicht ladbar war.
Ein gewollter Rückgang braucht HEDGEFONDS_RUECKGANG_OK=1.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
FILES = {"overview": "hedgefonds/data/hedgefonds.json", "universe": "hedgefonds/data/universe.json"}
MIN_SHARE = 0.7


def counts(overview, universe):
    funds = (overview or {}).get("funds") or []
    return {"weitere Fonds": len((universe or {}).get("funds") or []),
            "Star-Investoren": sum(1 for f in funds if f.get("category") == "Investoren"),
            "Institutionen": sum(1 for f in funds if f.get("category") == "Institutionen")}


def problems(old, new, min_share=MIN_SHARE):
    """Liste der Rückgänge unter min_share; leer = veröffentlichen erlaubt."""
    return [f"{k}: {old[k]} -> {new.get(k, 0)}" for k in old if old[k] and new.get(k, 0) < old[k] * min_share]


def committed(path):
    r = subprocess.run(["git", "show", f"HEAD:{path}"], cwd=ROOT, capture_output=True, check=False)
    return json.loads(r.stdout) if r.returncode == 0 else None


def main():
    old = counts(*(committed(p) for p in FILES.values()))
    new = counts(*(json.loads((ROOT / p).read_text(encoding="utf-8")) for p in FILES.values()))
    print("Bestand:", ", ".join(f"{k} {old[k]} -> {new[k]}" for k in new))
    if not new["weitere Fonds"]:
        print("::error title=Hedgefonds unvollständig::Der SEC-Sammeldatensatz fehlt, es stehen nur die Star-Investoren in den Daten.")
    bad = problems(old, new)
    if bad and os.environ.get("HEDGEFONDS_RUECKGANG_OK") != "1":
        print("::error title=Hedgefonds nicht veröffentlicht::Starker Rückgang, letzter Stand bleibt: " + "; ".join(bad))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
