/* Analysten-Ratings (Benzinga) auf der Aktienseite und in /analysten/: nur angemeldet, Werte Dritter gekennzeichnet,
   kein Weg in den KI-Assistenten. Nur synthetische Fixture (TI-1), keine echten Meldungen. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const src = (p) => readFileSync(join(ROOT, p), "utf8");

function sandbox({ session = true, response = null, search = "?analysten=an" } = {}) {
  const calls = [];
  const win = {
    location: { pathname: "/aktie/", search, hash: "#/TST" },
    localStorage: { getItem: () => (session ? "1" : null) },
    VU_ACCOUNT_CONFIG: { endpoint: "https://konto.example" },
    VUAccount: { get: (p) => { calls.push(p); return Promise.resolve(response); } },
    document: {}
  };
  win.window = win;
  vm.runInNewContext(src("assets/vu-analysten.js"), win);
  vm.runInNewContext(src("assets/vu-analysten-view.js"), win);
  vm.runInNewContext(src("aktie/analysten.js"), win);
  return { win, calls };
}
const FIX = {
  ticker: "TST", ratings: 5, firms: 3, currency: "USD", asOf: "2026-12-01",
  target: { low: 80, high: 140, mean: 110, median: 110, count: 3 },
  counts: { buy: 2, hold: 1, sell: 0 },
  changes: [{ date: "2026-12-01", firm: "Beispielbank A", action: "Kursziel angehoben", rating: "buy", ratingPrior: "buy", pt: 140, ptPrior: 120 }],
  points: [{ date: "2026-03-02", pt: 100 }, { date: "2026-12-01", pt: 140 }],
  weeks: [{ date: "2025-12-24", low: null, mean: null, high: null }, { date: "2026-06-03", low: 90, mean: 105, high: 120 }, { date: "2026-12-16", low: 80, mean: 110, high: 140 }],
  consensus: [{ month: "2026-11", buy: 1, hold: 1, sell: 1 }, { month: "2026-12", buy: 2, hold: 1, sell: 0 }]
};
const K = {
  esc: (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]),
  money: (v) => "$" + Number(v).toFixed(2), pct: (v) => v.toFixed(0) + " %", dateDe: (d) => d,
  mhead: (v, id, t) => "<h2>" + t + "</h2>", icon: () => "<svg></svg>",
  tonePill: (w, tone) => '<span class="k-pill" data-tone="' + tone + '">' + w + "</span>",
  mtile: (id, name, pill, g) => '<button type="button" data-ak-sheet="' + id + '"><b>' + name + "</b>" + g + pill + "</button>"
};
const V = { ticker: "TST", price: { value: 100, currency: "USD" } };
K.daily = [["2026-01-05", 90], ["2026-06-01", 95], ["2026-12-18", 100]];

test("AN-F1 · Angemeldet: eine Anfrage an /v1/analysts/<T>, Fenster mit Spanne, Verteilung und Kennzeichnung", async () => {
  const { win, calls } = sandbox({ response: { ok: true, status: 200, data: FIX } });
  const st = await win.VUAnalysten.load("tst");
  await win.VUAnalysten.load("TST");
  assert.deepEqual(calls, ["/v1/analysts/TST"]);
  assert.equal(st.status, "ok");
  const html = win.VUAktieAnalysten.sheet(V, st, K);
  for (const s of ["Tief 80 $", "Hoch 140 $", "+10,0 %", "Potenzial zum Kurs", "Konsens Kaufen", "Kurs und Kursziele", "Anteil Kaufen", "33 % → 67 %", "optimistischer", "Beispielbank A", "Kursziel angehoben", "Angabe Dritter", "Quelle Benzinga", "Keine Empfehlung"]) assert.ok(html.includes(s), s);
  assert.match(html, />Kaufen<\/span><b class="k-num"[^>]*>2<\/b>/); assert.match(html, />Halten<\/span><b class="k-num"[^>]*>1<\/b>/);
  const ohneKurs = win.VUAktieAnalysten.sheet({ ticker: "TST", price: null }, st, { ...K, daily: [] });
  assert.doesNotMatch(ohneKurs, /Potenzial/); assert.doesNotMatch(ohneKurs, /Aktienkurs</);
  const tile = win.VUAktieAnalysten.tile(V, st, K);
  assert.match(tile, /id="ak-rat"/); assert.match(tile, /data-ak-sheet="analysten"/); assert.match(tile, /Analysten-Rating/);
  assert.match(tile, /class="gb-te[^"]*" data-ak-sheet="analysten"/); assert.match(tile, /class="gb-za">\+?10<small>%<\/small>/);
  assert.match(tile, /class="gb-ch">Konsens Kaufen</); assert.match(tile, /Angabe Dritter/); assert.match(tile, /Kaufen 2 · Halten 1 · Verkaufen 0/);
});

test("AN-F2 · Ohne Anmeldung: keine Anfrage, nur „Anmelden, um Ratings zu sehen“", async () => {
  const { win, calls } = sandbox({ session: false });
  const st = await win.VUAnalysten.load("TST");
  assert.equal(st.status, "signed-out");
  assert.deepEqual(calls, []);
  assert.match(win.VUAktieAnalysten.sheet(V, st, K), /Anmelden, um Ratings zu sehen/);
  const tile = win.VUAktieAnalysten.tile(V, st, K);
  assert.match(tile, />Anmelden</); assert.doesNotMatch(tile, /\d %|Kaufen|Halten|Verkaufen|Banken/);
  const expired = sandbox({ response: { ok: false, status: 401, data: null } });
  assert.equal((await expired.win.VUAnalysten.load("TST")).status, "signed-out");
});

test("AN-F3 · Schalter: ohne LIVE und ohne ?analysten=an keine Kachel; leere Antwort zeigt Kachel und Fenster „Keine Meldungen“", async () => {
  assert.equal(sandbox({ search: "" }).win.VUAnalysten.active(), false);
  assert.match(src("assets/vu-analysten.js"), /var LIVE = false;/);
  const { win } = sandbox({ response: { ok: true, status: 200, data: { ticker: "TST", ratings: 0 } } });
  const st = await win.VUAnalysten.load("TST");
  assert.equal(st.status, "empty");
  assert.match(win.VUAktieAnalysten.tile(V, st, K), /Keine Meldungen/);
  assert.match(win.VUAktieAnalysten.sheet(V, st, K), /keine Einzelmeldungen von Banken/);
  assert.equal(win.VUAktieAnalysten.tile(V, { status: "off" }, K), "");
});

test("AN-F5 · Europa (ALV.DE, ref_…): keine Anfrage beim Worker; angemeldet „Keine Meldungen“, abgemeldet „Anmelden“", async () => {
  const EU = { ticker: "ALV.DE", short: "Allianz", eu: true, price: { value: 300, currency: "EUR" } };
  const on = sandbox({ response: { ok: true, status: 200, data: FIX } });
  const st = await on.win.VUAnalysten.load("ALV.DE", { eu: true });
  assert.deepEqual(on.calls, []);
  assert.equal(st.status, "empty"); assert.equal(st.eu, true);
  assert.equal(on.win.VUAnalysten.peek("ALV.DE", { eu: true }).status, "empty");
  assert.equal(on.win.VUAnalysten.peek("ALV.DE"), null);
  assert.match(on.win.VUAktieAnalysten.tile(EU, st, K), /Nur US-Börsen/);
  assert.match(on.win.VUAktieAnalysten.sheet(EU, st, K), /nur für Aktien an US-Börsen/);
  assert.equal((await on.win.VUAnalysten.load("ref_ALV_DE_XETR", { eu: true })).status, "empty");
  const off = sandbox({ session: false });
  assert.equal((await off.win.VUAnalysten.load("ALV.DE", { eu: true })).status, "signed-out");
  assert.deepEqual(off.calls, []);
});

test("AN-F6 · Aktienseite: breite Karte „Analysten-Rating“ wie „Geschäftsbericht“ direkt darunter, nicht im Modul-Raster, USA und Europa", () => {
  const app = src("aktie/app.js");
  assert.match(app, /'<div id="ak-gb-slot" hidden><\/div>' \+ analystTile\(v\) \+/);
  assert.doesNotMatch(app, /var an = analystTile\(v\)/);
  assert.doesNotMatch(app, /\(analystOn\(v\) \? 1 : 0\)/);
  assert.match(src("aktie/index.html"), /aktie\/bericht\.css/);
  assert.doesNotMatch(app, /analystButton|!v\.eu && root\.VUAnalysten/);
  assert.match(app, /function analystOpt\(v\) \{ return v\.eu \? \{ eu: true \} : undefined; \}/);
  assert.match(app, /if \(id === "analysten"\) return '<svg[^\n]*stroke-width="1\.7"[^\n]*AN_ICON/);
  assert.doesNotMatch(app, /M12 2v4M12 18v4M2 12h4M18 12h4/); // altes Zielscheiben-Symbol
});

test("AN-F4 · Keine Benzinga-Daten im KI-Assistenten, keine Daten als Datei auf der Seite", () => {
  for (const f of ["technical/engine/assistant.js", "technical/engine/stock-summary.js"]) {
    assert.doesNotMatch(src(f), /analysts|VUAnalysten|benzinga/i, f);
  }
  for (const f of readdirSync(join(ROOT, "dashboard/data/analysts"))) assert.doesNotMatch(f, /benzinga/i);
  assert.match(src("analysten/index.html"), /<script src="\/assets\/vu-analysten\.js\?v=\d+"><\/script>\n<script src="\/assets\/vu-analysten-view\.js\?v=\d+"><\/script>/);
  assert.match(src("aktie/index.html"), /vu-analysten\.js[\s\S]*vu-analysten-view\.js[\s\S]*aktie\/analysten\.js[\s\S]*aktie\/app\.js/);
});
