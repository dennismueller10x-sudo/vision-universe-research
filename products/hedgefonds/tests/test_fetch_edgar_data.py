"""Offline-Tests der 13F-Logik (kein Netzwerk). Aufruf:
python3 -m unittest scripts/hedgefonds/test_fetch_edgar_data.py"""
import io
import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "producer"))
import fetch_edgar_data as m  # noqa: E402
from fund_meta import FUND_META  # noqa: E402


class Periods(unittest.TestCase):
    def test_recent_13fs_prefers_latest_amendment(self):
        f = {"form": ["13F-NT", "13F-HR", "10-K", "13F-HR/A", "13F-HR"],
             "accessionNumber": ["1", "2", "3", "4", "5"],
             "filingDate": ["2024-02-14", "2024-05-15", "2024-06-01", "2024-08-20", "2024-08-14"],
             "reportDate": ["2023-12-31", "2024-03-31", "2024-03-31", "2024-06-30", "2024-06-30"]}
        r = m.find_recent_13fs(f, 2)
        self.assertEqual([x["accession"] for x in r], ["4", "2"])

    def test_bulk_window(self):
        self.assertEqual(m.bulk_window_for_report_period("2024-06-30"), "01jun2024-31aug2024")
        self.assertEqual(m.bulk_window_for_report_period("2025-09-30"), "01sep2025-30nov2025")
        self.assertEqual(m.bulk_window_for_report_period("2023-12-31"), "01dec2023-29feb2024")

    def test_latest_closed_period(self):
        self.assertEqual(m.latest_closed_report_period(date(2026, 10, 3)), "2026-06-30")
        self.assertEqual(m.latest_closed_report_period(date(2026, 8, 31)), "2026-03-31")
        self.assertEqual(m.latest_closed_report_period(date(2026, 3, 1)), "2025-12-31")


class Positions(unittest.TestCase):
    def test_aggregate_splits_options_and_merges_duplicates(self):
        rows = [
            {"issuer": "SPDR", "cusip": "78462F103", "valueUSD": 100, "shares": 1, "putCall": ""},
            {"issuer": "SPDR", "cusip": "78462F103", "valueUSD": 50, "shares": 0.5, "putCall": ""},
            {"issuer": "SPDR", "cusip": "78462F103", "valueUSD": 80, "shares": 1, "putCall": "PUT"},
        ]
        agg = m.aggregate_positions(rows)
        self.assertEqual(len(agg), 2)
        self.assertEqual(agg[0]["valueUSD"], 150)
        self.assertEqual(agg[1]["putCall"], "PUT")

    def test_compute_trades_statuses(self):
        prev = [{"issuer": "A", "cusip": "A", "valueUSD": 100, "shares": 10, "putCall": ""},
                {"issuer": "B", "cusip": "B", "valueUSD": 100, "shares": 10, "putCall": ""},
                {"issuer": "C", "cusip": "C", "valueUSD": 100, "shares": 10, "putCall": ""},
                {"issuer": "D", "cusip": "D", "valueUSD": 100, "shares": 10, "putCall": ""}]
        cur = [{"issuer": "A", "cusip": "A", "valueUSD": 300, "shares": 15, "putCall": ""},
               {"issuer": "B", "cusip": "B", "valueUSD": 50, "shares": 5, "putCall": ""},
               {"issuer": "C", "cusip": "C", "valueUSD": 200, "shares": 10, "putCall": ""},
               {"issuer": "E", "cusip": "E", "valueUSD": 70, "shares": 7, "putCall": ""}]
        t = m.compute_trades(cur, prev)
        st = {k[0]: v["status"] for k, v in t.items()}
        self.assertEqual(st, {"A": "added", "B": "reduced", "C": "unchanged", "D": "sold", "E": "new"})
        self.assertAlmostEqual(t[("A", "")]["estValueUSD"], 100)   # 5 Stück x 20 USD
        self.assertAlmostEqual(t[("A", "")]["deltaPct"], 50)
        self.assertEqual(t[("D", "")]["estValueUSD"], -100)
        lists, counts = m.trade_lists(t, 10)
        self.assertEqual(counts, {"new": 1, "added": 1, "reduced": 1, "sold": 1})

    def test_diff_holdings_legacy(self):
        prev = [{"issuer": "A", "cusip": "111", "valueUSD": 100, "shares": 1},
                {"issuer": "B", "cusip": "222", "valueUSD": 200, "shares": 2}]
        cur = [{"issuer": "A", "cusip": "111", "valueUSD": 150, "shares": 1},
               {"issuer": "C", "cusip": "333", "valueUSD": 50, "shares": 3}]
        opened, closed = m.diff_holdings(cur, prev)
        self.assertEqual([h["cusip"] for h in opened], ["333"])
        self.assertEqual([h["cusip"] for h in closed], ["222"])

    def test_parse_info_table_put_call(self):
        xml = b"""<informationTable xmlns="http://www.sec.gov/edgar/document/thirteenf/informationtable">
        <infoTable><nameOfIssuer>X</nameOfIssuer><titleOfClass>COM</titleOfClass><cusip>abc</cusip>
        <value>10</value><shrsOrPrnAmt><sshPrnamt>2</sshPrnamt><sshPrnamtType>SH</sshPrnamtType></shrsOrPrnAmt>
        <putCall>Put</putCall></infoTable></informationTable>"""
        h = m.parse_info_table_xml(xml)[0]
        self.assertEqual((h["cusip"], h["putCall"], h["valueUSD"], h["shares"]), ("ABC", "PUT", 10.0, 2.0))


