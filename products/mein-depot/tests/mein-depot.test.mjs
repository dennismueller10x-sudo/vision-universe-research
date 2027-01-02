/* Mein Depot (/mein-depot/): Erkennung, Durchsicht, Kosten und das Versprechen „bleibt auf dem Gerät“. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { bewegung } from "../producer/build-data.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const C = createRequire(import.meta.url)("../../../mein-depot/core.js");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const A = (t, n, isin, chg, d = "2026-12-31") => [t, n, isin, d, chg, 1, -3, 20, 0, "/discover/"];
const DATA = {
  aktien: [A("NVDA", "NVIDIA", null, 2), A("SAP.DE", "SAP SE", "DE0007164600", -1, "2026-12-30"), A("SIE.DE", "Siemens Aktiengesellschaft", "DE0007236101", 0), A("ENR.DE", "Siemens Energy AG", "DE000ENER6Y0", 0), A("MSFT", "Microsoft", null, 0), A("ALT", "Altwert", null, 50, "2026-11-01"), A("META", "Meta Platforms Class A", null, 0), A("MUV2.DE", "Münchener Rückversicherungs-Gesellschaft Aktiengesellschaft in München", "DE0008430026", 0)],
  namen: ["Fremde Firma"],
  etfs: [
    ["IE00B4L5Y983", "A0RPWH", "iShares Core MSCI World UCITS ETF", 0.2, "2026-12-31", 0.5, 137000, "msci-world", "Aktien", [0, 1000, -1, 500], null, "2026-12-30", "T", 2009],
    ["IE00BD4TXV59", "A2DK6R", "UBS Core MSCI World UCITS ETF USD acc", 0.06, "2026-12-31", 0.5, 7000, "msci-world", "Aktien", [], "basis", null, "T", 2017],
    ["IE00B5BMR087", "A0YEDG", "iShares Core S&P 500 UCITS ETF", 0.07, "2026-12-31", 0.5, 120000, "sp500", "Aktien", [], null, null, "T", 2010],
    ["IE00BMC38736", "A2QC5J", "VanEck Semiconductor UCITS ETF", 1.2, "2026-12-31", 0.5, 3000, null, "Aktien", [0, 600], null, null, "T", 2020]]
};
const cat = C.catalog(DATA), id = (l) => (C.match(cat, l) || {}).id;

test("MD-1 · Namen aus Banken-Apps treffen das richtige Papier", () => {
  for (const [l, want] of [["Nvidia", "A:NVDA"], ["SAP", "A:SAP.DE"], ["Siemens", "A:SIE.DE"], ["Siemens Energy", "A:ENR.DE"], ["Microsott Corp", "A:MSFT"], ["Meta", "A:META"], ["Munich Re", "A:MUV2.DE"],
    ["Core MSCI World USD (Acc)", "E:IE00B4L5Y983"], ["S&P 500 USD (Acc)", "E:IE00B5BMR087"], ["IE00BD4TXV59 irgendwas", "E:IE00BD4TXV59"], ["WKN A0RPWH", "E:IE00B4L5Y983"], ["VanEck Semiconductor", "E:IE00BMC38736"]]) assert.equal(id(l), want, l);
  for (const l of ["Mein Konto", "12 Stück", "Kaufen", "", "Fidelity Core MSCI World", "Siemens Musterfonds A", "Nvidia Turbo Call 120", "SAP Vermögensbildung Deutschland"]) assert.equal(id(l), undefined, l);
});

test("MD-2 · Screenshot-Text wird zu Anteilen; Gewinne, Barbestand und Gesamtwert zählen nicht; kein Betrag im Ergebnis", () => {
  const r = C.parse(cat, "Depot\n10.000,00 €\nCore MSCI World USD (Acc)  6.000,00 €\n+9.999,00 €\nNvidia\n12 Stk. 150,00 €\n3.000,00 €\nSAP 1.000,00 €\nGuthaben\n5.000,00 €");
  assert.equal(r.mitAnteil, true);
  assert.deepEqual(r.rows.map((x) => [x.id, x.w]), [["E:IE00B4L5Y983", 60], ["A:NVDA", 30], ["A:SAP.DE", 10]]);
  assert.deepEqual([...new Set(r.rows.flatMap(Object.keys))].sort(), ["id", "sicher", "w"]);
  const o = C.parse(cat, "Nvidia\nSAP 1.000,00 €");
  assert.equal(o.mitAnteil, false); assert.deepEqual(o.rows.map((x) => x.w), [50, 50]);
});

test("MD-2b · unbekannte Werte werden gemeldet und nicht dem Vorgänger zugerechnet", () => {
  for (const t of ["Nvidia 1.000,00 €\nUniGlobal Musterfonds 9.000,00 €\nSAP 1.000,00 €", "Nvidia\n1.000,00 €\nUniGlobal Musterfonds\n9.000,00 €\nSAP\n1.000,00 €"]) {
    const r = C.parse(cat, t); assert.deepEqual(r.fremd, ["UniGlobal Musterfonds"]); assert.deepEqual(r.rows.map((x) => [x.id, x.w]), [["A:NVDA", 50], ["A:SAP.DE", 50]]);
  }
  assert.deepEqual(C.parse(cat, "Nvidia\nAktie\n12 Stk. 150,00 €\n3.000,00 €").fremd, []);
});

test("MD-3 · Durchsicht: direkt und über mehrere ETFs", () => {
  const a = C.analyse(cat, [{ id: "E:IE00B4L5Y983", w: 50 }, { id: "A:NVDA", w: 30 }, { id: "E:IE00BMC38736", w: 20 }]), n = a.firmen[0];
  assert.equal(n.name, "NVIDIA"); assert.ok(Math.abs(n.direkt - 0.3) < 1e-9); assert.ok(Math.abs(n.versteckt - (0.05 + 0.012)) < 1e-9);
  assert.equal(a.versteckt, n);
  assert.ok(Math.abs(C.analyse(cat, [{ id: "E:IE00BD4TXV59", w: 1 }]).ohneDurchsicht - 1) < 1e-9);
});

test("MD-4 · Tag: veraltete und fehlende Kurse zählen nicht als null, die Abdeckung wird ausgewiesen", () => {
  const a = C.analyse(cat, [{ id: "A:NVDA", w: 40 }, { id: "A:SAP.DE", w: 40 }, { id: "A:ALT", w: 20 }]);
  assert.ok(Math.abs(a.tag - 0.5) < 1e-9); assert.ok(Math.abs(a.tagAbdeckung - 0.8) < 1e-9);
  assert.equal(a.hoch.o.kurz, "NVDA"); assert.equal(a.runter.o.kurz, "SAP.DE");
});

test("MD-5 · Kosten: gewichtet, teuerster Wert mit Anteil", () => {
  const a = C.analyse(cat, [{ id: "E:IE00B4L5Y983", w: 80 }, { id: "E:IE00BMC38736", w: 20 }]);
  assert.ok(Math.abs(a.kosten - 0.4) < 1e-9); assert.equal(a.teuerster.r.o.kurz, "IE00BMC38736"); assert.ok(Math.abs(a.teuerster.anteil - 0.24 / 0.4) < 1e-9);
});

test("MD-6 · Speicher: nur Kennung und Prozent; kaputter Speicher ergibt ein leeres Depot", () => {
  assert.equal(C.pack([{ id: "A:NVDA", w: 12.34, betrag: 999, sicher: 1 }]), '[["A:NVDA",12.3]]');
  assert.deepEqual(C.unpack("kaputt"), []); assert.deepEqual(C.unpack('[["A:NVDA",-1],[1,2]]'), []);
});

test("MD-7 · Versprechen: die Seite lädt nur feste Dateien der eigenen Herkunft und sendet nichts", () => {
  const app = read("mein-depot/app.js"), core = read("mein-depot/core.js"), html = read("mein-depot/index.html");
  assert.deepEqual([...app.matchAll(/fetch\(([^,)]+)/g)].map((m) => m[1]), ["'/mein-depot/data/data.json'", "'/mein-depot/data/logos.json'"]);
  assert.ok(!/XMLHttpRequest|sendBeacon|WebSocket|method:|https?:\/\//.test(app + core));
  assert.ok(!/fetch|localStorage|document/.test(core.replace(/\/\*[\s\S]*?\*\//g, "")), "core.js bleibt ohne Netz, Speicher und DOM");
  assert.ok(!/<img[^>]+src="\//.test(app), "kein Logo-Einzelabruf");
  assert.ok(!/(src|href)="https?:/.test(html)); assert.match(html, /noindex/);
  for (const f of ["tesseract.min.js", "worker.min.js", "tesseract-core-simd-lstm.wasm.js", "deu.traineddata.gz", "LICENSE.txt"]) assert.ok(existsSync(join(ROOT, "mein-depot/ocr", f)), f);
});

test("MD-8 · Bewegung einer Tagesreihe", () => {
  const b = bewegung([["2026-12-28", 100], ["2026-12-29", 103], ["2026-12-30", 102], ["2026-12-31", 104.04]]);
  assert.deepEqual([b.d, b.chg, b.seit, b.hoch], ["2026-12-31", 2, 2, 0]); assert.equal(bewegung([["2026-12-31", 1]]), null);
});
