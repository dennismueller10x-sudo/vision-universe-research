/* Technical Ideen-Engine (technical/engine/ideen.js): Auswahlregel mit Haltepuffer, Ersatz-Lesart der Fundamentaldaten,
   Zonen ohne Fibonacci. Synthetische Daten, keine Produktionsdateien. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const PIT = require("../../quant/engines/pit-fundamental-history.js");
const { pctRank, select, fundamentals, momentum, zones, RULE } = require("../engine/ideen.js");

test("ID-1 · Rang = Mittel der Perzentile, Top 20, Haltepuffer 40", () => {
  const rows = Array.from({ length: 100 }, (_, i) => ({ t: "T" + String(i).padStart(3, "0"), size: 1e9 + i, close: 50, mom: i, gpa: i, buyback: i }));
  const a = select(rows);
  assert.equal(a.picks.length, RULE.top);
  assert.deepEqual(a.picks.map((p) => p.t).slice(0, 3), ["T099", "T098", "T097"]);
  assert.equal(a.picks[0].rang, 1);
  // T070 liegt auf Rang 30: als gehaltener Wert bleibt er (Puffer 40), als neuer käme er nicht hinein
  const b = select(rows, new Set(["T070"]));
  assert.ok(b.picks.some((p) => p.t === "T070")); assert.equal(b.picks.length, RULE.top);
  const c = select(rows, new Set(["T050"]));   // Rang 50 > Puffer 40: fällt heraus
  assert.ok(!c.picks.some((p) => p.t === "T050"));
  // Kurs unter 5 $ und fehlender Baustein zählen nicht
  const d = select([...rows, { t: "CHEAP", size: 9e12, close: 4, mom: 999, gpa: 9, buyback: 9 }, { t: "NOGPA", size: 9e12, close: 50, mom: 999, gpa: null, buyback: 9 }]);
  assert.ok(!d.picks.some((p) => p.t === "CHEAP" || p.t === "NOGPA"));
  assert.deepEqual(pctRank([3, null, 1, 2]), [1, null, 1 / 3, 2 / 3]);
});

test("ID-2 · Fundamentaldaten: nur Eingereichtes; Ersatz für Aktienzahl und Bruttogewinn", () => {
  const row = (fy, v, filed) => [fy, "FY", fy + "-12-31", v, filed, "acc" + fy, false];
  const b = { annual: {
    revenue: [row(2024, 100, "2025-02-20"), row(2025, 120, "2026-02-20")],
    total_assets: [row(2024, 200, "2025-02-20"), row(2025, 200, "2026-02-20")],
    operating_income: [row(2025, 30, "2026-02-20")], research_and_development: [row(2025, 10, "2026-02-20")],
    diluted_weighted_average_shares: [row(2024, 110, "2025-02-20"), row(2025, 100, "2026-02-20")] } };
  const f = fundamentals(PIT, b, "2026-06-30", 20);
  assert.equal(f.size, 2000); assert.equal(f.src.size, "verwässerte Aktienzahl");
  assert.ok(Math.abs(f.buyback - (1 - 100 / 110)) < 1e-9); assert.equal(f.src.buyback, "verwässerte Aktienzahl");
  assert.equal(f.gpa, 0.2); assert.equal(f.src.gpa, "operative Profitabilität");
  // vor der Einreichung 2026 gilt das Geschäftsjahr 2024
  const g = fundamentals(PIT, b, "2026-01-15", 20); assert.equal(g.size, 2200);
  // zu alt (> 548 Tage seit der letzten Einreichung): nicht bewertbar
  assert.equal(fundamentals(PIT, b, "2027-12-31", 20), null);
});

test("ID-3 · Zonen ohne Fibonacci: Zone unter dem Kurs, Ziele darüber, Absicherung darunter, Quellen benannt", () => {
  const P = []; let d = Date.parse("2023-01-06");
  for (let i = 0; i < 160; i++) { const v = 50 + i * 0.4 + 6 * Math.sin(i / 5); P.push([new Date(d).toISOString().slice(0, 10), +v.toFixed(2)]); d += 7 * 864e5; }
  const z = zones(P), close = P.at(-1)[1];
  assert.ok(z.entry.hi <= close && z.entry.lo < z.entry.hi);
  assert.ok(z.inv.p < z.entry.lo);
  assert.ok(z.tg[0].lo > close * 0.99 && z.tg[1].lo > z.tg[0].lo);
  assert.ok(z.layers.every((l) => !/fib/i.test(l.id + l.name)));
  assert.ok(z.tg.every((t) => t.src.every((s) => !/fibonacci/i.test(s))));
  assert.ok(z.entry.quellen.length >= 1 && z.rsiW.length === Math.min(156, P.length));
  assert.ok(Math.abs(momentum(P.map((x) => x[1])) - (P.at(-5)[1] / P.at(-53)[1] - 1)) < 1e-12);
});

test("ID · Lage zur Zone beschreibt nur, Einzahl stimmt", () => {
  const E = require("../engine/ideen.js"), entry = { lo: 90, hi: 95 };
  assert.equal(E.lage({ inZone: true, close: 94, entry }), "in der Zone");
  assert.equal(E.lage({ inZone: false, close: 120, entry, tpl: "über der Zone · Rücksetzer abwarten" }), "über der Zone", "alter Text der Daten wird nicht gezeigt");
  assert.equal(E.lage({ inZone: false, close: 80, entry }), "unter der Zone");
  assert.equal(E.touchText(0, 1), "1 Berührung: 0 Tiefs, 1 früheres Hoch (Rollentausch)");
  assert.equal(E.touchText(1, 2), "3 Berührungen: 1 Tief, 2 frühere Hochs (Rollentausch)");
});

test("ID · Seite: kein Handlungswort, Kursstand je Aktie", () => {
  const html = readFileSync(new URL("../ideen/index.html", import.meta.url), "utf8");
  assert.doesNotMatch(html, /Rücksetzer abwarten/);
  assert.doesNotMatch(html, /de\(Z\.raw\.asOf\);/, "Stand der Daten ist nicht der Kursstand der Aktie");
  assert.match(html, /kursStand\(Z\.ideas\[cur\]\.asOf/);
});