class Units(unittest.TestCase):
    def test_thousands_reporting_is_scaled(self):
        rows = [{"valueUSD": v, "shares": sh, "putCall": "", "shareType": "SH"}
                for v, sh in [(150, 1000), (90, 2000), (4000, 50000)]]   # 0,15 $/Stück -> Tausender
        out, f = m.normalize_units(rows)
        self.assertEqual(f, 1000)
        self.assertEqual(out[0]["valueUSD"], 150000)

    def test_thousandfold_too_high_is_scaled_down(self):
        rows = [{"valueUSD": v, "shares": sh, "putCall": "", "shareType": "SH"}
                for v, sh in [(34781400000, 3390000), (31568503000, 2948729), (30502403000, 2816473)]]
        out, f = m.normalize_units(rows)
        self.assertEqual(f, 0.001)
        self.assertAlmostEqual(out[0]["valueUSD"], 34781400)

    def test_spac_fund_with_cheap_warrants_untouched(self):
        rows = [{"valueUSD": 34781400, "shares": 3390000, "putCall": "", "shareType": "SH"},
                {"valueUSD": 31568503, "shares": 2948729, "putCall": "", "shareType": "SH"}] + \
               [{"valueUSD": 50000, "shares": 200000, "putCall": "", "shareType": "SH"} for _ in range(20)]
        self.assertEqual(m.normalize_units(rows)[1], 1)

    def test_bond_portfolio_too_high(self):
        rows = [{"valueUSD": 321607659000, "shares": 176537000, "putCall": "", "shareType": "PRN"},
                {"valueUSD": 181304798000, "shares": 186000000, "putCall": "", "shareType": "PRN"}]
        self.assertEqual(m.normalize_units(rows)[1], 0.001)

    def test_dollar_reporting_untouched(self):
        rows = [{"valueUSD": v, "shares": sh, "putCall": "", "shareType": "SH"}
                for v, sh in [(150000, 1000), (90000, 2000), (4e6, 50000)]]
        self.assertEqual(m.normalize_units(rows)[1], 1)


