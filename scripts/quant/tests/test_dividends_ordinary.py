"""Mapping 1.13.0: PaymentsOfOrdinaryDividends als dritter Rueckfall fuer dividends_paid.

Gemessen (25.12.2026, SEC-Frames CY2025): 104 Emittenten melden das Konzept, 88 im
Produkt; dort fehlte die Dividende 2025 bei 76 (u. a. JNJ, PFE, BAC, QCOM, GE).
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from quant.sec.registry import MetricRegistry
from quant.tests.fixtures import FactsBuilder
from quant.tests.test_normalize_periods import normalize

COMMON = "PaymentsOfDividendsCommonStock"
TOTAL = "PaymentsOfDividends"
ORDINARY = "PaymentsOfOrdinaryDividends"


class OrdinaryDividendsTests(unittest.TestCase):
    def setUp(self):
        self.registry = MetricRegistry.load()

    def dividends(self, cik, facts):
        builder = FactsBuilder(cik)
        for concept, value in facts:
            builder.add("us-gaap", concept, "USD", value, "2025-12-31", "2025-01-01",
                        "acc-25", "10-K", "2026-02-20", fy=2025, fp="FY")
        result, _ = normalize(builder, self.registry, cik)
        fact = result.factbook.get("dividends_paid", 2025, "FY")
        return None if fact is None else fact.observations[0].value

    def test_registry_order(self):
        self.assertGreaterEqual(tuple(map(int, self.registry.mapping_version.split("."))), (1, 13, 0))
        self.assertEqual([(c.concept, c.priority) for c in self.registry.get("dividends_paid").concepts],
                         [(COMMON, 10), (TOTAL, 20), (ORDINARY, 30)])

    def test_used_when_the_first_two_are_missing(self):
        self.assertEqual(self.dividends(2000000401, ((ORDINARY, 300.0),)), 300.0)

    def test_common_stock_keeps_precedence(self):
        self.assertEqual(self.dividends(2000000402, ((ORDINARY, 300.0), (COMMON, 280.0))), 280.0)

    def test_total_keeps_precedence(self):
        self.assertEqual(self.dividends(2000000403, ((ORDINARY, 300.0), (TOTAL, 310.0))), 310.0)

    def test_capital_distributions_stay_unmapped(self):
        self.assertEqual(self.registry.metrics_for_concept("us-gaap", "PaymentsOfCapitalDistribution"), [])
        self.assertIsNone(self.dividends(2000000404, (("PaymentsOfCapitalDistribution", 500.0),)))


if __name__ == "__main__":
    unittest.main()
