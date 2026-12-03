import sys
import unittest
import json
import tempfile
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
from company_intelligence.source_registry_audit import failure_class, issuer_market_cap_bucket, issuer_region, issuer_coverage
from company_intelligence.store import Store
from test_engine import company

class SourceRegistryAuditTests(unittest.TestCase):
 def test_distinguishes_explicit_robots_block_from_unclassified_http_403(self):
    self.assertEqual(failure_class({'active':True,'lastError':'SourceError:ROBOTS_DISALLOWED'}),'ROBOTS_BLOCKED')
    self.assertEqual(failure_class({'active':True,'lastError':'SourceError:HTTP_403'}),'HTTP_403_UNCLASSIFIED')
    self.assertEqual(failure_class({'active':True,'lastError':'SourceError:ROBOTS_UNAVAILABLE:HTTP_403'}),'ROBOTS_TEMPORARY_FAILURE')

 def test_keeps_auth_removed_rate_limit_and_parse_failures_separate(self):
    self.assertEqual(failure_class({'active':True,'lastError':'HTTP_401'}),'AUTH_REQUIRED')
    self.assertEqual(failure_class({'active':True,'lastError':'HTTP_410'}),'SOURCE_REMOVED')
    self.assertEqual(failure_class({'active':True,'lastError':'HTTP_429'}),'RATE_LIMITED')
    self.assertEqual(failure_class({'active':True,'lastError':'PARSE_INVALID_XML'}),'PARSE_FAILURE')

 def test_inactive_source_is_not_claimed_as_pollable_or_broken(self):
    self.assertEqual(failure_class({'active':False}),'INACTIVE')
    self.assertEqual(failure_class({'active':False,'disabledReason':'SOURCE_REMOVED'}),'REMOVED')

 def test_market_cap_requires_dated_single_common_share_evidence(self):
    with tempfile.TemporaryDirectory() as tmp:
     root=Path(tmp);stock=root/'discover/data/stocks/US_REAL';stock.mkdir(parents=True)
     c=company();c['listings'][0]['securityType']='COMMON_STOCK'
     (stock/'AAPL.json').write_text(json.dumps({'asOf':'2026-10-12','price':{'value':10},'fundamentals':{'valuation':{'marketCap':{'value':1e9}}}}))
     s=Store(root/'state.sqlite')
     try:
      s.set_state('financials:'+c['companyId'],{'metrics':{'shares_outstanding':{'current':{'value':100_000_000,'unit':'shares','periodEnd':'2026-09-30'}}}})
      with patch('company_intelligence.source_registry_audit.ROOT',root):
       self.assertEqual(issuer_market_cap_bucket(c,s,'2026-10-13T00:00:00Z'),'SMALL_CAP')
       c['listings'].append(dict(c['listings'][0],symbol='AAPL.B'))
       self.assertEqual(issuer_market_cap_bucket(c,s,'2026-10-13T00:00:00Z'),'MULTI_LISTING_OR_NONCOMMON')
     finally:s.close()

 def test_issuer_coverage_counts_blocked_issuers_with_and_without_other_current_sources(self):
    # Steuerung 30.11.2026: wie viele Emittenten mit blockierter Quelle sind ueber andere Quellen oder die SEC-Spur abgedeckt?
    rows={'A':{'allowed':3,'blocked':1,'current':2},   # blockiert, aber andere aktuelle Quellen
          'B':{'allowed':2,'blocked':2,'current':0},   # alles blockiert, SEC-Spur hat kuerzlich geprueft
          'C':{'allowed':1,'blocked':1,'current':0},   # alles blockiert, SEC-Pruefung zu alt
          'D':{'allowed':2,'blocked':0,'current':1},   # nicht betroffen
          'E':{'allowed':1,'blocked':1,'current':0}}   # alles blockiert, keine CIK
    cov=issuer_coverage(rows,{'A':True,'B':True,'C':True,'D':True,'E':False},
        {'B':'2026-11-29T10:00:00Z','C':'2026-11-10T10:00:00Z','A':'2026-11-29T10:00:00Z'},'2026-11-30T05:00:00Z')
    self.assertEqual(cov['issuersWithAllowedSources'],5)
    self.assertEqual(cov['issuersWithBlockedSource'],4)
    self.assertEqual(cov['blockedIssuersWithOtherCurrentSource'],1)
    self.assertEqual(cov['blockedIssuersAllSourcesBlocked'],3)
    self.assertEqual(cov['blockedIssuersWithoutCurrentSource'],3)
    self.assertEqual(cov['withoutCurrentSourceWithCik'],2)
    self.assertEqual(cov['withoutCurrentSourceCoveredBySecLane'],1)
    self.assertEqual(cov['withoutAnyCurrentCoverage'],2)
    # nur Zahlen und eine Basis-Beschreibung, keine Emittentenkennungen
    self.assertTrue(all(isinstance(v,(int,str)) for v in cov.values()))
    self.assertNotIn('"A"',json.dumps(cov))
    empty=issuer_coverage({},{},{},'2026-11-30T05:00:00Z')
    self.assertEqual(empty['issuersWithBlockedSource'],0);self.assertEqual(empty['withoutAnyCurrentCoverage'],0)

 def test_audit_report_carries_the_issuer_coverage(self):
    text=(Path(__file__).resolve().parents[1]/'source_registry_audit.py').read_text(encoding='utf-8')
    self.assertIn("'issuerCoverage':coverage",text)
    self.assertIn("universeSecCheck:",text)

 def test_region_uses_sec_business_country_then_honest_listing_fallback(self):
    with tempfile.TemporaryDirectory() as tmp:
     c=company();c['listings'][0]['country']='US';s=Store(Path(tmp)/'state.sqlite')
     try:
      self.assertEqual(issuer_region(s,c),'US_LISTING_ONLY')
      s.set_state('profileQaIssuerMetadata:'+c['companyId'],{'addresses':{'business':{'stateOrCountry':'CH','stateOrCountryDescription':'Switzerland'}}})
      self.assertEqual(issuer_region(s,c),'EUROPE')
     finally:s.close()


