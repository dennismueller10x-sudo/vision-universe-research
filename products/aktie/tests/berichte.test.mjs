/* „Aus dem Geschäftsbericht“ (aktie/bericht.js, products/aktie/producer/build-berichte.mjs): Anzeige, Balkenregel und
   der ausgelieferte Bestand (Verzeichnis = Dateien, jeder Punkt mit Zitat und Bericht bei der SEC, keine Empfehlungssprache). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { balkenFehler, firma, gattungen } from "../producer/build-berichte.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../.."), DIR = join(ROOT, "aktie/berichte");
const View = createRequire(import.meta.url)("../../../aktie/bericht.js"), Score = createRequire(import.meta.url)("../../../aktie/score.js");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const A = (x = {}) => ({ bereich: "kunde", gewicht: 1, titel: "Umsatz steigt", text: "Der Umsatz stieg auf 24,1 Mrd. Dollar nach 12,5 Mrd. Dollar.", belege: [{ accn: "neu", zitat: "Revenue was $24,103 and $12,498 million <b>" }], ...x });
const Q = new Map([["neu", { form: "10-K", eingereicht: "2026-07-29", periode: "2026-06-30", url: "https://www.sec.gov/a.htm" }], ["alt", { form: "10-K", eingereicht: "2025-07-29", periode: "2025-06-30", url: "https://www.sec.gov/b.htm" }]]);
const paar = (a, b, was = "Umsatz") => ({ was, werte: [["2025", a], ["2026", b]] });

test("Balken: nur belegte, positive Werte gleicher Einheit", () => {
  assert.equal(balkenFehler(paar("12,5 Mrd. $", "24,1 Mrd. $"), A()), null);
  assert.equal(balkenFehler(paar("12,5 Mrd. $", "24,1 Mrd. $"), A({ text: "ohne Zahl" })), null, "aus dem Zitat gerundet");
  assert.match(balkenFehler(paar("12,5 Mrd. $", "25,1 Mrd. $"), A()), /nicht belegt/);
  assert.equal(balkenFehler(paar("125 Mio. $", "24,1 Mrd. $"), A()), "Einheit");
  assert.equal(balkenFehler(paar("−12,5 Mrd. $", "24,1 Mrd. $"), A()), "negativ");
  assert.equal(balkenFehler(paar("24,1 Mrd. $", "24,1 Mrd. $"), A()), "kaum Unterschied");
});
test("Datei je Firma: Reihenfolge nach Gewicht, Balken nur in den ersten drei Punkten, Stand aus dem neuesten Bericht", () => {
  const f = { id: "TST", kurz: "Satz eins. Satz zwei.", aussagen: [A({ gewicht: 3, titel: "c" }), A({ gewicht: 1, titel: "a" }), A({ gewicht: 2, titel: "b" }), A({ gewicht: 3, titel: "d", belege: [{ accn: "alt", zitat: "x" }] })] };
  const b = paar("12,5 Mrd. $", "24,1 Mrd. $"), r = firma(f, Q, {}, { "TST#1": b, "TST#3": b });
  assert.deepEqual(r.punkte.map((p) => p.titel), ["a", "b", "c", "d"]);
  assert.deepEqual(r.punkte.map((p) => !!p.balken), [true, false, false, false]);
  assert.equal(r.stand, "Jahresbericht bis Juni 2026 · verglichen mit früheren Berichten");
  assert.ok(View.valid(r, "TST")); assert.ok(!View.valid(r, "XXX"));
  const h = View.dialog(r, "Test <AG>");
  assert.match(h, /Keine Empfehlung/); assert.match(h, /&lt;b&gt;/); assert.doesNotMatch(h, /million <b>|<AG>/);
  assert.match(h, /width:51\.9%/); assert.match(h, /Jahresbericht vom 29\.7\.2026, SEC/);
  assert.equal((h.match(/class="gb-ka /g) || []).length, 6, "Zusammenfassung, ein Punkt je Karte, Weg zum Musterdepot");
  assert.equal((h.match(/Mit KI zusammengefasst/g) || []).length, 1, "KI-Hinweis nur auf der letzten Karte"); assert.ok(h.indexOf("Mit KI zusammengefasst") > h.lastIndexOf('class="gb-ka '));
  assert.match(h, /href="\/portfolios\/#\/bericht"/); assert.doesNotMatch(h, /US-Börsenaufsicht/);
  const mit = (depot) => View.dialog({ ...r, score: { score: [90, 96], ...(depot ? { depot } : {}) } }, "Test");
  assert.match(mit(["2026-08-31", null]), /Im Bilanz-Depot dabei seit August 2026/); assert.match(mit(["2024-08-30", "2026-11-30"]), /zuletzt dabei bis November 2026/); assert.match(mit(), /noch nicht im Bilanz-Depot/);
  assert.match(View.tile(r), /4 Punkte/); assert.match(View.tile(r), /data-ak-bericht/); assert.doesNotMatch(View.tile(r), /24,1/, "Bild ohne Zahl (Owner 28.12.2026)");
});
test("Balken direkt an der Aussage (übrige Firmen) gelten nach derselben Regel", () => {
  const f = (b) => firma({ id: "TST", kurz: "k", aussagen: [A({ balken: b })] }, Q, {}, {}).punkte[0].balken;
  assert.deepEqual(f({ was: "Umsatz", alt: ["2025", "12,5 Mrd. $"], neu: ["2026", "24,1 Mrd. $"] }), paar("12,5 Mrd. $", "24,1 Mrd. $"));
  assert.deepEqual(f({ was: "Umsatz in Mrd. Dollar", alt: ["2025", 12.5], neu: ["2026", 24.1] }), paar("12,5 Mrd. $", "24,1 Mrd. $"), "reine Zahlen werden ausgeschrieben");
  assert.equal(f({ was: "Umsatz", alt: ["2025", "9 Mrd. $"], neu: ["2026", "24,1 Mrd. $"] }), undefined);
});
test("Zweite Aktiengattung: gleiche Firma, gleiche Karten; eigene Karte und fremde Firmen bleiben unberührt", () => {
  assert.deepEqual(gattungen(["GOOGL", "X"], ["GOOG", "GOOGL", "X", "Y", "BF-A"], { GOOG: { cik: "1" }, GOOGL: { cik: "1" }, X: { cik: "2" }, Y: { cik: "3" } }), { GOOG: "GOOGL" });
});
test("Große Zahl: Balkenwert, sonst nur eine eindeutige Zahl mit Einheit", () => {
  const z = (titel, balken) => View.hero({ titel, balken });
  assert.equal(z("Datendiebstahl kostet 311 Mio. Dollar"), "311 Mio. $");
  assert.equal(z("Gewinn fällt um 46 Prozent"), "46 %");
  assert.equal(z("Abgaben von 15 bis 20 Prozent"), "");
  assert.equal(z("Neue Kredite bis 2032"), "");
  assert.equal(z("Umsatz steigt", { was: "Umsatz", werte: [["2024", "1 Mrd. $"], ["2025", "2 Mrd. $"]] }), "2 Mrd. $");
});
test("Laden: nur bei Eintrag im Verzeichnis, Fehler bleiben still", async () => {
  const rufe = [], get = (p) => { rufe.push(p); return Promise.resolve(p.endsWith("index.json") ? { schema: View.SCHEMA, ticker: ["AAA"] } : null); };
  assert.equal(await View.load("BBB", get), null); assert.equal(rufe.length, 1);
  assert.equal(await View.load("AAA", () => Promise.reject(new Error("weg"))), null);
});
test("Bestand: Verzeichnis = Dateien, jeder Punkt belegt, Balken regelgerecht, keine Empfehlungssprache", () => {
  const ix = JSON.parse(read("aktie/berichte/index.json")), da = readdirSync(DIR).filter((f) => f !== "index.json").map((f) => f.slice(0, -5)).sort();
  assert.deepEqual([...ix.ticker].sort(), da); assert.equal(ix.count, da.length);
  for (const t of da) {
    const r = JSON.parse(readFileSync(join(DIR, t + ".json"), "utf8"));
    assert.ok(View.valid(r, t), t); assert.ok(r.punkte.length >= 3, t);
    for (const p of r.punkte) {
      assert.ok(p.zitate.length && View.BEREICH[p.bereich], t + " " + p.titel);
      if (p.balken) assert.equal(balkenFehler(p.balken, { ...p, belege: p.zitate.map(([accn, zitat]) => ({ accn, zitat })) }), null, t + " " + p.titel);
      assert.doesNotMatch(p.titel + " " + p.text, /kaufsignal|unterbewertet|überbewertet|wir empfehlen|kaufempfehlung|schnäppchen|geheimtipp/i, t);
    }
  }
});
test("Aktienseite: eingebunden, nach „In drei Sätzen“ und vor den Modulen", () => {
  const app = read("aktie/app.js"), html = read("aktie/index.html"), seite = app.slice(app.indexOf("function pageHtml("));
  assert.ok(seite.indexOf("storyHtml(v)") < seite.indexOf("ak-gb-slot") && seite.indexOf("ak-gb-slot") < seite.indexOf("ak-mods"));
  assert.match(html, /aktie\/bericht\.css/); assert.match(app, /akSheet: "bericht"/);
  assert.ok(html.indexOf("/aktie/bericht.js") > 0 && html.indexOf("/aktie/bericht.js") < html.indexOf("/aktie/app.js"));
});
test("Berichts-Score: Zeilen nur nach bestandener Prüfung, Karte im Fenster, Dateien gültig, kein Kursversprechen", async () => {
  const B = await import("../producer/build-berichte-score.mjs"), f = { ab: "2025-01", score: [55, 50, 58, 70, 82, 96], wenden: [["2025-05", 1]], vorJahr: [40, 50], jetzt: [90, 52], depot: [] };
  const d = { schema: "vu-berichts-score-1", stand: "2025-06-30", test: { bestanden: true }, treiber: ["ttmUmsatz1", "roe"], firmen: { ref_TST: f } };
  assert.throws(() => B.zeilen({ ...d, test: { bestanden: false } }, ["TST"]));
  const x = B.zeilen(d, ["TST", "FEHLT"]).TS.TST; assert.deepEqual(x.neu, [["Umsatzwachstum", 40, 90]]); assert.ok(Score.valid(x)); assert.ok(!Score.valid({ ...x, score: [120] }));
  const v = { fakten: ["umsatz", "opDelta"], berichte: [["2025-04-20", "2025-04", {}, [0.1, null]], ["2025-05-20", "2025-05", { gewinn: -4, umsatz: 14 }, [0.24, 0.031]]] }, k = { points: [["2025-04-01", 9], ["2025-05-16", 10], ["2025-06-20", 12]] }, y = { ...x, stand: d.stand };
  const Z = Score.zeilen(y, v, k); assert.deepEqual(Z.map((z) => [z.monat, z.vorher, z.score, z.laufend, z.wende]), [["2025-05", 70, 82, true, 1], ["2025-04", 58, 70, false, 0]]); assert.ok(Math.abs(Z[0].kurs - 0.2) < 1e-9 && Math.abs(Z[1].kurs - 1 / 9) < 1e-9); assert.deepEqual(Z[0].themen[0], ["umsatz", 14]);
  const h = Score.seite(y, "Test <AG>", v, k); assert.match(h, /96<small>von 100/); assert.match(h, /16 Punkte über der Grenze zu Grün/); assert.match(h, /Das sagt unsere Regel/); assert.match(h, /nach oben gedreht im Mai 2025/); assert.match(h, /Test &lt;AG&gt;/); assert.match(h, /Nach oben zog: Umsatz\. Nach unten zog: Gewinn\./); assert.match(h, /\+24,0 %/); assert.match(h, /\+3,1 Punkte/); assert.match(h, /\+20,0 %/); assert.match(h, /Kursprognose oder Empfehlung ist das nicht/); assert.doesNotMatch(h, /kaufen|verkaufen|signal/i);
  assert.match(Score.seite(y, "T", null, null), /In drei Schritten/); assert.match(Score.tile(y), /data-ak-score/);
  /* Regel des Musterdepots: Bericht und Kurs einzeln, Zeiten im Depot auch mit Verlust. */
  const R = (s, kurs, depot) => { const q = Score.regel({ score: [s], kurs, depot }); return q.wort + " " + q.bericht; };
  assert.deepEqual([R(96, 1), R(96, 0), R(96, -1), R(60, 1), R(23, 1), R(60, 0, ["2025-01-31", null]), R(60, -1, ["2025-01-31", "2025-06-30"]), R(90)], ["Rein 1", "Beobachten 1", "Raus 1", "Beobachten 0", "Raus -1", "Rein 0", "Raus 0", "Beobachten 1"]);
  const g = Score.seite({ ...y, kurs: 1, depot: ["2025-04-30", "2025-05-31"], zeiten: [["2025-04-30", "2025-05-31"]] }, "T", v, { points: [["2025-04-30", 100], ["2025-05-31", 80], ["2025-06-30", 90]] }); assert.match(g, /April 2025 bis Mai 2025/); assert.match(g, /−20 %/); assert.match(g, /zurückgerechnet\. Keine Prognose/); assert.doesNotMatch(g, /kaufen|verkaufen|signal|undefined|NaN/i);
  const dir = new URL("../../../aktie/berichte-score/", import.meta.url), da = readdirSync(dir).filter((k) => k !== "index.json"); assert.ok(da.length > 50); let n = 0;
  for (const k of da) { const z = JSON.parse(readFileSync(new URL(k, dir), "utf8")); assert.equal(z.schema, B.SCHEMA); for (const [t, y] of Object.entries(z.firmen)) { assert.ok(Score.valid(y), t); n++; } } assert.ok(n > 1000);
});

