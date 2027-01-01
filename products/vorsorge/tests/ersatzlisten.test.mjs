import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { ersatzFuer, ersatzText, ausschnitt, nportListe, ladeNport, ladeToplisten, TOP_TAGE, mische, mischeUs, MIX } from "../producer/ersatzlisten.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const key = (n, i = "X") => { const e = ersatzFuer(i, n); return e && e.art + ":" + e.key; };

test("EL-1 nur eindeutige Paare", () => {
  assert.equal(key("Vanguard FTSE Japan UCITS ETF - (USD) Accumulating"), "teil:japan");
  assert.equal(key("Vanguard FTSE Developed Europe ex UK UCITS ETF"), "teil:europaExUk");
  assert.equal(key("Vanguard FTSE Developed Europe UCITS ETF"), "teil:europa");
  assert.equal(key("Vanguard USD Treasury Bond UCITS ETF (acc)"), "ucits:IE00BF2GFH28");
  assert.equal(key("Vanguard FTSE Global All-Cap UCITS ETF"), "us:VT");
  assert.equal(key("WisdomTree Cloud Computing UCITS ETF - USD Acc"), "us:WCLD");
  assert.equal(key("VANGUARD FUNDS PLC (USD) Distributing", "IE00B95PGT31"), "teil:japan");
  for (const n of ["Vanguard FTSE Developed Europe Small-Cap UCITS ETF", "Vanguard FTSE Global Small-Cap UCITS ETF", "ARK Artificial Intelligence & Robotics UCITS ETF", "WisdomTree Global Quality Growth UCITS ETF", "iShares Core S&P 500 UCITS ETF", null]) assert.equal(key(n), null, n);
});

test("EL-2 Ausschnitt: nur die Laender der Region, auf 100 %", () => {
  const p = [...Array(30)].map((_, i) => ({ name: "J" + i, land: "Japan", gewicht: 0.2, klasse: "Aktien" }));
  const a = ausschnitt({ stand: "2026-12-30", positionen: [...p, { name: "US", land: "Vereinigte Staaten", gewicht: 60, klasse: "Aktien" }] }, "japan");
  assert.equal(a.positionen.length, 30);
  assert.ok(Math.abs(a.positionen.reduce((s, x) => s + x.gewicht, 0) - 100) < 1e-6);
  assert.equal(ausschnitt({ positionen: p.slice(0, 5) }, "japan"), null);
  assert.equal(ausschnitt(null, "japan"), null);
});

test("EL-3 SEC-Liste: Gesamtzahl, Stand und Hinweis", () => {
  const d = { rowFields: ["name", "weight", "country", "assetType", "isin", "vuTicker"], holdings: [["A", 0.6, "US", "EQUITY", "US1", "A"], ["B", -0.1, "JP", "EQUITY", "JP1", null], ["BlackRock Cash Funds: Institutional", 0.03, "US", "FUND", null, null]], positions: 250, asOf: "2026-06-30", seriesName: "TEST FUND", exposures: { countries: [{ key: "US", weight: 0.9 }, { key: "N/A", weight: 0.1 }] } };
  const l = nportListe(d);
  assert.equal(l.anzahl, 249); assert.equal(l.positionen.length, 1); assert.deepEqual(l.la, [["Vereinigte Staaten", 90], ["Ohne Angabe", 10]]);
  const t = ersatzText({ art: "us", key: "TST" }, l);
  assert.match(t, /TEST FUND \(TST\).*SEC, Stand 30\.06\.2026/);
  assert.equal(nportListe({ holdings: [] }), null);
});

test("EL-4 jeder genannte US-Fonds liegt in vorsorge/data/holdings", () => {
  const l = ladeNport(join(ROOT, "vorsorge/data/holdings"), (x) => x);
  for (const s of ["VT", "IWR", "VWOB", "ESGV", "WCLD", "WCBR", "DGRW", "FFLC", "ARKK"]) assert.ok(l[s]?.positionen.length > 20, s);
});

