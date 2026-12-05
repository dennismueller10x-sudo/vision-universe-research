"""EBITDA ohne Zeile "operatives Ergebnis" (05.12.2026, Formel 1.5.0).

Gemessen: 296 Produkttitel mit >= 50 Mio $ Umsatz ohne operative Marge, darunter
Eli Lilly, J&J, Merck, IBM, Chevron, Deere, Schlumberger, Johnson Controls. Sie
melden nur das Ergebnis vor Steuern. EBIT = Ergebnis vor Steuern + Zinsaufwand,
EBITDA = EBIT + Abschreibungen, markiert EBIT_FROM_PRETAX. Das operative
Ergebnis selbst bleibt leer.
"""
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from quant.sec.derived import reconstruct
from quant.sec.normalize import normalize_company
from quant.sec.periods import PeriodResolver
from quant.sec.provider import SECProvider
from quant.sec.registry import MetricRegistry
from quant.tests.fixtures import FLOW_CONCEPTS, build_year_ends, standard_company

PRETAX = "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest"
NO_OI = tuple(f for f in FLOW_CONCEPTS if f[0] != "OperatingIncomeLoss")
DA = ("DepreciationDepletionAndAmortization", "USD", 0.06)
INTEREST = ("InterestExpense", "USD", 0.02)


class _NullClient:
    def get_json(self, url, use_cache=True):  # pragma: no cover
        raise AssertionError("no network in tests")


def derived_for(cik, flows, industry=None, sic=None):
    registry = MetricRegistry.load()
    builder, _ = standard_company(cik, build_year_ends(date(2018, 12, 31), 8),
                                  lambda year: 1000.0 * (year - 2017), flow_concepts=flows)
    raw = list(SECProvider(client=_NullClient()).iter_raw_facts(builder.company_facts()))
    result = normalize_company(str(cik).zfill(10), raw, registry, filing_metadata=builder.filings,
                               industry=industry, sic=sic)
    return reconstruct(PeriodResolver(result.factbook, registry), 2025, "FY", date(2026, 3, 1))


class EbitdaFromPretaxTests(unittest.TestCase):
    def test_operating_income_keeps_precedence(self):
        d = derived_for(3200000001, FLOW_CONCEPTS + (DA, INTEREST))
        self.assertAlmostEqual(d["ebitda"].value, 8000.0 * (0.25 + 0.06), places=2)
        self.assertNotIn("EBIT_FROM_PRETAX", d["ebitda"].flags)

    def test_pretax_plus_interest_plus_da(self):
        d = derived_for(3200000002, NO_OI + (DA, INTEREST))
        self.assertTrue(d["ebitda"].available)
        self.assertAlmostEqual(d["ebitda"].value, 8000.0 * (0.24 + 0.02 + 0.06), places=2)
        self.assertIn("EBIT_FROM_PRETAX", d["ebitda"].flags)

    def test_no_interest_concept_counts_as_zero(self):
        d = derived_for(3200000003, NO_OI + (DA,))
        self.assertAlmostEqual(d["ebitda"].value, 8000.0 * (0.24 + 0.06), places=2)
        self.assertIn("EBIT_FROM_PRETAX", d["ebitda"].flags)

    def test_without_depreciation_still_no_ebitda(self):
        d = derived_for(3200000004, NO_OI + (INTEREST,))
        self.assertFalse(d["ebitda"].available)

    def test_not_for_banks_and_insurers(self):
        # Formel 1.5.1: Zinsaufwand ist bei Banken und Versicherern operativ (JPM hatte so ein EV/EBITDA).
        for industry in ("BANK", "INSURER"):
            d = derived_for(3200000005, NO_OI + (DA, INTEREST), industry=industry)
            self.assertFalse(d["ebitda"].available, industry)
        self.assertTrue(derived_for(3200000006, NO_OI + (DA, INTEREST), industry="REIT")["ebitda"].available)

    def test_not_for_lenders_brokers_and_bdcs(self):
        # Formel 1.5.2: Kreditgeber (6199), Broker-Haendler (6211), Investmentgesellschaften/BDCs (6726).
        for sic in ("6199", "6211", "6726"):
            self.assertFalse(derived_for(3200000007, NO_OI + (DA, INTEREST), sic=sic)["ebitda"].available, sic)
        self.assertTrue(derived_for(3200000008, NO_OI + (DA, INTEREST), sic="6282")["ebitda"].available)


if __name__ == "__main__":
    unittest.main()


class EbitdaFromPretaxConsumerTests(unittest.TestCase):
    def test_ttm_ebitda_from_pretax_interest_and_da(self):
        from quant.sec import consumer
        registry = MetricRegistry.load()
        fy_ends = build_year_ends(date(2013, 12, 31), 13)
        builder, _ = standard_company(2000000091, fy_ends, lambda year: 1000.0 * (year - 2010),
                                      flow_concepts=NO_OI + (DA, INTEREST))
        bundle = consumer.build_consumer_bundle(2000000091, builder.company_facts("PRETAX ONLY"), registry,
                                                as_of="2026-09-14", tickers=["PRTX"])
        ttm = bundle["ttm"]
        self.assertNotIn("operating_income", ttm)
        self.assertIn("ebitda", ttm)
        self.assertEqual(ttm["ebitda"]["inputs"],
                         ["pretax_income", "interest_expense", "depreciation_and_amortization"])
        self.assertEqual(ttm["ebitda"]["flags"], ["EBIT_FROM_PRETAX"])
        expected = ttm["pretax_income"]["v"] + ttm["depreciation_and_amortization"]["v"] \
            + ttm["pretax_income"]["v"] / 0.24 * 0.02
        self.assertAlmostEqual(ttm["ebitda"]["v"], expected, places=4)
        self.assertIn("ebitda", bundle["annual"])

    def test_ttm_not_for_banks(self):
        from quant.sec import consumer
        registry = MetricRegistry.load()
        builder, _ = standard_company(2000000092, build_year_ends(date(2013, 12, 31), 13),
                                      lambda year: 1000.0 * (year - 2010), flow_concepts=NO_OI + (DA, INTEREST))
        bundle = consumer.build_consumer_bundle(2000000092, builder.company_facts("BANK"), registry,
                                                as_of="2026-09-14", tickers=["BNKX"], industry="BANK")
        self.assertNotIn("ebitda", bundle["ttm"])
        self.assertNotIn("ebitda", bundle["annual"])

    def test_ttm_not_for_lenders(self):
        from quant.sec import consumer
        registry = MetricRegistry.load()
        builder, _ = standard_company(2000000093, build_year_ends(date(2013, 12, 31), 13),
                                      lambda year: 1000.0 * (year - 2010), flow_concepts=NO_OI + (DA, INTEREST))
        bundle = consumer.build_consumer_bundle(2000000093, builder.company_facts("LENDER"), registry,
                                                as_of="2026-09-14", tickers=["LNDX"], sic="6199")
        self.assertNotIn("ebitda", bundle["ttm"])
