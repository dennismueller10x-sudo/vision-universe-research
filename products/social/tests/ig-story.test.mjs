/* Story-Erzeuger (products/social/producer/ig-story.mjs): Parser und Gestaltung, ohne Netz und ohne Browser. */
import test from "node:test";
import assert from "node:assert/strict";
import { newsLinks, briefingDates, parseBriefing, parseArticle, contentIdFor, slidesHtml, entity, parseArgs, rahmenHtml }
  from "../producer/ig-story.mjs";

const BRIEFING = `<section class="mb-sc l" id="start"><div class="mb-in"><p class="mb-eye">Marktbriefing · Börsenschluss Freitag, 11. Dezember 2026</p><h1 class="mb-claim mb-h1">Tech erholt sich, Energie bricht ein</h1><p class="mb-say">Am Freitag stieg der Nasdaq 100 um 1,3 %, Energiewerte fielen mit dem Ölpreis um 4,8 %. Auf die Woche verlor der S&amp;P 500 3,1 %. Darunter wird die Zinskurve fast flach.</p><div class="mb-chips"><div class="mb-chip">Nasdaq 100<b data-to="1.26">+1,3 %</b></div><div class="mb-chip">S&amp;P 500<b data-to="0.25">+0,3 %</b></div><div class="mb-chip">Dow Jones<b data-to="-0.28">−0,3 %</b></div><div class="mb-chip">AVGO<b data-to="8.72">+8,7 %</b></div></div><div class="mb-acts"></div></div></section>`;

const ARTIKEL = `<head><meta property="og:title" content="Dell fällt um fast 9 Prozent: Was Nvidias neuer Plan für KI-Systeme bedeutet">
<meta property="og:description" content="Nvidia will KI-Systeme nicht mehr verkaufen &amp; behalten.">
<meta property="og:image" content="https://www.visionuniverse.de/web/img/news/art-dell.jpg">
<meta property="article:published_time" content="2026-12-12T06:00:00+01:00"></head>`;

test("ST1 · News-Links in Seitenreihenfolge, ohne Doppelte und ohne Anker", () => {
  const html = `<a href="/news/a-b/">x</a><a href="/news/c/">y</a><a href="/news/a-b/">z</a><a href="/news/">alle</a><a href="#news">n</a>`;
  assert.deepEqual(newsLinks(html), ["/news/a-b/", "/news/c/"]);
});

test("ST2 · Briefing-Ausgaben, juengste zuerst", () => {
  const html = `<a href="2026-12-09/">a</a><a href="./marktbriefing/2026-12-11/#x">b</a><a href="2026-12-11/x.pdf">c</a>`;
  assert.deepEqual(briefingDates(html), ["2026-12-11", "2026-12-09"]);
});

test("ST3 · Briefing-Kopf: Titel, Zeile, Saetze und Chips unveraendert uebernommen", () => {
  const b = parseBriefing(BRIEFING);
  assert.equal(b.titel, "Tech erholt sich, Energie bricht ein");
  assert.equal(b.zeile, "Börsenschluss Freitag, 11. Dezember");
  assert.deepEqual(b.saetze, [
    "Am Freitag stieg der Nasdaq 100 um 1,3 %, Energiewerte fielen mit dem Ölpreis um 4,8 %.",
    "Auf die Woche verlor der S&P 500 3,1 %.",
    "Darunter wird die Zinskurve fast flach."
  ]);
  assert.deepEqual(b.chips.map((c) => [c.label, c.value, c.negativ]),
    [["Nasdaq 100", "+1,3 %", false], ["S&P 500", "+0,3 %", false], ["Dow Jones", "−0,3 %", true], ["AVGO", "+8,7 %", false]]);
  assert.equal(parseBriefing("<html></html>"), null, "Ohne Kopf kein Briefing");
});

