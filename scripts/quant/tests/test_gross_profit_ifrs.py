"""Mapping 1.10.0: Bruttogewinn und Umsatzkosten fuer IFRS-Einreicher.

Gemessen (06.12.2026): 2.299 von 5.167 Emittenten hatten keinen
gross_profit. Bei Banken, Versicherern und Immobilienwerten gibt es die
Groesse nicht. Unter den uebrigen 890 meldet rund ein Fuenftel nach IFRS
(ifrs-full:GrossProfit, ifrs-full:CostOfSales) - beide Konzepte waren
nicht zugeordnet, obwohl Umsatz, Ergebnis und Bilanz es laengst sind.
Stichprobe 160 Emittenten (SEC companyfacts): 2 -> 37 mit Bruttogewinn.
"""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from quant.sec.registry import MetricRegistry
from quant.tests.fixtures import FactsBuilder
from quant.tests.test_normalize_periods import normalize


class GrossProfitIfrsTests(unittest.TestCase):
    def setUp(self):
        self.registry = MetricRegistry.load()

    def test_version_and_concepts(self):
        self.assertGreaterEqual(tuple(map(int, self.registry.mapping_version.split("."))), (1, 10, 0))
        self.assertEqual([m for m, _ in self.registry.metrics_for_concept("ifrs-full", "GrossProfit")], ["gross_profit"])
        self.assertEqual([m for m, _ in self.registry.metrics_for_concept("ifrs-full", "CostOfSales")], ["cost_of_revenue"])

    def test_us_gaap_keeps_precedence(self):
        for metric in ("gross_profit", "cost_of_revenue"):
            concepts = self.registry.get(metric).concepts
            usgaap = [r.priority for r in concepts if r.taxonomy == "us-gaap"]
            ifrs = [r.priority for r in concepts if r.taxonomy == "ifrs-full"]
            self.assertTrue(ifrs and max(usgaap) < min(ifrs), metric)

    def test_reported_ifrs_gross_profit_is_mapped(self):
        builder = FactsBuilder(2000000101)
        for concept, value in (("Revenue", 250.0), ("GrossProfit", 90.0), ("CostOfSales", 160.0)):
            builder.add("ifrs-full", concept, "EUR", value, "2023-12-31", "2023-01-01",
                        "acc-1", "20-F", "2024-03-12", fy=2023, fp="FY")
        result, _ = normalize(builder, self.registry, 2000000101)
        gross = result.factbook.get("gross_profit", 2023, "FY")
        cost = result.factbook.get("cost_of_revenue", 2023, "FY")
        self.assertIsNotNone(gross)
        self.assertIsNotNone(cost)
        self.assertEqual(gross.observations[0].value, 90.0)
        self.assertEqual(gross.observations[0].unit, "EUR")


if __name__ == "__main__":
    unittest.main()
