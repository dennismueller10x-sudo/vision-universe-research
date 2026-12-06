"""Consumer fundamentals: compact bundle from a SYNTHETIC companyfacts payload.

Annual, quarterly and TTM stay apart; nothing is visible before its filing
date; a metric the issuer never reported is absent, not zero; horizons are
measured on the annual revenue series; the coverage grid counts honestly.
"""
import json
import unittest
from datetime import date

from quant.sec import consumer
from quant.sec.consumer import rowdict as R
from quant.sec.registry import MetricRegistry
from quant.tests.fixtures import build_year_ends, standard_company


class ConsumerBundleTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.registry = MetricRegistry.load()
        cls.fy_ends = build_year_ends(date(2013, 12, 31), 13)   # FY2014 .. FY2025
        cls.builder, cls.expected = standard_company(
            2000000077, cls.fy_ends, lambda year: 1000.0 * (year - 2010))
        cls.payload = cls.builder.company_facts("SYNTHETIC CONSUMER ISSUER")
        cls.bundle = consumer.build_consumer_bundle(
            2000000077, cls.payload, cls.registry, as_of="2026-09-14",
            tickers=["SYNT"], security_ids=["ref_SYNT"], name="Synthetic Consumer Issuer")

    def test_bundle_identity_and_schema(self):
        b = self.bundle
        self.assertEqual(b["schema"], consumer.SCHEMA)
        self.assertEqual(b["cik"], "2000000077")
        self.assertEqual(b["tickers"], ["SYNT"])
        self.assertEqual(b["asOf"], "2026-09-14")
        self.assertIn("filing-date granularity", b["availability"])

    def test_annual_series_is_fiscal_years_only(self):
        rows = [R(r) for r in self.bundle["annual"]["revenue"]]
        self.assertTrue(rows, "annual revenue missing")
        self.assertTrue(all(r["fp"] == "FY" for r in rows))
        years = [r["fy"] for r in rows]
        self.assertEqual(years, sorted(years))
        self.assertLessEqual(len(years), consumer.DEFAULT_ANNUAL_YEARS)
        latest = rows[-1]
        self.assertAlmostEqual(latest["v"], self.expected[latest["fy"]]["annual"], places=2)
        self.assertTrue(latest.get("filed"), "every annual value names its filing date")
        self.assertTrue(latest.get("accn"))

    def test_quarterly_series_is_standalone_quarters(self):
        rows = [R(r) for r in self.bundle["quarterly"]["revenue"]]
        self.assertTrue(rows)
        self.assertTrue(all(r["fp"] in ("Q1", "Q2", "Q3", "Q4") for r in rows))
        self.assertLessEqual(len(rows), consumer.DEFAULT_QUARTERS)
        # Q2 is reported only YTD by the fixture: the consumer sees the de-accumulated quarter.
        q2 = [r for r in rows if r["fp"] == "Q2"]
        self.assertTrue(q2)
        fy = q2[-1]["fy"]
        self.assertAlmostEqual(q2[-1]["v"], self.expected[fy]["quarters"][1], places=2)
        # A quarter is never the annual figure.
        for r in rows:
            self.assertNotAlmostEqual(r["v"], self.expected[r["fy"]]["annual"], places=2)

    def test_ttm_is_four_quarters_and_named(self):
        ttm = self.bundle["ttm"]
        self.assertIn("revenue", ttm)
        self.assertEqual(ttm["revenue"]["kind"], "TTM")
        self.assertTrue(ttm["revenue"]["through"].startswith("FY"))
        # The fixture's latest complete year: TTM through Q4 equals the annual figure.
        fy = int(ttm["revenue"]["through"][2:6])
        if ttm["revenue"]["through"].endswith("Q4"):
            self.assertAlmostEqual(ttm["revenue"]["v"], self.expected[fy]["annual"], places=2)
        self.assertIn("free_cash_flow", ttm)
        self.assertTrue(ttm["free_cash_flow"]["derived"])
        self.assertEqual(ttm["free_cash_flow"]["inputs"], ["operating_cash_flow", "capital_expenditures"])

    def test_ttm_derives_gross_profit_and_total_debt_when_not_reported(self):
        # b6 (13.11.2026): Der Emittent meldet Umsatzkosten und Schuldenteile, aber keinen Rohertrag und
        # keine Gesamtschulden. Das TTM-Fenster folgt den Formeln aus derived.py, mit Veroeffentlichungsdatum.
        ttm, q = self.bundle["ttm"], self.bundle["quarterly"]
        gp, debt = ttm["gross_profit"], ttm["total_debt"]
        self.assertTrue(gp["derived"]); self.assertEqual(gp["inputs"], ["revenue", "cost_of_revenue"])
        self.assertEqual(gp["through"], ttm["revenue"]["through"])
        self.assertAlmostEqual(gp["v"], sum(R(r)["v"] for r in q["gross_profit"][-4:]), places=2)
        self.assertTrue(gp["filed"])
        self.assertEqual(debt["kind"], "INSTANT"); self.assertTrue(debt["filed"])
        self.assertAlmostEqual(debt["v"], R(q["total_debt"][-1])["v"], places=2)
        self.assertEqual(ttm["net_debt"]["inputs"], ["total_debt", "cash_and_equivalents"])
    def test_ttm_net_debt_subtracts_short_term_investments_of_the_same_instant(self):
        # Befund c (16.11.2026): Wertpapiere desselben Stichtags wie Schulden und Bargeld zaehlen wie Bargeld.
        from quant.tests.fixtures import INSTANT_CONCEPTS
        builder, _ = standard_company(2000000078, self.fy_ends, lambda year: 1000.0 * (year - 2010),
                                      instant_concepts=INSTANT_CONCEPTS + (("MarketableSecuritiesCurrent", "USD", 0.3),))
        bundle = consumer.build_consumer_bundle(2000000078, builder.company_facts("SYNTHETIC STI"), self.registry,
                                                as_of="2026-09-14", tickers=["SYTI"], security_ids=["ref_SYTI"], name="Syn")
        ttm = bundle["ttm"]
        self.assertEqual(ttm["short_term_investments"]["end"], ttm["total_debt"]["end"])
        self.assertEqual(ttm["net_debt"]["inputs"], ["total_debt", "cash_and_equivalents", "short_term_investments"])
        self.assertAlmostEqual(ttm["net_debt"]["v"], ttm["total_debt"]["v"] - ttm["cash_and_equivalents"]["v"]
                               - ttm["short_term_investments"]["v"], places=2)
        self.assertTrue(bundle["quarterly"]["short_term_investments"])

    def test_total_assets_has_a_quarterly_series(self):
        # b3 (13.11.2026): die Bilanzsumme je Quartal, damit ein Durchschnitt ueber dasselbe TTM-Fenster moeglich ist.
        rows = [R(r) for r in self.bundle["quarterly"]["total_assets"]]
        self.assertTrue(rows)
        self.assertTrue(all(r["fp"] in ("Q1", "Q2", "Q3", "Q4") and r.get("filed") for r in rows))
        self.assertEqual(self.bundle["ttm"]["total_assets"]["kind"], "INSTANT")

    def test_point_in_time_hides_unfiled_periods(self):
        early = consumer.build_consumer_bundle(
            2000000077, self.payload, self.registry, as_of="2020-01-15", tickers=["SYNT"])
        latest = early["coverage"]["horizons"]["latest"]
        self.assertLessEqual(latest, 2019, "a 10-K filed in 2020 is not visible on 2020-01-15 if filed later")
        for rows in early["annual"].values():
            for r in rows:
                self.assertLessEqual(R(r)["filed"], "2020-01-15", "value visible before its filing date")

    def test_missing_metrics_are_absent_not_zero(self):
        b = self.bundle
        self.assertNotIn("dividends_paid", b["annual"], "the fixture never reports dividends")
        for rows in b["annual"].values():
            for r in rows:
                self.assertIsNotNone(R(r)["v"])
        self.assertEqual(b["columns"], consumer.ROW_COLUMNS)
        self.assertEqual(b["units"]["revenue"], "USD")

    def test_horizons_and_coverage_summary(self):
        h = self.bundle["coverage"]["horizons"]
        self.assertTrue(h["10y"]); self.assertTrue(h["5y"]); self.assertTrue(h["3y"])
        s = consumer.summarize_bundle(self.bundle)
        self.assertEqual(s["tickers"], ["SYNT"]); self.assertTrue(s["h10"]); self.assertTrue(s["ttm"])
        grid = consumer.aggregate_coverage(
            [dict(s, metricsAnnual=list(self.bundle["annual"]), metricsQuarterly=list(self.bundle["quarterly"]),
                  metricsTtm=list(self.bundle["ttm"]))], product_count=3, cik_mapped=2, without_cik=["X"],
            unmatched_in_zip=["0000000001"])
        self.assertEqual(grid["productUniverse"], 3); self.assertEqual(grid["secAvailable"], 1)
        self.assertEqual(grid["history10y"], 1); self.assertEqual(grid["notInCompanyFacts"], 1)
        self.assertEqual(grid["perMetric"]["revenue"]["annual"], 1)
        self.assertEqual(grid["perMetric"]["dividends_paid"]["annual"], 0)

    def test_tax_inputs_are_exported_so_a_return_on_capital_has_a_disclosed_rate(self):
        """Vorsteuerergebnis und Steueraufwand verlassen die SEC-Schicht.

        Ohne sie muesste jeder Verbraucher einen pauschalen Steuersatz
        annehmen - und eine angenommene Zahl sieht in einer Kennzahl genauso
        aus wie eine gemeldete."""
        for metric in ("pretax_income", "income_tax_expense"):
            with self.subTest(metric=metric):
                self.assertIn(metric, self.bundle["annual"], metric + " fehlt im Jahresteil")
                self.assertIn(metric, self.bundle["ttm"], metric + " fehlt im TTM-Teil")
                self.assertEqual(self.bundle["units"][metric], "USD")

    def test_without_depreciation_there_is_no_ebitda_and_no_stand_in(self):
        """Der Fixture-Emittent meldet keine Abschreibungen.

        EBITDA darf dann fehlen - aber es darf auf keinen Fall zum
        operativen Ergebnis unter anderem Namen werden."""
        self.assertNotIn("depreciation_and_amortization", self.bundle["annual"])
        self.assertNotIn("ebitda", self.bundle["annual"])
        self.assertNotIn("ebitda", self.bundle["ttm"])
        self.assertIn("operating_income", self.bundle["ttm"],
                      "die Gegenprobe braucht ein vorhandenes operatives Ergebnis")

    def test_with_depreciation_ebitda_is_exported_and_marked_as_derived(self):
        from quant.tests.fixtures import FLOW_CONCEPTS
        mit_da = FLOW_CONCEPTS + (("DepreciationDepletionAndAmortization", "USD", 0.07),)
        builder, _ = standard_company(
            2000000078, self.fy_ends, lambda year: 1000.0 * (year - 2010), flow_concepts=mit_da)
        bundle = consumer.build_consumer_bundle(
            2000000078, builder.company_facts("WITH DA"), self.registry,
            as_of="2026-09-14", tickers=["SYNTDA"])
        self.assertIn("ebitda", bundle["annual"])
        ttm = bundle["ttm"]
        self.assertIn("ebitda", ttm)
        self.assertTrue(ttm["ebitda"]["derived"])
        self.assertEqual(ttm["ebitda"]["inputs"],
                         ["operating_income", "depreciation_and_amortization"])
        # Dasselbe TTM-Fenster fuer beide Eingaben, und die Summe stimmt.
        self.assertEqual(ttm["ebitda"]["through"], ttm["operating_income"]["through"])
        self.assertEqual(ttm["ebitda"]["through"], ttm["depreciation_and_amortization"]["through"])
        self.assertAlmostEqual(
            ttm["ebitda"]["v"],
            ttm["operating_income"]["v"] + ttm["depreciation_and_amortization"]["v"], places=6)
        self.assertGreater(ttm["ebitda"]["v"], ttm["operating_income"]["v"],
                           "EBITDA ohne Aufschlag waere das operative Ergebnis")

    def test_extra_items_are_annual_only_and_industry_items_need_an_industry(self):
        # cost_of_revenue ist eine der neuen Jahresreihen; kein neuer Posten bekommt Quartale oder TTM.
        self.assertIn("cost_of_revenue", self.bundle["annual"])
        for metric in consumer.REPORTED_METRICS[consumer.REPORTED_METRICS.index("interest_expense"):]:
            self.assertNotIn(metric, self.bundle["quarterly"])
            self.assertNotIn(metric, self.bundle["ttm"])
        # Ein Emittent ohne Branche (Bank, Versicherer, REIT) bekommt keine Branchenposten.
        for metric in consumer.INDUSTRY_REPORTED:
            if metric != "dividends_declared_per_share":
                self.assertNotIn(metric, self.bundle["annual"])

    def test_bundle_is_compact(self):
        size = len(json.dumps(self.bundle, separators=(",", ":")))
        # 06.12.2026: 40.000 statt 30.000 - zwoelf Bilanz- und Cashflow-Posten als Jahresreihen
        # (Zinsdeckung, Liquiditaet, Goodwill, Rueckkaeufe, Qualitaetswerte) kosten je Emittent rund ein Viertel mehr.
        self.assertLess(size, 40000, f"bundle too large for 6,000 companies: {size} bytes")


