"""Grosssuche Berichte, Teil 1: Veraenderungen in den Quartalszahlen, so wie sie am Einreichungstag bekannt waren.
Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md.

  python3 scripts/research/gross/quartale.py --companyfacts companyfacts.zip --fund-index index.json --out quartale.json [--workers 4]

Je Firma und Einreichungstag (10-Q, 10-K) ein Satz Merkmale. Benutzt wird nur, was bis zu diesem Tag eingereicht war, und je
Zeitraum der ZUERST eingereichte Wert. Fehlt ein einzelnes Quartal (viertes Quartal, Kapitalfluss), entsteht es als Differenz zweier
aufgelaufener Werte mit gleichem Beginn. Schreibt nur --out.
"""
import argparse
import json
import math
import statistics
import sys
import zipfile
from bisect import bisect_right
from concurrent.futures import ProcessPoolExecutor
from datetime import date
from pathlib import Path

FORMS = {"10-Q", "10-K", "10-Q/A", "10-K/A", "10-KT", "10-K405"}
DAUER = {
    "rev": ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "SalesRevenueGoodsNet", "SalesRevenueServicesNet", "RevenuesNetOfInterestExpense"],
    "gp": ["GrossProfit"], "op": ["OperatingIncomeLoss"], "ni": ["NetIncomeLoss", "ProfitLoss"],
    "ocf": ["NetCashProvidedByUsedInOperatingActivities", "NetCashProvidedByUsedInOperatingActivitiesContinuingOperations"],
    "capex": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets"],
    "rnd": ["ResearchAndDevelopmentExpense"], "sbc": ["ShareBasedCompensation"], "buy": ["PaymentsForRepurchaseOfCommonStock"],
}
EPS = ["EarningsPerShareDiluted", "EarningsPerShareBasic"]
AKTIEN = ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfSharesOutstandingBasic"]
BESTAND = {
    "inv": ["InventoryNet"], "rec": ["AccountsReceivableNetCurrent", "ReceivablesNetCurrent"],
    "def": ["ContractWithCustomerLiabilityCurrent", "ContractWithCustomerLiability", "DeferredRevenueCurrent"],
    "rpo": ["RevenueRemainingPerformanceObligation"], "debt": ["LongTermDebtNoncurrent", "LongTermDebt"],
    "cash": ["CashAndCashEquivalentsAtCarryingValue"], "assets": ["Assets"],
}
# Reihenfolge der Merkmale in der Ausgabe
MERKMALE = ["umsatz", "umsatzSchub", "umsatzSchub4", "schubSerie", "umsatzWende", "rekordUmsatz", "umsatzUeberraschung", "epsUeberraschung", "bruttoDelta", "opDelta", "opDeltaSchub",
            "nettoDelta", "opHebel", "gewinnWende", "ersterGewinn", "fcfWende", "fcfDelta", "opSerie", "auftragsbestand", "auftragVorUmsatz", "vorauszahlung", "vorauszahlungVorUmsatz",
            "lagerVorUmsatz", "forderungVorUmsatz", "investition", "investitionQuote", "forschung", "forschungQuoteDelta", "aktienDelta", "schuldenDelta", "kasseDelta", "sbcQuote",
            "saubererGewinn", "gewinnwachstum", "ttmUmsatz1", "ttmUmsatz2", "ttmOp1", "regel40"]


def tag(s):
    return date.fromisoformat(s).toordinal()


def fakten(gaap, concept, unit):
    out = {}
    for f in (gaap.get(concept) or {}).get("units", {}).get(unit) or []:
        if f.get("form") not in FORMS or not f.get("end") or not f.get("filed") or not isinstance(f.get("val"), (int, float)):
            continue
        k = (f.get("start"), f["end"])
        if k not in out or f["filed"] < out[k][0]:
            out[k] = (f["filed"], float(f["val"]))
    return out


