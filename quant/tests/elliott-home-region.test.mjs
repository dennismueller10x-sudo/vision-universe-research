/* Elliott-Startseite, Regionen gemischt (Owner 21.12.2026): reine Regeltests auf erfundenen Zeilen, ohne Live-Artefakte. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, "..", "..");
const M = require(join(ROOT, "elliott/engine/home-model.js"));
const H = await import(new URL("../../scripts/technical/elliott-home/home.mjs", import.meta.url));

test("EHE-1 · Europa gemischt: Europa-Zeilen tragen nur ein Regionskennzeichen, US-Zeilen bleiben ohne", () => {
  const names = new Map([["AAA", { n: "Alpha Inc.", u: "USD", t: "COMMON_STOCK" }]]);
  const eu = H.europeNames({ rows: [{ t: "ref_SAP_DE_XETR", n: "SAP SE", d: "SAP.DE", mic: "XETR" }, { t: "ref_ASML_NL_XAMS", n: "ASML", d: "ASML.AS", mic: "XAMS" }] });
  for (const [k, v] of eu) names.set(k, v);
  assert.deepEqual(eu.get("ref_SAP_DE_XETR"), { n: "SAP SE", u: "€", t: "COMMON_STOCK", ic: null, rg: "EU", co: "DE", d: "SAP.DE" });
  assert.equal(eu.get("ref_ASML_NL_XAMS").co, "NL");
  const rows = [{ t: "AAA", close: 50, elliott: "ZIGZAG:done", elliottApplicable: "HIGH" }, { t: "ref_SAP_DE_XETR", close: 187.2, elliott: "FLAT:done", elliottApplicable: "MODERATE" }];
  const a = H.applicableOf(rows, names);
  assert.deepEqual(a.rows.map((r) => [r.t, r.cur, r.rg || null, r.co || null]), [["AAA", "USD", null, null], ["ref_SAP_DE_XETR", "€", "EU", "DE"]]);
  const td = { e: { lo: 180, hi: 190, l: "(4)" }, t1: { lo: 220, hi: 230, dir: "UP", l: "(5)" }, inv: [170, "below"], rw: "UP", sc: [70, "OK"] };
  const r = H.radarOf([{ t: "AAA", close: 185, td }, { t: "ref_SAP_DE_XETR", close: 185, td }], names, null).rows;
  assert.equal(r.find((x) => x.t === "AAA").rg, undefined, "US-Zeile unveraendert");
  assert.deepEqual([r.find((x) => x.t === "ref_SAP_DE_XETR").ccy, r.find((x) => x.t === "ref_SAP_DE_XETR").co, r.find((x) => x.t === "ref_SAP_DE_XETR").d], ["€", "DE", "SAP.DE"]);
});

test("EHE-2 · Regionssicht: gleiche Felder, nur Zeilen der Region; ohne Region derselbe Index", () => {
  const home = { cards: [{ id: "a", t: "AAA" }, { id: "b", t: "ref_SAP_DE_XETR", rg: "EU", co: "DE" }], rows: [{ id: "r", ids: ["a", "b"], total: 2 }],
    applicable: { n: 10, counted: 8, regions: { EU: { n: 4, counted: 3 }, DE: { n: 2, counted: 2 } }, rows: [{ t: "AAA", app: "HIGH" }, { t: "ref_SAP_DE_XETR", rg: "EU", co: "DE", app: "MODERATE" }] },
    radar: { count: 9, regions: { US: 5, EU: 3, DE: 1 }, rows: [{ t: "AAA", kind: "stock" }, { t: "ref_SAP_DE_XETR", kind: "stock", rg: "EU", co: "DE" }, { t: "SPY", kind: "market" }] } };
  assert.equal(M.forRegion(home, null), home);
  const us = M.forRegion(home, "usa"), de = M.forRegion(home, "deutschland");
  assert.deepEqual([us.applicable.n, us.applicable.counted, us.applicable.count, us.radar.count, us.radar.rows.length, us.cards.length, us.rows[0].total], [6, 5, 1, 5, 1, 1, 1]);
  assert.deepEqual([de.applicable.n, de.applicable.count, de.radar.count, de.cards[0].t], [2, 1, 1, "ref_SAP_DE_XETR"]);
  assert.equal(M.parseHash("#/?zaehlbar=1&region=europa").rg, "europa");
  assert.equal(M.buildHash(M.parseHash("#/?zaehlbar=1&region=europa")), "#/?zaehlbar=1&region=europa");
  assert.equal(M.withRegion("#/?zaehlbar=1&region=europa", null), "#/?zaehlbar=1");
});
