/* Short-Daten je Aktie (products/aktie/producer/short-data.mjs, build-short-data.mjs): Parser der drei Quellen, Zuordnung der
   Kürzel, Aktienbasis der Quote, Stufen, Threshold-Folge und ein ganzer Lauf mit nachgebildetem Netz (kein echter Abruf,
   Ausgabe nur in ein temporäres Verzeichnis). */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as SD from "../producer/short-data.mjs";
import { run, siCandidates, FINRA_SI_URL } from "../producer/build-short-data.mjs";

const VOL = (ymd, rows) => "Date|Symbol|ShortVolume|ShortExemptVolume|TotalVolume|Market\n" + rows.map((r) => [ymd, ...r].join("|")).join("\n") + "\n";

test("SD-1 · Short-Volumen: Datum, Kürzel in unserer Schreibweise, ungültige Zeilen fallen weg", () => {
  const p = SD.parseShortVolume(VOL("20261204", [["BRK/B", "600", "0", "1200", "B,Q,N"], ["AAPL", "50.5", "1", "101", "Q"], ["BAD", "x", "0", "10", "Q"], ["ZERO", "1", "0", "0", "Q"]]));
  assert.equal(p.date, "2026-12-04");
  assert.deepEqual([...p.rows.keys()], ["BRK-B", "AAPL"]);
  assert.deepEqual(p.rows.get("AAPL"), { short: 50.5, total: 101 });
});

test("SD-2 · Threshold-Liste: nur Flag Y, Schlusszeile ignoriert, falsches Format ist null (nie leer)", () => {
  const s = SD.parseThreshold("Symbol|Security Name|Market Category|Reg SHO Threshold Flag|Rule 3210|Filler\nAKAN|AKANDA|S|Y|N|\nXX|X|S|N|N|\n20261203210500\n");
  assert.deepEqual([...s], ["AKAN"]);
  assert.equal(SD.parseThreshold("<html>Fehler</html>"), null);
});

test("SD-3 · Stufen der Short-Quote und Zuordnung des Short-Interest-Kürzels", () => {
  assert.equal(SD.levelOf(0.01).id, "LOW");
  assert.equal(SD.levelOf(0.05).id, "ELEVATED");
  assert.equal(SD.levelOf(0.1).id, "HIGH");
  assert.equal(SD.levelOf(0.35).id, "VERY_HIGH");
  assert.equal(SD.levelOf(null), null);
  assert.equal(SD.siKey("NVDA", new Set(["NVDA"])), "NVDA");
  assert.equal(SD.siKey("BRK-B", new Set(["BRK-B"])), "BRKB");
  assert.equal(SD.siKey("BF-B", new Set(["BF-B", "BFB"])), null, "mehrdeutig: zurückhalten");
});

test("SD-4 · Aktienbasis: ein nicht eingerechneter eindeutiger Split nach dem Stichtag sperrt die Quote", () => {
  assert.equal(SD.shareBasis({ shares: 100, sharesEnd: "2026-01-31", splits: [["2025-06-01", 2]] }).ok, true);
  assert.equal(SD.shareBasis({ shares: 100, sharesEnd: "2026-01-31", splits: [["2026-05-08", 5]] }).reason, "SPLIT_AFTER_SHARE_COUNT");
  assert.equal(SD.shareBasis({ shares: 100, sharesEnd: "2026-01-31", splits: [["2026-05-08", 1.067]] }).ok, true, "Abspaltungsfaktor ist kein Split");
  assert.equal(SD.shareBasis({ shares: 100, sharesEnd: "2026-01-31", splitFactorApplied: true, splits: [["2026-05-08", 4]] }).ok, true);
  assert.equal(SD.shareBasis({}).reason, "NO_SHARE_COUNT");
});

