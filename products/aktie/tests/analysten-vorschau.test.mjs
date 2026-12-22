import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync(new URL("../../../aktie/analysten-vorschau.js", import.meta.url), "utf8");
function load(search) { const ctx = { location: { search } }; ctx.window = ctx; vm.runInNewContext(SRC, ctx); return ctx.VUAnalystenVorschau; }
const K = { esc: String, money: (x) => x + " $", pct: (x) => "+" + Math.round(x) + " %", dateDe: (d) => d, mhead: () => "<h>", mfoot: () => "", icon: () => "" };

test("AV-1 · Prototyp nur mit ?analysten=beispiel, sonst kein Knopf", () => {
  assert.equal(load("").view(100), null);
  assert.equal(load("?analysten=beispiel").view(0), null);
});

test("AV-2 · Beispieldaten sind markiert, Werte Dritter tragen „Angabe Dritter“", () => {
  const A = load("?analysten=beispiel"), a = A.view(100);
  assert.equal(a.beispiel, true); assert.equal(a.n, 32); assert.ok(a.low < a.mean && a.mean < a.high);
  const html = A.button({ price: { currency: "USD" }, ticker: "X" }, a, K) + A.sheet({ price: { currency: "USD" }, ticker: "X", short: "X" }, a, K);
  assert.match(html, /BEISPIELDATEN/); assert.match(html, /Angabe Dritter/); assert.match(html, /Keine Empfehlung/);
  assert.match(SRC, /ERFUNDEN/);
});
