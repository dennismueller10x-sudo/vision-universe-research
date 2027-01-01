"""Nachtrag Y: index-breit.json ergaenzt Titel ohne SEC-Nummer, ohne die Haupttafel zu beruehren. Erfundene Zahlen."""
import json
import tempfile
import unittest
from pathlib import Path

from quant.portfolio.build_pit_fundamentals import breite_zuordnung


def zeile(t, cik, da=True):
    return {"ticker": t, "securityId": "id_" + t, "inProductUniverse": da, "companyName": t, "cik": cik}


class BreiteZuordnung(unittest.TestCase):
    def test_ergaenzt_und_laesst_die_vorlage_unveraendert(self):
        namen = {"rows": [zeile("A", "1"), zeile("WEG", None), zeile("NEU", "20"), zeile("BELEGT", "30"), zeile("STREIT", "40"), zeile("UMZUG", "60"), zeile("RAUS", None, False)]}
        karte = {"byTicker": {"A": {"cik": "1", "status": "RESOLVED"}, "WEG": {"cik": "2", "status": "RESOLVED"}, "NEU": {"cik": "21", "status": "PENDING_SUCCESSION_EVIDENCE"},
                              "BELEGT": {"cik": "31", "status": "PENDING_SUCCESSION_EVIDENCE"}, "STREIT": {"cik": "41", "status": "RESOLVED"}, "UMZUG": {"cik": "50", "status": "RESOLVED"}, "RAUS": {"cik": "5", "status": "RESOLVED"}}}
        n = lambda c: c.zfill(10)  # noqa: E731
        wanted = {n(r["cik"]): {"tickers": [r["ticker"]], "securityIds": [r["securityId"]], "name": r["ticker"]} for r in namen["rows"] if r["cik"]}
        vorher = json.dumps(wanted)
        with tempfile.TemporaryDirectory() as d:
            a, b = Path(d) / "namen.json", Path(d) / "karte.json"
            a.write_text(json.dumps(namen)), b.write_text(json.dumps(karte))
            r = breite_zuordnung(a, b, wanted, {n("30")})
        self.assertEqual(json.dumps(wanted), vorher)
        self.assertEqual({t: c for c, e in r.items() for t in e["tickers"]}, {"A": n("1"), "WEG": n("2"), "NEU": n("21"), "BELEGT": n("30"), "STREIT": n("40"), "UMZUG": n("50")})
        self.assertEqual({c: e["weitere"] for c, e in r.items() if e.get("weitere")}, {n("21"): [n("20")], n("50"): [n("60")]})


if __name__ == "__main__":
    unittest.main()
