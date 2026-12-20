/* Europa-Aktien fuer Elliott (Owner-Freigabe 20.12.2026): Eingabe der Wochenanalyse aus der Europa-Kurshistorie.
   Synthetisches Mini-Repo im Temp-Verzeichnis (Manifest, Reihen, EZB-Kurs); keine Produktionsdaten, kein Schreiben ins Repo. */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { europeWeekly, europeIds, fxLayer, EU_ID, EUROPE_DIR, FX_DIR } from "../../scripts/technical/lib/ti-europe.mjs";

const require = createRequire(import.meta.url);
const Cal = require("../../core/europe-exchange-calendar.js");

function repo() {
  const root = mkdtempSync(join(tmpdir(), "vu-elliott-europe-"));
  const dir = join(root, EUROPE_DIR, "series-long"); mkdirSync(dir, { recursive: true });
  const fxd = join(root, FX_DIR); mkdirSync(fxd, { recursive: true });
  const manifest = { publicationAllowed: true, series: {}, history: {}, publication: { blocked: [{ securityId: "ref_OLD_DE_XETR", reasonClass: "DELISTED" }] } };
  const put = (id, mic, cur, from) => {
    const days = Cal.sessions(mic, from, "2024-12-27").map((s) => s.date);
    const doc = { securityId: id, currency: cur, quoteUnit: cur, points: days.map((d, i) => [d, 100 + i * 0.02 + Math.sin(i / 11) * 3]), provenance: { fill: { dates: [] } } };
    writeFileSync(join(dir, id + ".json"), JSON.stringify(doc));
    manifest.series[id] = { url: "/discover/data/europe/series-long/" + id + ".json" };
    return days;
  };
  const days = put("ref_SAP_DE_XETR", "XETR", "EUR", "2018-01-02");
  put("ref_NESN_SW_XSWX", "XSWX", "CHF", "2018-01-03");
  put("ref_EQNR_OL_XOSL", "XOSL", "NOK", "2018-01-02");
  put("ref_NEW_DE_XETR", "XETR", "EUR", "2023-06-01");
  manifest.series.ref_OLD_DE_XETR = manifest.series.ref_SAP_DE_XETR;
  writeFileSync(join(root, EUROPE_DIR, "manifest.json"), JSON.stringify(manifest));
  const fxDays = Cal.sessions("XETR", "2017-12-01", "2024-12-31").map((s) => s.date);
  writeFileSync(join(fxd, "EURCHF.json"), JSON.stringify({ base: "EUR", quote: "CHF", source: "ecb", frequency: "DAILY", points: fxDays.map((d) => [d, 0.95]) }));
  return { root, manifest, days };
}

test("Elliott Europa · Euro-Aktie: Wochenschluesse in Euro, Schluessel securityId, Schlusskurs-Reihe", () => {
  const r = repo();
  try {
    const catalog = new Map([["ref_SAP_DE_XETR", { name: "SAP SE", ticker: "SAP.DE" }]]);
    const w = europeWeekly("ref_SAP_DE_XETR", { root: r.root, manifest: r.manifest, fx: fxLayer(r.root), catalog });
    assert.equal(w.ok, true);
    assert.equal(w.series.timeframe, "1W");
    assert.equal(w.series.currency, "EUR");
    assert.equal(w.series.meta.closeOnly, true);
    assert.ok(w.series.length >= 160);
    assert.deepEqual([w.info.ticker, w.info.name, w.info.mic, w.info.converted], ["SAP.DE", "SAP SE", "XETR", false]);
    assert.ok(europeIds(r.manifest).every((id) => EU_ID.test(id)));
  } finally { rmSync(r.root, { recursive: true, force: true }); }
});

test("Elliott Europa · Fremdwaehrung ueber den FX-Layer; ohne EZB-Kurs ehrlich FX_UNAVAILABLE", () => {
  const r = repo();
  try {
    const fx = fxLayer(r.root), catalog = new Map();
    const chf = europeWeekly("ref_NESN_SW_XSWX", { root: r.root, manifest: r.manifest, fx, catalog });
    assert.equal(chf.ok, true);
    assert.equal(chf.info.originalCurrency, "CHF");
    const raw = JSON.parse(readFileSync(join(r.root, EUROPE_DIR, "series-long", "ref_NESN_SW_XSWX.json"), "utf8")).points;
    const last = raw[raw.length - 1];
    const i = chf.series.timestamps.indexOf(last[0]);
    if (i >= 0) assert.ok(Math.abs(chf.series.close[i] - last[1] / 0.95) < 1e-6, "CHF -> EUR mit dem Tageskurs");
    const nok = europeWeekly("ref_EQNR_OL_XOSL", { root: r.root, manifest: r.manifest, fx, catalog });
    assert.deepEqual([nok.ok, nok.reason], [false, "FX_UNAVAILABLE"]);
    assert.match(nok.text, /Euro/);
  } finally { rmSync(r.root, { recursive: true, force: true }); }
});

test("Elliott Europa · gesperrt und zu kurz: kein Chartbild, Grund im Klartext", () => {
  const r = repo();
  try {
    const ctx = { root: r.root, manifest: r.manifest, fx: null, catalog: new Map() };
    const old = europeWeekly("ref_OLD_DE_XETR", ctx);
    assert.deepEqual([old.ok, old.reason], [false, "PUBLICATION_BLOCKED"]);
    const young = europeWeekly("ref_NEW_DE_XETR", ctx);
    assert.deepEqual([young.ok, young.reason], [false, "INSUFFICIENT_HISTORY"]);
    assert.match(young.text, /nötig: 160 Wochen/);
    assert.equal(europeWeekly("SAP.DE", ctx).reason, "SERIES_UNAVAILABLE");
  } finally { rmSync(r.root, { recursive: true, force: true }); }
});
