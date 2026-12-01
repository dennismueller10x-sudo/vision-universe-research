"""Quellen ausgeschiedener Emittenten stilllegen (Folgeglied der Umfangsfolge, Steuerung 30.11.2026)."""
import json
import tempfile
import unittest
from pathlib import Path

from company_intelligence.retire_exited_sources import REASON, SOURCES, main, retire


def src(company, verified=True, active=True, **extra):
    return {'companyId': company, 'verified': verified, 'active': active, 'url': 'https://ir.example.com/' + company, **extra}


class RetireTest(unittest.TestCase):
    def test_retires_only_verified_sources_of_issuers_outside_the_universe(self):
        sources = [src('iss_a'), src('iss_b'), src('iss_b', verified=False, active=False, retiredReason='X'), src('iss_c', verified=False)]
        changed, issuers = retire(sources, {'iss_a'})
        self.assertEqual((1, ['iss_b']), (changed, issuers))
        self.assertEqual([True, True], [sources[0]['verified'], sources[0]['active']])
        self.assertEqual([False, False, REASON], [sources[1]['verified'], sources[1]['active'], sources[1]['retiredReason']])
        self.assertEqual('X', sources[2]['retiredReason'], 'bereits stillgelegte Quellen bleiben unveraendert')
        self.assertNotIn('retiredReason', sources[3], 'unverifizierte Quellen werden nicht angefasst')
        self.assertEqual(4, len(sources), 'nichts wird geloescht')

    def test_idempotent(self):
        sources = [src('iss_b')]
        retire(sources, set())
        before = json.dumps(sources, sort_keys=True)
        self.assertEqual((0, []), retire(sources, set()))
        self.assertEqual(before, json.dumps(sources, sort_keys=True))

    def _root(self, tmp, universe_ciks, sources):
        root = Path(tmp)
        (root / 'quant/data/universe/instruments').mkdir(parents=True)
        rows = [{'instrumentId': 'vu_%014x' % n, 'symbol': 'T%d' % n, 'securityType': 'COMMON_STOCK', 'active': True,
                 'productEligibility': 'ELIGIBLE', 'cik': cik, 'issuerId': 'iss_cik_' + cik} for n, cik in enumerate(universe_ciks)]
        (root / 'quant/data/universe/instruments/a.json').write_text(json.dumps({'instruments': rows}))
        (root / 'company-intelligence/config').mkdir(parents=True)
        (root / SOURCES).write_text(json.dumps(sources, indent=2) + '\n')
        return root

    def test_cli_check_apply_and_the_universe_definition_of_the_test(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = self._root(tmp, ['0000000001'], [src('iss_cik_0000000001'), src('iss_cik_0000000002')])
            self.assertEqual(1, main(['--check'], root), 'check meldet Handlungsbedarf, schreibt nichts')
            self.assertTrue(json.loads((root / SOURCES).read_text())[1]['verified'])
            self.assertEqual(0, main(['--apply'], root))
            written = json.loads((root / SOURCES).read_text())
            self.assertEqual([True, False], [s['verified'] for s in written])
            self.assertEqual(0, main(['--check'], root), 'danach ist nichts mehr stillzulegen')
            self.assertTrue((root / SOURCES).read_text().endswith('\n'))

    def test_second_apply_leaves_the_file_byte_identical(self):
        # Quant 30.11.2026: ohne neuen Abgang darf --apply nichts aendern, sonst erzeugt jede Eignung einen Leer-Commit
        with tempfile.TemporaryDirectory() as tmp:
            root = self._root(tmp, ['0000000001'], [src('iss_cik_0000000001'), src('iss_cik_0000000002')])
            self.assertEqual(0, main(['--apply'], root))
            first = (root / SOURCES).read_bytes()
            self.assertEqual(0, main(['--apply'], root))
            self.assertEqual(first, (root / SOURCES).read_bytes())

    def test_the_committed_sources_have_nothing_left_to_retire(self):
        # dieselbe Pruefung wie test_coverage_cost, gegen den eingecheckten Stand
        root = Path(__file__).resolve().parents[3]
        self.assertEqual(0, main(['--check'], root))


if __name__ == '__main__':
    unittest.main()
