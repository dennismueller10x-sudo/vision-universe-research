"""Weekly Insights newsletter: pure content selection and strict rendering; no network, no mail."""
import datetime as dt
import json
import tempfile
import unittest
from pathlib import Path
from campaigns import render
from newsletter_content import INSIGHTS_DIRECTORY, insights_content, repository_content, weekly_insights
from prepare import Blocked

TODAY = dt.date(2026, 12, 8)


def article(slug, datum, name=None, image=None, rubrik="Tagesthema"):
    return {"slug": slug, "datum": datum, "rubrik": rubrik, "titel": "Titel " + slug,
            "teaser": "Teaser <b>" + slug + "</b>", "href": "/insights/" + slug + "/",
            "firma": {"name": name} if name else None, "bildQuer": image}


ARTIKEL = [
    article("adobe-zahlen", "2026-12-07", "Adobe", "/insights/img/adobe.jpg"),
    article("sentinelone-arr", "2026-12-07", "SentinelOne", rubrik="Nebenwert im Fokus"),
    article("alt-artikel", "2026-11-30", "Alt"),
    article("zukunft", "2026-12-09", "Zukunft"),
    article("broadcom-woche", "2026-12-06", "Broadcom"),
    article("thema-ohne-firma", "2026-12-05"),
    article("docusign-ki", "2026-12-04", "Docusign"),
    article("deere-prognose", "2026-12-03", "Deere"),
    {"slug": "../boese", "datum": "2026-12-07", "titel": "x", "teaser": "y", "href": "/insights/../boese/"},
]


class Sender:
    def call(self, method, path):
        assert (method, path) == ("GET", "/senders")
        return {"senders": [{"id": 7, "active": True, "email": "news@visionuniverse.de"}]}


class InsightsNewsletter(unittest.TestCase):
    def base(self):
        return json.loads((INSIGHTS_DIRECTORY / "content.json").read_text())

    def content(self):
        return {**weekly_insights(self.base(), ARTIKEL, TODAY), "sender_id": 7}

    def test_selects_newest_articles_of_last_seven_days_only(self):
        content = self.content()
        urls = [i["url"] for i in content["items"]]
        self.assertEqual(len(urls), 5)
        self.assertEqual(urls[0], "https://research.visionuniverse.de/insights/adobe-zahlen/")
        self.assertNotIn("https://research.visionuniverse.de/insights/alt-artikel/", urls)
        self.assertNotIn("https://research.visionuniverse.de/insights/zukunft/", urls)
        self.assertFalse(any("boese" in u for u in urls))
        self.assertEqual(content["items"][0]["image_url"], "https://research.visionuniverse.de/insights/img/adobe.jpg")
        self.assertNotIn("image_url", content["items"][1])
        self.assertEqual(content["subject"], "Insights der Woche: Adobe, SentinelOne, Broadcom")
        self.assertEqual(content["name"], "VU | Insights der Woche | KW 50/2026 | 2026-12-08")
        self.assertNotIn("sender_domain", content)

    def test_no_articles_blocks_before_any_campaign(self):
        with self.assertRaises(Blocked):
            weekly_insights(self.base(), ARTIKEL, dt.date(2027, 3, 1))

    def test_render_escapes_and_keeps_unsubscribe_and_disclaimer(self):
        result = render(self.content())
        self.assertIn("Teaser &lt;b&gt;adobe-zahlen", result)
        self.assertNotIn("<b>adobe", result)
        self.assertEqual(result.count("{{ unsubscribe }}"), 1)
        self.assertIn("Keine Anlageberatung", result)
        self.assertIn('href="https://www.visionuniverse.de/impressum/"', result)
        self.assertNotIn("$", result)
        self.assertNotIn("<script", result)

    def test_render_blocks_foreign_links_images_and_cta(self):
        content = self.content()
        bad_items = [
            {**content["items"][0], "url": "https://example.invalid/insights/x/"},
            {**content["items"][0], "url": "https://research.visionuniverse.de/insights/../x/"},
            {**content["items"][0], "image_url": "https://example.invalid/a.jpg"},
            {**content["items"][0], "image_url": "data:image/png;base64,AA"},
        ]
        for item in bad_items:
            with self.assertRaises(Blocked):
                render({**content, "items": [item]})
        with self.assertRaises(Blocked):
            render({**content, "cta_url": "https://example.invalid/"})
        with self.assertRaises(Blocked):
            render({**content, "items": content["items"] * 2})
        with self.assertRaises(Blocked):
            render({**content, "company_details_verified": False})

    def test_repository_source_reads_artikel_file_and_resolves_sender(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "artikel.json"
            path.write_text(json.dumps({"artikel": ARTIKEL}))
            content = insights_content(Sender(), today=TODAY, artikel_path=path)
            self.assertEqual(content["sender_id"], 7)
            path.write_text("{}")
            with self.assertRaises(Blocked):
                insights_content(Sender(), today=TODAY, artikel_path=path)
        with self.assertRaises(Blocked):
            repository_content("insights-woche/../x", Sender())


if __name__ == "__main__":
    unittest.main()
