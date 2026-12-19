/* Marketstack-ETF-Probe: reine Hilfsfunktionen (ohne Netz, ohne Anbieter-Anfrage). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseXetraCsv, matchDirectory, seriesStats, focusSet, issuerOf, validIsin } from "../../../scripts/vorsorge/marketstack-etf-probe.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const CSV = [
  "Market:;XETR", "Date Last Update:;18.12.2026",
  "Product Status;Instrument Status;Instrument;ISIN;WKN;Mnemonic;Product Assignment Group Description;Instrument Type;Currency;First Trading Date",
  "Active;Active;ISHSVII-CORE S+P500 DLACC;IE00B5BMR087;A0YEDG;SXR8;EXCHANGE TRADED FUNDS - PASSIV;ETF;EUR;2010-05-26",
  "Active;Active;HANETF-SPROT.URAN.MNG.DLA;IE0007UPSEA3;A3DJAN;URNU;EXCHANGE TRADED FUNDS - PASSIV;ETF;EUR;2022-05-11",
  "Active;Active;SAP SE;DE0007164600;716460;SAP;DEUTSCHLAND;CS;EUR;",
].join("\n");

test("EP-1 · Xetra-CSV: nur ETFs, Stand und Typen gezaehlt", () => {
  const x = parseXetraCsv(CSV);
  assert.equal(x.asOf, "18.12.2026");
  assert.deepEqual(x.rows.map((r) => r.isin), ["IE00B5BMR087", "IE0007UPSEA3"]);
  assert.deepEqual(x.types, { ETF: 2, CS: 1 });
  assert.throws(() => parseXetraCsv("a;b\n1;2"), /XETRA_HEADER_NOT_FOUND/);
});

test("EP-2 · Verzeichnisabgleich: ISIN vor Kuerzel, nichts erfunden", () => {
  const { rows } = parseXetraCsv(CSV);
  const m = matchDirectory(rows, [{ normalized: { providerTicker: "SXR8.DE", isin: null } }, { normalized: { providerTicker: "X.DE", isin: "IE0007UPSEA3" } }]);
  assert.deepEqual(m.get("IE00B5BMR087"), { providerTicker: "SXR8.DE", via: "KUERZEL" });
  assert.deepEqual(m.get("IE0007UPSEA3"), { providerTicker: "X.DE", via: "ISIN" });
  assert.equal(matchDirectory(rows, []).size, 0);
});

test("EP-3 · Reihenkennzahlen ohne Kurswerte", () => {
  assert.deepEqual(seriesStats([["2026-01-05", 1], ["2026-01-02", 1], ["2026-01-12", 1]]), { rows: 3, from: "2026-01-02", to: "2026-01-12", maxGapDays: 7 });
  assert.deepEqual(seriesStats([]), { rows: 0, from: null, to: null, maxGapDays: null });
});

test("EP-4 · Erstattungslisten: gueltige ISINs, Belegstatus und Quellen je Anbieter", () => {
  const lists = JSON.parse(readFileSync(join(ROOT, "products/vorsorge/avd/erstattungslisten.json"), "utf8"));
  for (const a of lists.anbieter) {
    assert.ok(["ANBIETER_OFFIZIELL", "DRITTQUELLE_UNBESTAETIGT"].includes(a.beleg), a.id);
    assert.ok(a.quellen.length > 0 && a.quellen.every((q) => /^https:\/\//.test(q.url) && /^\d{4}-\d{2}-\d{2}$/.test(q.datum)), a.id);
    assert.ok(a.isins.every(validIsin), a.id);
    assert.equal(new Set(a.isins).size, a.isins.length, a.id);
  }
  const { rows } = parseXetraCsv(CSV);
  const f = focusSet(lists, rows);
  assert.ok(f.get("IE0007UPSEA3").includes("themen-stichprobe"));
  assert.equal(issuerOf("HANETF-SPROT.URAN.MNG.DLA"), "HANETF");
  assert.equal(issuerOf("VANECK RARE EARTH UC.ETF"), "VANECK");
});
