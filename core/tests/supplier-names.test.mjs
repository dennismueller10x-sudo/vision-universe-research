/* Bezahlte Datenlieferanten werden nie genannt (Owner 29.12.2026, docs/legal/WORTWAHL.md Regel 5a):
   weder in der App noch in Artikel, Karte, Video, Sprechtext oder Bildtext. Geprüft werden die Auslieferung der App,
   die Quellen der Inhalte (Insights, Radar, Reel-Inhalte), die Erzeuger von Karten und Bildtexten, die Texte der Worker
   und www (landing/). Ausnahmen stehen einzeln und begründet in core/registry/supplier-names.json und dürfen nur weniger werden.
   Werkzeug: node scripts/quality/supplier-names.mjs [--all] */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { scanRepo, scanSource, supplierHits, supplierHitsInDoc, neutralizeSuppliers, loadAllow, SUPPLIERS } from "../../scripts/quality/supplier-names.mjs";

const require = createRequire(import.meta.url);

test("SN-1 · Kein Name eines bezahlten Datenlieferanten in Auslieferung, Inhalten, Erzeugern und www", async () => {
  const r = await scanRepo();
  assert.ok(r.files > 5000, "die Prüfung sieht die Auslieferung (" + r.files + " Dateien)");
  assert.deepEqual(r.unexpected.map((h) => h.file + ":" + h.line + " [" + h.supplier + "] " + h.context), [],
    "Anbieternamen neutral ersetzen (z. B. „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Stand <Datum>“)");
  assert.deepEqual(r.stale, [], "erledigte Ausnahmen aus core/registry/supplier-names.json streichen");
});

test("SN-2 · Ausnahmen: wenige, je Datei begründet, mit Höchstzahl", () => {
  const a = loadAllow();
  assert.ok(a.allowed.length <= 6, "die Liste darf nur kleiner werden (heute 6)");
  assert.ok(!a.allowed.some((e) => /insights|landing\/news|artikel/.test(e.file)), "keine Ausnahme für Artikel: ein Lieferant ist auch als Medium keine Quelle (Owner 29.12.2026)");
  for (const e of a.allowed) {
    assert.ok(existsSync(e.file), e.file);
    assert.ok(Number.isInteger(e.max) && e.max > 0 && e.max <= 2, e.file + ": Höchstzahl");
    assert.ok(typeof e.why === "string" && e.why.length > 30, e.file + ": Begründung");
  }
  for (const s of a.skip.concat(a.extraSources)) assert.ok(new RegExp(s.pattern) && s.why.length > 10, s.pattern);
});

test("SN-3 · Erkennung: Anzeigeform zählt, interne Kennungen, Kommentare und Links in Code nicht", () => {
  const js = (s) => scanSource("x.js", s).map((h) => h.supplier);
  assert.deepEqual(js('var a = "Quelle: Tiingo, Stand 11.09.2026";'), ["Tiingo"]);
  assert.deepEqual(js("el.innerHTML = '<span class=\"u-meta\">Angabe Dritter · Quelle Benzinga</span><a href=\"/x\">';"), ["Benzinga"]);
  assert.deepEqual(js("var s = 'Geschäftszahlen: ' + (f.source || 'Fiscal.ai');"), ["Fiscal.ai"]);
  assert.deepEqual(js("var t = `Kurse (Marketstack), unbereinigt ${x}`;"), ["Marketstack"]);
  assert.deepEqual(js("// Tiingo liefert Rohbars\n/* Finnhub */ if (p.provider !== 'tiingo' || k === 'TIINGO_EOD' || u === 'https://api.tiingo.com/x' || s === 'tiingo:NYSE:ABC' || m === 'FMP') x = /Tiingo|Finnhub/.test(y);"), []);
  assert.deepEqual(scanSource("x.json", '{"tiingo":"tiingo-eod-1.0.0","note":"Daten: Tiingo","url":"https://finnhub.io/api"}').map((h) => h.supplier), ["Tiingo"]);
  assert.deepEqual(scanSource("x.html", '<!-- Finnhub intern --><p>Datenquelle: <a href="https://finnhub.io">Analystendaten</a> und FMP</p><script>var k = "tiingo"; // Tiingo\n</script>').map((h) => h.supplier), ["Finnhub", "Financial Modeling Prep"]);
  assert.deepEqual(supplierHits("Quelle: HeyGen-Stimme, Kurse von Twelve Data und apify"), ["HeyGen", "Twelve Data", "Apify"]);
  assert.deepEqual(supplierHits("Morgan Stanley hebt das Kursziel. Quelle: SEC (Form 10-K), EZB-Referenzkurs, Schluss an der Nasdaq, Beitrag auf X."), [], "Analystenhaus, Behörde, Börse und öffentlicher Beitrag bleiben");
  assert.deepEqual(supplierHitsInDoc({ belege: [{ titel: "Ergebnisse (Benzinga)", url: "https://www.benzinga.com/node/1" }] }), ["Benzinga"]);
  assert.deepEqual(supplierHitsInDoc({ belege: [{ titel: "Ergebnisse (Pressemitteilung)", url: "https://www.benzinga.com/node/1" }] }), ["Benzinga"], "auch der Link zählt");
  assert.deepEqual(supplierHitsInDoc({ belege: [{ titel: "Ergebnisse (Form 6-K)", url: "https://www.sec.gov/Archives/x.htm" }] }), []);
  assert.equal(neutralizeSuppliers("Tiingo, Stand 17.09.2026", "Kursdatenanbieter"), "Kursdatenanbieter, Stand 17.09.2026");
});

