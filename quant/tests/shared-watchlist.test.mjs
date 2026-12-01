/* EINE Watchlist fuer alle Welten (Owner 30.11.2026): Quant (QX.watch, quant/app/ui.js) liest und schreibt dieselbe lokale
   Liste wie Aktienseite, Discover, Screener und Insights; der fruehere eigene Speicher vu.quant.watchlist.v1 wird einmal
   uebernommen und danach nicht mehr geschrieben (docs/accounts/WATCHLIST.md §5). */
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const UI = read("quant/app/ui.js");
const SHARED = "vu-discover-watchlist-v1", OLD = "vu.quant.watchlist.v1";

function storage(init, opts = {}) {
  const map = new Map(Object.entries(init || {})), writes = [];
  return { map, writes,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { if (opts.full && opts.full(k)) throw new Error("QuotaExceeded"); writes.push(k); map.set(k, String(v)); },
    removeItem: (k) => { writes.push("-" + k); map.delete(k); } };
}
/* Laedt quant/app/ui.js wie der Browser; gezeichnet wird nichts. */
function boot(ls) {
  const window = { localStorage: ls, QuantShell: { el: () => ({}) }, location: { hash: "" } };
  window.window = window;
  vm.runInNewContext(UI, { window, document: { getElementById: () => null }, MutationObserver: function () { this.observe = () => {}; } });
  return window.QX;
}
const list = (ls, k) => JSON.parse(ls.map.get(k));
const seq = (n, p) => Array.from({ length: n }, (_, i) => p + i);

test("Quant liest und schreibt die gemeinsame Liste, nie mehr den eigenen Schluessel", () => {
  const ls = storage({ [SHARED]: '["NVDA"]' });
  const QX = boot(ls);
  assert.deepEqual([...QX.watch.list()], ["NVDA"], "ein Herz von /aktie/ steht in Quant");
  assert.equal(QX.watch.has("NVDA"), true);
  assert.equal(QX.watch.toggle("AAPL"), true);
  assert.deepEqual(list(ls, SHARED), ["AAPL", "NVDA"], "Beobachten in Quant steht in der gemeinsamen Liste, neueste zuerst");
  assert.equal(QX.watch.toggle("NVDA"), false);
  assert.deepEqual(list(ls, SHARED), ["AAPL"]);
  assert.equal(ls.map.has(OLD), false);
  assert.ok(!ls.writes.includes(OLD), "der alte Schluessel wird nicht geschrieben");
});

test("dieselben Regeln wie die anderen Welten: Schluessel, Kuerzel bis 24 Zeichen, hoechstens 100", () => {
  for (const f of ["discover/app.js", "screener/engine/store.js", "assets/vu-stock-sheet.js", "assets/stock-navigator.js", "quant/app/ui.js"]) {
    const t = read(f);
    assert.ok(t.includes(SHARED), f + " nutzt die gemeinsame Liste");
    assert.ok(t.includes("{1,24}"), f + " liest Kuerzel bis 24 Zeichen");
  }
  const Store = createRequire(import.meta.url)(join(ROOT, "screener/engine/store.js"));
  assert.equal(Store.WATCH_KEY, SHARED);
  /* Ein laengeres Kuerzel einer anderen Welt bleibt beim Schreiben aus Quant erhalten. */
  const ls = storage({ [SHARED]: '["LONGTICKER.EXCH-AB","NVDA"]' });
  const QX = boot(ls);
  QX.watch.toggle("AAPL");
  assert.deepEqual(list(ls, SHARED), ["AAPL", "LONGTICKER.EXCH-AB", "NVDA"]);
  /* Der Screener sieht, was Quant geschrieben hat. */
  assert.deepEqual(Store.create(ls).watchlist(), ["AAPL", "LONGTICKER.EXCH-AB", "NVDA"]);
  const full = storage({ [SHARED]: JSON.stringify(seq(100, "T")) });
  boot(full).watch.toggle("NEU");
  assert.equal(list(full, SHARED).length, 100);
  assert.equal(list(full, SHARED)[0], "NEU");
});