class Amendments(unittest.TestCase):
    def setUp(self):
        self.orig = (m.fetch_cover, m.fetch_filing_holdings)
        rows = {"orig": [{"issuer": "A", "cusip": "A", "valueUSD": 100, "shares": 1, "putCall": ""},
                         {"issuer": "B", "cusip": "B", "valueUSD": 200, "shares": 2, "putCall": ""}],
                "add": [{"issuer": "C", "cusip": "C", "valueUSD": 50, "shares": 1, "putCall": ""}],
                "rest": [{"issuer": "D", "cusip": "D", "valueUSD": 70, "shares": 1, "putCall": ""}]}
        types = {"add": "NEW HOLDINGS", "rest": "RESTATEMENT"}
        m.fetch_cover = lambda cik, f: ({"value": 1, "entries": 1, "amendmentType": types.get(f["accession"], "")}, [])
        m.fetch_filing_holdings = lambda cik, acc, names=None: [dict(r) for r in rows[acc]]

    def tearDown(self):
        m.fetch_cover, m.fetch_filing_holdings = self.orig

    def f(self, form, acc, filed):
        return {"form": form, "accession": acc, "filedDate": filed, "reportDate": "2026-03-31"}

    def test_new_holdings_amendment_is_merged(self):
        fl = [self.f("13F-HR/A", "add", "2026-06-01"), self.f("13F-HR", "orig", "2026-05-15")]
        pos, used = m.fetch_period_positions("1", fl, "2026-03-31")
        self.assertEqual(sorted(p["cusip"] for p in pos), ["A", "B", "C"])
        self.assertEqual(used["accession"], "add")

    def test_restatement_replaces(self):
        fl = [self.f("13F-HR", "orig", "2026-05-15"), self.f("13F-HR/A", "rest", "2026-06-01")]
        pos, _ = m.fetch_period_positions("1", fl, "2026-03-31")
        self.assertEqual([p["cusip"] for p in pos], ["D"])


class Universe(unittest.TestCase):
    def test_classification(self):
        c = m.classify_bulk_fund
        self.assertEqual(c("Alphabet Inc."), "Unternehmen")
        self.assertEqual(c("Dodge & Cox"), "Vermögensverwaltung")
        self.assertEqual(c("Walleye Trading LLC"), "Marktmacher / Trading")
        self.assertEqual(c("Zurich Insurance Group Ltd/FI"), "Versicherung")
        self.assertEqual(c("Viking Global Investors LP"), "Sonstige")
        self.assertEqual(c("Adage Capital Partners GP, L.L.C."), "Sonstige")

    def test_pretty_name(self):
        self.assertEqual(m.pretty_name("MUSTER KAPITAL GMBH"), "Muster Kapital GmbH")
        self.assertEqual(m.pretty_name("VIKING GLOBAL INVESTORS LP"), "Viking Global Investors LP")
        self.assertEqual(m.pretty_name("Already Fine LLC"), "Already Fine LLC")

    def test_select_universe_filters(self):
        h = lambda issuer, v: {"issuer": issuer, "valueUSD": v}  # noqa: E731
        bulk = {
            "1": {"name": "ALPHA CAPITAL LP", "country": "NY", "holdings": [h("NVIDIA CORP", 5e8)]},
            "2": {"name": "SMITH WEALTH ADVISORS", "country": "OH", "holdings": [h("APPLE INC", 5e8)]},
            "3": {"name": "BETA PARTNERS", "country": "CA", "holdings": [h("ISHARES TR", 4e8), h("APPLE INC", 1e8)]},
            "4": {"name": "MUSTER KAPITAL GMBH", "country": "2M", "holdings": [h("APPLE INC", 6e7)]},
            "5": {"name": "TINY FUND LP", "country": "NY", "holdings": [h("APPLE INC", 1e7)]},
            "6": {"name": "BLACKROCK INC", "country": "NY", "holdings": [h("APPLE INC", 9e9)]},
        }
        got = {e["cik"]: (e["region"], e.get("hf")) for e in m.select_universe(bulk, 1, exclude=set())}
        self.assertEqual(got, {"1": (None, True), "4": ("DE", None)})

    def test_hedgefund_signal(self):
        h = lambda issuer, v, pc="": {"issuer": issuer, "valueUSD": v, "putCall": pc}  # noqa: E731
        bulk = {
            "1": {"name": "LONGONLY INVESTMENT MANAGEMENT LLC", "country": "NY", "holdings": [h("APPLE INC", 5e8)]},
            "2": {"name": "ZETA ADVISORS LLC", "country": "NY", "holdings": [h("APPLE INC", 5e8), h("APPLE INC", 1e7, "PUT")]},
            "3": {"name": "BRANDES INVESTMENT PARTNERS, LP", "country": "CA", "holdings": [h("APPLE INC", 5e8)]},
        }
        got = {e["cik"]: e["hf"] for e in m.select_universe(bulk, 1, exclude=set())}
        self.assertEqual(got, {"1": False, "2": True, "3": False})