test("SD-5 · Zeilen: Anteile, Short Interest mit Quote, Threshold-Folge nur für Börsen mit Liste", () => {
  const universe = new Map([["AAA", { shares: 1000, sharesEnd: "2026-06-30", splits: [] }], ["BBB", {}], ["CCC", { shares: 100, sharesEnd: "2026-06-30" }]]);
  const day = (date, a, b) => ({ date, rows: new Map([["AAA", { short: a, total: 100 }], ["BBB", { short: b, total: 100 }]]) });
  const volume = [day("2026-12-04", 40, 60), day("2026-12-03", 50, 60), day("2026-12-02", 60, 60), day("2026-12-01", 50, 60), day("2026-11-30", 50, 60)];
  const lists = (n) => ({ nasdaq: new Set(n ? ["AAA"] : []), nyse: null, american: new Set(), arca: new Set() });
  const threshold = [{ date: "2026-12-04", lists: lists(true) }, { date: "2026-12-03", lists: lists(true) }, { date: "2026-12-02", lists: lists(false) }];
  const si = [
    { date: "2026-11-13", rows: [{ symbolCode: "AAA", currentShortPositionQuantity: 150, previousShortPositionQuantity: 100, daysToCoverQuantity: 2.5, marketClassCode: "NNM" },
      { symbolCode: "BBB", currentShortPositionQuantity: 10, marketClassCode: "NYSE" }, { symbolCode: "CCC", currentShortPositionQuantity: 500, marketClassCode: "BZX" }] },
    { date: "2026-10-30", rows: [{ symbolCode: "AAA", currentShortPositionQuantity: 100 }] }
  ];
  const { rows, counts } = SD.buildRows({ universe, volume, threshold, si });
  assert.deepEqual(rows.AAA.vol, { d: "2026-12-04", r: 0.4, r5: 0.5, r20: 0.5, n: 5 });
  assert.equal(rows.AAA.si.pct, 0.15);
  assert.equal(rows.AAA.si.chg, 0.5);
  assert.equal(rows.AAA.lvl, "HIGH");
  assert.deepEqual(rows.AAA.si.hist, [["2026-10-30", 100], ["2026-11-13", 150]]);
  assert.deepEqual(rows.AAA.sho, { on: true, days: 2, d: "2026-12-04" });
  assert.equal(rows.BBB.si.pctReason, "NO_SHARE_COUNT");
  assert.equal(rows.BBB.sho, undefined, "NYSE-Liste fehlt: kein Listenstand statt 'nicht gelistet'");
  assert.equal(rows.CCC.si.pctReason, "IMPLAUSIBLE_ABOVE_SHARES");
  assert.equal(rows.CCC.sho, undefined, "BZX führt keine gelesene Liste");
  assert.equal(counts.withQuote, 1);
});

test("SD-6 · Stichtage des Short Interest: Monatsende und 15., auf Handelstage verschoben, jüngste zuerst", () => {
  const c = siCandidates("2026-12-05", 2);
  assert.deepEqual(c[0], ["2026-11-30", "2026-11-27", "2026-11-26"]);
  assert.deepEqual(c[1], ["2026-11-13", "2026-11-12", "2026-11-11"]);
  assert.equal(c.flat().some((d) => d > "2026-12-05"), false);
});

