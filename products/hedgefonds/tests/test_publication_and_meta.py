"""Sperre gegen stillen Bestandsverlust und CIK-Zuordnung (Fehlercheck 25.12.2026). Ohne Netz, ohne Produktionsdaten."""
import sys
import io
import unittest
import zipfile
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "products/hedgefonds/producer"))
import check_publication as c  # noqa: E402
import fetch_edgar_data as f  # noqa: E402
from fund_meta import FUND_META  # noqa: E402


def state(universe, stars, institutions):
    funds = [{"category": "Investoren"}] * stars + [{"category": "Institutionen"}] * institutions
    return c.counts({"funds": funds}, {"funds": [{}] * universe})


class Publication(unittest.TestCase):
    def test_outage_of_december_7_is_blocked(self):
        bad = c.problems(state(920, 79, 40), state(0, 76, 0))
        self.assertEqual(bad, ["weitere Fonds: 920 -> 0", "Institutionen: 40 -> 0"])

    def test_normal_change_and_recovery_pass(self):
        self.assertEqual(c.problems(state(920, 79, 40), state(880, 77, 40)), [])
        self.assertEqual(c.problems(state(0, 76, 0), state(920, 79, 40)), [])

    def test_workflow_runs_the_check_before_commit(self):
        yml = (ROOT / ".github/workflows/content.yml").read_text(encoding="utf-8")
        self.assertLess(yml.index("producer/check_publication.py"), yml.index("git add -A hedgefonds/data"))


class BulkLocation(unittest.TestCase):
    """Die SEC hat die 13F-Sammeldateien verschoben; der Erzeuger kennt den neuen und den alten Ablageort."""

    def test_new_location_first_then_old(self):
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            z.writestr("SUBMISSION.tsv", "x")
        for good in f.BULK_DIRS:
            seen = []

            def get(url, **_kw):
                seen.append(url)
                if f"/files/{good}/" not in url:
                    raise RuntimeError("404")
                return buf.getvalue()
            with mock.patch.object(f, "http_get", get), mock.patch.object(f.time, "sleep"):
                self.assertEqual(f.download_bulk_zip("2026-06-30").namelist(), ["SUBMISSION.tsv"])
            self.assertIn("/files/datastandardsinnovation/", seen[0])
            self.assertTrue(seen[-1].endswith("/01jun2026-31aug2026_form13f.zip"))

    def test_both_missing_names_both(self):
        def get(url, **_kw):
            raise RuntimeError("404")
        with mock.patch.object(f, "http_get", get), mock.patch.object(f.time, "sleep"):
            with self.assertRaisesRegex(RuntimeError, "datastandardsinnovation.*structureddata"):
                f.download_bulk_zip("2026-06-30")


class Ciks(unittest.TestCase):
    BY = {f["slug"]: f for f in FUND_META}

    def test_renamed_filers(self):
        self.assertEqual({s: self.BY[s]["cik"] for s in ("pershing-square", "greenlight", "jana")},
                         {"pershing-square": "0002026053", "greenlight": "0001489933", "jana": "0001998597"})
        self.assertIn("Brookfield", self.BY["oaktree"]["note"])

    def test_only_optional_funds_without_cik(self):
        self.assertEqual([f["slug"] for f in FUND_META if not f.get("cik") and not f.get("optional")], [])


if __name__ == "__main__":
    unittest.main()
