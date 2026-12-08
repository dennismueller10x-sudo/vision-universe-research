"""Wochenbrief: weekly newsletter from the Marktbriefing archive, Insights and one app tool.

`build` is pure (inputs -> campaign content). `load` reads the public JSON of
research.visionuniverse.de (no credentials). `render` validates every link and
escapes every text before it reaches the template.
"""
import datetime as dt
import html
import json
import re
import urllib.request
from pathlib import Path
from string import Template
from prepare import Blocked

DIRECTORY = Path(__file__).resolve().parent / "content" / "wochenbrief"
SITE = "https://research.visionuniverse.de"
WWW = "https://www.visionuniverse.de"
WEEKDAYS = ("Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag")
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
IMAGE = re.compile(r"/insights/img/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)")
LINK = re.compile(r"https://(?:research|www)\.visionuniverse\.de/(?:[a-z0-9-]+/)*")
IMAGE_URL = re.compile(r"https://research\.visionuniverse\.de/insights/img/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)")
INDEX_CHIPS = ("S&P 500", "Nasdaq 100", "Dow Jones", "Euro Stoxx 50")


def target_week(today):
    """Last complete trading week: Saturday/Sunday -> this week, otherwise the week before."""
    monday = today - dt.timedelta(days=today.weekday())
    if today.weekday() < 5:
        monday -= dt.timedelta(days=7)
    return monday


def card(briefing, card_id):
    return next((c for c in briefing.get("cards", []) if c.get("id") == card_id), None)


def text(value, limit=600):
    value = " ".join(str(value or "").split())
    if not value or len(value) > limit:
        raise Blocked("Wochenbrief-Text fehlt oder ist zu lang.")
    return value


def build(base, briefings, artikel, monday):
    """briefings: {date: briefing JSON} of the target week; artikel: Insights list."""
    days = []
    for offset in range(5):
        day = monday + dt.timedelta(days=offset)
        b = briefings.get(day.isoformat())
        overview = card(b, "overview") if b else None
        if overview:
            days.append({"weekday": WEEKDAYS[offset], "date": day.strftime("%d.%m."),
                         "title": text(overview["title"], 160), "text": text(overview.get("sub"))})
    if len(days) < 3:
        raise Blocked("Zu wenige Marktbriefings in dieser Woche; kein Entwurf erstellt.")
    last = briefings[max(d for d in briefings if monday.isoformat() <= d <= (monday + dt.timedelta(days=4)).isoformat())]
    session = last["session"]
    chips = []
    indices = card(last, "indices") or {}
    for row in (indices.get("bars") or {}).get("rows", []):
        sub = str(row.get("sub", ""))
        if row.get("label") in INDEX_CHIPS and sub.startswith("Woche "):
            chips.append({"label": row["label"], "value": text(sub[6:], 20)})
    quote = None
    for b in sorted(briefings.values(), key=lambda b: b["session"], reverse=True):
        q = next((c for c in b.get("cards", []) if c.get("quote")), None)
        if q:
            quote = {"text": text(q["quote"], 400), "who": text(q.get("sub"), 300)}
            break
    picture = card(last, "picture")
    mood = None
    if picture:
        mood = {"title": text(picture["title"], 160),
                "rows": [{"label": text(s["label"], 40), "text": text(s["text"], 80)} for s in picture.get("textStats", [])][:4],
                "note": text(picture.get("note") or "Beschreibt den beobachteten Zustand aus festen Regeln, keine Prognose.", 300)}
    agenda = []
    for day in ((card(last, "agenda") or {}).get("agenda") or {}).get("days", []):
        for item in day.get("items", []):
            agenda.append({"when": text(day.get("weekday"), 20) + (", " + text(item["time"], 20) if item.get("time") else ""),
                           "label": text(item.get("label"), 160),
                           "source": text(item.get("source") or item.get("kindLabel") or "Termin", 80)})
    friday = monday + dt.timedelta(days=4)
    articles = []
    for a in sorted(artikel, key=lambda a: str(a.get("datum", "")), reverse=True):
        slug = a.get("slug")
        if not isinstance(slug, str) or not SLUG.fullmatch(slug) or a.get("href") != "/insights/" + slug + "/":
            continue
        if not monday.isoformat() <= str(a.get("datum", "")) <= (friday + dt.timedelta(days=2)).isoformat():
            continue
        item = {"title": text(a.get("titel"), 200), "text": text(a.get("teaser"), 400),
                "label": text(a.get("rubrik") or "Insights", 40), "url": SITE + a["href"]}
        image = a.get("bildQuer") or a.get("bild")
        if not articles and isinstance(image, str) and IMAGE.fullmatch(image):
            item["image_url"] = SITE + image
        articles.append(item)
        if len(articles) == int(base["max_articles"]):
            break
    year, week, _ = monday.isocalendar()
    tools = base["tools"]
    tool = dict(tools[(week - 49) % len(tools)])  # KW 49/2026 = erstes Werkzeug (Quant)
    tool["url"] = SITE + "/" + tool.pop("id") + "/"
    label = "KW %d · %s–%s" % (week, monday.strftime("%d.%m."), friday.strftime("%d.%m.%Y"))
    content = {k: v for k, v in base.items() if k not in ("name_prefix", "max_articles", "tools", "sender_domain")}
    content.update({
        "name": "%s | KW %d/%d" % (base["name_prefix"], week, year),
        "subject": "Wochenbrief KW %d: %s" % (week, days[-1]["title"]),
        "week_label": label, "days": days, "chips": chips, "quote": quote, "mood": mood,
        "agenda": agenda, "articles": articles, "tool": tool,
        "cta_url": WWW + "/marktbriefing/" + session + "/"})
    return content


