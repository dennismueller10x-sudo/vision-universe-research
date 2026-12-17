"""Formel 1.6.0 / Mapping 1.12.0: Nettokredite der Banken aus brutto minus Risikovorsorge.

Manche Banken melden in einzelnen Jahren keinen Nettowert, aber die Kredite brutto
und die Risikovorsorge getrennt (JPMorgan 2019: LoansAndLeasesReceivableNetOfDeferredIncome
und LoansAndLeasesReceivableAllowance). Gemessen 11.12.2026 (SEC companyfacts, 61 Banken
mit Luecken): 34 von 168 Lueckenjahren so fuellbar. Der gemeldete Nettowert hat Vorrang;
Nicht-Banken bekommen die Ableitung nie.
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
from quant.tests.fixtures import FactsBuilder

GROSS = "LoansAndLeasesReceivableNetOfDeferredIncome"
ALLOWANCE = "LoansAndLeasesReceivableAllowance"
NET = "LoansAndLeasesReceivableNetReportedAmount"


class _NullClient:
    def get_json(self, url, use_cache=True):  # pragma: no cover
        raise AssertionError("no network in tests")


def derived_loans(cik, facts, industry="BANK"):
    registry = MetricRegistry.load()
    b = FactsBuilder(cik)
    for concept, value in facts:
        b.add("us-gaap", concept, "USD", value, "2019-12-31", None, "acc-19", "10-K", "2020-02-25", fy=2019, fp="FY")
    raw = list(SECProvider(client=_NullClient()).iter_raw_facts(b.company_facts()))
    result = normalize_company(str(cik).zfill(10), raw, registry, filing_metadata=b.filings, industry=industry)
    return reconstruct(PeriodResolver(result.factbook, registry), 2019, "FY", date(2020, 6, 1)).get("loans_and_leases_net")


class BankLoansDerivedTests(unittest.TestCase):
    def test_registry_and_formula_version(self):
        from quant.sec import version
        registry = MetricRegistry.load()
        self.assertGreaterEqual(tuple(map(int, registry.mapping_version.split("."))), (1, 12, 0))
        self.assertGreaterEqual(tuple(map(int, version.FORMULA_VERSION.split("."))), (1, 6, 0))
        self.assertEqual([c.concept for c in registry.get("loans_and_leases_gross").concepts][0], GROSS)

    def test_gross_minus_allowance_when_net_missing(self):
        fact = derived_loans(2000000301, ((GROSS, 1000.0), (ALLOWANCE, 30.0)))
        self.assertTrue(fact is not None and fact.available)
        self.assertEqual(fact.value, 970.0)

    def test_reported_net_keeps_precedence(self):
        fact = derived_loans(2000000302, ((NET, 965.0), (GROSS, 1000.0), (ALLOWANCE, 30.0)))
        self.assertEqual(fact.value, 965.0)

    def test_gross_alone_stays_a_gap(self):
        fact = derived_loans(2000000303, ((GROSS, 1000.0),))
        self.assertTrue(fact is None or not fact.available)

    def test_non_banks_never_derive(self):
        self.assertIsNone(derived_loans(2000000304, ((GROSS, 1000.0), (ALLOWANCE, 30.0)), industry=None))


if __name__ == "__main__":
    unittest.main()