def quartale(fk, summierbar=True):
    """{Ende (Ordinal): [(eingereicht, Wert), ...]}: direkte Quartale, sonst Differenz zweier Werte mit gleichem Beginn."""
    q, je = {}, {}
    for (s, e), (f, v) in fk.items():
        if not s:
            continue
        a, b = tag(s), tag(e)
        d = b - a
        if 80 <= d <= 100:
            q.setdefault(b, []).append((f, v))
        if summierbar and 80 <= d <= 380:
            je.setdefault(a, []).append((b, f, v))
    if summierbar:
        for rows in je.values():
            rows.sort()
            for (b0, f0, v0), (b1, f1, v1) in zip(rows, rows[1:]):
                if 80 <= b1 - b0 <= 100 and b1 not in q:
                    q[b1] = [(max(f0, f1), v1 - v0)]
    return q


def bestaende(fk):
    q = {}
    for (s, e), (f, v) in fk.items():
        if not s:
            q.setdefault(tag(e), []).append((f, v))
    return q


def misch(teile):
    """Mehrere Konzepte: je Ende alle (eingereicht, Wert)."""
    out = {}
    for rang, t in enumerate(teile):
        for e, l in t.items():
            out.setdefault(e, []).extend((f, v, rang) for f, v in l)
    return out


class Reihe:
    """Reihe, wie sie an einem Tag sichtbar war."""

    def __init__(self, roh, groesster=False):
        self.roh, self.groesster = roh, groesster

    def am(self, stand):
        out = {}
        for e, l in self.roh.items():
            s = [x for x in l if x[0] <= stand]
            if s:
                out[e] = max(x[1] for x in s) if self.groesster else min(s, key=lambda x: (x[2], x[0]))[1]
        self.sicht, self.enden = out, sorted(out)
        return self

    def nahe(self, ziel, tol):
        i = bisect_right(self.enden, ziel + tol) - 1
        best = None
        while i >= 0 and self.enden[i] >= ziel - tol:
            if best is None or abs(self.enden[i] - ziel) < abs(best - ziel):
                best = self.enden[i]
            i -= 1
        return None if best is None else self.sicht[best]

    def q(self, ende, zurueck=0):
        """Wert des Quartals, das `zurueck` Quartale vor `ende` liegt."""
        return self.nahe(ende - round(91.3 * zurueck), 6 if zurueck == 0 else 14)

    def ttm(self, ende, zurueck=0):
        v = [self.q(ende, zurueck + k) for k in range(4)]
        return None if any(x is None for x in v) else sum(v)


def wachstum(a, b):
    return a / b - 1 if a is not None and b is not None and b > 0 and a >= 0 else None


def diff(a, b):
    return a - b if a is not None and b is not None else None


def quote(a, b):
    return a / b if a is not None and b is not None and b > 0 else None


def ueberraschung(r, ende):
    """(Wert minus Vorjahresquartal) / Streuung der letzten bis 8 solchen Differenzen davor (mindestens 4)."""
    d = [diff(r.q(ende, k), r.q(ende, k + 4)) for k in range(9)]
    alt = [x for x in d[1:] if x is not None]
    if d[0] is None or len(alt) < 4:
        return None
    sd = statistics.stdev(alt)
    return max(-20.0, min(20.0, d[0] / sd)) if sd > 0 else None