class Cusip(unittest.TestCase):
    def test_check_digit(self):
        for c in ("037833100", "594918104", "N07059210", "G1144AAA3", "02079K107"):
            self.assertTrue(m.cusip_valid(c), c)
        for c in ("595112953", "037833101", "03783310X", "12345"):
            self.assertFalse(m.cusip_valid(c), c)


class Meta(unittest.TestCase):
    def test_fund_meta_unique_and_complete(self):
        slugs = [f["slug"] for f in FUND_META]
        ciks = [f["cik"] for f in FUND_META if f.get("cik")]
        self.assertEqual(len(slugs), len(set(slugs)))
        self.assertEqual(len(ciks), len(set(ciks)))
        for f in FUND_META:
            self.assertTrue(f["match"].isupper(), f["slug"])
            self.assertTrue(f["manager"] and f["style"], f["slug"])
        self.assertIn("pershing-square", slugs)

    def test_every_required_investor_has_pinned_cik(self):
        # Ohne hinterlegte CIK hängt ein Investor am SEC-Sammeldatensatz; fehlt der,
        # bleibt sein Portfolio alt (Lauf vom 21.12.2026: 25 von 76).
        for f in FUND_META:
            if f.get("optional"):
                continue
            self.assertRegex(f.get("cik") or "", r"^\d{10}$", f["slug"])


class _Patched(unittest.TestCase):
    def patch(self, name, value):
        old = getattr(m, name)
        setattr(m, name, value)
        self.addCleanup(setattr, m, name, old)


class BulkLookup(_Patched):
    def setUp(self):
        self.patch("REQUEST_DELAY", 0)
        self.patch("parse_bulk_quarter", lambda zf: zf)

    def test_walks_back_past_two_missing_quarters(self):
        # Stand Dezember 2026: sep-nov und jun-aug fehlen bei der SEC, mar-may ist da.
        tried = []

        def download(url):
            tried.append(url)
            if "01mar2026-31may2026" in url:
                return {"0000000001": {"reportDate": "2026-03-31"}}
            raise RuntimeError("HTTP Error 404")
        self.patch("download_bulk_url", download)
        self.patch("http_get", lambda url, **kw: b"<html></html>")
        period, data = m.load_latest_bulk(date(2026, 12, 21))
        self.assertEqual(period, "2026-03-31")
        self.assertEqual(len(data), 1)
        # zwei fehlende Quartale je zwei Ablageorte, dann der erste Ablageort des dritten
        self.assertEqual(len(tried), 5)

    def test_uses_renamed_dataset_from_index_page(self):
        page = (b'<a href="/files/structureddata/data/form-13f-data-sets/2026q3_form13f.zip">Q3</a>'
                b'<a href="/files/structureddata/data/form-13f-data-sets/01mar2026-31may2026_form13f.zip">x</a>')

        def download(url):
            if url.endswith("/2026q3_form13f.zip"):
                return {"1": {"reportDate": "2026-09-30"}, "2": {"reportDate": "2026-09-30"},
                        "3": {"reportDate": "2026-06-30"}}
            raise RuntimeError("HTTP Error 404")
        self.patch("download_bulk_url", download)
        self.patch("http_get", lambda url, **kw: page)
        period, data = m.load_latest_bulk(date(2026, 12, 21))
        self.assertEqual(period, "2026-09-30")
        self.assertEqual(len(data), 3)

    def test_nothing_found_returns_empty(self):
        def download(url):
            raise RuntimeError("HTTP Error 404")
        self.patch("download_bulk_url", download)
        self.patch("http_get", lambda url, **kw: b"")
        self.assertEqual(m.load_latest_bulk(date(2026, 12, 21)), (None, {}))

    def test_index_links_absolute_and_unique(self):
        page = '<a href="/a/x_form13f.zip">1</a><a href="/a/x_form13f.zip">2</a><a href="/a/other.zip">3</a>'
        self.assertEqual(m.bulk_links_from_index(page), ["https://www.sec.gov/a/x_form13f.zip"])