class BlockedOverdueTest(unittest.TestCase):
    """Blockierte Quellen, die laenger als 7 Tage faellig sind (Steuerung 01.12.2026: abrufbarer Rueckstand)."""

    def test_counts_only_blocked_sources_overdue_for_more_than_seven_days(self):
        from company_intelligence.source_registry_audit import blocked_overdue_over_seven_days as f
        stamp = '2026-12-01T04:00:00Z'
        blocked = 'ROBOTS_UNAVAILABLE:HTTP_403'
        self.assertEqual(1, f({'lastError': blocked, 'failureCount': 5, 'nextCheck': '2026-11-20T00:00:00Z'}, stamp))
        self.assertEqual(0, f({'lastError': blocked, 'failureCount': 5, 'nextCheck': '2026-11-28T00:00:00Z'}, stamp), 'nur 3 Tage faellig')
        self.assertEqual(0, f({'lastError': blocked, 'failureCount': 5, 'nextCheck': '2026-12-05T00:00:00Z'}, stamp), 'ruht noch')
        self.assertEqual(0, f({'lastError': 'HTTP_503', 'failureCount': 5, 'nextCheck': '2026-11-01T00:00:00Z'}, stamp), 'nicht blockiert')
        self.assertEqual(0, f({'lastError': blocked, 'failureCount': 0, 'nextCheck': '2026-11-01T00:00:00Z'}, stamp), 'ohne Fehlschlag gilt lastSuccess+Intervall')
        self.assertEqual(0, f({'lastError': blocked, 'failureCount': 2}, stamp), 'ohne nextCheck nicht zaehlen')
        self.assertEqual(0, f({'lastError': blocked, 'failureCount': 2, 'nextCheck': 'kaputt'}, stamp))

    def test_audit_report_carries_the_count(self):
        text = (Path(__file__).resolve().parents[1] / 'source_registry_audit.py').read_text(encoding='utf-8')
        self.assertIn("'overdueSevenDays':blocked_overdue7,'longRestSources':blocked_long_rest}", text)


class LongRestTest(unittest.TestCase):
    """28-Tage-Ruhe getrennt ausgewiesen, Abdeckung nicht schoengerechnet (Steuerung 03.12.2026, Bedingungen 1 und 2)."""

    def test_long_rest_counts_blocked_sources_from_the_sixth_failure(self):
        from company_intelligence.source_registry_audit import blocked_in_long_rest as f
        blocked = 'ROBOTS_UNAVAILABLE:HTTP_403'
        self.assertEqual([f({'lastError': blocked, 'failureCount': n}) for n in (0, 3, 5, 6, 7)], [0, 0, 0, 1, 1])
        self.assertEqual(0, f({'lastError': 'ROBOTS_UNAVAILABLE:HTTP_503', 'failureCount': 9}), 'nur robots 403/401')
        self.assertEqual(0, f({'lastError': 'ROBOTS_DISALLOWED', 'failureCount': 9}))
        self.assertEqual(0, f({}))

    def test_issuers_whose_only_sources_rest_stay_visible_as_without_current_source(self):
        from company_intelligence.source_registry_audit import issuer_coverage
        # Quellen in 28-Tage-Ruhe sind blockiert und damit nie "aktuell": der Emittent bleibt ohne aktuelle Quelle (und ohne SEC-Spur ohne jede Abdeckung)
        rows = {'only_rest': {'allowed': 2, 'blocked': 2, 'current': 0}, 'mixed': {'allowed': 3, 'blocked': 1, 'current': 2}}
        cov = issuer_coverage(rows, {'only_rest': True, 'mixed': True}, {}, '2026-12-03T05:00:00Z')
        self.assertEqual(1, cov['blockedIssuersWithoutCurrentSource'])
        self.assertEqual(1, cov['withoutAnyCurrentCoverage'])
        self.assertEqual(1, cov['blockedIssuersWithOtherCurrentSource'])