test("ST4 · Artikel: Titel am Doppelpunkt geteilt, Text aus den Meta-Angaben", () => {
  const a = parseArticle(ARTIKEL, "/news/dell/");
  assert.equal(a.marke, "Dell fällt um fast 9 Prozent");
  assert.equal(a.titel, "Was Nvidias neuer Plan für KI-Systeme bedeutet");
  assert.equal(a.teaser, "Nvidia will KI-Systeme nicht mehr verkaufen & behalten.");
  assert.equal(a.bild, "https://www.visionuniverse.de/web/img/news/art-dell.jpg");
  assert.equal(a.url, "https://www.visionuniverse.de/news/dell/");
  const lang = parseArticle(ARTIKEL.replace("Dell fällt um fast 9 Prozent", "Ein sehr langer Vorspann, der nicht als Marke taugt, weil er zu lang ist"), "/news/x/");
  assert.equal(lang.marke, null);
  assert.match(lang.titel, /^Ein sehr langer Vorspann/);
  assert.equal(parseArticle("<head></head>", "/news/y/"), null);
});

test("ST5 · contentId haengt am Inhalt: gleiche Quellen gleich, andere anders", () => {
  const a = contentIdFor("2026-12-12", ["u1", "u2"]);
  assert.match(a, /^story_2026-12-12_[0-9a-f]{8}$/);
  assert.equal(a, contentIdFor("2026-12-12", ["u1", "u2"]));
  assert.notEqual(a, contentIdFor("2026-12-12", ["u1", "u3"]));
});

