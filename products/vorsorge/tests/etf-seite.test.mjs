// ETF-Seite im Aufbau der Aktienseite (Owner-Freigabe 29.12.2026): vorsorge/ui/etfseite.js rendert für jeden Datenstand ohne DOM.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), lies = (p) => readFileSync(new URL("../../../" + p, import.meta.url), "utf8");
globalThis.VS = { esc: String };
globalThis.VUReel = require("../../../aktie/reel.js");
globalThis.VUEtfReel = require("../../../vorsorge/ui/etf-reel.js");
globalThis.VUEtfReel.register(globalThis.VUReel);
require("../../../vorsorge/engines/etf-serie.js");
require("../../../vorsorge/engines/ucits-taxonomy.js");
const ES = require("../../../vorsorge/ui/etfseite.js");
require("../../../vorsorge/ui/etfwelt.js");

const w = Array.from({ length: 320 }, (_, i) => 10000 * (1 + i / 400) * (i > 100 && i < 130 ? 0.8 : 1));
const serie = { von: "2020-11-10", bis: "2026-12-22", w, c: "EUR" };
const A = { i: "IE00TEST0001", n: "iShares Test World UCITS ETF USD (Acc)", e: "ishares", el: "iShares", wkn: "A00001", kl: "Aktien", ix: "msci-world", t: 0.2, s: 4, ev: "T", v: 5000, hn: 1200, tr: true, sc: true, xe: true, tg: false, av: true, w: "USD", ps: "nav", q: 65, qc: 74, kgv: 23, au: "2009-09-25", th: [], p: { "1M": 1, "6M": 5, "1J": 12, "3J": 30, "5J": 70 }, pa5: 11, vz: 1 };
const B = { ...A, i: "IE00TEST0002", n: "Invesco Test World UCITS ETF Acc", e: "invesco", el: "Invesco", t: 0.05, v: 900 };
const L = { rows: [A, B], by: { [A.i]: A, [B.i]: B }, meta: { frische: { grenze: "2026-12-18" } } };
const d = () => ({ serie, serieFw: null, pstand: "2026-12-22", hstand: "2026-12-20", kid: "https://example.com/kid.pdf", ri: { vol: 14.2, mdd: -20 }, top10: 26, fx: [70, 60, 50, 40, 60, 55, 45], mu: { kgv: 23.8, evs: 3, eve: 15, kbv: 4, fcf: 3, abd: 80 },
  la: [["Vereinigte Staaten", 70], ["Japan", 6]], se: [["Technologie", 28], ["Finanzen", 15]],
  h: [["EUR CASH", 900, null, "Liquidität", "Liquidität & Derivate", null], ["APPLE INC", 580, "AAPL", "Vereinigte Staaten", "Technologie", null], ["AIR LIQUIDE SA", 100, null, "Frankreich", "Grundstoffe", "#/s/EUROPE/x"], [null, 50, null, null, null, null]] });