test("SN-4 · Social: Karte und Bildtext nennen keinen Lieferanten (Quellenname, Markenprüfung, Reel-Übergabe)", async () => {
  const { QUELLENNAME } = await import("../../products/social/producer/visual-data.mjs");
  for (const [k, v] of Object.entries(QUELLENNAME)) assert.deepEqual(supplierHits(v), [], "Anzeigename für " + k);
  const { quellenName } = await import("../../products/social/producer/render-asset.mjs");
  assert.equal(quellenName("tiingo").name, "Kursdatenanbieter");
  assert.equal(quellenName("Tiingo, Stand 17.09.2026").name, "Kursdatenanbieter, Stand 17.09.2026");
  assert.equal(quellenName("Bloomberg").name, "Bloomberg", "ein Medium als Urheber bleibt");
  const Brand = require("../../social/engines/brand.js");
  const B = Brand.check ? Brand : (globalThis.VUSocial && globalThis.VUSocial.Brand);
  for (const [name, rx] of SUPPLIERS) for (const form of rx.replace(/\\\.\?/g, ".").replace(/\[ -\]\?| \?/g, " ").replace(/\\\./g, ".").split("|"))
    assert.match(" " + form + " ", B.PAID_SUPPLIERS, name + ": Markenprüfung kennt „" + form + "“ (dieselbe Liste wie scripts/quality/supplier-names.mjs)");
  const r = B.check({ hook: "76 von 100", caption: "XOM erreicht 76 von 100 Punkten. Quelle: Tiingo, Stand 11.09.2026. Keine Anlageberatung.", thesis: "", cta: "" });
  assert.ok(r.blocking.some((b) => b.id === "paid-data-supplier"), "Bildtext mit Lieferantennamen blockiert");
  const ok = B.check({ hook: "76 von 100", caption: "XOM erreicht 76 von 100 Punkten. Stand 11.09.2026. Keine Anlageberatung.", thesis: "", cta: "" });
  assert.ok(!ok.blocking.some((b) => b.id === "paid-data-supplier"));
  const { buildRequest } = await import("../../products/social/producer/ig-reel.mjs");
  assert.throws(() => buildRequest("prepare", { "content-id": "reel_x", "video-url": "https://example.org/v.mp4", caption: "Zahlen von Fiscal.ai" }), /Datenlieferanten/);
  assert.equal(buildRequest("prepare", { "content-id": "reel_x", "video-url": "https://example.org/v.mp4", caption: "Zahlen aus dem Geschäftsbericht, Stand 18.12.2026" }).body.caption, "Zahlen aus dem Geschäftsbericht, Stand 18.12.2026");
});