test("Uebernahme: Vereinigung, Reihenfolge stabil, idempotent, alter Schluessel danach weg", () => {
  const ls = storage({ [SHARED]: '["NVDA","MSFT"]', [OLD]: '["AAPL","MSFT","JPM"]' });
  let QX = boot(ls);
  assert.deepEqual(list(ls, SHARED), ["NVDA", "MSFT", "AAPL", "JPM"]);
  assert.deepEqual([...QX.watch.list()], ["NVDA", "MSFT", "AAPL", "JPM"]);
  assert.equal(ls.map.has(OLD), false, "der uebernommene Bestand steht nicht doppelt");
  /* Zweiter Start: nichts aendert sich; ein danach entfernter Titel kommt nicht zurueck. */
  const before = ls.writes.length;
  QX = boot(ls);
  assert.equal(ls.writes.length, before, "zweiter Lauf schreibt nichts");
  QX.watch.toggle("AAPL");
  QX = boot(ls);
  assert.deepEqual([...QX.watch.list()], ["NVDA", "MSFT", "JPM"]);
});

test("Uebernahme ohne gemeinsame Liste und mit Altbestand, der keine Liste ist", () => {
  const a = storage({ [OLD]: '["AAPL","MSFT"]' });
  assert.deepEqual([...boot(a).watch.list()], ["AAPL", "MSFT"]);
  assert.equal(a.map.has(OLD), false);
  const b = storage({ [OLD]: '{"securityIds":["sec_VU0001"]}', [SHARED]: '["NVDA"]' });
  assert.deepEqual([...boot(b).watch.list()], ["NVDA"]);
  assert.equal(b.map.has(OLD), false, "der Mock-Altbestand wird geraeumt");
  const c = storage({ [OLD]: "{kaputt" });
  assert.deepEqual([...boot(c).watch.list()], []);
  assert.equal(c.map.has(OLD), false);
  const d = storage({});
  boot(d);
  assert.equal(d.writes.length, 0, "ohne Altbestand wird nichts geschrieben");
});

test("Grenze der gemeinsamen Liste: was nicht passt, bleibt im alten Schluessel und wird spaeter uebernommen", () => {
  const ls = storage({ [SHARED]: JSON.stringify(seq(98, "S")), [OLD]: '["AAPL","S3","MSFT","JPM","XOM"]' });
  let QX = boot(ls);
  assert.deepEqual(list(ls, SHARED), seq(98, "S").concat(["AAPL", "MSFT"]));
  assert.deepEqual(list(ls, OLD), ["JPM", "XOM"], "der Rest ist nicht verworfen");
  /* Voll: nichts aendert sich. */
  const n = ls.writes.length;
  QX = boot(ls);
  assert.equal(ls.writes.length, n);
  /* Platz fuer einen: JPM rueckt nach, XOM wartet weiter. */
  QX.watch.toggle("S0");
  QX = boot(ls);
  assert.ok(QX.watch.has("JPM"));
  assert.deepEqual(list(ls, OLD), ["XOM"]);
  QX.watch.toggle("S1");
  QX = boot(ls);
  assert.ok(QX.watch.has("XOM"));
  assert.equal(ls.map.has(OLD), false);
  assert.equal(QX.watch.list().length, 100);
});

test("laesst sich die gemeinsame Liste nicht schreiben, bleibt der alte Bestand unveraendert", () => {
  const ls = storage({ [OLD]: '["AAPL","MSFT"]' }, { full: (k) => k === SHARED });
  boot(ls);
  assert.equal(ls.map.get(OLD), '["AAPL","MSFT"]');
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.deepEqual([...boot(blocked).watch.list()], []);
});

test("die Konto-Uebernahme liest weiter beide Schluessel (Rest des alten Bestands bleibt angeboten)", () => {
  const W = createRequire(import.meta.url)(join(ROOT, "core/watchlist-view.js"));
  assert.ok(W.LEGACY_KEYS.includes(SHARED) && W.LEGACY_KEYS.includes(OLD));
});