test("Breite Tafel ergaenzt nur Firmen ohne Score und nur nach bestandener Pruefung", async () => {
  const { ergaenzt } = await import("../producer/build-berichte-score.mjs"), k = { schema: "vu-berichts-score-1", stand: "2026-11-30", treiber: ["a"], fakten: ["b"], test: { bestanden: true } };
  const d = { ...k, firmen: { x: 1 } }, b = { ...k, breit: true, firmen: { x: 9, y: 2 } };
  assert.deepEqual(ergaenzt(d, b).firmen, { x: 1, y: 2 }); assert.equal(ergaenzt(d, null), d); assert.equal(ergaenzt(d, { ...b, test: { bestanden: false } }), d);
  assert.throws(() => ergaenzt(d, { ...b, stand: "2026-10-30" }), /Stand/);
});
test("Nachtrag Y: neuerer Bericht der breiten Tafel zaehlt fuer die Anzeige, Depot bleibt; Massenverlust bricht ab", async () => {
  const { ergaenzt, genug } = await import("../producer/build-berichte-score.mjs"), k = { schema: "vu-berichts-score-1", stand: "2026-11-30", treiber: ["a"], fakten: ["umsatz"], test: { bestanden: true } };
  const f = (datum, punkte, mehr = {}) => ({ score: [punkte], berichte: [[datum, datum.slice(0, 7), {}, [0.1]]], depot: [], ...mehr });
  const d = { ...k, firmen: { alt: f("2013-12-10", 37, { depot: [["2014-01", "2014-05"]], kurs: 0 }), neu: f("2026-10-30", 80), ohne: f("2013-12-10", 50), duke: f("2026-05-05", 51) } };
  const b = { ...k, breit: true, firmen: { alt: f("2026-09-29", 47, { kurs: 1 }), neu: f("2026-10-30", 20), ohne: f("2026-09-29", null), duke: f("2026-08-04", 99, { berichte: [["2026-08-04", "2026-08", {}, [null]]] }) } }, r = ergaenzt(d, b).firmen;
  assert.deepEqual([r.alt.score, r.alt.depot, r.alt.kurs], [[47], [["2014-01", "2014-05"]], 0]); assert.deepEqual(r.neu.score, [80]); assert.deepEqual(r.ohne.score, [50]); assert.deepEqual(r.duke.score, [51]);
  assert.equal(genug(3600, 3669), 3600); assert.equal(genug(10, null), 10); assert.throws(() => genug(1600, 3669), /alter Stand bleibt/);
});

test("Score-Seite: Firmen mit Jahresberichten zeigen den Umsatz im Jahr, andere im Quartal", () => {
  const x = { ab: "2024-01", score: Array(30).fill(60), wenden: [], neu: [] }, b = (d) => [d, d.slice(0, 7), { umsatz: 5 }, [0.1]];
  assert.ok(Score.zeilen, "zeilen exportiert");
  assert.deepEqual(Score.zeilen(x, { fakten: ["umsatz"], berichte: ["2024-03-20", "2025-03-19"].map(b) }, null).map((z) => z.jahr), [true, true]);
  assert.deepEqual(Score.zeilen(x, { fakten: ["umsatz"], berichte: ["2024-03-20", "2024-05-19", "2025-05-19"].map(b) }, null).map((z) => z.jahr), [false, false, false]);
});