def merkmale(R, ende):
    r, gp, op, ni, ocf, capex, rnd, sbc = (R[k] for k in ("rev", "gp", "op", "ni", "ocf", "capex", "rnd", "sbc"))
    g = [wachstum(r.q(ende, k), r.q(ende, k + 4)) for k in range(9)]
    schub = [diff(g[k], g[k + 1]) for k in range(8)]
    vor4 = [x for x in g[1:5] if x is not None]
    serie = 0
    for x in schub:
        if x is None or x <= 0:
            break
        serie += 1
    mg = lambda z, k: quote(z.q(ende, k), r.q(ende, k))  # noqa: E731
    bd, od, nd = (diff(mg(z, 0), mg(z, 4)) for z in (gp, op, ni))
    od1 = diff(mg(op, 1), mg(op, 5))
    opserie = 0
    for k in range(8):
        x = diff(op.q(ende, k), op.q(ende, k + 4))
        if x is None or x <= 0:
            break
        opserie += 1
    t0, t1, t2 = (r.ttm(ende, k) for k in (0, 4, 8))
    n0, n1 = ni.ttm(ende), ni.ttm(ende, 4)
    o0, o1 = op.ttm(ende), op.ttm(ende, 4)
    fcf = lambda k: (lambda a, b: a - b if a is not None and b is not None else None)(ocf.ttm(ende, k), capex.ttm(ende, k))  # noqa: E731
    f0, f1 = fcf(0), fcf(4)
    niq = [ni.q(ende, k) for k in range(5)]
    ttmalt = [r.ttm(ende, k) for k in range(1, 13)]
    ttmalt = [x for x in ttmalt if x is not None]
    b = lambda z, k=0: R[z].nahe(ende - round(91.3 * k), 6 if k == 0 else 14)  # noqa: E731
    wb = lambda z: wachstum(b(z), b(z, 4)) if (b(z, 4) or 0) > 0 else None  # noqa: E731
    a0, a1 = R["akt"].q(ende), R["akt"].q(ende, 4)
    akt = wachstum(a0, a1)
    lz = lambda x: None if x is None or x <= 0 else math.log(x)  # noqa: E731
    out = {
        "umsatz": g[0], "umsatzSchub": schub[0], "umsatzSchub4": g[0] - sum(vor4) / len(vor4) if g[0] is not None and len(vor4) >= 3 else None,
        "schubSerie": serie if schub[0] is not None else None,
        "umsatzWende": None if g[0] is None or g[1] is None or g[2] is None else int(g[0] > 0 and g[1] <= 0 or g[0] > 0 and g[2] <= 0),
        "rekordUmsatz": None if t0 is None or len(ttmalt) < 4 else int(t0 > max(ttmalt)),
        "umsatzUeberraschung": ueberraschung(r, ende), "epsUeberraschung": ueberraschung(R["eps"], ende),
        "bruttoDelta": bd, "opDelta": od, "opDeltaSchub": diff(od, od1), "nettoDelta": nd,
        "opHebel": quote(diff(op.q(ende), op.q(ende, 4)), r.q(ende, 4)),
        "gewinnWende": None if n0 is None or n1 is None else int(n0 > 0 >= n1),
        "ersterGewinn": None if any(x is None for x in niq) else int(niq[0] > 0 and all(x <= 0 for x in niq[1:])),
        "fcfWende": None if f0 is None or f1 is None else int(f0 > 0 >= f1), "fcfDelta": quote(diff(f0, f1), t1),
        "opSerie": opserie if diff(op.q(ende), op.q(ende, 4)) is not None else None,
        "auftragsbestand": wb("rpo"), "auftragVorUmsatz": diff(wb("rpo"), g[0]), "vorauszahlung": wb("def"), "vorauszahlungVorUmsatz": diff(wb("def"), g[0]),
        "lagerVorUmsatz": diff(wb("inv"), g[0]), "forderungVorUmsatz": diff(wb("rec"), g[0]),
        "investition": wachstum(capex.ttm(ende), capex.ttm(ende, 4)), "investitionQuote": quote(capex.ttm(ende), t0),
        "forschung": wachstum(rnd.ttm(ende), rnd.ttm(ende, 4)), "forschungQuoteDelta": diff(quote(rnd.ttm(ende), t0), quote(rnd.ttm(ende, 4), t1)),
        "aktienDelta": akt if akt is not None and abs(akt) < 0.35 else None,
        "schuldenDelta": quote(diff(b("debt"), b("debt", 4)), b("assets", 4)), "kasseDelta": quote(diff(b("cash"), b("cash", 4)), b("assets", 4)),
        "sbcQuote": quote(sbc.ttm(ende), t0), "saubererGewinn": quote(diff(ocf.ttm(ende), n0), b("assets")),
        "gewinnwachstum": wachstum(n0, n1), "ttmUmsatz1": diff(lz(t0), lz(t1)), "ttmUmsatz2": diff(lz(t0), lz(t2)), "ttmOp1": quote(diff(o0, o1), t1),
        "regel40": None if g[0] is None or quote(f0, t0) is None or g[0] > 3 else g[0] + max(-1.5, min(1.5, quote(f0, t0))),
    }
    return [None if out[k] is None or not math.isfinite(out[k]) else round(out[k], 5) for k in MERKMALE]


