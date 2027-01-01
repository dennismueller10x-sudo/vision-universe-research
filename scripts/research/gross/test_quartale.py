"""Tests fuer quartale.py mit kuenstlichen Zahlen."""
import json
import sys
import tempfile
import unittest
from datetime import date, timedelta
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import quartale as Q  # noqa: E402

ENDEN = [(3, 31), (6, 30), (9, 30), (12, 31)]


def bau(werte, start=2015, ytd=False, korrektur=None):
    """Quartalswerte -> Fakten; ytd: nur aufgelaufene Werte wie im Kapitalfluss."""
    out = []
    for i, v in enumerate(werte):
        j, k = start + i // 4, i % 4
        ende = date(j, *ENDEN[k])
        beg = date(j, 1, 1) if ytd or k == 3 else date(j, ENDEN[k][0] - 2, 1)
        w = sum(werte[i - k:i + 1]) if ytd or k == 3 else v
        out.append({"form": "10-K" if k == 3 else "10-Q", "start": str(beg), "end": str(ende), "filed": str(ende + timedelta(40)), "val": w})
        if k == 2 and not ytd:  # aufgelaufene neun Monate, damit das vierte Quartal entsteht
            out.append({"form": "10-Q", "start": f"{j}-01-01", "end": str(ende), "filed": str(ende + timedelta(40)), "val": sum(werte[i - 2:i + 1])})
    if korrektur:
        out.append(korrektur)
    return out


def firma(rev, ni, **kw):
    u = lambda f: {"units": {"USD": f}}  # noqa: E731
    return Q.firma({"us-gaap": {"Revenues": u(bau(rev, **kw)), "NetIncomeLoss": u(bau(ni)), "NetCashProvidedByUsedInOperatingActivities": u(bau(ni, ytd=True)), "PaymentsToAcquirePropertyPlantAndEquipment": u(bau([1] * len(ni), ytd=True))}})


def lies(z, name):
    return z[2 + Q.MERKMALE.index(name)]