class ProductUniverseTest(unittest.TestCase):
    def test_load_product_universe_ciks_groups_tickers_by_cik(self):
        import tempfile, os
        payload = {"rows": [
            {"ticker": "GOOGL", "securityId": "ref_GOOGL", "cik": "0001652044", "companyName": "Alphabet Inc - Class A", "inProductUniverse": True},
            {"ticker": "GOOG", "securityId": "ref_GOOG", "cik": "0001652044", "companyName": "Alphabet Inc - Class C", "inProductUniverse": True},
            {"ticker": "NOCIK", "securityId": "ref_NOCIK", "cik": None, "companyName": "No Cik Corp", "inProductUniverse": True},
            {"ticker": "OUT", "securityId": "ref_OUT", "cik": "0000000009", "companyName": "Excluded Warrants", "inProductUniverse": False},
        ]}
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as handle:
            json.dump(payload, handle); path = handle.name
        try:
            by_cik, without = consumer.load_product_universe_ciks(path)
        finally:
            os.unlink(path)
        self.assertEqual(sorted(by_cik["0001652044"]["tickers"]), ["GOOG", "GOOGL"])
        self.assertEqual(without, ["NOCIK"])
        self.assertNotIn("0000000009", by_cik)


if __name__ == "__main__":
    unittest.main()


