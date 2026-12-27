"""Tests fuer quartale.py mit kuenstlichen Zahlen."""
import sys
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

    def test_leer(self):
        self.assertEqual(Q.firma({}), [])


if __name__ == "__main__":
    unittest.main()
