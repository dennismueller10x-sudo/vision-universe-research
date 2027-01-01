"""Grosssuche Berichte, Teil 1: Veraenderungen in den Quartalszahlen, so wie sie am Einreichungstag bekannt waren.
Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md.

  python3 scripts/research/gross/quartale.py --companyfacts companyfacts.zip --fund-index index.json --out quartale.json [--workers 4]

Je Firma und Einreichungstag (10-Q, 10-K) ein Satz Merkmale. Benutzt wird nur, was bis zu diesem Tag eingereicht war, und je
Zeitraum der ZUERST eingereichte Wert. Fehlt ein einzelnes Quartal (viertes Quartal, Kapitalfluss), entsteht es als Differenz zweier
aufgelaufener Werte mit gleichem Beginn. Schreibt nur --out.

--erweitert (nur fuer die breite Tafel des Berichts-Scores, Folgetest V): Firmen, die nach dem Verfahren oben heute keinen Jahresvergleich haben,
bekommen einen zweiten Versuch: Quartale von 10 bis 18 Wochen, Zinsertrag und Provisionen statt Umsatz bei Banken, Ergebnis vor Steuern statt
Betriebsgewinn, und Jahresberichte auslaendischer Firmen (20-F, 40-F, auch IFRS, je Firma eine Waehrung). Alle anderen Firmen bleiben Zeichen fuer
Zeichen gleich. Zeilen aus Jahresberichten tragen am Ende die Marke "J" (gelten laenger, tafel.mjs#meldung).

--ergaenzt (Nachtrag X): Verfahren der Haupttafel, aber mit --fsds und --nachfolger; eine Meldung ohne Umsatz (gemeinsame Meldung mehrerer
Gesellschaften, etwa Duke oder NextEra) zaehlt dabei nicht, weil sie den Vergleich verfaelschen wuerde.
--fsds a.zip,b.zip (nur mit --erweitert oder --ergaenzt, Nachtrag W): Meldungen, von denen companyfacts nichts enthaelt, kommen aus der zweiten SEC-Veroeffentlichung
(scripts/quant/sec/fsds.py; ersetzt nie einen Wert). --nachfolger sec-successor-issuers.json: Zahlen der Vorgaenger-CIK dazu (Exxon).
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

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from quant.sec import fsds  # noqa: E402
from quant.sec.consumer import merge_company_facts  # noqa: E402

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
JAHRESFORM = {"20-F", "20-F/A", "40-F", "40-F/A", "10-K", "10-K/A", "10-KT", "10-K405"}
ERSATZ_UMSATZ = ["RevenuesNetOfInterestExpense", "RealEstateRevenueNet", "HealthCareOrganizationRevenue", "OilAndGasRevenue", "RegulatedAndUnregulatedOperatingRevenue", "ElectricUtilityRevenue",
                 "PremiumsEarnedNet", "GrossInvestmentIncomeOperating", "InvestmentIncomeInterestAndDividend", "OperatingLeasesIncomeStatementLeaseRevenue"]
# Nachtrag Y, nur wenn alle Versuche davor ohne Jahresvergleich bleiben: oberste Ertragszeile weiterer Branchen (Gasversorger, Investmentbanken, Hypothekenfonds).
ERSATZ_Y = ["RegulatedOperatingRevenue", "InvestmentBankingRevenue", "InterestAndDividendIncomeOperating", "InterestIncomeOperating"]
IFRS_Y = ["RevenueAndOperatingIncome", "RevenueFromSaleOfGoods", "RevenueFromRenderingOfServices", "RevenueFromRenderingOfTransportServices", "RevenueFromSaleOfGold", "InsuranceRevenue"]
IFRS_BANK = ["InterestRevenueExpense", "RevenueFromInterest"]  # nur bei Firmen mit Kundenkrediten oder -einlagen; sonst sind es Zinsen auf die eigene Kasse
BANKBILANZ = ["LoansAndAdvancesToCustomers", "DepositsFromCustomers"]
VOR_STEUERN = ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments"]
IFRS = {
    "rev": ["Revenue", "RevenueFromContractsWithCustomers"], "gp": ["GrossProfit"], "op": ["ProfitLossFromOperatingActivities", "ProfitLossBeforeTax"], "ni": ["ProfitLossAttributableToOwnersOfParent", "ProfitLoss"],
    "ocf": ["CashFlowsFromUsedInOperatingActivities"], "capex": ["PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities"], "rnd": ["ResearchAndDevelopmentExpense"], "sbc": ["AdjustmentsForSharebasedPayments"],
    "inv": ["Inventories"], "rec": ["CurrentTradeReceivables", "TradeAndOtherCurrentReceivables"], "def": ["CurrentContractLiabilities", "ContractLiabilities"], "rpo": [], "debt": ["LongtermBorrowings"], "cash": ["CashAndCashEquivalents"], "assets": ["Assets"],
}
# Reihenfolge der Merkmale in der Ausgabe
MERKMALE = ["umsatz", "umsatzSchub", "umsatzSchub4", "schubSerie", "umsatzWende", "rekordUmsatz", "umsatzUeberraschung", "epsUeberraschung", "bruttoDelta", "opDelta", "opDeltaSchub",
            "nettoDelta", "opHebel", "gewinnWende", "ersterGewinn", "fcfWende", "fcfDelta", "opSerie", "auftragsbestand", "auftragVorUmsatz", "vorauszahlung", "vorauszahlungVorUmsatz",
            "lagerVorUmsatz", "forderungVorUmsatz", "investition", "investitionQuote", "forschung", "forschungQuoteDelta", "aktienDelta", "schuldenDelta", "kasseDelta", "sbcQuote",
            "saubererGewinn", "gewinnwachstum", "ttmUmsatz1", "ttmUmsatz2", "ttmOp1", "regel40"]


def tag(s):
    return date.fromisoformat(s).toordinal()


def fakten(gaap, concept, unit, formen=FORMS):
    out = {}
    for f in (gaap.get(concept) or {}).get("units", {}).get(unit) or []:
        if f.get("form") not in formen or not f.get("end") or not f.get("filed") or not isinstance(f.get("val"), (int, float)):
            continue
        k = (f.get("start"), f["end"])
        if k not in out or f["filed"] < out[k][0]:
            out[k] = (f["filed"], float(f["val"]))
    return out


def quartale(fk, summierbar=True, kurz=80, lang=100):
    """{Ende (Ordinal): [(eingereicht, Wert), ...]}: direkte Quartale, sonst Differenz zweier Werte mit gleichem Beginn."""
    q, je = {}, {}
    for (s, e), (f, v) in fk.items():
        if not s:
            continue
        a, b = tag(s), tag(e)
        d = b - a
        if kurz <= d <= lang:
            q.setdefault(b, []).append((f, v))
        if summierbar and kurz <= d <= 380:
            je.setdefault(a, []).append((b, f, v))
    if summierbar:
        for rows in je.values():
            rows.sort()
            for (b0, f0, v0), (b1, f1, v1) in zip(rows, rows[1:]):
                if kurz <= b1 - b0 <= lang and b1 not in q:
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

    def __init__(self, roh, groesster=False, tol=14):
        self.roh, self.groesster, self.tol = roh, groesster, tol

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
        return self.nahe(ende - round(91.3 * zurueck), 6 if zurueck == 0 else self.tol)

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


def summe(a, b):
    """Zwei Reihen je Ende addiert; sichtbar, sobald beide gemeldet sind."""
    return {e: [(max(a[e][0][0], b[e][0][0]), a[e][0][1] + b[e][0][1])] for e in a.keys() & b.keys()}


def juengst(q, ende, tage=800):
    """Zahl der Zeitraeume in den letzten `tage` vor `ende`."""
    return sum(e > ende - tage for e in q)


def firma(facts, zweiter_versuch=False, dritter=False):
    gaap = facts.get("us-gaap") or {}
    q = (lambda c: quartale(fakten(gaap, c, "USD"), kurz=70, lang=125)) if zweiter_versuch else (lambda c: quartale(fakten(gaap, c, "USD")))
    R = {k: Reihe(misch([q(c) for c in cs]), groesster=k == "rev", tol=24 if zweiter_versuch else 14) for k, cs in DAUER.items()}
    if zweiter_versuch:
        n = len(R["ni"].roh)
        if len(R["rev"].roh) < 0.6 * n:
            wahl = [summe(q("InterestIncomeExpenseNet"), q("NoninterestIncome"))] + [q(c) for c in ERSATZ_UMSATZ]
            R["rev"] = Reihe(misch([max(wahl + [{e: [x[:2] for x in l] for e, l in R["rev"].roh.items()}], key=len)]), tol=24)
        if dritter and R["ni"].roh:
            # Alte Umsatzreihen verdecken, dass der Posten spaeter wechselte (Xcel 2019): gezaehlt werden nur die letzten gut zwei Jahre.
            bis = max(R["ni"].roh)
            soll, ohne = juengst(R["ni"].roh, bis), lambda x: {e: [y[:2] for y in l] for e, l in x.items()}  # noqa: E731
            if juengst(R["rev"].roh, bis) < 0.6 * soll:
                wahl = [summe(q("InterestIncomeExpenseNet"), q("NoninterestIncome"))] + [q(c) for c in DAUER["rev"] + ERSATZ_UMSATZ + ERSATZ_Y]
                R["rev"] = Reihe(misch([max([ohne(R["rev"].roh)] + wahl, key=lambda x: juengst(x, bis))]), tol=24)
        if len(R["op"].roh) < 0.6 * n:
            R["op"] = Reihe(misch([max([q(c) for c in VOR_STEUERN], key=len)]), tol=24)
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


def jahre(facts, dritter=False):
    """Ein Satz je Jahresbericht (20-F, 40-F, 10-K): Jahr gegen Vorjahr. Gleiche Merkmale, soweit ein Jahresbericht sie hergibt."""
    beste = None
    for name, plan in (("ifrs-full", IFRS), ("us-gaap", {**DAUER, **BESTAND})):
        tax = facts.get(name) or {}
        je, bis = {}, {}
        for c in plan["rev"] + plan["ni"]:
            for w, l in ((tax.get(c) or {}).get("units") or {}).items():
                if len(w) == 3:
                    je[w] = je.get(w, 0) + sum(f.get("form") in JAHRESFORM for f in l)
                    bis[w] = max([bis.get(w, "")] + [f["end"] for f in l if f.get("form") in JAHRESFORM and f.get("end")])
        # Dritter Versuch: Waehrung und Regelwerk des juengsten Berichts (Genmab und Nebius wechselten in den Dollar), sonst die mit den meisten Zahlen.
        guete = (lambda w: (bis[w], je[w])) if dritter else (lambda w: (je[w],))  # noqa: E731
        if je and (beste is None or max(map(guete, je)) > beste[4]):
            w = max(sorted(je), key=guete)
            beste = (je[w], tax, plan, w, guete(w))
    if not beste or not beste[0]:
        return []
    _, tax, plan, w, _ = beste
    dauer = lambda c: {e: l for e, l in _jahreswerte(fakten(tax, c, w, JAHRESFORM)).items()}  # noqa: E731
    R = {k: Reihe(misch([dauer(c) if k in DAUER else bestaende(fakten(tax, c, w, JAHRESFORM)) for c in cs]), groesster=k == "rev") for k, cs in plan.items()}
    if dritter and plan is IFRS and R["ni"].roh and juengst(R["rev"].roh, max(R["ni"].roh), 400) < 1:
        bank = any(f["end"] > date.fromordinal(max(R["ni"].roh) - 800).isoformat() for c in BANKBILANZ for l in ((tax.get(c) or {}).get("units") or {}).values() for f in l)
        wahl = [dauer(c) for c in IFRS_Y[:1] + (IFRS_BANK if bank else []) + IFRS_Y[1:]]
        R["rev"] = Reihe(misch([max(wahl, key=lambda x: juengst(x, max(R["ni"].roh)) >= 2)]))  # die erste Zeile mit zwei aktuellen Jahren
    tage = sorted({x[0] for k in ("rev", "ni") for l in R[k].roh.values() for x in l})
    out, letzte = [], 0
    for t in tage:
        for z in R.values():
            z.am(t)
        enden = R["rev"].enden or R["ni"].enden
        if not enden or enden[-1] <= letzte or not 0 <= tag(t) - enden[-1] <= 270:
            continue
        ende = letzte = enden[-1]
        v = lambda z, k=0: R[z].nahe(ende - round(365.25 * k), 6 if k == 0 else 25) if z in R else None  # noqa: E731
        r, op, ni = ([v(z, k) for k in range(4)] for z in ("rev", "op", "ni"))
        mg = lambda z, k: quote(v(z, k), r[k])  # noqa: E731
        fcf = [diff(v("ocf", k), v("capex", k)) for k in range(2)]
        g0, g1 = wachstum(r[0], r[1]), wachstum(r[1], r[2])
        wb = lambda z: wachstum(v(z), v(z, 1)) if (v(z, 1) or 0) > 0 else None  # noqa: E731
        lz = lambda x: None if x is None or x <= 0 else math.log(x)  # noqa: E731
        alt = [x for x in r[1:] if x is not None]
        o = {
            "umsatz": g0, "umsatzSchub": diff(g0, g1), "umsatzWende": None if g0 is None or g1 is None else int(g0 > 0 >= g1), "rekordUmsatz": None if r[0] is None or len(alt) < 2 else int(r[0] > max(alt)),
            "bruttoDelta": diff(mg("gp", 0), mg("gp", 1)), "opDelta": diff(mg("op", 0), mg("op", 1)), "nettoDelta": diff(mg("ni", 0), mg("ni", 1)), "opHebel": quote(diff(op[0], op[1]), r[1]),
            "gewinnWende": None if ni[0] is None or ni[1] is None else int(ni[0] > 0 >= ni[1]), "fcfWende": None if None in fcf else int(fcf[0] > 0 >= fcf[1]), "fcfDelta": quote(diff(*fcf), r[1]),
            "vorauszahlung": wb("def"), "vorauszahlungVorUmsatz": diff(wb("def"), g0), "lagerVorUmsatz": diff(wb("inv"), g0), "forderungVorUmsatz": diff(wb("rec"), g0),
            "investition": wachstum(v("capex"), v("capex", 1)), "investitionQuote": quote(v("capex"), r[0]), "forschung": wachstum(v("rnd"), v("rnd", 1)), "forschungQuoteDelta": diff(mg("rnd", 0), mg("rnd", 1)),
            "schuldenDelta": quote(diff(v("debt"), v("debt", 1)), v("assets", 1)), "kasseDelta": quote(diff(v("cash"), v("cash", 1)), v("assets", 1)), "sbcQuote": mg("sbc", 0),
            "saubererGewinn": quote(diff(v("ocf"), ni[0]), v("assets")), "gewinnwachstum": wachstum(ni[0], ni[1]), "ttmUmsatz1": diff(lz(r[0]), lz(r[1])), "ttmUmsatz2": diff(lz(r[0]), lz(r[2])), "ttmOp1": quote(diff(op[0], op[1]), r[1]),
            "regel40": None if g0 is None or quote(fcf[0], r[0]) is None or g0 > 3 else g0 + max(-1.5, min(1.5, quote(fcf[0], r[0]))),
        }
        m = [None if o.get(k) is None or not math.isfinite(o[k]) else round(o[k], 5) for k in MERKMALE]
        if sum(x is not None for x in m) >= 3:
            out.append([t, date.fromordinal(ende).isoformat(), *m, "J"])
    return out


def _jahreswerte(fk):
    q = {}
    for (s, e), (f, v) in fk.items():
        if s and 350 <= tag(e) - tag(s) <= 380:
            q.setdefault(tag(e), []).append((f, v))
    return q


def vergleich(ev):
    """Hat die juengste Meldung einen Jahresvergleich (Umsatz oder Betriebsgewinn)?"""
    return bool(ev) and any(ev[-1][2 + MERKMALE.index(k)] is not None for k in ("ttmUmsatz1", "ttmOp1"))


def erweitert(facts):
    a = firma(facts)
    frisch = lambda ev: bool(ev) and tag(ev[-1][0]) > date.today().toordinal() - 400  # noqa: E731
    if vergleich(a) and frisch(a):
        return a
    b = firma(facts, zweiter_versuch=True)
    if not (vergleich(b) and frisch(b)):
        b = firma(facts, zweiter_versuch=True, dritter=True)
    if not (vergleich(b) and frisch(b)):
        b = a
    j = jahre(facts)
    if not (vergleich(j) and frisch(j)):
        k = jahre(facts, dritter=True)
        j = k if vergleich(k) and frisch(k) else j
    if vergleich(b) and frisch(b):
        return [z for z in j if z[0] < b[0][0]] + b
    if vergleich(a):  # frueher Quartale, heute nur noch Jahresberichte (oder gar nichts mehr)
        return a + [z for z in j if z[0] > a[-1][0]] if frisch(j) else a
    return j if vergleich(j) else a


def umsatzposten():
    return {("us-gaap", c) for c in DAUER["rev"] + ERSATZ_UMSATZ + ERSATZ_Y + ["InterestIncomeExpenseNet"]} | {("ifrs-full", c) for c in IFRS["rev"] + IFRS_Y + IFRS_BANK}


def ohne_halbe(roh, zusatz):
    """Nachtrag Y: Kennt die Sammeldatei von einer Meldung weder Umsatz noch Gewinn (nur Deckblatt oder Einzelwerte, TSMC und Infosys 2025/26) und die zweite
    Quelle den Umsatz, zaehlt die Meldung als fehlend: ihre Reste gehen, damit sie im Ganzen aus der zweiten Quelle kommt."""
    wichtig = umsatzposten() | {("us-gaap", c) for c in DAUER["ni"]} | {("ifrs-full", c) for c in IFRS["ni"]}
    halb = {k for k, m in zusatz.items() if any((v[0], v[1]) in umsatzposten() for v in m.values)}
    facts = roh.get("facts") or {}
    for x, c in wichtig:
        for l in ((facts.get(x, {}).get(c) or {}).get("units") or {}).values():
            halb -= {f.get("accn") for f in l}
    if not halb:
        return roh
    return {**roh, "facts": {x: {c: {**b, "units": {u: [f for f in l if f.get("accn") not in halb] for u, l in (b.get("units") or {}).items()}} for c, b in cs.items()} for x, cs in facts.items()}}


def konzepte():
    """Alle Posten, die oben gelesen werden: (Taxonomie, Name)."""
    plan = [c for d in (DAUER, BESTAND) for cs in d.values() for c in cs] + EPS + AKTIEN + ERSATZ_UMSATZ + ERSATZ_Y + VOR_STEUERN + ["InterestIncomeExpenseNet", "NoninterestIncome"]
    return {("us-gaap", c) for c in plan} | {("ifrs-full", c) for cs in [*IFRS.values(), IFRS_Y, IFRS_BANK, BANKBILANZ] for c in cs}


_Z = None
_ERWEITERT = False
_ERGAENZT = False
_ZUSATZ = {}
_VORGAENGER = {}


def _start(pfad, erw=False, zusatz=None, vorgaenger=None, erg=False):
    global _Z, _ERWEITERT, _ERGAENZT, _ZUSATZ, _VORGAENGER
    _ERWEITERT, _ERGAENZT, _ZUSATZ, _VORGAENGER = erw, erg, zusatz or {}, vorgaenger or {}
    _Z = zipfile.ZipFile(pfad)


def _eine(name):
    try:
        # Eine neue Nummer ohne eigene Datei (Holding vor dem ersten Bericht) liest nur die alte.
        roh = json.loads(_Z.read(name)) if name in _Z.NameToInfo else {"facts": {}}
        a, cik = firma(roh.get("facts") or {}), name[3:13]
        if not (_ERWEITERT or _ERGAENZT):
            return cik, a, None, None
        voll, da = roh, set(_Z.NameToInfo)
        alt = [json.loads(_Z.read(f"CIK{v}.json")) for v in _VORGAENGER.get(cik, []) if f"CIK{v}.json" in da]
        if alt:
            voll = merge_company_facts(roh, alt)
        zusatz = _ZUSATZ.get(cik) or {}
        if _ERGAENZT:
            zusatz = {k: m for k, m in zusatz.items() if any(v[1] in DAUER["rev"] for v in m.values)}
        if _ERWEITERT:
            voll = ohne_halbe(voll, zusatz)
            # Wer sonst Umsatz meldet, dessen Meldung ohne Umsatz (gemeinsame Meldung mehrerer Gesellschaften) zaehlt auch hier nicht.
            if any((voll.get("facts") or {}).get(x, {}).get(c) for x, c in umsatzposten()):
                zusatz = {k: m for k, m in zusatz.items() if any((v[0], v[1]) in umsatzposten() for v in m.values)}
        voll, neu = fsds.supplement_company_facts(voll, zusatz, allow_unjudged=_ERWEITERT)
        f = voll.get("facts") or {}
        if _ERGAENZT:
            e = firma(f) if alt or neu else a
            return cik, e, None, e != a
        b = firma(f) if alt or neu else a
        e = erweitert(f)
        # Gruppe nur nach dem Verfahren: ein Quartal aus der zweiten Quelle bleibt ein normales Quartal.
        return cik, e, None if e == b else "J" if e[-1][-1] == "J" else "B", bool(alt or neu) and e != erweitert(roh.get("facts") or {})
    except Exception as x:  # noqa: BLE001 - eine unlesbare Firma darf den Lauf nicht stoppen
        return name[3:13], type(x).__name__, None, None


def main(argv=None):
    ap = argparse.ArgumentParser()
    for x in ("--companyfacts", "--fund-index", "--out"):
        ap.add_argument(x, required=True)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--erweitert", action="store_true")
    ap.add_argument("--ergaenzt", action="store_true")
    ap.add_argument("--fsds", default="")
    ap.add_argument("--nachfolger", default="")
    a = ap.parse_args(argv)
    if (a.fsds or a.nachfolger) and not (a.erweitert or a.ergaenzt) or a.erweitert and a.ergaenzt:
        sys.exit("ZWEITE_QUELLE_NUR_MIT_ERWEITERT_ODER_ERGAENZT")
    if Path(a.out).resolve().is_relative_to(Path(__file__).resolve().parents[3]):
        sys.exit("OUT_INSIDE_REPOSITORY")
    firmenliste = json.loads(Path(a.fund_index).read_text(encoding="utf-8"))["issuers"]
    ciks = {str(c).zfill(10) for c in firmenliste}
    vorgaenger = {c: v["predecessors"] for c, v in json.loads(Path(a.nachfolger).read_text(encoding="utf-8"))["successors"].items()} if a.nachfolger else {}
    # index-breit.json: neue Nummern einer Firma, die hier unter der alten laeuft (Brookfield).
    for c, v in firmenliste.items():
        if isinstance(v, dict) and v.get("weitere"):
            vorgaenger.setdefault(str(c).zfill(10), v["weitere"])
    with zipfile.ZipFile(a.companyfacts) as z:
        namen = [n for n in z.namelist() if n.startswith("CIK") and n[3:13] in ciks]
        da = set(z.namelist())
        namen += [f"CIK{c}.json" for c in sorted(vorgaenger) if c in ciks and f"CIK{c}.json" not in da and any(f"CIK{p}.json" in da for p in vorgaenger[c])]
    zusatz = fsds.load_supplement([x for x in a.fsds.split(",") if x], ciks, concepts=konzepte()) if a.fsds else {}
    firmen, fehler, gruppe, ergaenzt = {}, {}, {}, 0
    with ProcessPoolExecutor(a.workers, initializer=_start, initargs=(a.companyfacts, a.erweitert, zusatz, vorgaenger, a.ergaenzt)) as p:
        for cik, ev, g, w in p.map(_eine, namen, chunksize=16):
            if isinstance(ev, str):
                fehler[ev] = fehler.get(ev, 0) + 1
            elif ev:
                firmen[cik] = ev
                ergaenzt += bool(w)
                if g:
                    gruppe[cik] = g
    Path(a.out).write_text(json.dumps({"schema": "vu-quartale-1", "merkmale": MERKMALE, "firmen": firmen, **({"gruppe": gruppe} if a.erweitert else {})}, separators=(",", ":")), encoding="utf-8")
    belegt = {m: 0 for m in MERKMALE}
    for ev in firmen.values():
        for r in ev:
            for i, m in enumerate(MERKMALE):
                belegt[m] += r[i + 2] is not None
    n = sum(len(v) for v in firmen.values())
    print(json.dumps({"firmen": len(firmen), "gelesen": len(namen), "meldungen": n, "neu": {g: list(gruppe.values()).count(g) for g in "BJ"}, "ergaenzt": ergaenzt, "fehler": fehler, "deckung": {k: round(v / max(1, n), 2) for k, v in belegt.items()}}))


if __name__ == "__main__":
    main()
