"""Messung der Wartezeiten im Abruf (Steuerung 29.11.2026): reine Zaehler in stats, keine Verhaltensaenderung.

waitMs            gesamte Wartezeit vor Abrufen (global und je Host)
waitGlobalOnlyMs  der Teil, den allein die globale Grenze (interval) verursacht; ohne sie bliebe nur die Wartezeit je Host
requestMs         Zeit bis zu den Antwortkoepfen
"""
import tempfile
import unittest
from pathlib import Path

from company_intelligence.transport import PublicHTTP, provider_family, host_diag_line


class _Response:
    headers = {}

    def read(self, n=-1):
        return b'ok'

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def _client(tmp, interval=2):
    now = [1000.0]
    sleeps = []

    def sleep(seconds):
        sleeps.append(seconds)
        now[0] += seconds

    http = PublicHTTP(Path(tmp), budget=20, interval=interval, max_seconds=3600, opener=lambda request, timeout=None: _Response(),
                      sleep=sleep, clock=lambda: now[0], validator=lambda url: url)
    return http, sleeps


class TransportTimingTest(unittest.TestCase):
    def test_wait_is_split_into_global_only_and_host(self):
        with tempfile.TemporaryDirectory() as tmp:
            http, sleeps = _client(tmp)
            http.get('https://a.example/1', robots=False, persist=False)   # erster Abruf: keine Wartezeit
            http.get('https://b.example/1', robots=False, persist=False)   # anderer Host: nur die globale Grenze (2 s)
            http.get('https://a.example/2', robots=False, persist=False)   # Host a nach 2 s: die 5 s je Host binden (3 s)
            self.assertEqual([2, 3], sleeps)
            self.assertEqual(5000, http.stats['waitMs'])
            self.assertEqual(2000, http.stats['waitGlobalOnlyMs'], 'nur die 2 s des zweiten Abrufs gehen auf die globale Grenze')
            self.assertGreaterEqual(http.stats['requestMs'], 0)
            self.assertEqual(3, http.requests)

    def test_without_global_interval_only_host_waits_remain(self):
        with tempfile.TemporaryDirectory() as tmp:
            http, sleeps = _client(tmp, interval=0)
            http.get('https://a.example/1', robots=False, persist=False)
            http.get('https://b.example/1', robots=False, persist=False)
            http.get('https://a.example/2', robots=False, persist=False)
            self.assertEqual([5], sleeps, 'Host a muss 5 s warten, Host b gar nicht')
            self.assertEqual(5000, http.stats['waitMs'])
            self.assertEqual(0, http.stats['waitGlobalOnlyMs'])

    def test_counters_exist_and_a_subclass_without_them_does_not_break(self):
        with tempfile.TemporaryDirectory() as tmp:
            http, _ = _client(tmp)
            for key in ('waitMs', 'waitGlobalOnlyMs', 'requestMs'):
                self.assertEqual(0, http.stats[key])
            # eigene stats einer Unterklasse ohne die Messwerte
            http.stats = {k: v for k, v in http.stats.items() if k not in ('waitMs', 'waitGlobalOnlyMs', 'requestMs')}
            http.get('https://a.example/1', robots=False, persist=False)
            http.get('https://b.example/1', robots=False, persist=False)
            self.assertEqual(2000, http.stats['waitMs'])


class HostCountersTest(unittest.TestCase):
    """Abrufe je Host und je Anbieterfamilie (Steuerung 29.11.2026): Messung fuer die Entscheidung ueber Verschraenken und Obergrenze je Host."""

    def test_provider_family(self):
        self.assertEqual('example.com', provider_family('investors.example.com'))
        self.assertEqual('gcs-web.com', provider_family('acme.gcs-web.com'))
        self.assertEqual('example.co.uk', provider_family('ir.example.co.uk'))
        self.assertEqual('example.com', provider_family('EXAMPLE.com'))
        self.assertEqual('localhost', provider_family('localhost'))
        self.assertEqual('', provider_family(None))

    def test_counts_per_host_and_family(self):
        with tempfile.TemporaryDirectory() as tmp:
            http, _ = _client(tmp)
            for url in ['https://a.gcs-web.com/1', 'https://b.gcs-web.com/1', 'https://a.gcs-web.com/2', 'https://a.gcs-web.com/3', 'https://x.example.org/1']:
                http.get(url, robots=False, persist=False)
            self.assertEqual({'a.gcs-web.com': 3, 'b.gcs-web.com': 1, 'x.example.org': 1}, http.host_requests)
            self.assertEqual({'gcs-web.com': 4, 'example.org': 1}, http.family_requests)
            self.assertEqual(3, http.stats['hostMaxRequests'])
            self.assertEqual(4, http.stats['familyMaxRequests'])
            self.assertEqual(3, http.stats['hostsContacted'])
            # alle Messwerte bleiben Zahlen: continuous_refresh.py bildet je Quelle die Differenz der stats
            self.assertTrue(all(isinstance(v, (int, float)) for v in http.stats.values()))
            self.assertEqual(5, http.requests)

    def test_a_counter_error_never_breaks_a_request(self):
        with tempfile.TemporaryDirectory() as tmp:
            http, _ = _client(tmp)
            http.host_requests = None  # kaputter Zaehler
            http.get('https://a.example/1', robots=False, persist=False)
            self.assertEqual(1, http.requests)

    def test_host_diag_line_only_names_and_numbers(self):
        line = host_diag_line({'a.example.com': 5, 'b.example.com': 2, 'z.other.org': 2}, {'example.com': 7, 'other.org': 2}, top=2)
        self.assertEqual('HOST_DIAG requests=9 hosts=3 families=2 topHosts=a.example.com=5,b.example.com=2 topFamilies=example.com=7,other.org=2', line)
        self.assertNotIn('http', line)
        self.assertNotIn('/', line)


if __name__ == '__main__':
    unittest.main()
