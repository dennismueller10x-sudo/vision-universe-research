"""Wochenbrief: weekly newsletter in the Vision Universe look (lime, black, white; big type, little text).

Sources: the Marktbriefing archive of the week, the Insights list and one app tool
from the website. `build` is pure (inputs -> campaign content). `load` reads public
JSON of research.visionuniverse.de (no credentials). `render` validates every link
and image and escapes every text before it reaches the template.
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
DAYS = (("MO", "Montag"), ("DI", "Dienstag"), ("MI", "Mittwoch"), ("DO", "Donnerstag"), ("FR", "Freitag"))
MONTHS = ("Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember")
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
LINK = re.compile(r"https://(?:research|www)\.visionuniverse\.de/(?:[a-z0-9-]+/)*")
IMAGE = re.compile(r"https://(?:research|www)\.visionuniverse\.de/(?:[a-z0-9-]+/)+[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)")
WEEK_CHIPS = ("Nasdaq 100", "S&P 500", "Dow Jones")
LIME, BLACK, MUTE, HAIR, SOFT = "#c8f531", "#000000", "#6e6e6e", "#e9e9e9", "#f4f4f2"
FONT = "Inter,'Helvetica Neue',Helvetica,Arial,sans-serif"


def target_week(today):
    """Last complete trading week: Saturday/Sunday -> this week, otherwise the week before."""
    monday = today - dt.timedelta(days=today.weekday())
    if today.weekday() < 5:
        monday -= dt.timedelta(days=7)
    return monday


def card(briefing, card_id):
    return next((c for c in (briefing or {}).get("cards", []) if c.get("id") == card_id), None)


def text(value, limit):
    value = " ".join(str(value or "").split())
    if not value or len(value) > limit:
        raise Blocked("Wochenbrief-Text fehlt oder ist zu lang.")
    return value


def german_range(monday):
    friday = monday + dt.timedelta(days=4)
    start = "%d." % monday.day + ("" if monday.month == friday.month else " " + MONTHS[monday.month - 1])
    return "%s – %d. %s %d" % (start, friday.day, MONTHS[friday.month - 1], friday.year)


def build(base, briefings, artikel, monday):
    """briefings: {date: briefing JSON} of the target week; artikel: Insights list."""
    days = []
    for offset, (short, _) in enumerate(DAYS):
        day = (monday + dt.timedelta(days=offset)).isoformat()
        overview = card(briefings.get(day), "overview")
        if overview:
            days.append({"short": short, "title": text(overview["title"], 90), "url": WWW + "/marktbriefing/" + day + "/"})
    if len(days) < 3:
        raise Blocked("Zu wenige Marktbriefings in dieser Woche; kein Entwurf erstellt.")
    friday = (monday + dt.timedelta(days=4)).isoformat()
    session = max(d for d in briefings if monday.isoformat() <= d <= friday)
    last = briefings[session]
    week = {}
    for row in ((card(last, "indices") or {}).get("bars") or {}).get("rows", []):
        sub = str(row.get("sub", ""))
        if row.get("label") in WEEK_CHIPS and sub.startswith("Woche "):
            week[row["label"]] = text(sub[6:].replace("−0,0 %", "±0,0 %").replace("+0,0 %", "±0,0 %"), 12)
    chips = [{"label": k, "value": week[k]} for k in WEEK_CHIPS if k in week]
    mood = None
    picture = card(last, "picture")
    if picture:
        rows = []
        for s in picture.get("textStats", [])[:4]:
            lo, hi, value = float(s["min"]), float(s["max"]), float(s["value"])
            share = 0 if hi <= lo else max(0.0, min(1.0, (value - lo) / (hi - lo)))
            rows.append({"label": text(s["label"], 30), "text": text(s["text"], 60), "share": round(share * 100)})
        mood = {"title": text(picture["title"].split(" – ")[0].split(" · ")[0], 40), "rows": rows}
    next_up = None
    for day in ((card(last, "agenda") or {}).get("agenda") or {}).get("days", [])[:1]:
        for item in day.get("items", [])[:1]:
            next_up = text(day.get("weekday"), 12) + (" " + text(item["time"], 12) if item.get("time") else "") + " · " + text(item.get("label"), 70)
    articles = []
    until = (monday + dt.timedelta(days=6)).isoformat()
    for a in sorted(artikel, key=lambda a: str(a.get("datum", "")), reverse=True):
        slug = a.get("slug")
        if (not isinstance(slug, str) or not SLUG.fullmatch(slug) or a.get("href") != "/insights/" + slug + "/"
                or not monday.isoformat() <= str(a.get("datum", "")) <= until):
            continue
        item = {"title": text(a.get("titel"), 160), "label": text(a.get("rubrik") or "Insights", 30), "url": SITE + a["href"]}
        image = a.get("bildQuer") or a.get("bild")
        if isinstance(image, str) and IMAGE.fullmatch(SITE + image):
            item["image_url"] = SITE + image
        if not articles and "image_url" not in item:
            continue  # the lead story needs a picture
        articles.append(item)
        if len(articles) == 3:
            break
    year, number, _ = monday.isocalendar()
    tools = base["tools"]
    tool = dict(tools[(number - 49) % len(tools)])  # KW 49/2026 = erstes Werkzeug (Quant)
    tool["url"] = WWW + "/produkte/" + tool["id"] + "/"
    tool["image_url"] = WWW + "/partner/media/" + tool.pop("id") + ".jpg"
    headline = text(card(last, "overview")["title"], 90)
    content = {k: v for k, v in base.items() if k not in ("name_prefix", "tools", "sender_domain")}
    content.update({
        "name": "%s | KW %d/%d" % (base["name_prefix"], number, year),
        "subject": "%s · Wochenbrief KW %d" % (headline, number),
        "kicker": "Wochenbrief · KW %d" % number, "dates": german_range(monday), "headline": headline,
        "chips": chips, "days": days, "mood": mood, "next_up": next_up, "articles": articles, "tool": tool,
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
    return build(base, briefings, insights["artikel"], monday)


def render(content):
    esc = lambda v: html.escape(str(v), quote=True)

    def link(url):
        if not isinstance(url, str) or not LINK.fullmatch(url):
            raise Blocked("Wochenbrief verlinkt nur auf visionuniverse.de.")
        return esc(url)

    def image(url):
        if not isinstance(url, str) or not IMAGE.fullmatch(url):
            raise Blocked("Wochenbrief-Bilder nur von visionuniverse.de.")
        return esc(url)

    def button(label, url, dark=True):
        bg, ink, dot, arrow = (BLACK, "#ffffff", LIME, BLACK) if dark else ("#ffffff", BLACK, LIME, BLACK)
        return ('<table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;"><tr>'
                '<td style="background:%s;border-radius:999px;padding:6px 6px 6px 22px;">'
                '<a href="%s" style="font-family:%s;font-size:15px;font-weight:800;color:%s;text-decoration:none;'
                'line-height:32px;white-space:nowrap;">%s&nbsp;&nbsp;<span style="display:inline-block;width:32px;height:32px;'
                'border-radius:16px;background:%s;color:%s;text-align:center;line-height:32px;font-size:17px;">&rarr;</span></a>'
                '</td></tr></table>') % (bg, link(url), FONT, ink, esc(label), dot, arrow)

    def label(t, color=MUTE):
        return ('<div style="font-family:%s;font-size:12px;font-weight:800;letter-spacing:1.6px;text-transform:uppercase;'
                'color:%s;margin:0 0 14px;">%s</div>') % (FONT, color, esc(t))

    if not isinstance(content.get("days"), list) or not 3 <= len(content["days"]) <= 5 or not content.get("tool"):
        raise Blocked("Wochenbrief benötigt drei bis fünf Handelstage und ein Werkzeug.")
    out = []
    # Week in five headlines
    rows = "".join(
        '<tr><td width="52" valign="middle" style="padding:7px 0;"><a href="%s" style="text-decoration:none;">'
        '<div style="width:44px;height:44px;border-radius:12px;background:%s;color:%s;font-family:%s;font-size:13px;'
        'font-weight:900;line-height:44px;text-align:center;letter-spacing:.5px;">%s</div></a></td>'
        '<td valign="middle" style="padding:7px 0 7px 12px;"><a href="%s" style="font-family:%s;font-size:18px;font-weight:800;'
        'line-height:1.25;letter-spacing:-.3px;color:%s;text-decoration:none;">%s</a></td></tr>'
        % (link(d["url"]), BLACK if i % 2 else LIME, LIME if i % 2 else BLACK, FONT, esc(d["short"]), link(d["url"]),
           FONT, BLACK, esc(d["title"]))
        for i, d in enumerate(content["days"]))
    out.append('<tr><td class="g" style="padding:44px 32px 8px;">' + label("Die Woche Tag für Tag")
               + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + rows + '</table></td></tr>')
    # Market picture, black block
    if content.get("mood"):
        m = content["mood"]
        bars = "".join(
            '<tr><td valign="top" style="padding:4px 0 10px;font-family:%s;font-size:14px;font-weight:700;color:#ffffff;" width="38%%">%s</td>'
            '<td valign="top" style="padding:7px 0 10px;"><table role="presentation" width="100%%" cellpadding="0" cellspacing="0" '
            'style="background:#1f1f1f;border-radius:8px;"><tr><td width="%d%%" style="background:%s;height:14px;'
            'border-radius:8px;font-size:0;line-height:0;">&nbsp;</td><td style="font-size:0;line-height:0;">&nbsp;</td></tr></table>'
            '<div style="font-family:%s;font-size:12px;color:#9a9a9a;margin-top:5px;">%s</div></td></tr>'
            % (FONT, esc(r["label"]), max(3, min(100, int(r["share"]))), LIME, FONT, esc(r["text"]))
            for r in m["rows"])
        out.append('<tr><td class="g" style="background:%s;padding:44px 32px 40px;">%s'
                   '<div class="h2" style="font-family:%s;font-size:40px;font-weight:900;letter-spacing:-1.8px;line-height:1.02;'
                   'color:#ffffff;margin:0 0 22px;">%s.</div><table role="presentation" width="100%%" cellpadding="0" cellspacing="0">%s</table>'
                   '<div style="font-family:%s;font-size:11px;color:#7a7a7a;margin-top:16px;">Beobachteter Zustand nach festen Regeln. Keine Prognose.</div>'
                   '</td></tr>' % (BLACK, label("Unser Marktbild zum Wochenschluss", LIME), FONT, esc(m["title"]), bars, FONT))
    if content.get("next_up"):
        out.append('<tr><td class="g" style="padding:28px 32px 0;"><table role="presentation" cellpadding="0" cellspacing="0" '
                   'style="border-collapse:separate;"><tr><td style="background:%s;border-radius:999px;padding:10px 18px;'
                   'font-family:%s;font-size:14px;font-weight:800;color:%s;">Als Nächstes&nbsp;&nbsp;<span style="font-weight:600;">%s</span>'
                   '</td></tr></table></td></tr>' % (SOFT, FONT, BLACK, esc(content["next_up"])))
    # Insights
    arts = content.get("articles") or []
    if arts:
        lead, rest = arts[0], arts[1:]
        block = ('<a href="%s" style="text-decoration:none;"><img src="%s" width="536" alt="" style="display:block;width:100%%;'
                 'max-width:536px;height:auto;border:0;border-radius:18px;"></a>'
                 '<div style="font-family:%s;font-size:12px;font-weight:800;color:%s;margin:16px 0 6px;">%s</div>'
                 '<a href="%s" style="font-family:%s;font-size:24px;font-weight:900;letter-spacing:-.7px;line-height:1.15;color:%s;'
                 'text-decoration:none;">%s</a>') % (link(lead["url"]), image(lead["image_url"]), FONT, MUTE, esc(lead["label"]),
                                                     link(lead["url"]), FONT, BLACK, esc(lead["title"]))
        for a in rest:
            thumb = ('<img src="%s" width="96" alt="" style="display:block;width:96px;height:54px;object-fit:cover;border:0;'
                     'border-radius:10px;">' % image(a["image_url"])) if a.get("image_url") else ""
            block += ('<table role="presentation" width="100%%" cellpadding="0" cellspacing="0" style="margin-top:18px;'
                      'border-top:1px solid %s;"><tr><td width="108" valign="top" style="padding-top:18px;">%s</td>'
                      '<td valign="top" style="padding-top:16px;"><a href="%s" style="font-family:%s;font-size:16px;font-weight:800;'
                      'line-height:1.3;color:%s;text-decoration:none;">%s</a></td></tr></table>') % (
                          HAIR, thumb, link(a["url"]), FONT, BLACK, esc(a["title"]))
        out.append('<tr><td class="g" style="padding:44px 32px 8px;">' + label("Neu in Insights") + block
                   + '<div style="margin-top:22px;">' + button("Alle Insights", SITE + "/insights/") + '</div></td></tr>')
    # Tool of the week, website card style
    t = content["tool"]
    out.append(
        ('<tr><td class="g" style="padding:44px 20px 8px;"><table role="presentation" width="100%%" cellpadding="0" cellspacing="0" '
         'style="background:%s;border-radius:28px;border-collapse:separate;"><tr>'
         '<td class="stack" valign="middle" style="padding:30px 10px 30px 28px;">%s'
         '<div class="h2" style="font-family:%s;font-size:40px;font-weight:900;letter-spacing:-1.8px;line-height:1;color:%s;margin:0 0 10px;">%s</div>'
         '<div style="font-family:%s;font-size:17px;line-height:1.35;color:%s;margin:0 0 24px;">%s</div>%s</td>'
         '<td class="stack" width="190" valign="middle" style="padding:20px 22px 20px 0;"><a href="%s"><img src="%s" width="168" alt="%s" '
         'style="display:block;width:168px;height:auto;border:0;border-radius:22px;"></a></td></tr></table></td></tr>')
        % (LIME, label("Werkzeug der Woche", BLACK), FONT, BLACK, esc(t["name"]), FONT, BLACK, esc(t["tagline"]),
           button("Mehr erfahren", t["url"]), link(t["url"]), image(t["image_url"]), esc(t["name"])))
    values = {k: esc(v) for k, v in content.items() if isinstance(v, (str, int))}
    values["cta_url"] = link(content["cta_url"])
    values["chips_html"] = "".join(
        '<td style="padding:0 8px 8px 0;"><table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;">'
        '<tr><td style="background:%s;border-radius:999px;padding:10px 16px;font-family:%s;font-size:15px;font-weight:800;color:#ffffff;'
        'white-space:nowrap;">%s&nbsp;&nbsp;<span style="color:%s;">%s</span></td></tr></table></td>'
        % (BLACK, FONT, esc(c["label"]), LIME, esc(c["value"])) for c in content.get("chips", []))
    values["sections_html"] = "\n".join(out)
    values["cta_button"] = button("Zum Marktbriefing", content["cta_url"])
    values["app_button"] = button("Zum Start benachrichtigen", WWW + "/")
    return Template((DIRECTORY / "newsletter.html.tmpl").read_text(encoding="utf-8")).substitute(values)