class Resolve(_Patched):
    SUB = {"name": "ValueAct Holdings, L.P."}
    FILINGS = {"form": ["13F-HR"], "accessionNumber": ["0001-26-1"], "filingDate": ["2026-11-16"],
               "reportDate": ["2026-09-30"]}

    def test_pinned_cik_needs_no_bulk(self):
        self.patch("load_submissions", lambda cik, need=8: (self.SUB, self.FILINGS))
        self.patch("fts_newer_ciks", lambda *a: self.fail("keine Namenssuche bei hinterlegter CIK"))
        meta = {"slug": "valueact", "cik": "0001418814", "match": "VALUEACT"}
        self.assertEqual(m.resolve_fund(meta, {}, None)[0], "0001418814")

    def test_name_search_is_fallback_without_bulk(self):
        self.patch("load_submissions", lambda cik, need=8: (self.SUB, self.FILINGS))
        self.patch("fts_newer_ciks", lambda meta, since, exclude: [("0001418814", "ValueAct Holdings", "2026-09-30")])
        meta = {"slug": "valueact", "cik": None, "match": "VALUEACT"}
        self.assertEqual(m.resolve_fund(meta, {}, None)[0], "0001418814")

    def test_unresolvable_raises(self):
        self.patch("fts_newer_ciks", lambda meta, since, exclude: [])
        with self.assertRaises(RuntimeError):
            m.resolve_fund({"slug": "x", "cik": None, "match": "NIEMAND"}, {}, None)


class Alarms(unittest.TestCase):
    ERR = [{"slug": f"f{i}", "name": "F", "error": "x"} for i in range(25)]

    def test_run_of_2026_12_21_is_red(self):
        alarms = m.run_alarms({}, self.ERR, 920)
        self.assertEqual(len(alarms), 2)
        self.assertIn("25 Investoren", alarms[1])

    def test_few_errors_with_bulk_stay_green(self):
        self.assertEqual(m.run_alarms({"1": {}}, self.ERR[:m.MAX_CURATED_ERRORS], 920), [])
        self.assertEqual(len(m.run_alarms({"1": {}}, self.ERR[:m.MAX_CURATED_ERRORS + 1], 920)), 1)

    def test_missing_bulk_is_red_unless_allowed(self):
        self.assertEqual(len(m.run_alarms({}, [], 920)), 1)
        self.assertEqual(m.run_alarms({}, [], 920, allow_no_bulk=True), [])


if __name__ == "__main__":
    unittest.main()


class WikidataPerson(unittest.TestCase):
    def setUp(self):
        self.orig = m.http_get_json

    def tearDown(self):
        m.http_get_json = self.orig

    def fake(self, hits, p31="Q5"):
        def get(url):
            if "wbsearchentities" in url:
                return {"search": hits}
            qid = url.rsplit("/", 1)[1].split(".")[0]
            return {"entities": {qid: {"claims": {"P31": [{"mainsnak": {"datavalue": {"value": {"id": p31}}}}]}}}}
        m.http_get_json = get

    def test_finance_person_found(self):
        self.fake([{"id": "Q1", "label": "Jan Beckers", "description": "deutscher Unternehmer und Investor"}])
        self.assertEqual(m.wikidata_person("Jan Beckers"), ("Q1", True))

    def test_generic_business_needs_image_check(self):
        self.fake([{"id": "Q4", "label": "Bert Flossbach", "description": "deutscher Unternehmer"}])
        self.assertEqual(m.wikidata_person("Bert Flossbach"), ("Q4", False))

    def test_other_profession_rejected(self):
        self.fake([{"id": "Q2", "label": "Gavin Baker", "description": "American politician"}])
        self.assertEqual(m.wikidata_person("Gavin Baker"), (None, False))

    def test_non_human_rejected(self):
        self.fake([{"id": "Q3", "label": "Jan Beckers", "description": "investor"}], p31="Q4830453")
        self.assertEqual(m.wikidata_person("Jan Beckers"), (None, False))