test("ST6 · Gestaltung: ein Bild je Teil, Hinweise auf die richtigen Seiten, Text maskiert", () => {
  const html = slidesHtml({
    briefing: parseBriefing(BRIEFING),
    news: [Object.assign(parseArticle(ARTIKEL, "/news/dell/"), { titel: "<script>x</script>" })]
  }, { logo: "data:,", font: "data:," });
  assert.equal((html.match(/<div class="s /g) || []).length, 2);
  assert.match(html, /visionuniverse\.de\/marktbriefing/);
  assert.match(html, /visionuniverse\.de\/news/);
  assert.doesNotMatch(html, /<script>x/);
  assert.match(html, /4,8&nbsp;%/, "Prozentzeichen bricht nicht um");
  const nurNews = slidesHtml({ briefing: null, news: [parseArticle(ARTIKEL, "/news/dell/")] }, { logo: "data:,", font: "data:," });
  assert.equal((nurNews.match(/<div class="s /g) || []).length, 1);
});

test("ST7 · Hilfsfunktionen", () => {
  assert.equal(entity("S&amp;P &#8211; &#x2212;1"), "S&P – −1");
  assert.deepEqual(parseArgs(["build", "--out", "x", "--news", "3"]), { _: ["build"], out: "x", news: "3" });
});

test("ST8 · Freigabe-Eingaben: nur mit FREIGEBEN, Story-Kandidat und vollem Abdruck", async () => {
  const { freigabeEingaben } = await import("../producer/ig-story.mjs");
  const ok = { STORY_BESTAETIGUNG: "FREIGEBEN", STORY_KANDIDAT: "cand_story_story_2026-12-13_ab12cd34", STORY_ABDRUCK: "A".repeat(64) };
  assert.deepEqual(freigabeEingaben(ok), { candidateId: ok.STORY_KANDIDAT, contentHash: "a".repeat(64) });
  assert.ok(freigabeEingaben({ ...ok, STORY_BESTAETIGUNG: "ja" }).fehler);
  assert.ok(freigabeEingaben({ ...ok, STORY_KANDIDAT: "cand_reel_x" }).fehler);
  assert.ok(freigabeEingaben({ ...ok, STORY_ABDRUCK: "abc" }).fehler);
  assert.ok(freigabeEingaben({}).fehler);
});

test("ST9 · Briefing nur am Tag nach dem Boersenschluss, nie zweimal", async () => {
  const { briefingFuerTag } = await import("../producer/ig-story.mjs");
  const um = (d) => new Date(d + "T11:40:00Z");
  assert.equal(briefingFuerTag("2026-12-11", um("2026-12-12")), true, "Freitag am Samstag");
  assert.equal(briefingFuerTag("2026-12-11", um("2026-12-13")), false, "nicht am Sonntag");
  assert.equal(briefingFuerTag("2026-12-11", um("2026-12-14")), false, "nicht am Montag");
  assert.equal(briefingFuerTag("2026-12-14", um("2026-12-15")), true, "Montag am Dienstag");
  assert.equal(briefingFuerTag("2026-12-15", um("2026-12-15")), false, "nicht am selben Tag");
});

test("ST10 · Inhalt waehlen: Briefing morgens, News mittags", async () => {
  const { inhaltWaehlen } = await import("../producer/ig-story.mjs");
  const d = { briefing: { titel: "B" }, news: [{ titel: "N1" }, { titel: "N2" }] };
  assert.deepEqual(inhaltWaehlen(d, "briefing"), { briefing: { titel: "B" }, news: [] });
  assert.deepEqual(inhaltWaehlen(d, "news"), { briefing: null, news: d.news });
  assert.deepEqual(inhaltWaehlen(d, "alle"), d);
  assert.deepEqual(inhaltWaehlen({ briefing: null, news: [] }, "briefing"), { briefing: null, news: [] });
  assert.throws(() => inhaltWaehlen(d, "xyz"));
});

test("ST11 · Neue News: nur was noch in keiner Story lief, hoechstens 48 h alt", async () => {
  const { neueNews } = await import("../producer/ig-story.mjs");
  const heute = new Date("2026-12-15T17:00:00Z");
  const a = (slug, zeit, marke, titel) => ({ url: "https://www.visionuniverse.de/news/" + slug + "/", veroeffentlicht: zeit, marke, titel });
  const k = [a("oracle-2", "2026-12-15T16:00:00+01:00", "Oracle", "B"), a("tesla", "2026-12-15T15:00:00+01:00", "Tesla", "C"),
    a("oracle-1", "2026-12-15T14:00:00+01:00", "Oracle", "A"), a("perimeter", "2026-12-15T11:00:00+01:00", "Perimeter Group", "P"),
    a("bms", "2026-12-15T05:00:00+01:00", null, "Bristol: S"), a("alt", "2026-12-12T06:00:00+01:00", "Alt", "X")];
  const gepostet = [{ quelle: "https://www.visionuniverse.de/news/perimeter/", titel: "Perimeter Group: P" }, { quelle: null, titel: "Bristol: S" }];
  assert.deepEqual(neueNews(k, gepostet, heute, 4).map((x) => x.url.split("/")[4]), ["oracle-2", "tesla", "oracle-1"]);
  assert.deepEqual(neueNews(k, gepostet, heute, 2).map((x) => x.url.split("/")[4]), ["oracle-2", "tesla"]);
  assert.deepEqual(neueNews(k, [], heute, 9).map((x) => x.url.split("/")[4]), ["oracle-2", "tesla", "oracle-1", "perimeter", "bms"]);
});

test("ST12 · Briefing-Saetze: Datum wie '20. November' bleibt ganz", () => {
  const html = BRIEFING.replace(/<p class="mb-say">[\s\S]*?<\/p>/, '<p class="mb-say">Am Dienstag fielen der Dow Jones um 1,6 % und der S&amp;P 500 um 1,3 %. Beide schlossen unter ihren Tiefs vom 20. November. Anleihen gewinnen dagegen.</p>');
  assert.deepEqual(parseBriefing(html).saetze, ["Am Dienstag fielen der Dow Jones um 1,6 % und der S&P 500 um 1,3 %.",
    "Beide schlossen unter ihren Tiefs vom 20. November.", "Anleihen gewinnen dagegen."]);
});

test("ST-K1 · Karussell als Story: Folie 1080x1350 unveraendert mittig im Rahmen 1080x1920", () => {
  const h = rahmenHtml("data:image/png;base64,AAAA");
  assert.match(h, /width:1080px;height:1920px/);
  assert.match(h, /<img id="folie" src="data:image\/png;base64,AAAA" style="display:block;width:1080px;height:1350px">/);
  assert.deepEqual(parseArgs(["build", "--quelle", "karussell", "--briefing", "b.json"]), { _: ["build"], quelle: "karussell", briefing: "b.json" });
});
