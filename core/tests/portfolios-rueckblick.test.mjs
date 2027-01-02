// /portfolios/rueckblick/: Rechnung der Seite auf bekannten Zahlen, Sperre ohne Owner-Freigabe, Wortwahl. Schreibt keine Datei.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build, preview, RULES, WELTEN, ETF_NAMEN } from "../../scripts/portfolios/rueckblick-export.mjs";
import { CATALOG } from "../../scripts/research/backtest2/strategien.mjs";
import { SETS, SHOW } from "../../scripts/research/backtest2/rotation.mjs";
const R = createRequire(import.meta.url)("../../portfolios/rueckblick/rueckblick.js");
const dates = Array.from({ length: 260 }, (_, i) => new Date(Date.UTC(2010, 11, 31) + i * 7 * 864e5).toISOString().slice(0, 10));
const line = (g) => dates.map((d, i) => [d, +(g ** i).toFixed(6)]), bench = { SPY: line(1.002), QQQ: line(1.003) };
const src = () => ({ schema: "backtest2-strategien-1.0.0", window: [dates[0], dates.at(-1)], auswahl: { "K3-ndx": { cagr: 0.1, maxDd: -0.3, spy: 0.12, qqq: 0.2 } }, strategien: [{ welt: "usa1000", id: "momentum", n: 20, familie: "Kursstärke", tage: [0.1], pKorrigiert: 0.4 }] });
const kurven = () => ({ kurven: Object.keys(WELTEN).flatMap((w, j) => CATALOG.map((c, k) => ({ welt: w, id: c.id, punkte: line(1.0005 + k / 5e4 + j / 1e4) }))) });

test("RB-1 · Kennzahlen: Rendite pro Jahr, größter Verlust, Kalenderjahre, Zeitraum, relativ", () => {
  const p = [["2010-12-31", 1], ["2011-06-30", 2], ["2011-12-30", 1.2], ["2012-12-31", 1.8]];
  assert.ok(Math.abs(R.cagr(p) - (1.8 ** (1 / (731 / 365.25)) - 1)) < 1e-9);
  assert.ok(Math.abs(R.maxLoss(p) + 0.4) < 1e-12);
  assert.deepEqual(R.years(p).map(([y, v]) => [y, +v.toFixed(6)]), [["2011", 0.2], ["2012", 0.5]]);
  assert.deepEqual(R.range(p, 1).map((x) => x[0]), ["2012-12-31"]); assert.equal(R.range(p, 0).length, 4);
  assert.deepEqual(R.relative(p, p).map((x) => x[1]), [1, 1, 1, 1]); assert.deepEqual(R.logTicks(9000, 60000), [10000, 20000, 50000]);
});

test("RB-2 · Ohne Owner-Freigabe keine Zahlen: Seite bleibt zu, auch mit Datei; kein Datenartefakt mit anderem Stand", async () => {
  const doc = build(src(), kurven(), bench); assert.equal(doc.state, "INTERN"); assert.equal(R.validate(doc), null);
  const el = { innerHTML: "" }, dom = { getElementById: () => el }, old = globalThis.fetch;
  try { for (const body of [doc, null, { schema: "x" }]) { globalThis.fetch = async () => ({ ok: !!body, json: async () => body }); await R.start(dom); assert.match(el.innerHTML, /noch nicht freigegeben/); assert.doesNotMatch(el.innerHTML, /%/); } } finally { globalThis.fetch = old; }
  const f = new URL("../../portfolios/data/rueckblick-v1.json", import.meta.url); if (existsSync(f)) assert.equal(JSON.parse(readFileSync(f, "utf8")).state, "PUBLISHED");
});