const F = { firmen: { AAPL: { q: 71, kgv: 30 } } };
const alles = (x) => ES.seite(x, {}) + ES.analyse(x) + ES.BLATT.filter((id) => ES.seite(x, {}).includes(`data-es-s="${id}"`)).map((id) => ES.blatt(x, id).html).join("");
const sauber = (h) => { assert.doesNotMatch(h, /undefined|NaN|\[object/); const t = h.replace(/<[^>]*>/g, " ").replace(/Keine Empfehlung/g, ""); assert.equal(globalThis.VUReel.BANNED.exec(t), null); return h; };

test("ES-1 Seite im Aufbau der Aktienseite: Reel, Sätze, Module, Entwicklung, anderer Anbieter", () => {
  const x = ES.modell(A, d(), null, L, F), h = sauber(alles(x));
  for (const t of ["In drei Sätzen", "Was in iShares Test World steckt", "Quant-Gesamtwert", "Analyse aus 6 Modulen", "Die Entwicklung", "Gleicher Index, andere Anbieter", "Altersvorsorgedepot 2027", "data-er-reel"]) assert.ok(h.includes(t), t);
  assert.match(h, /href="#\/etf\/IE00TEST0002"/); assert.match(h, /href="#\/etf\/IE00TEST0001\/analyse"/);
  assert.match(h, /href="\/aktie\/#\/AAPL"/, "Position öffnet die Aktienseite");
  assert.match(h, /\/etfs\/vergleich\?i=IE00TEST0001/); assert.match(h, /\/etfs\/mix\?add=IE00TEST0001/);
});

test("ES-2 Kasse ist keine Position, Air Liquide schon; Positionen ohne Namen fehlen", () => {
  assert.deepEqual(ES.modell(A, d(), null, L, F).h.map((p) => p[1]), [580, 100]);
});

test("ES-3 fehlende Werte lassen Kacheln weg, statt Lücken zu zeigen", () => {
  const leer = { i: "LU00TEST0003", n: "Neuer Fonds", kl: "Multi-Asset", th: [], ev: null };
  const h = sauber(alles(ES.modell(leer, {}, null, { ...L, rows: [A, B, leer] }, null)));
  assert.match(h, /Noch keine Wertentwicklung/); assert.doesNotMatch(h, /data-es-s="(wert|kosten|risiko|ertrag|quant|mix|pos)"/);
  const kaputt = d(); kaputt.h[1][0] = { text: "Link" }; kaputt.h[0][0] = { text: "Link" };
  assert.equal(ES.modell({ ...A, q: null }, kaputt, null, L, F).h.length, 0);
});

test("ES-4 Reihe in Fondswährung: Verlauf ja, Euro-Beträge nein; ohne geprüfte Reihe keine Prozentwerte", () => {
  const x = ES.modell(A, { ...d(), serie: null, serieFw: serie }, null, L, F);
  assert.deepEqual(ES.verlaufTabs(x), []); assert.match(ES.seite(x, {}), /Linie in Fondswährung/); assert.doesNotMatch(ES.seite(x, {}), /data-es-r="Max"/);
  const o = ES.seite(ES.modell(A, { ...d(), serie: null }, null, L, F), {});
  assert.match(o, /Prüfung nicht bestanden/); assert.doesNotMatch(o, /data-es-r=/);
});

test("ES-5 Dividenden-Symbol liegt samt Strich im Bild (oben und unten nicht abgeschnitten)", () => {
  const svg = /<svg width="112" height="52" viewBox="0 0 112 52"[^>]*class="es-div">(.*?)<\/svg>/.exec(ES.seite(ES.modell(A, d(), null, L, F), {}))[1];
  const m = /M([\d.]+) ([\d.]+)A(\d+) \d+ 0 1 0 ([\d.]+) ([\d.]+)/.exec(svg).slice(1).map(Number), [x1, y1, r, x2, y2] = m;
  /* Mittelpunkt des großen Bogens (sweep 0): Halbsehne, Abstand senkrecht dazu */
  const q = Math.hypot(x2 - x1, y2 - y1), hh = Math.sqrt(r * r - q * q / 4), cy = [1, -1].map((s) => [(x1 + x2) / 2 + s * hh * (y2 - y1) / q, (y1 + y2) / 2 - s * hh * (x2 - x1) / q]).sort((a, b) => a[0] - b[0])[0][1];
  assert.ok(cy - r - 2 >= 0 && cy + r + 2 <= 52, `Kreis ${cy - r - 2} bis ${cy + r + 2}`);
});

test("ES-6 index.html lädt die Stile der Aktienseite in derselben Fassung und etfseite.js vor etfwelt.js", () => {
  const v = lies("vorsorge/index.html"), a = lies("aktie/index.html");
  for (const p of ["/assets/vu-stock-sheet.css", "/aktie/app.css", "/aktie/bericht.css", "/aktie/score.css", "/aktie/netz.css"]) { const re = new RegExp(p.replace(/[/.]/g, "\\$&") + "[^\"]*"); assert.equal(re.exec(v)?.[0], re.exec(a)[0], p); }
  assert.match(v, /etfseite\.js[\s\S]*etfwelt\.js/);
});

test("ES-7 Dach-ETF: Positionen heißen Fonds, kurze Namen, kein „Irland 0 %“, nicht „Konzentriert“", () => {
  const f = { ...d(), top10: 82, fx: null, mu: null, la: [["Ohne Angabe", 99.9], ["Irland", 0.02]], se: [["Ohne Angabe", 100]], h: [["iShares II EUR Corporate Bond SRI PAB UCITS ETF 1C", 6000, null, null, null, null],
    ["iShares USD High Yield UCITS ETF 2C EUR Hedged", 3990, null, null, null, null], ["EURO CURRENCY", 10, null, "Liquidität", "Liquidität & Derivate", null]] };
  const x = ES.modell({ ...A, kl: "Multi-Asset", ix: null, q: null, kgv: null, hn: 3 }, f, null, L, F), h = sauber(alles(x));
  assert.deepEqual(x.h.map((p) => p[0]), ["EUR Corporate Bond SRI PAB", "USD High Yield (gesichert)"]);
  assert.equal(x.hn, 2); assert.match(h, /Fonds im Fonds/); assert.doesNotMatch(h, /Irland|Konzentriert|data-es-s="mix"/);
});

test("ES-8 Puffer-ETF zeigt den Index dahinter mit Hinweis, ohne Quant-Wert und KGV; ohne Liste steht der Grund", () => {
  const x = ES.modell({ ...A, n: "iShares US Large Cap Max Buffer Sep UCITS ETF", q: null, qc: null }, { ...d(), h: null, hsrc: B.i, hart: "basis" }, d(), L, F), h = sauber(alles(x));
  assert.match(h, /hält Optionen oder Tauschgeschäfte auf einen Index statt einzelner Aktien/);
  for (const t of ["Index mit 1.200 Aktien", "Index dahinter", "Der Index hinter", "Tauschgeschäfte auf diesen Index"]) assert.ok(ES.seite(x, {}).includes(t), t);
  assert.match(ES.analyse(x), /bezieht sich über Optionen oder Tauschgeschäfte auf einen Index mit/);
  assert.doesNotMatch(h, /bündelt|data-es-s="(quant|wert)"/);
  const leer = { ...d(), h: null, la: null, se: null, fx: null, mu: null, top10: null };
  assert.match(ES.seite(ES.modell({ ...A, hn: null, q: null }, leer, null, L, F), {}), /Für diesen ETF liegt keine Positionsliste vor/);
  assert.match(ES.seite(ES.modell({ ...A, kl: "Geldmarkt", sw: true, hn: null, q: null }, leer, null, L, F), {}), /über ein Tauschgeschäft einem Zinssatz/);
});

test("ES-9 US-Vergleichsfonds: Seite nennt Herkunft und Stand und gibt die Liste nicht als eigene aus", () => {
  const x = ES.modell({ ...A, n: "WisdomTree Cloud Computing UCITS ETF", q: null, qc: null }, { ...d(), hsrc: null, hart: "us", htext: "Gezeigt sind die Bestände des US-Fonds TEST (WCLD)" }, null, L, F), h = sauber(alles(x));
  assert.match(h, /US-Vergleichsfonds/); assert.match(h, /US-Börsenaufsicht SEC, Stand/); assert.match(h, /US-Fonds TEST \(WCLD\)/);
  assert.doesNotMatch(h, /Was in WisdomTree/);
});

test("ES-10 Fonds im Fonds: Hinweis auf die Nachbildung schon auf der Hauptseite", () => {
  const x = ES.modell({ ...A, n: "Vanguard LifeStrategy 60% Equity UCITS ETF" }, { ...d(), hsrc: null, hart: "mix", htext: "Gezeigt ist der Inhalt dieser Bausteine" }, d(), L, F);
  assert.match(sauber(alles(x)), /mit ähnlichen ETFs nachgebildet/);
});

test("ES-11 Nachgeschlagene Positionen: eigene Liste mit Gesamtzahl und Hinweis; Kosten nennen das Pruefdatum", () => {
  const x = ES.modell({ ...A, n: "Vanguard FTSE All-World High Dividend Yield UCITS ETF", hn: 2429, q: null, qc: null }, { ...d(), hsrc: null, hart: "top", htext: "Gezeigt sind die 25 größten Positionen laut beispiel.de, Stand 30.11.2026", tgp: "2027-01-01" }, null, L, F), h = sauber(alles(x));
  assert.match(h, /größten von 2\.429/); assert.match(h, /25 größten Positionen laut beispiel\.de/); assert.match(h, /Kosten zuletzt geprüft(<[^>]*>|\s)*01\.01\.2027/); assert.doesNotMatch(h, /US-Vergleichsfonds/);
});