class T(unittest.TestCase):
    def test_wachstum_und_viertes_quartal(self):
        rev = [100, 100, 100, 100, 110, 110, 110, 130, 150, 180, 220, 280]
        ev = firma(rev, [-5] * 7 + [4, 8, 9, 10, 20])
        self.assertEqual([e[1] for e in ev][-1], "2017-12-31")
        z = {e[1]: e for e in ev}
        self.assertAlmostEqual(lies(z["2016-12-31"], "umsatz"), 0.3)  # viertes Quartal aus Jahr minus neun Monaten
        self.assertAlmostEqual(lies(z["2016-12-31"], "umsatzSchub"), 0.2)
        self.assertEqual(lies(z["2016-12-31"], "ersterGewinn"), 1)
        self.assertEqual(lies(z["2017-03-31"], "ersterGewinn"), 0)
        self.assertEqual(lies(z["2017-09-30"], "gewinnWende"), 1)  # zwoelf Monate im Plus, ein Jahr zuvor im Minus
        self.assertEqual(lies(z["2017-12-31"], "rekordUmsatz"), 1)
        self.assertEqual(lies(z["2017-12-31"], "schubSerie"), 5)
        self.assertEqual(z["2017-12-31"][0], str(date(2017, 12, 31) + timedelta(40)))

    def test_kein_blick_in_die_zukunft(self):
        rev = [100] * 8
        spaet = {"form": "10-K/A", "start": "2016-04-01", "end": "2016-06-30", "filed": "2018-01-01", "val": 500}
        a, b = firma(rev, [5] * 8), firma(rev, [5] * 8, korrektur=spaet)
        self.assertEqual(a, b)  # eine spaetere Korrektur aendert fruehere Meldungen nicht
        self.assertEqual(firma(rev + [200], [5] * 9)[: len(a)], a)

    def test_erweitert_laesst_bestehendes_gleich(self):
        u = lambda f: {"units": {"USD": f}}  # noqa: E731
        y = date.today().year - 3
        f = {"us-gaap": {"Revenues": u(bau([100, 110, 120, 130] * 3, start=y)), "NetIncomeLoss": u(bau([5] * 12, start=y))}}
        self.assertTrue(Q.vergleich(Q.firma(f)))
        self.assertEqual(Q.erweitert(f), Q.firma(f))

    def test_bank_und_lange_quartale(self):
        u = lambda f: {"units": {"USD": f}}  # noqa: E731
        y = date.today().year - 3
        bank = {"us-gaap": {"InterestIncomeExpenseNet": u(bau([80, 80, 80, 80] + [100] * 8, start=y)), "NoninterestIncome": u(bau([20] * 12, start=y)), "NetIncomeLoss": u(bau([5] * 12, start=y))}}
        self.assertFalse(Q.vergleich(Q.firma(bank)[:1]))
        z = next(x for x in Q.erweitert(bank) if x[1] == f"{y + 1}-12-31")
        self.assertAlmostEqual(lies(z, "ttmUmsatz1"), 0.18232, 4)
        wochen, beg, out = [16, 12, 12, 12], date(y, 1, 3), []
        for i in range(12):
            ende = beg + timedelta(7 * wochen[i % 4] - 1)
            out.append({"form": "10-K" if i % 4 == 3 else "10-Q", "start": str(beg), "end": str(ende), "filed": str(ende + timedelta(30)), "val": (100 if i < 4 else 120) * wochen[i % 4]})
            beg = ende + timedelta(1)
        e = Q.erweitert({"us-gaap": {"Revenues": u(out), "NetIncomeLoss": u(out)}})
        self.assertTrue(any(abs((lies(x, "ttmUmsatz1") or 0) - 0.18232) < 1e-4 for x in e))

    def test_jahresbericht_ifrs(self):
        y = date.today().year - 1
        w = lambda l: {"units": {"EUR": [{"form": "20-F", "start": f"{y - 3 + i}-01-01", "end": f"{y - 3 + i}-12-31", "filed": f"{y - 2 + i}-03-20", "val": v} for i, v in enumerate(l)]}}  # noqa: E731
        ev = Q.erweitert({"ifrs-full": {"Revenue": w([100, 110, 132]), "ProfitLossFromOperatingActivities": w([10, 11, 22]), "ProfitLoss": w([5, -1, 9])}})
        self.assertEqual([len(ev), ev[-1][-1]], [2, "J"])
        self.assertAlmostEqual(lies(ev[-1], "umsatz"), 0.2)
        self.assertAlmostEqual(lies(ev[-1], "ttmOp1"), 0.1)
        self.assertEqual(lies(ev[-1], "gewinnWende"), 1)

    def test_zweite_quelle_und_vorgaenger(self):
        import zipfile
        u = lambda f, w="USD": {"units": {w: f}}  # noqa: E731
        y = date.today().year - 3
        def meld(l, ab=0):
            r = bau(l, start=y)[ab:]
            for i, x in enumerate(r):
                x["accn"] = f"A{ab + i}"
            return r
        alles = {"facts": {"us-gaap": {"Revenues": u(meld([100, 110, 120, 130] * 3)), "NetIncomeLoss": u(meld([5] * 12))}}}
        kurz = {"facts": {k: {c: u(b["units"]["USD"][:8]) for c, b in v.items()} for k, v in alles["facts"].items()}}
        spaet = {}
        for c in ("Revenues", "NetIncomeLoss"):
            for x in alles["facts"]["us-gaap"][c]["units"]["USD"][8:]:
                f = spaet.setdefault(x["accn"], Q.fsds.Filing("0000000001", x["accn"], x["form"], x["filed"], None, None))
                f.values.append(("us-gaap", c, "USD", x["end"], x["start"], x["val"]))
        with tempfile.TemporaryDirectory() as d:
            p = f"{d}/cf.zip"
            with zipfile.ZipFile(p, "w") as z:
                z.writestr("CIK0000000001.json", json.dumps(kurz))
                z.writestr("CIK0000000002.json", json.dumps({"facts": {}}))
            soll = Q.firma(alles["facts"])
            Q._start(p, True, {"0000000001": spaet})
            self.assertEqual(Q._eine("CIK0000000001.json"), ("0000000001", soll, None, True))
            Q._start(p, True)
            self.assertFalse(Q._eine("CIK0000000001.json")[3])
            Q._start(p, True, None, {"0000000002": ["0000000001"]})
            self.assertEqual(Q._eine("CIK0000000002.json")[1], Q.firma(kurz["facts"]))
            Q._start(p, False, None, {"0000000003": ["0000000001"]}, True)
            self.assertEqual(Q._eine("CIK0000000003.json")[1], Q.firma(kurz["facts"]))  # neue Nummer noch ohne Datei
            Q._start(p, False, {"0000000001": spaet})
            self.assertEqual(Q._eine("CIK0000000001.json")[1], Q.firma(kurz["facts"]))  # Tafel der Studien bleibt gleich
            Q._start(p, False, {"0000000001": spaet}, None, True)
            self.assertEqual(Q._eine("CIK0000000001.json"), ("0000000001", soll, None, True))
            for f in spaet.values():
                f.values = [v for v in f.values if v[1] != "Revenues"]
            Q._start(p, False, {"0000000001": spaet}, None, True)
            self.assertEqual(Q._eine("CIK0000000001.json"), ("0000000001", Q.firma(kurz["facts"]), None, False))  # Meldung ohne Umsatz zaehlt nicht
            Q._Z.close()

    def test_leer(self):
        self.assertEqual(Q.firma({}), [])

    def test_nachtrag_y_posten_waehrung_und_halbe_meldungen(self):
        j = lambda y, v, filed=None: {"form": "20-F", "start": f"{y}-01-01", "end": f"{y}-12-31", "filed": filed or f"{y + 1}-03-01", "val": v, "accn": f"a{y}"}  # noqa: E731
        h = date.today().year - 1 if date.today() > date(date.today().year, 3, 1) else date.today().year - 2
        jahr = lambda *v: [j(h - len(v) + 1 + i, x) for i, x in enumerate(v)]  # noqa: E731
        # Umsatz nur als Warenverkauf; Waehrungswechsel: der juengste Bericht entscheidet
        f = {"ifrs-full": {"RevenueFromSaleOfGoods": {"units": {"USD": jahr(100, 120, 150)}}, "ProfitLoss": {"units": {"USD": jahr(5, 6, 9), "DKK": [j(y, 1) for y in range(h - 8, h)]}}}}
        self.assertFalse(Q.vergleich(Q.jahre(f)))
        self.assertAlmostEqual(lies(Q.erweitert(f)[-1], "umsatz"), 0.25)
        # Zinsen auf die eigene Kasse sind kein Umsatz, bei einer Bank schon
        z = {"ifrs-full": {"RevenueFromInterest": {"units": {"USD": jahr(100, 120, 150)}}, "ProfitLoss": {"units": {"USD": jahr(5, 6, 9)}}}}
        self.assertFalse(Q.vergleich(Q.erweitert(z)))
        z["ifrs-full"]["DepositsFromCustomers"] = {"units": {"USD": [{"form": "20-F", "end": f"{h}-12-31", "filed": f"{h + 1}-03-01", "val": 1}]}}
        self.assertTrue(Q.vergleich(Q.erweitert(z)))
        # Meldung, von der nur ein Rest da ist
        M = type("M", (), {})
        m = M(); m.values = [("ifrs-full", "Revenue", "USD", "", "", 1)]
        roh = {"facts": {"dei": {"X": {"units": {"shares": [{"accn": "neu"}, {"accn": "alt"}]}}}}}
        self.assertEqual(Q.ohne_halbe(roh, {"neu": m})["facts"]["dei"]["X"]["units"]["shares"], [{"accn": "alt"}])
        roh["facts"]["ifrs-full"] = {"Revenue": {"units": {"USD": [{"accn": "neu"}]}}}
        self.assertIs(Q.ohne_halbe(roh, {"neu": m}), roh)

    def test_nachtrag_y_neuer_umsatzposten_nach_altem(self):
        n = date.today().year - 2002
        alt, ni = bau([100] * 4 * 5, start=2002), bau([5 + i % 3 for i in range(4 * n)], start=2002)
        neu = bau([100 + i for i in range(4 * (n - 5))], start=2007)
        u = lambda f: {"units": {"USD": f}}  # noqa: E731
        f = {"us-gaap": {"Revenues": u(alt), "RegulatedOperatingRevenue": u(neu), "NetIncomeLoss": u(ni)}}
        self.assertFalse(Q.vergleich(Q.firma(f, zweiter_versuch=True)))
        self.assertGreater(lies(Q.erweitert(f)[-1], "umsatz"), 0)

if __name__ == "__main__":
    unittest.main()