test("EL-5 LifeStrategy: Bausteine nach Anteil, zusammen 100 %, ohne halbe Mischung", () => {
  assert.equal(key("Vanguard LifeStrategy 60% Equity UCITS ETF EUR Acc"), "mix:lifestrategy60");
  const best = Object.fromEntries(Object.values(MIX).flatMap((m) => m.teile).map(([i]) => [i, { stand: "2026-12-30", positionen: [...Array(40)].map((_, k) => ({ name: i + k, isin: i + k, gewicht: 2.5, klasse: null })) }]));
  for (const [k, m] of Object.entries(MIX)) {
    const l = mische(k, best), s = (kl) => l.positionen.filter((p) => p.klasse === kl).reduce((a, p) => a + p.gewicht, 0);
    assert.ok(Math.abs(s("Aktien") + s("Anleihen") - 100) < 1e-6, k); assert.ok(Math.abs(s("Aktien") - m.aktien) < 1, k + " " + s("Aktien"));
    assert.match(ersatzText({ art: "mix", key: k }), new RegExp("rund " + m.aktien + " % Aktien"));
  }
  delete best.IE00B3W74078; assert.equal(mische("lifestrategy60", best), null);
});

test("EL-6 ESG Global All Cap: USA-Anteil aus dem Welt-Fonds", () => {
  const p = (v, n, g) => [...Array(n)].map((_, i) => ({ isin: v + i, name: v + i, gewicht: g })), f = (v, g) => ({ stand: "2026-05-31", anzahl: 20, la: [[v, 100]], positionen: p(v, 20, g) });
  const l = mischeUs(f("US", 5), f("EX", 5), { positionen: [...p("US", 20, 3), ...p("EX", 20, 2)] });
  assert.ok(Math.abs(l.usAnteil - 60) < 1e-9); assert.deepEqual(l.la, [["US", 60], ["EX", 40]]);
  const echt = ladeNport(join(ROOT, "vorsorge/data/holdings"), (x) => x)["ESGV+VSGX"];
  assert.ok(echt.usAnteil > 55 && echt.usAnteil < 72, String(echt.usAnteil));
  assert.match(ersatzText({ art: "us", key: "ESGV+VSGX" }, echt), /ESGV.*VSGX.*SEC/);
});

const TOPDATEI = join(ROOT, "products/vorsorge/producer/recherche/etf-toplisten.json");
test("EL-7 Toplisten: jeder Eintrag gueltig, mit Quelle und Stand, und einem ETF zugeordnet", () => {
  const roh = JSON.parse(readFileSync(TOPDATEI, "utf8")).fonds, l = ladeToplisten(TOPDATEI, Object.values(roh).map((f) => f.stand).sort()[0]);
  assert.deepEqual(Object.keys(l).sort(), Object.keys(roh).sort());
  for (const [k, f] of Object.entries(roh)) {
    assert.match(f.quelle, /^https:/, k); assert.ok(f.geprueft >= f.stand, k);
    assert.equal(key(f.fonds + " UCITS ETF"), "top:" + k);
    assert.equal(new Set(f.positionen.map((p) => p[0])).size, f.positionen.length, k + ": doppelte Position");
    assert.deepEqual(l[k].la, [], "aus 25 Positionen keine Laenderverteilung ableiten");
    assert.match(ersatzText({ art: "top", key: k }, l[k]), new RegExp(`die ${f.positionen.length} größten Positionen laut .*Stand \\d\\d\\.\\d\\d\\.\\d{4}`));
  }
});
test("EL-8 Toplisten: zu alt wird nicht mehr gezeigt", () => {
  const spaet = new Date(Date.now() + (TOP_TAGE + 400) * 864e5).toISOString().slice(0, 10);
  assert.deepEqual(ladeToplisten(TOPDATEI, spaet), {});
  assert.deepEqual(ladeToplisten("/gibt/es/nicht.json", "2027-01-01"), {});
});