test("SD-7 · ganzer Lauf mit nachgebildetem Netz schreibt meta.json und Scherben nach shardKey, nur ins --out-Verzeichnis", async () => {
  const root = mkdtempSync(join(tmpdir(), "vu-short-"));
  try {
    mkdirSync(join(root, "discover/data/stock-index"), { recursive: true });
    mkdirSync(join(root, "discover/data/stocks/US_REAL"), { recursive: true });
    const syms = Array.from({ length: 1200 }, (_, i) => "T" + i);
    writeFileSync(join(root, "discover/data/stock-index/US_REAL.json"), JSON.stringify({ symbols: ["NVDA", ...syms] }));
    writeFileSync(join(root, "discover/data/stocks/US_REAL/NVDA.json"), JSON.stringify({ fundamentals: { valuation: { marketCap: { shares: 1e9, sharesEnd: "2026-10-26", splitFaktor: null } } } }));
    const volText = VOL("20261204", [["NVDA", "30", "0", "100", "Q"], ...syms.map((s) => [s, "1", "0", "2", "Q"])]);
    const fake = async (url, opts) => {
      const res = (status, body, headers = {}) => ({ status, ok: status === 200, text: async () => body, json: async () => JSON.parse(body), headers: { get: (k) => headers[k.toLowerCase()] ?? null } });
      if (url.includes("CNMSshvol20261204")) return res(200, volText);
      if (url.includes("CNMSshvol")) return res(403, "");
      if (url === FINRA_SI_URL) {
        const b = JSON.parse(opts.body), d = b.compareFilters[0].fieldValue;
        if (d !== "2026-11-13") return res(200, "[]", { "record-total": "0" });
        if (b.limit === 1) return res(200, "[]", { "record-total": "1" });
        return res(200, JSON.stringify([{ symbolCode: "NVDA", settlementDate: d, currentShortPositionQuantity: 3e7, previousShortPositionQuantity: 2e7, daysToCoverQuantity: 1, marketClassCode: "NNM" }]));
      }
      if (url.includes("nasdaqth")) return res(200, "Symbol|Security Name|Market Category|Reg SHO Threshold Flag|Rule 3210|Filler\n");
      return res(404, "");
    };
    const out = join(root, "out");
    const meta = await run({ root, out, asOf: "2026-12-05", fetchImpl: fake, log: () => {} });
    assert.equal(meta.asOf, "2026-12-04");
    assert.equal(meta.shortInterestAsOf, "2026-11-13");
    assert.equal(meta.counts.withQuote, 1);
    const nv = JSON.parse(readFileSync(join(out, "rows", "NV.json"), "utf8"));
    assert.equal(nv.rows.NVDA.si.pct, 0.03);
    assert.equal(nv.rows.NVDA.lvl, "LOW");
    assert.equal(nv.rows.NVDA.vol.r, 0.3);
    assert.deepEqual(nv.rows.NVDA.sho, { on: false, days: 0, d: "2026-12-04" });
    assert.ok(readdirSync(join(out, "rows")).every((f) => /^[A-Z0-9_]{1,2}\.json$/.test(f)));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("SD-8 · Short-Druck: Rang 0–99, Pflichtbausteine Quote und Days to Cover, fehlende Bausteine verteilen ihr Gewicht", () => {
  const row = (pct, dtc, chg, r20) => ({ si: { pct, dtc, chg }, ...(r20 == null ? {} : { vol: { r20 } }) });
  const rows = { A: row(0.30, 12, 0.2, 0.6), B: row(0.10, 5, 0, 0.5), C: row(0.02, 1, -0.1, 0.4), D: row(0.05, 3, null, null), E: { si: { pct: 0.5, dtc: null } }, F: { vol: { r20: 0.9 } } };
  assert.equal(SD.addPressure(rows), 4);
  assert.equal(rows.E.sp, undefined, "ohne Days to Cover kein Wert");
  assert.equal(rows.F.sp, undefined, "ohne Short Interest kein Wert");
  assert.ok(rows.A.sp.s > rows.B.sp.s && rows.B.sp.s > rows.D.sp.s && rows.D.sp.s > rows.C.sp.s);
  assert.ok(Object.values(rows).filter((r) => r.sp).every((r) => r.sp.s >= 0 && r.sp.s <= 99 && SD.pressureBand(r.sp.s).id === r.sp.b));
  assert.deepEqual(Object.keys(rows.D.sp.c), ["q", "d"]);
  assert.equal(SD.pressureBand(90).id, "VERY_HIGH");
  assert.equal(SD.pressureBand(75).id, "HIGH");
  assert.equal(SD.pressureBand(44).id, "LOW");
  assert.deepEqual([...SD.midRanks([1, 2, 2, 3]).values()], [0.125, 0.5, 0.875]);
});