def fetch_json(url):
    if not LINK.fullmatch(url.rsplit("/", 1)[0] + "/"):
        raise Blocked("Wochenbrief liest nur von visionuniverse.de.")
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs): return None
    request = urllib.request.Request(url, headers={"User-Agent": "VisionUniverse-Brevo/1.0"})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=30) as response:
            return json.loads(response.read(5_000_001))
    except Exception:
        return None


def load(today, fetch=fetch_json):
    base = json.loads((DIRECTORY / "content.json").read_text(encoding="utf-8"))
    monday = target_week(today)
    briefings = {}
    for offset in range(5):
        day = (monday + dt.timedelta(days=offset)).isoformat()
        b = fetch(SITE + "/news/marktbriefing/data/archive/" + day + ".json")
        if isinstance(b, dict) and b.get("session") == day and isinstance(b.get("cards"), list):
            briefings[day] = b
    insights = fetch(SITE + "/insights/artikel.json")
    if not isinstance(insights, dict) or not isinstance(insights.get("artikel"), list):
        raise Blocked("Insights-Artikelliste nicht lesbar; kein Entwurf erstellt.")
    return base, build(base, briefings, insights["artikel"], monday)


def render(content):
    esc = lambda v: html.escape(str(v), quote=True)
    link = lambda u: esc(u) if isinstance(u, str) and LINK.fullmatch(u) else (_ for _ in ()).throw(
        Blocked("Wochenbrief verlinkt nur auf visionuniverse.de."))
    if not isinstance(content.get("days"), list) or not 3 <= len(content["days"]) <= 5 or not content.get("tool"):
        raise Blocked("Wochenbrief benötigt drei bis fünf Handelstage und ein Werkzeug.")
    h2 = lambda t: ('<tr><td class="gutter" style="padding:30px 34px 6px;"><div style="font-size:12px;letter-spacing:1.5px;'
                    'color:#c8f531;font-weight:800;text-transform:uppercase;">' + esc(t) + '</div></td></tr>\n')
    out = []
    if content.get("chips"):
        cells = "".join('<td align="center" style="padding:10px 4px;border:1px solid #27332a;border-radius:8px;">'
                        '<div style="font-size:11px;color:#aeb9ae;">' + esc(c["label"]) + '</div><div style="font-size:17px;font-weight:800;color:'
                        + ("#e5ebe2" if c["value"].lstrip("−+").startswith("0,0") else "#ff6b6b" if c["value"].startswith("−") else "#c8f531") + ';">' + esc(c["value"]) + '</div></td>'
                        for c in content["chips"])
        out.append('<tr><td class="gutter" style="padding:18px 34px 0;"><div style="font-size:12px;color:#aeb9ae;margin-bottom:6px;">'
                   'Wochenbilanz der Indizes</div><table role="presentation" width="100%" cellpadding="0" cellspacing="6" '
                   'style="border-collapse:separate;"><tr>' + cells + '</tr></table></td></tr>\n')
    out.append(h2("Die Woche Tag für Tag"))
    for d in content["days"]:
        out.append('<tr><td class="gutter" style="padding:10px 34px 4px;"><div style="font-size:12px;color:#aeb9ae;font-weight:700;">'
                   + esc(d["weekday"]) + ', ' + esc(d["date"]) + '</div><div style="font-size:18px;font-weight:800;line-height:1.3;margin:3px 0 4px;">'
                   + esc(d["title"]) + '</div><div style="font-size:15px;line-height:1.55;color:#cfd8cc;">' + esc(d["text"]) + '</div></td></tr>\n')
    if content.get("quote"):
        q = content["quote"]
        out.append(h2("Zitat der Woche"))
        out.append('<tr><td class="gutter" style="padding:8px 34px 4px;"><div style="border-left:3px solid #c8f531;padding:4px 0 4px 16px;">'
                   '<div style="font-size:17px;line-height:1.5;font-style:italic;">„' + esc(q["text"]) + '“</div>'
                   '<div style="font-size:13px;color:#aeb9ae;margin-top:8px;">' + esc(q["who"]) + '</div></div></td></tr>\n')
    if content.get("mood"):
        m = content["mood"]
        rows = "".join('<tr><td style="padding:6px 0;color:#aeb9ae;font-size:14px;border-bottom:1px solid #1c241e;">' + esc(r["label"])
                       + '</td><td align="right" style="padding:6px 0;font-size:14px;border-bottom:1px solid #1c241e;">' + esc(r["text"]) + '</td></tr>'
                       for r in m["rows"])
        out.append(h2("Unser Marktbild zum Wochenschluss"))
        out.append('<tr><td class="gutter" style="padding:8px 34px 4px;"><div style="font-size:17px;font-weight:800;line-height:1.35;margin-bottom:8px;">'
                   + esc(m["title"]) + '</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + rows
                   + '</table><div style="font-size:12px;color:#8d988d;margin-top:8px;">' + esc(m["note"]) + '</div></td></tr>\n')
    if content.get("agenda"):
        out.append(h2("Nächste Woche im Blick"))
        for a in content["agenda"]:
            out.append('<tr><td class="gutter" style="padding:6px 34px 2px;font-size:15px;line-height:1.5;"><b>' + esc(a["when"]) + '</b> · '
                       + esc(a["label"]) + ' <span style="color:#8d988d;font-size:12px;">(' + esc(a["source"]) + ')</span></td></tr>\n')
    if content.get("articles"):
        out.append(h2("Neu in Insights"))
        for a in content["articles"]:
            if "image_url" in a and not IMAGE_URL.fullmatch(str(a["image_url"])):
                raise Blocked("Wochenbrief-Bild nur aus /insights/img/.")
            image = ('<a href="' + link(a["url"]) + '"><img src="' + esc(a["image_url"]) + '" width="532" alt="" style="display:block;'
                     'width:100%;max-width:532px;height:auto;border:0;border-radius:10px;margin:0 0 12px;"></a>') if a.get("image_url") else ""
            out.append('<tr><td class="gutter" style="padding:10px 34px 6px;">' + image + '<div style="font-size:11px;color:#c8f531;'
                       'font-weight:700;text-transform:uppercase;letter-spacing:1px;">' + esc(a["label"]) + '</div>'
                       '<a href="' + link(a["url"]) + '" style="display:block;color:#f6f7f3;text-decoration:none;font-size:17px;font-weight:800;'
                       'line-height:1.35;margin:4px 0;">' + esc(a["title"]) + '</a><div style="font-size:14px;line-height:1.5;color:#cfd8cc;">'
                       + esc(a["text"]) + '</div></td></tr>\n')
    t = content["tool"]
    out.append(h2("Werkzeug der Woche"))
    out.append('<tr><td class="gutter" style="padding:8px 34px 4px;"><div style="background:#13200b;border:1px solid #3d5a12;border-radius:12px;'
               'padding:20px;"><div style="font-size:22px;font-weight:900;color:#c8f531;">' + esc(t["name"]) + '</div>'
               '<div style="font-size:15px;line-height:1.55;margin:8px 0 14px;color:#e5ebe2;">' + esc(t["text"]) + '</div>'
               '<a href="' + link(t["url"]) + '" style="display:inline-block;padding:11px 18px;border-radius:8px;background:#c8f531;color:#070a09;'
               'font-weight:800;font-size:14px;text-decoration:none;">' + esc(t["name"]) + ' ansehen</a>'
               '<div style="font-size:13px;color:#aeb9ae;margin-top:14px;">Alle Werkzeuge von Vision Universe kommen bald gebündelt als iPhone-App.</div>'
               '</div></td></tr>\n')
    values = {k: esc(v) for k, v in content.items() if isinstance(v, (str, int))}
    values["cta_url"] = link(content["cta_url"])
    values["sections_html"] = "".join(out)
    return Template((DIRECTORY / "newsletter.html.tmpl").read_text(encoding="utf-8")).substitute(values)