def firma(facts):
    gaap = facts.get("us-gaap") or {}
    R = {k: Reihe(misch([quartale(fakten(gaap, c, "USD")) for c in cs]), groesster=k == "rev") for k, cs in DAUER.items()}
    R["eps"] = Reihe(misch([quartale(fakten(gaap, c, "USD/shares")) for c in EPS]))
    R["akt"] = Reihe(misch([quartale(fakten(gaap, c, "shares"), summierbar=False) for c in AKTIEN]))
    for k, cs in BESTAND.items():
        R[k] = Reihe(misch([bestaende(fakten(gaap, c, "USD")) for c in cs]))
    tage = sorted({x[0] for k in ("rev", "ni") for l in R[k].roh.values() for x in l})
    out, letzte = [], 0
    for t in tage:
        for z in R.values():
            z.am(t)
        enden = R["rev"].enden or R["ni"].enden
        if not enden:
            continue
        # Nur ein neues Quartal zaehlt, und nur zeitnah gemeldet (hoechstens 150 Tage nach Quartalsende).
        ende = max(enden[-1], R["ni"].enden[-1] if R["ni"].enden else 0)
        if ende <= letzte or not 0 <= tag(t) - ende <= 150:
            continue
        letzte = ende
        m = merkmale(R, ende)
        if sum(x is not None for x in m) >= 3:
            out.append([t, date.fromordinal(ende).isoformat(), *m])
    return out


_Z = None


def _start(pfad):
    global _Z
    _Z = zipfile.ZipFile(pfad)


def _eine(name):
    try:
        return name[3:13], firma(json.loads(_Z.read(name)).get("facts") or {})
    except Exception as x:  # noqa: BLE001 - eine unlesbare Firma darf den Lauf nicht stoppen
        return name[3:13], type(x).__name__


def main(argv=None):
    ap = argparse.ArgumentParser()
    for x in ("--companyfacts", "--fund-index", "--out"):
        ap.add_argument(x, required=True)
    ap.add_argument("--workers", type=int, default=4)
    a = ap.parse_args(argv)
    if Path(a.out).resolve().is_relative_to(Path(__file__).resolve().parents[3]):
        sys.exit("OUT_INSIDE_REPOSITORY")
    ciks = {str(c).zfill(10) for c in json.loads(Path(a.fund_index).read_text(encoding="utf-8"))["issuers"]}
    with zipfile.ZipFile(a.companyfacts) as z:
        namen = [n for n in z.namelist() if n.startswith("CIK") and n[3:13] in ciks]
    firmen, fehler = {}, {}
    with ProcessPoolExecutor(a.workers, initializer=_start, initargs=(a.companyfacts,)) as p:
        for cik, ev in p.map(_eine, namen, chunksize=16):
            if isinstance(ev, str):
                fehler[ev] = fehler.get(ev, 0) + 1
            elif ev:
                firmen[cik] = ev
    Path(a.out).write_text(json.dumps({"schema": "vu-quartale-1", "merkmale": MERKMALE, "firmen": firmen}, separators=(",", ":")), encoding="utf-8")
    belegt = {m: 0 for m in MERKMALE}
    for ev in firmen.values():
        for r in ev:
            for i, m in enumerate(MERKMALE):
                belegt[m] += r[i + 2] is not None
    n = sum(len(v) for v in firmen.values())
    print(json.dumps({"firmen": len(firmen), "gelesen": len(namen), "meldungen": n, "fehler": fehler, "deckung": {k: round(v / max(1, n), 2) for k, v in belegt.items()}}))


if __name__ == "__main__":
    main()