class ShareCountConceptTest(unittest.TestCase):
    """market-cap-1.0.0: a share count is OUTSTANDING shares or nothing.

    Until mapping 1.5.0 `CommonStockSharesIssued` (issued including treasury
    stock) was a priority-30 fallback. JPMorgan reports outstanding shares on
    the cover page of some filings and only issued shares in the balance sheet
    of others; the series alternated between 2.7 and 4.1 billion and the latest
    value - the one a market capitalization uses - was the issued count."""

    OUTSTANDING, ISSUED = 900.0, 1400.0

    @classmethod
    def build(cls, registry):
        fy_ends = build_year_ends(date(2013, 12, 31), 13)
        builder, _ = standard_company(2000000099, fy_ends, lambda year: 1000.0 * (year - 2010))
        assets = builder._units["us-gaap"]["Assets"]["units"]["USD"]
        ordered = sorted(assets, key=lambda e: e["end"])
        newest = ordered[-1]["end"]
        for entry in ordered:
            keep = {k: entry[k] for k in ("accn", "form", "filed", "fy", "fp")}
            # Issued is reported for every balance sheet, outstanding for all but the newest.
            builder.add("us-gaap", "CommonStockSharesIssued", "shares", cls.ISSUED, entry["end"], None, **keep)
            if entry["end"] != newest:
                builder.add("us-gaap", "CommonStockSharesOutstanding", "shares", cls.OUTSTANDING, entry["end"], None, **keep)
        payload = builder.company_facts("SYNTHETIC TREASURY ISSUER")
        return consumer.build_consumer_bundle(2000000099, payload, registry, as_of="2026-09-14",
                                              tickers=["TRSY"], security_ids=["ref_TRSY"], name="Synthetic Treasury")

    def test_issued_shares_never_stand_in_for_outstanding(self):
        bundle = self.build(MetricRegistry.load())
        values = [R(r)["v"] for kind in ("annual", "quarterly") for r in bundle[kind].get("shares_outstanding", [])]
        self.assertTrue(values, "outstanding shares were reported and must be exported")
        self.assertNotIn(self.ISSUED, values, "issued shares (incl. treasury) leaked into shares_outstanding")
        ttm = bundle["ttm"].get("shares_outstanding")
        self.assertIsNotNone(ttm, "the latest share count is what a market capitalization uses")
        if ttm is not None:
            self.assertEqual(ttm["v"], self.OUTSTANDING)
            self.assertEqual(ttm.get("concept"), "us-gaap:CommonStockSharesOutstanding")
        self.assertEqual(bundle["conceptsUsed"]["shares_outstanding"], ["us-gaap:CommonStockSharesOutstanding"])

    def test_the_old_fallback_would_have_mixed_the_series(self):
        # Gegenprobe: with the priority-30 fallback restored, the newest period
        # takes the issued count - the test above would fail on that registry.
        from quant.sec.registry import DEFAULT_REGISTRY_PATH
        payload = json.loads(DEFAULT_REGISTRY_PATH.read_text(encoding="utf-8"))
        payload["metrics"]["shares_outstanding"]["concepts"].append(
            {"taxonomy": "us-gaap", "concept": "CommonStockSharesIssued", "priority": 30})
        bundle = self.build(MetricRegistry(payload))
        values = [R(r)["v"] for kind in ("annual", "quarterly") for r in bundle[kind].get("shares_outstanding", [])]
        self.assertIn(self.ISSUED, values)
        self.assertIn("us-gaap:CommonStockSharesIssued", bundle["conceptsUsed"]["shares_outstanding"])

    def test_registry_declares_why_issued_is_excluded(self):
        definition = MetricRegistry.load().get("shares_outstanding")
        concepts = {f"{c.taxonomy}:{c.concept}" for c in definition.concepts}
        self.assertEqual(concepts, {"dei:EntityCommonStockSharesOutstanding", "us-gaap:CommonStockSharesOutstanding"})
