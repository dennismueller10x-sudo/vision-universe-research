"""Curated public campaign content; no recipients, secrets or arbitrary HTML paths."""
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
import urllib.request
from prepare import Blocked

SOURCE = "vision-universe-app"
DIRECTORY = Path(__file__).resolve().parent / "content" / SOURCE
REPOSITORY = "dennismueller10x-sudo/vision-universe-research"
INSIGHTS_SOURCE = "insights-woche"
INSIGHTS_DIRECTORY = Path(__file__).resolve().parent / "content" / INSIGHTS_SOURCE
ARTIKEL = Path(__file__).resolve().parents[2] / "insights" / "artikel.json"
SITE = "https://research.visionuniverse.de"
SLUG = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
IMAGE = re.compile(r"/insights/img/[A-Za-z0-9._-]+\.(?:jpg|jpeg|png|webp)")


def active_sender(client, domain):
    senders = [s for s in client.call("GET", "/senders").get("senders", [])
        if s.get("active") is True and s.get("email", "").rsplit("@", 1)[-1].lower() == domain]
    if len(senders) != 1 or type(senders[0].get("id")) is not int:
        raise Blocked("Für die Newsletter-Domain ist kein eindeutiger bestätigter Absender eingerichtet.")
    return senders[0]["id"]


def weekly_insights(base, artikel, today):
    """Pure: newest Insights articles of the last `days` days -> campaign content (no sender)."""
    content = {k: v for k, v in base.items() if k not in ("name_prefix", "max_items", "days", "sender_domain")}
    days, limit = int(base["days"]), int(base["max_items"])
    start = today - dt.timedelta(days=days - 1)
    chosen = []
    for a in sorted(artikel, key=lambda a: str(a.get("datum", "")), reverse=True):
        try:
            day = dt.date.fromisoformat(str(a.get("datum")))
        except ValueError:
            continue
        slug = a.get("slug")
        if not (start <= day <= today) or not isinstance(slug, str) or not SLUG.fullmatch(slug):
            continue
        if a.get("href") != "/insights/" + slug + "/" or not a.get("titel") or not a.get("teaser"):
            continue
        item = {"title": str(a["titel"]), "text": str(a["teaser"]), "url": SITE + a["href"],
                "label": str(a.get("rubrik") or "Insights"), "date": day.strftime("%d.%m.%Y")}
        image = a.get("bildQuer") or a.get("bild")
        if not chosen and isinstance(image, str) and IMAGE.fullmatch(image):
            item["image_url"] = SITE + image
        chosen.append(item)
        if len(chosen) == limit:
            break
    if not chosen:
        raise Blocked("Keine Insights-Artikel der letzten Tage; kein Entwurf erstellt.")
    names = []
    for a in sorted(artikel, key=lambda a: str(a.get("datum", "")), reverse=True):
        if SITE + str(a.get("href")) in [i["url"] for i in chosen]:
            name = (a.get("firma") or {}).get("name")
            if isinstance(name, str) and name and name not in names:
                names.append(name)
    year, week, _ = today.isocalendar()
    label = "KW %d/%d" % (week, year)
    lead = ", ".join(names[:3])
    content.update({
        "name": "%s | %s | %s" % (base["name_prefix"], label, today.isoformat()),
        "subject": ("Insights der Woche: " + lead) if lead else "Insights der Woche",
        "headline": (lead + (" und mehr" if len(chosen) > len(names[:3]) else "")) if lead else "Die Insights der Woche",
        "week_label": label, "items": chosen})
    return content


def insights_content(client, today=None, artikel_path=None):
    base = json.loads((INSIGHTS_DIRECTORY / "content.json").read_text(encoding="utf-8"))
    try:
        artikel = json.loads(Path(artikel_path or ARTIKEL).read_text(encoding="utf-8"))["artikel"]
    except (OSError, ValueError, KeyError, TypeError):
        raise Blocked("Insights-Artikelliste fehlt oder ist ungültig.") from None
    content = weekly_insights(base, artikel, today or dt.datetime.now(dt.timezone.utc).date())
    content["sender_id"] = active_sender(client, base["sender_domain"])
    return content


def repository_content(source, client):
    if source == INSIGHTS_SOURCE:
        return insights_content(client)
    if source != SOURCE:
        raise Blocked("Unbekannte redaktionelle Newsletter-Vorlage.")
    content = json.loads((DIRECTORY / "content.json").read_text(encoding="utf-8"))
    revision = content.pop("image_revision")
    expected = content.pop("image_sha256")
    if not re.fullmatch(r"[a-f0-9]{40}", revision) or not re.fullmatch(r"[a-f0-9]{64}", expected):
        raise Blocked("Unveränderliche Bildreferenz fehlt.")
    if hashlib.sha256((DIRECTORY / "iphone-motiv.png").read_bytes()).hexdigest() != expected:
        raise Blocked("Newsletter-Bild weicht vom geprüften Motiv ab.")
    content["image_url"] = ("https://raw.githubusercontent.com/" + REPOSITORY + "/" + revision
        + "/scripts/brevo/content/vision-universe-app/iphone-motiv.png")
    # Read public artwork without forwarding Brevo credentials; fail before creating a draft.
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *args, **kwargs): return None
    request = urllib.request.Request(content["image_url"], headers={"User-Agent":"VisionUniverse-Brevo/1.0"})
    try:
        with urllib.request.build_opener(NoRedirect).open(request, timeout=30) as response:
            image = response.read(2_000_001)
            if response.headers.get_content_type() != "image/png" or hashlib.sha256(image).hexdigest() != expected:
                raise Blocked("Öffentliches Newsletter-Bild ist nicht bytegleich verfügbar.")
    except (OSError, ValueError):
        raise Blocked("Newsletter-Bild ist nicht per HTTPS verfügbar; kein Entwurf erstellt.") from None
    content["sender_id"] = active_sender(client, content.pop("sender_domain"))
    return content
