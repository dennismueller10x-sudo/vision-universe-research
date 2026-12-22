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
  vm.runInNewContext(src("aktie/analysten.js"), win);
  return { win, calls };
}
const FIX = {
  ticker: "TST", ratings: 5, firms: 3, currency: "USD", asOf: "2026-12-01",
  target: { low: 80, high: 140, mean: 110, median: 110, count: 3 },
  counts: { buy: 2, hold: 1, sell: 0 },
  changes: [{ date: "2026-12-01", firm: "Beispielbank A", action: "Kursziel angehoben", rating: "buy", ratingPrior: "buy", pt: 140, ptPrior: 120 }]
};
const K = {
  esc: (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]),
  money: (v) => "$" + Number(v).toFixed(2), pct: (v) => v.toFixed(0) + " %", dateDe: (d) => d,
  mhead: (v, id, t) => "<h2>" + t + "</h2>", icon: () => "<svg></svg>"
};
const V = { ticker: "TST", price: { value: 100, currency: "USD" } };

test("AN-F1 · Angemeldet: eine Anfrage an /v1/analysts/<T>, Fenster mit Spanne, Verteilung und Kennzeichnung", async () => {
  const { win, calls } = sandbox({ response: { ok: true, status: 200, data: FIX } });
  const st = await win.VUAnalysten.load("tst");
  await win.VUAnalysten.load("TST");
  assert.deepEqual(calls, ["/v1/analysts/TST"]);
  assert.equal(st.status, "ok");
  const html = win.VUAktieAnalysten.sheet(V, st, K);
  for (const s of ["$80", "$140", "$110", "2 Kaufen", "1 Halten", "Beispielbank A", "Angabe Dritter", "Quelle Benzinga", "Keine Empfehlung"]) assert.ok(html.includes(s), s);
  assert.match(win.VUAktieAnalysten.button(V, st, K), /3 Banken/);
});

test("AN-F2 · Ohne Anmeldung: keine Anfrage, nur „Anmelden, um Ratings zu sehen“", async () => {
  const { win, calls } = sandbox({ session: false });
  const st = await win.VUAnalysten.load("TST");
  assert.equal(st.status, "signed-out");
  assert.deepEqual(calls, []);
  assert.match(win.VUAktieAnalysten.sheet(V, st, K), /Anmelden, um Ratings zu sehen/);
  assert.match(win.VUAktieAnalysten.button(V, st, K), /Anmelden, um Ratings zu sehen/);
  const expired = sandbox({ response: { ok: false, status: 401, data: null } });
  assert.equal((await expired.win.VUAnalysten.load("TST")).status, "signed-out");
});

test("AN-F3 · Schalter: ohne LIVE und ohne ?analysten=an kein Knopf; leere Antwort zeigt keinen Knopf", async () => {
  assert.equal(sandbox({ search: "" }).win.VUAnalysten.active(), false);
  const { win } = sandbox({ response: { ok: true, status: 200, data: { ticker: "TST", ratings: 0 } } });
  const st = await win.VUAnalysten.load("TST");
  assert.equal(st.status, "empty");
  assert.equal(win.VUAktieAnalysten.button(V, st, K), "");
});

test("AN-F4 · Keine Benzinga-Daten im KI-Assistenten, keine Daten als Datei auf der Seite", () => {
  for (const f of ["technical/engine/assistant.js", "technical/engine/stock-summary.js"]) {
    assert.doesNotMatch(src(f), /analysts|VUAnalysten|benzinga/i, f);
  }
  for (const f of readdirSync(join(ROOT, "dashboard/data/analysts"))) assert.doesNotMatch(f, /benzinga/i);
  assert.match(src("analysten/index.html"), /<script src="\/assets\/vu-analysten\.js\?v=\d+"><\/script>/);
  assert.match(src("aktie/index.html"), /vu-analysten\.js[\s\S]*aktie\/analysten\.js[\s\S]*aktie\/app\.js/);
});
