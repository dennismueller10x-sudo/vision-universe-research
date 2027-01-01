import { test } from "node:test";
import assert from "node:assert/strict";
import { automatisch, kostenBestaetigt, plan, KOSTEN_TAGE } from "../../../scripts/vorsorge/etf-wochenpruefung.mjs";

test("WP-1 gesperrte Anbieter und Fondsportale werden nie automatisch abgerufen", () => {
  for (const h of ["www.justetf.com", "extraetf.com", "docs.extraetf.com", "www.fidelity.co.uk", "fidelity.co.uk", "www.vanguard.co.uk", "dataspanapi.wisdomtree.com", "www.borsaitaliana.it", "www.onvista.de", "stockanalysis.com", "www.bny.com"]) assert.equal(automatisch(`https://${h}/x.pdf`), false, h);
  assert.equal(automatisch("https://www.amundi.com/x.pdf"), true); assert.equal(automatisch(null), false); assert.equal(automatisch("unsinn"), false);
});
test("WP-2 Kosten zaehlen nur in der Naehe eines Kostenworts", () => {
  assert.equal(kostenBestaetigt("Laufende Kosten: Verwaltungsgebühren 0,29 % des Werts Ihrer Anlage", 0.29), true);
  assert.equal(kostenBestaetigt("Ongoing charges 0.35% of the value", 0.29), false);
  assert.equal(kostenBestaetigt("Laufende Kosten pro Jahr Verwaltungsgebühren und 0,9 % des Werts Ihrer Anlage pro Jahr 86 EUR", 0.86), true);
  assert.equal(kostenBestaetigt("Laufende Kosten pro Jahr Verwaltungsgebühren und 0,9 % des Werts Ihrer Anlage pro Jahr 92 EUR", 0.86), false);
  assert.equal(kostenBestaetigt("Die Rendite lag bei 0,29 % im Jahr", 0.29), null);
});
test("WP-3 Plan: am laengsten ungeprueft zuerst, Faelligkeit und alte Listen", () => {
  const r = (i, x) => ({ i, n: "N" + i, el: "Haus", hn: 10, st: "2027-01-06", d: { tgp: "2026-12-21", hstand: "2027-01-05", ...x } });
  const rech = { A: { ter: 0.1, geprueft: "2027-01-05", quelle: "https://www.justetf.com/a" }, B: { ter: 0.2, geprueft: "2026-11-01", quelle: "https://www.justetf.com/b" }, C: { ter: 0.3, geprueft: "2026-12-30", quelle: "https://www.amundi.com/c" } };
  const p = plan([r("A"), r("B", { hstand: "2026-10-01" }), r("C"), r("D", { tgp: null })], rech, { t: { fonds: "T", geprueft: "2026-12-31" } }, "2027-01-07");
  assert.deepEqual(p.kosten.dieseWoche.map((x) => x.isin), ["B", "A"]); assert.equal(p.kosten.automatisch, 1); assert.equal(p.kosten.faellig, 1);
  assert.equal(p.toplisten[0].faellig, true); assert.equal(p.alteListen.anzahl, 1); assert.equal(p.alteKurse.length, 0); assert.ok(KOSTEN_TAGE <= 31);
});
