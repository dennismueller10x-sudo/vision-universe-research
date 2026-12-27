import test from "node:test";
import assert from "node:assert/strict";
import { zeilen, quartale, faellig } from "./neu.mjs";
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
