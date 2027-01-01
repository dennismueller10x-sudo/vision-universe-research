/* Umschalter und Charts nennen ohne eigene Wahl dieselbe Währung (Fehlercheck 25.12.2026):
   Einstellungen zeigten „EUR aktuell angezeigt“, während alle Welten Dollar zeigten, und ein Klick auf EUR tat nichts. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const ROOT = new URL("../../", import.meta.url);
const ChartStandard = createRequire(import.meta.url)("../../core/chart-standard.js");
const SCRIPTS = ["fx-provider-registry", "fx-rates", "fx-freshness", "currency-registry", "currency-class",
  "currency-engine", "money-format", "currency-preference", "currency-contract", "bootstrap", "currency-switch"];
const ecb = JSON.parse(readFileSync(new URL("./fixtures/fx-bootstrap/EURUSD.json", import.meta.url)));
const license = JSON.parse(readFileSync(new URL("quant/config/fx-license.json", ROOT)));
const KEY = "vu-currency-preference-v1";

function element() {
  const attrs = {}, on = {}, kids = [];
  return { kids, attrs, style: {}, setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return attrs[k]; }, removeAttribute(k) { delete attrs[k]; },
    appendChild(n) { kids.push(n); return n; }, addEventListener(e, f) { on[e] = f; }, click() { return on.click(); } };
}
async function page(saved) {
  const mem = { m: saved ? { [KEY]: JSON.stringify({ currency: saved }) } : {}, getItem(k) { return this.m[k] || null; }, setItem(k, v) { this.m[k] = String(v); } };
  const ctx = { console, localStorage: mem, fetch: (u) => Promise.reject(new Error("kein Netz im Test: " + u)) };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const n of SCRIPTS) vm.runInContext(readFileSync(new URL("quant/engines/fx/" + n + ".js", ROOT), "utf8"), ctx, { filename: n + ".js" });
  const layer = await ctx.VUFx.Bootstrap.boot({ license, preload: [ecb], storage: mem });
  const document = { head: element(), getElementById: () => null, createElement: element };
  const host = ctx.VUFx.Switch.create({ layer, document });
  const button = (c) => host.kids.find((b) => b.attrs["data-currency"] === c);
  const click = async (c) => { button(c).click(); await new Promise((r) => setTimeout(r, 0)); };
  return { layer, mem, button, click };
}

test("ohne eigene Wahl: Umschalter und Charts haben dieselbe Vorgabe", async () => {
  const p = await page();
  assert.equal(p.layer.preference.get(), ChartStandard.DEFAULT_DISPLAY);
  assert.equal(p.button(ChartStandard.DEFAULT_DISPLAY).attrs["aria-pressed"], "true");
});

test("jede Wahl wird gespeichert, auch die der Vorgabe", async () => {
  for (const code of ["USD", "EUR"]) {
    const p = await page();
    await p.click(code);
    assert.equal(JSON.parse(p.mem.getItem(KEY)).currency, code);
    assert.equal(p.button(code).attrs["aria-pressed"], "true");
  }
});

test("eine gespeicherte Wahl geht der Vorgabe vor", async () => {
  assert.equal((await page("EUR")).layer.preference.get(), "EUR");
});