class Counts(unittest.TestCase):
    def rows(self, n, start=0, pc=""):
        return [{"issuer": f"X{i}", "cusip": f"C{i:08d}", "putCall": pc, "valueUSD": 1.0, "shares": 1.0}
                for i in range(start, start + n)]

    def test_options_not_counted_as_securities(self):
        pos = self.rows(5) + self.rows(3, pc="CALL")
        self.assertEqual(m.security_count(pos), 5)

    def test_option_trades_excluded_from_counts(self):
        cur, prev = self.rows(4) + self.rows(2, pc="PUT"), self.rows(2)
        _, counts = m.trade_lists(m.compute_trades(cur, prev), 10)
        self.assertEqual(counts["new"], 2)

    def test_resubmitted_portfolio_detected(self):
        self.assertTrue(m.is_full_resubmission(self.rows(30), self.rows(30)))

    def test_real_new_holdings_amendment_is_merged(self):
        self.assertFalse(m.is_full_resubmission(self.rows(30), self.rows(25, start=30)))
        self.assertFalse(m.is_full_resubmission(self.rows(300), self.rows(30)))


class HedgefondsCount(unittest.TestCase):
    def test_matches_frontend_hfcount(self):
        summaries = [{"category": "Investoren", "style": "Value"}, {"category": "Institutionen", "style": "Hedgefonds"}]
        universe = [{"category": "Hedgefonds", "style": "Hedgefonds"}, {"category": "Hedgefonds", "style": "Vermögensverwaltung"}]
        # Institutionen zählen im Frontend nicht (dbAll = Investoren + universe)
        self.assertEqual(m.hedgefonds_count(summaries, universe), 2)


try:
    import PIL  # noqa: F401
    HAVE_PIL = True
except ImportError:
    HAVE_PIL = False


@unittest.skipUnless(HAVE_PIL, "Pillow nicht installiert")
class Photos(unittest.TestCase):
    def jpeg(self, size, mode="RGB", **kw):
        from PIL import Image
        out = io.BytesIO()
        Image.new(mode, size, 128).save(out, "JPEG", **kw)
        return out.getvalue()

    def test_downscaled_progressive_without_metadata(self):
        from PIL import Image
        from PIL.ImageCms import ImageCmsProfile, createProfile
        icc = ImageCmsProfile(createProfile("sRGB")).tobytes()
        exif = Image.Exif()
        exif[0x010E] = "Beschreibung"
        data = m.encode_photo(self.jpeg((500, 700), icc_profile=icc, exif=exif.tobytes()))
        im = Image.open(io.BytesIO(data))
        self.assertEqual(im.size, (360, 504))
        self.assertTrue(im.info.get("progressive"))
        self.assertNotIn("icc_profile", im.info)
        self.assertNotIn("exif", im.info)

    def test_landscape_keeps_short_side(self):
        from PIL import Image
        im = Image.open(io.BytesIO(m.encode_photo(self.jpeg((800, 400)))))
        self.assertEqual(im.size, (720, 360))

    def test_small_photo_not_upscaled_grayscale_kept(self):
        from PIL import Image
        im = Image.open(io.BytesIO(m.encode_photo(self.jpeg((300, 400), mode="L"))))
        self.assertEqual((im.size, im.mode), ((300, 400), "L"))

    def test_cached_photo_reencoded_once(self):
        old = m.PHOTO_DIR
        with tempfile.TemporaryDirectory() as tmp:
            m.PHOTO_DIR = Path(tmp)
            try:
                (m.PHOTO_DIR / "x.jpg").write_bytes(self.jpeg((500, 500)))
                entry = {"wiki": "X", "file": "x.jpg", "license": "CC0", "artist": "A"}
                new = m.reencode_cached_photo("x", entry)
                self.assertEqual(new, {**entry, "photoSize": m.PHOTO_SIZE})
                before = (m.PHOTO_DIR / "x.jpg").read_bytes()
                self.assertIs(m.reencode_cached_photo("x", new), new)
                self.assertEqual((m.PHOTO_DIR / "x.jpg").read_bytes(), before)
            finally:
                m.PHOTO_DIR = old
