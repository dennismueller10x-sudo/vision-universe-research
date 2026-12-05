"""Mapping 1.9.0: Schulden, die nicht als LongTermDebt* getaggt sind.

Gemessen (03.12.2026) an den 1.975 Produkttiteln mit Boersenwert, aber ohne
total_debt: Cloudflare (ConvertibleDebtNoncurrent/-Current), viele Software-
und Biotech-Werte melden ihre Schuld nur als Wandelanleihe, Note, Darlehen
oder Kreditlinie. Die Konzeptlisten der beiden Summanden werden erweitert; seit dem
05.12.2026 (Owner) zaehlt eine Seite ohne jedes Konzept als 0
(quant/methodology/fundamentals-debt-v1.json, ONE_SIDE_AS_ZERO).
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
from quant.tests.fixtures import build_year_ends, standard_company

BASE = (("Assets", "USD", 2.5), ("StockholdersEquity", "USD", 1.2),
        ("CashAndCashEquivalentsAtCarryingValue", "USD", 0.4))


class _NullClient:
    def get_json(self, url, use_cache=True):  # pragma: no cover
        raise AssertionError("no network in tests")


def derived_for(cik, debt_concepts):
    registry = MetricRegistry.load()
    builder, _ = standard_company(cik, build_year_ends(date(2018, 12, 31), 8),
                                  lambda year: 1000.0 * (year - 2017),
                                  instant_concepts=BASE + tuple(debt_concepts))
    raw = list(SECProvider(client=_NullClient()).iter_raw_facts(builder.company_facts()))
    result = normalize_company(str(cik).zfill(10), raw, registry, filing_metadata=builder.filings)
    return reconstruct(PeriodResolver(result.factbook, registry), 2025, "FY", date(2026, 3, 1))


class DebtConceptTests(unittest.TestCase):
    def test_convertible_notes_make_total_debt(self):
        d = derived_for(3100000001, (("ConvertibleDebtNoncurrent", "USD", 0.5),
                                     ("ConvertibleDebtCurrent", "USD", 0.1)))
        self.assertTrue(d["total_debt"].available)
        self.assertAlmostEqual(d["total_debt"].value, 8000.0 * 0.6, places=2)

    def test_notes_and_loans_payable_make_total_debt(self):
        d = derived_for(3100000002, (("LongTermNotesPayable", "USD", 0.3),
                                     ("NotesPayableCurrent", "USD", 0.05)))
        self.assertAlmostEqual(d["total_debt"].value, 8000.0 * 0.35, places=2)

    def test_the_reported_long_term_line_keeps_precedence(self):
        d = derived_for(3100000003, (("LongTermDebtNoncurrent", "USD", 0.5),
                                     ("ConvertibleDebtNoncurrent", "USD", 0.2),
                                     ("LongTermDebtCurrent", "USD", 0.1)))
        self.assertAlmostEqual(d["total_debt"].value, 8000.0 * 0.6, places=2)

    def test_one_reported_side_counts_the_other_as_zero(self):
        """Owner 05.12.2026 (Methodik fundamentals-debt-v1.1.0): Snowflake/CrowdStrike-Fall."""
        d = derived_for(3100000004, (("ConvertibleDebtNoncurrent", "USD", 0.5),))
        self.assertTrue(d["total_debt"].available)
        self.assertAlmostEqual(d["total_debt"].value, 8000.0 * 0.5, places=2)
        self.assertIn("ONE_SIDE_REPORTED:long_term_debt", d["total_debt"].flags)
        d = derived_for(3100000005, (("NotesPayableCurrent", "USD", 0.1),))
        self.assertAlmostEqual(d["total_debt"].value, 8000.0 * 0.1, places=2)
        self.assertIn("ONE_SIDE_REPORTED:short_term_debt", d["total_debt"].flags)

    def test_both_sides_carry_no_one_side_mark(self):
        d = derived_for(3100000006, (("ConvertibleDebtNoncurrent", "USD", 0.5),
                                     ("ConvertibleDebtCurrent", "USD", 0.1)))
        self.assertFalse([f for f in d["total_debt"].flags if f.startswith("ONE_SIDE")])

    def test_no_debt_concept_at_all_stays_empty(self):
        """Owner 05.12.2026: ohne jeden Schuldenposten keine 0, sondern eine Luecke mit Grund."""
        d = derived_for(3100000007, ())
        self.assertFalse(d["total_debt"].available)

    def test_no_finance_lease_and_no_double_counting_total_concepts(self):
        registry = MetricRegistry.load()
        for metric in ("long_term_debt", "short_term_debt"):
            names = {rule.concept for rule in registry.get(metric).concepts}
            self.assertFalse({n for n in names if "Lease" in n}, metric)
            # Gesamtbetraege ueber kurz- und langfristig gehoeren in keinen der Summanden
            # (ConvertibleNotesPayable, NotesPayable, LoansPayable, LineOfCredit enthalten beide Seiten).
            self.assertFalse(names & {"ConvertibleNotesPayable", "NotesPayable", "LoansPayable",
                                      "LineOfCredit", "DebtAndCapitalLeaseObligations"}, metric)


if __name__ == "__main__":
    unittest.main()
