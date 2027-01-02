import test from "node:test";
import assert from "node:assert/strict";
import { zeilen, quartale, faellig, verzeichnisse } from "./neu.mjs";
const idx = [
  "Form Type   Company Name                                                  CIK         Date Filed  File Name",
  "10-K        Apple Inc.                                                    320193      2026-11-03  edgar/data/320193/0000320193-26-000026.txt",
  "10-K/A      Apple Inc.                                                    320193      2026-11-20  edgar/data/320193/0000320193-26-000030.txt",
  "10-K        3M 2020 CO                                                    66740       20261201    edgar/data/66740/0000066740-26-000099.txt",
  "10-Q        Apple Inc.                                                    320193      2026-08-01  edgar/data/320193/0000320193-26-000020.txt",
].join("\n");
test("Verzeichnis: nur 10-K, beide Datumsformen", () => {
  assert.deepEqual(zeilen(idx), [{ cik: "0000320193", e: "2026-11-03", accn: "0000320193-26-000026" }, { cik: "0000066740", e: "2026-12-01", accn: "0000066740-26-000099" }]);
});
test("Quartale ueber den Jahreswechsel", () => assert.deepEqual(quartale("2027-01-05", "2026-09-20"), ["2026/QTR3", "2026/QTR4", "2027/QTR1"]));
test("faellig: gezeigter Bericht zaehlt nicht, je Firma ein Ticker, die Karte gewinnt", () => {
  const f = [{ cik: "1", e: "2026-12-01", accn: "a" }, { cik: "2", e: "2026-12-02", accn: "b" }, { cik: "3", e: "2026-12-02", accn: "c" }], tc = { AAA: "1", GOOG: "2", GOOGL: "2", NEU: "3" };
  const b = new Map([["AAA", new Set(["a"])], ["GOOGL", new Set(["alt"])]]);
  assert.deepEqual(faellig(f, tc, b, "2026-11-01", false), ["GOOGL", "NEU"]);
  assert.deepEqual(faellig(f, tc, b, "2026-11-01", true), ["GOOGL"]);
  assert.deepEqual(faellig(f, tc, b, "2026-12-10", false), []);
});
const sec = (fehlend, gesperrt = false) => { const abrufe = []; return { abrufe, holen: async (q) => { abrufe.push(q); return gesperrt ? { status: 403, text: "" } : fehlend.includes(q) ? { status: 403, text: "" } : { status: 200, text: idx }; } }; };
test("Quartalsanfang: neues Quartal fehlt (SEC 403) -> Vorquartal, kein Fehler", async () => {
  const s = sec(["2027/QTR1"]), v = await verzeichnisse(quartale("2027-01-02", "2026-09-04"), s.holen, "2027-01-02");
  assert.equal(v.fehler, undefined); assert.equal(v.fehlt, "2027/QTR1"); assert.equal(v.texte.length, 2);
  assert.deepEqual(s.abrufe, ["2026/QTR3", "2026/QTR4", "2027/QTR1"]);
  for (const [heute, q, vq] of [["2027-04-01", "2027/QTR2", "2027/QTR1"], ["2027-07-03", "2027/QTR3", "2027/QTR2"], ["2027-10-01", "2027/QTR4", "2027/QTR3"]]) {
    const t = sec([q]), w = await verzeichnisse([q], t.holen, heute);
    assert.equal(w.fehlt, q); assert.deepEqual(t.abrufe, [q, vq], heute);
  }
});
test("echte Sperre: 403 auf allen Pfaden bleibt rot", async () => {
  const s = sec([], true), v = await verzeichnisse(quartale("2027-01-02", "2026-09-04"), s.holen, "2027-01-02");
  assert.match(v.fehler, /2026\/QTR3: HTTP 403/);
  const t = sec([], true), w = await verzeichnisse(["2027/QTR1"], t.holen, "2027-01-02");
  assert.match(w.fehler, /HTTP 403/); assert.deepEqual(t.abrufe, ["2027/QTR1", "2026/QTR4"]);
});
test("laufendes Quartal fehlt nach der Schonfrist oder ein altes Quartal fehlt -> rot", async () => {
  assert.match((await verzeichnisse(["2026/QTR4", "2027/QTR1"], sec(["2027/QTR1"]).holen, "2027-02-10")).fehler, /2027\/QTR1: HTTP 403/);
  assert.match((await verzeichnisse(["2026/QTR4", "2027/QTR1"], sec(["2026/QTR4"]).holen, "2027-01-02")).fehler, /2026\/QTR4: HTTP 403/);
  assert.match((await verzeichnisse(["2027/QTR1"], async () => ({ status: 500, text: "" }), "2027-01-02")).fehler, /HTTP 500/);
});
