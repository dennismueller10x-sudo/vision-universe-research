"""Messung je Spur und Ausgang (Steuerung 01.12.2026): nur Zaehler, keine Verhaltensaenderung."""
import unittest
from pathlib import Path

from company_intelligence import pipeline
from company_intelligence.pipeline import source_diag_class, source_diag_line, source_diag_record


class SourceDiagTest(unittest.TestCase):
    def setUp(self):
        pipeline.SOURCE_DIAG.clear()

    def test_classes(self):
        self.assertEqual('blocked_1', source_diag_class('ROBOTS_UNAVAILABLE:HTTP_403', 1))
        self.assertEqual('blocked_2', source_diag_class('ROBOTS_UNAVAILABLE:HTTP_403', 2))
        self.assertEqual('blocked_3plus', source_diag_class('ROBOTS_UNAVAILABLE:HTTP_403', 3))
        self.assertEqual('blocked_3plus', source_diag_class('ROBOTS_UNAVAILABLE:HTTP_401', 9))
        self.assertEqual('dead', source_diag_class('HTTP_404', 1))
        self.assertEqual('dead', source_diag_class('HTTP_410', 4))
        self.assertEqual('robots_disallowed', source_diag_class('ROBOTS_DISALLOWED', 1))
        self.assertEqual('other_failure', source_diag_class('ROBOTS_UNAVAILABLE:NETWORK_UNAVAILABLE', 2))
        self.assertEqual('other_failure', source_diag_class('HTTP_503', 1))

    def test_line_has_only_lanes_and_numbers(self):
        for lane, outcome in [('IR_FEED', 'ok'), ('IR_FEED', 'ok'), ('IR_MATERIALS', 'blocked_3plus'), ('IR_FEED', 'dead')]:
            source_diag_record(lane, outcome)
        line = source_diag_line(pipeline.SOURCE_DIAG)
        self.assertEqual('SOURCE_DIAG IR_FEED:dead=1,ok=2 IR_MATERIALS:blocked_3plus=1', line)
        self.assertNotIn('http', line)
        self.assertEqual('SOURCE_DIAG none', source_diag_line({}))

    def test_a_broken_counter_never_breaks_a_source(self):
        original = pipeline.SOURCE_DIAG
        try:
            pipeline.SOURCE_DIAG = None
            source_diag_record('IR_FEED', 'ok')  # darf nicht werfen
        finally:
            pipeline.SOURCE_DIAG = original

    def test_unusual_source_type_is_sanitised(self):
        source_diag_record('ir feed;http://x', 'ok')
        self.assertEqual('SOURCE_DIAG IRFEEDHTTPX:ok=1', source_diag_line(pipeline.SOURCE_DIAG), 'nur Grossbuchstaben, Ziffern und Unterstrich')

    def test_pipeline_records_success_and_failure_and_changes_no_delay(self):
        text = (Path(pipeline.__file__)).read_text(encoding='utf-8')
        self.assertIn("source_diag_record(source.get('type'), 'ok')", text)
        self.assertIn("source_diag_record(source.get('type'), source_diag_class(error_text, failure_count))", text)
        self.assertIn('delay = 7 * 24', text)  # Verzoegerungsregeln (#2481) unveraendert
        self.assertIn('file=sys.stderr', text, 'stderr wie HOST_DIAG, stdout ist das JSON-Ergebnis')
        self.assertIn('SOURCE_DIAG_MIN', text)


if __name__ == '__main__':
    unittest.main()