test("RB-3 · Ansicht: vier Welten, jede Regel erreichbar, Vergleich mit Verlust, Gegenprobe, Hinweis; keine Aufforderung", () => {
  assert.deepEqual(Object.keys(RULES).sort(), CATALOG.map((c) => c.id).sort());
  const doc = build(src(), kurven(), bench), st = { w: "ndx", id: "quality", fam: null, mode: "wert", range: 0, all: true }, h = R.view(doc, st);
  for (const c of CATALOG) assert.match(h, new RegExp(`data-id="${c.id}"`)); for (const w of Object.keys(WELTEN)) assert.match(h, new RegExp(`data-world="${w}"`));
  assert.match(h, /interne Vorschau/); assert.match(h, /Forschung, nicht zertifiziert/); assert.match(h, /kein verlässlicher Hinweis/); assert.match(h, /Größter Verlust/); assert.match(h, /Hätte man den Sieger vorher erkannt/); assert.match(h, /20,0 %/); assert.match(h, /Nasdaq-100 samt Dividenden/); assert.match(h, /Hält die 10 Aktien/);
  assert.match(R.view(doc, { ...st, w: "sp500" }), /S&amp;P 500 samt Dividenden/); assert.equal((R.view(doc, { ...st, all: false }).match(/class="rb-w"/g) || []).length, 11);
  assert.doesNotMatch(h, /\b(kaufen|verkaufen|jetzt einsteigen|garantiert|Chance)\b/i); for (const r of Object.values(RULES)) assert.doesNotMatch(r, /\.$/);
});

test("RB-4 · Unvollständige Daten und Rauchtests werden abgelehnt; Vorschau enthält die Daten", () => {
  assert.throws(() => build({ ...src(), smoke: true }, kurven(), bench)); const k = kurven(); k.kurven.pop(); assert.throws(() => build(src(), k, bench), /KURVE_FEHLT/); const t = kurven(); t.kurven[5].punkte = t.kurven[5].punkte.slice(1); assert.throws(() => build(src(), t, bench), /TAGE_UNGLEICH/);
  const doc = build(src(), kurven(), bench); assert.match(preview(doc), /VU_RUECKBLICK_VORSCHAU/); doc.welten[0].depots[0].werte.pop(); assert.equal(R.validate(doc), "PUNKTE");
});

test("RB-5 · Laufende Depots: jede Regel zeigt ihren Bestand; vor dem ersten Monatsschluss keine Rendite, danach verkettet; Geldmarkt benannt", () => {
  const depot = (monate, liste = [{ ticker: "AAA", gewicht: 0.05, neu: true }]) => ({ start: "2026-12-31", stichtag: "2027-02-26", alle: Object.keys(WELTEN).flatMap((welt) => CATALOG.map((c) => ({ welt, id: c.id, monate, liste }))) });
  const st = { w: "sp500", id: "quality", fam: null, mode: "wert", range: 0, all: false }, v = (x) => R.view(build(src(), kurven(), bench, x, () => "Alpha AG"), st), two = [{ bis: "a", rendite: 0.1, sp500: 0 }, { bis: "b", rendite: 0.1, sp500: 0.01 }];
  assert.match(v(depot([])), /nach dem nächsten Monatsschluss/); assert.match(v(depot([])), /Alpha AG/); assert.doesNotMatch(v(depot([])), /<em>Rein/); assert.match(v(depot(two)), /\+21,0 %/); assert.match(v(depot(two)), /<em>Rein/); assert.match(v(depot(two)), /Der Rest liegt bar/);
  assert.match(v(depot([], [])), /das Geld liegt bar/); assert.doesNotMatch(v(null), /hält das Depot/); const d = depot([]); d.alle.pop(); assert.throws(() => v(d), /BESTAND_FEHLT/);
});

test("RB-6 · ETF-Welt: jede Regel hat Kurve, Satz und deutsche Fondsnamen; Gewichte stehen dabei", () => {
  assert.equal(new Set(SHOW.map((x) => x[0])).size, SHOW.length); for (const t of Object.values(SETS).flat()) assert.ok(ETF_NAMEN[t], t); for (const x of SHOW) assert.match(x[3], /^Hält .+\.$/);
  const etf = { stand: dates.at(-2), kurven: SHOW.map(([id, name, familie, regel]) => ({ id, name, familie, regel, punkte: line(1.001), bestand: [["SPY", 0.6], ["IEF", 0.4]] })) }, doc = build(src(), kurven(), bench, null, undefined, etf); assert.equal(R.validate(doc), null);
  const h = R.view(doc, { w: "etf", id: "6040", fam: null, mode: "wert", range: 0, all: false }); assert.match(h, /data-world="etf"/); assert.match(h, /Diese Fonds hält das Depot/); assert.match(h, /US-Staatsanleihen, mittel/); assert.match(h, /<em>60 %/);
});
