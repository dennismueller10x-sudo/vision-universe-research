"""Mapping 1.11.0: Nettokredite der Banken nach CECL (ASC 326).

Seit 2020 melden die meisten Banken ihre Nettokredite als
FinancingReceivableExcludingAccruedInterestAfterAllowanceForCreditLoss,
einige davor als LoansReceivableNet; zugeordnet war nur
LoansAndLeasesReceivableNetReportedAmount. Gemessen (07.12.2026, SEC
companyfacts, 298 Banken mit Einlagen im Produktumfang): Kredite im letzten
Geschaeftsjahr 9 -> 207; JPMorgan hatte nach 2015 keinen Wert mehr.
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from quant.sec.registry import MetricRegistry
from quant.sec.normalize import normalize_company
from quant.sec.provider import SECProvider
from quant.tests.fixtures import FactsBuilder

CECL = "FinancingReceivableExcludingAccruedInterestAfterAllowanceForCreditLoss"


class _NullClient:
    pass


def loans(builder, registry, cik, year):
    raw = list(SECProvider(client=_NullClient()).iter_raw_facts(builder.company_facts()))
    result = normalize_company(str(cik).zfill(10), raw, registry, filing_metadata=builder.filings, industry="BANK")
    fact = result.factbook.get("loans_and_leases_net", year, "FY")
    return fact.observations[0].value if fact else None


class BankLoansCeclTests(unittest.TestCase):
    def setUp(self):
        self.registry = MetricRegistry.load()

    def test_concepts_and_precedence(self):
        self.assertGreaterEqual(tuple(map(int, self.registry.mapping_version.split("."))), (1, 11, 0))
        rules = {r.concept: r.priority for r in self.registry.get("loans_and_leases_net").concepts}
        self.assertLess(rules["LoansAndLeasesReceivableNetReportedAmount"], rules[CECL])
        self.assertLess(rules[CECL], rules["LoansReceivableNet"])

    def test_cecl_concept_fills_the_year(self):
        b = FactsBuilder(2000000201)
        b.add("us-gaap", CECL, "USD", 1300.0, "2024-12-31", None, "acc-24", "10-K", "2025-02-20", fy=2024, fp="FY")
        self.assertEqual(loans(b, self.registry, 2000000201, 2024), 1300.0)

    def test_original_concept_keeps_precedence(self):
        b = FactsBuilder(2000000202)
        for concept, value in (("LoansAndLeasesReceivableNetReportedAmount", 900.0), (CECL, 905.0), ("LoansReceivableNet", 910.0)):
            b.add("us-gaap", concept, "USD", value, "2023-12-31", None, "acc-23", "10-K", "2024-02-20", fy=2023, fp="FY")
        self.assertEqual(loans(b, self.registry, 2000000202, 2023), 900.0)


if __name__ == "__main__":
    unittest.main()