test("SN-7 · Artikelquellen: Pressequellen bleiben, ein Datenlieferant nie, auch nicht als Medium oder Link (Owner 29.12.2026)", async () => {
  const { supplierSources } = await import("../../scripts/quality/supplier-names.mjs");
  const { pruefeQuellen, loadArtikel } = await import("../../products/insights/build.mjs");
  const presse = [{ medium: "CNBC", titel: "Report", url: "https://www.cnbc.com/x" }, { medium: "Bild", titel: "Bericht", url: "https://www.bild.de/x" }, { medium: "SEC", titel: "Form 8-K", url: "https://www.sec.gov/x" }, { medium: "X", titel: "Beitrag", url: "https://x.com/a/status/1" }];
  assert.deepEqual(supplierSources(presse), []);
  assert.deepEqual(supplierSources(presse.concat({ medium: "Benzinga", titel: "Movers", url: "https://www.benzinga.com/x" })), ["Benzinga"]);
  assert.deepEqual(supplierSources([{ medium: "Marktbericht", titel: "Movers", url: "https://www.benzinga.com/x" }]), ["Marktbericht"], "Link zum Lieferanten zählt");
  assert.throws(() => pruefeQuellen({ slug: "t", quellen: [{ medium: "Benzinga", titel: "x", url: "https://example.org" }] }), /Datenlieferant als Quelle/);
  assert.ok(loadArtikel().length > 50, "alle veröffentlichten Artikel bestehen die Prüfung");
});

test("SN-5 · Die Regel steht dort, wo Inhalte entstehen (Skills, Studio, Handbuch, Wortwahl)", () => {
  const satz = "Bezahlte Datenlieferanten werden nie genannt";
  for (const f of [".claude/skills/reel-studio/SKILL.md", ".claude/skills/reel-inhalte/SKILL.md", ".claude/skills/insights-tageslauf/SKILL.md",
    ".claude/skills/report-video/SKILL.md", "docs/studio/README.md", "docs/studio/REEL_PLAYBOOK.md", "docs/studio/NEUES_REEL_ABLAUF.md", "docs/studio/REPORT_VIDEO.md",
    "docs/operations/INSTAGRAM_CLAUDE_CODE.md", "docs/publishing/HANDBUCH.md"]) {
    const t = readFileSync(f, "utf8");
    assert.ok(t.includes(satz), f);
    assert.ok(t.includes("Öffentliche Quellen dürfen genannt werden"), f);
    assert.ok(t.includes("auch dann nicht genannt, wenn es zugleich Medium ist"), f);
  }
  const w = readFileSync("docs/legal/WORTWAHL.md", "utf8");
  assert.match(w, /5a\. \*\*Bezahlte Datenlieferanten werden nie genannt \(Owner 29\.12\.2026\)\.\*\*/);
  assert.match(w, /nur mit „Angabe Dritter“ und Datum\.\s+Genannt wird das Analystenhaus/);
});

test("SN-6 · Analysten: „Angabe Dritter“ und Datum bleiben, die Quellenangabe nennt keinen Lieferanten", () => {
  const view = readFileSync("assets/vu-analysten-view.js", "utf8");
  assert.match(view, /Angabe Dritter: Einstufungen und Kursziele von Analystenhäusern, letzte Meldung ' \+ de\(d\.asOf\)/);
  const page = readFileSync("analysten/index.html", "utf8");
  assert.match(page, /Angabe Dritter \(Datenanbieter\) · Stand '/);
  assert.doesNotMatch(page, /finnhub\.io|financialmodelingprep\.com/, "kein Link zum Lieferanten");
  assert.doesNotMatch(page, /esc\(e\.source|esc\(e\.target\.source|esc\(r\.price_target_provider\)/, "Herkunftsfelder der Daten werden nicht angezeigt");
  const fu = readFileSync("fundamental/app.js", "utf8");
  assert.match(fu, /'Angabe Dritter \(Datenanbieter\) · Stand '/);
  assert.doesNotMatch(fu, /'Quelle: ' \+ \(a\.provider/);
});
