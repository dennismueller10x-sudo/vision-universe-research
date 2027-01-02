// Strategie-Labor: Rechenkern (quant/engines/strategy-lab.js), Panel-Erzeuger und Seitenmodell. Nur synthetische Daten.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const require = createRequire(import.meta.url);
const L = require("../engines/strategy-lab.js"), B = require("../../scripts/quant/portfolio/build-strategy-lab-panel.cjs");
globalThis.VUUI = require("../../assets/vu-ui.js");
const P = require("../labor/labor.js");
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, a + " ≠ " + b);

/* Panel von Hand: je Periode Zeilen [Titel, Ertrag, Spread, Rang m, Rang q], eligible. */
function hand(periods, titles, extra = {}) {
  const cols = { title: [], ret: [], spread: [], sector: [], cap: [], vol: [], factor: { m: [], q: [] } };
  const P2 = periods.map((p, k) => { const at = cols.title.length; p.rows.forEach(r => { cols.title.push(r[0]); cols.ret.push(Math.round((1 + r[1]) * L.SCALE)); cols.spread.push(r[2]); cols.sector.push(r[5] || 0); cols.cap.push(r[6] ? Math.round(1000 * Math.log(r[6])) : L.MISSING); cols.vol.push(r[7] ? r[7] * 1e4 : L.MISSING); cols.factor.m.push(r[3] == null ? L.MISSING : r[3] * L.RANK); cols.factor.q.push(r[4] == null ? L.MISSING : r[4] * L.RANK); });
    const mm = String(k + 2).padStart(2, "0"); return { from: "2020-" + String(k + 1).padStart(2, "0") + "-28", to: "2020-" + mm + "-28", month: "2020-" + mm, at, rows: p.rows.length, eligible: p.eligible ?? p.rows.length, bench: p.bench ?? 0 }; });
  return L.decode(L.encode({ schemaVersion: L.SCHEMA, factors: ["m", "q"], maxUniverse: 10, rows: cols.title.length, periods: P2, titles, ...extra }, cols));
}
const cfg = { weights: { m: 1 }, n: 1, every: 1, universe: 10, costs: false };

test("SL1 · Auswahl, Halten und Umschichten wie von Hand gerechnet", () => {
  const p = hand([{ rows: [[0, 0.1, 4, 90], [1, -0.5, 4, 10]] }, { rows: [[0, 0.5, 4, 10], [1, 0.2, 4, 90]] }], [["A", 0], ["B", 0]]);
  const r = L.run(p, cfg); near(r.months[1].nav, 1.1 * 1.2); near(r.months[1].equalNav, 0.8 * 1.35);
  near(L.run(p, { ...cfg, every: 3 }).months[1].nav, 1.1 * 1.5); // ohne Umschichtung bleibt A
  const s = L.run(p, { ...cfg, n: 2, every: 3 }); near(s.months[1].nav, (1.1 * 1.5 + 0.5 * 1.2) / 2); // Gewichte laufen mit
});
test("SL2 · Kosten: je gehandeltem Betrag 6 bp plus halber Spread, Kauf und Verkauf", () => {
  const p = hand([{ rows: [[0, 0, 4, 90], [1, 0, 24, 10]] }, { rows: [[0, 0, 4, 10], [1, 0, 24, 90]] }], [["A", 0], ["B", 0]]);
  const r = L.run(p, { ...cfg, costs: true }); near(r.months[0].nav, 1 - 10e-4); near(r.months[1].nav, (1 - 10e-4) * (1 - 10e-4 - 30e-4)); // Ausstieg zum Spread der letzten Auswahl
});
test("SL3 · Delistung trifft das Depot, danach liegt das Geld; nur Überlebende rechnet sich besser", () => {
  const p = hand([{ rows: [[0, -1, 4, 90], [1, 0.1, 4, 80]] }, { rows: [[1, 0.1, 4, 80]] }], [[null, 1], ["B", 0]]);
  const all = L.run(p, { ...cfg, n: 2, every: 3 }), surv = L.run(p, { ...cfg, n: 2, every: 3, survivorsOnly: true });
  near(all.months[0].nav, 0.55); near(all.months[1].nav, 0.605); assert.equal(all.distinctDelisted, 1); near(surv.months[1].nav, 1.21);
});
test("SL4 · Carry-Zeilen sind nicht wählbar, zählen aber für gehaltene Titel; zu wenig belegt = kein Rang", () => {
  const p = hand([{ rows: [[0, 0, 4, 90], [1, 0, 4, 50]] }, { eligible: 1, rows: [[1, 0, 4, 50], [0, 0.3, 50, 99]] }], [["A", 0], ["B", 0]]);
  near(L.run(p, { ...cfg, every: 3 }).months[1].nav, 1.3); assert.equal(L.run(p, cfg).rebalances[1].titles[0], 1);
  const w = L.normalize({ m: 5, q: 5 }); assert.equal(L.score(w, f => (f === "m" ? 80 : null)), null); near(L.score(L.normalize({ m: 7, q: 3 }), f => (f === "m" ? 80 : null)), 80);
});
test("SL5 · Kennzahlen: Jahr, Rückgang, offene Periode zählt nicht, ungültige Eingaben brechen ab", () => {
  const p = hand([{ rows: [[0, 0.5, 4, 1]], bench: 0.1 }, { rows: [[0, -0.4, 4, 1]], bench: 0 }], [["A", 0]]);
  const s = L.summarize(L.run(p, cfg)); near(s.portfolio.maxDrawdown, -0.4); near(s.years[0].portfolio, -0.1); near(s.benchmark.total, 0.1); assert.equal(s.portfolio.cagr, null);
  p.head.periods[1].open = true; assert.equal(L.run(p, cfg).months.length, 1);
  for (const [o, code] of [[{ weights: {} }, "WEIGHTS_REQUIRED"], [{ every: 2 }, "EVERY_INVALID"], [{ n: 0 }, "SIZE_INVALID"], [{ universe: 99 }, "UNIVERSE_INVALID"]]) assert.throws(() => L.run(p, { ...cfg, ...o }), { message: code });
});

/* Synthetisches Rohpanel für den Erzeuger. */
function raw(weeks = 130, n = 320) {
  const cal = Array.from({ length: weeks }, (_, i) => new Date(Date.UTC(2018, 0, 5) + i * 7 * 86400000).toISOString().slice(0, 10)), row = (fy, v) => [fy, "FY", fy + "-12-31", v, fy + 1 + "-02-20", "a" + fy, 0];
  const mk = i => { const adj = Float64Array.from(cal, (_, t) => 50 * Math.exp(0.002 * t * ((i % 7) - 3) / 3 + 0.02 * Math.sin(t * (1 + i % 5)))); const ann = v => [2016, 2017, 2018, 2019].map(y => row(y, v));
    return { id: "ref_T" + i, sector: "X", adj, raw: adj.slice(), dv: Float64Array.from(cal, () => 5e7), terminal: null, bundle: { cik: 1000 + i, units: { revenue: "USD" }, conceptsUsed: {}, securityIds: ["ref_T" + i], annual: { shares_outstanding: ann(1e7 * (i + 1)), revenue: ann(1e9), net_income: ann(1e8 + i * 1e5), total_assets: ann(3e9), stockholders_equity: ann(1e9), gross_profit: ann(4e8), free_cash_flow: ann(1e8), dividends_paid: i % 2 ? ann(1e7 * i) : [] } } }; };
  return { calendar: cal, basis: "TOTAL_RETURN", benchmark: { levels: cal.map((_, t) => 100 + t) }, securities: Array.from({ length: n }, (_, i) => mk(i)), provenance: { datasetHash: "x" }, meta: { fundamentalsSource: "PIT_ORIGINAL_FILING" } };
}
const opt = { window: ["2018-01-01", "2020-12-31"], tickerOf: id => id.slice(4) };
const done = b => L.decode(L.encode(b.head, b.cols));

test("SL6 · Kein Blick in die Zukunft: geänderte Kurse und Meldungen nach dem Stichtag ändern keinen Rang davor", () => {
  const a = raw(), b = raw(), cut = 100, K = a.calendar[cut];
  for (const s of b.securities) { for (let t = cut; t < b.calendar.length; t++) { s.adj[t] *= 1 + (Number(s.id.slice(5)) || 1) / 50; s.raw[t] = s.adj[t]; } for (const m of Object.keys(s.bundle.annual)) s.bundle.annual[m].push([2020, "FY", "2019-12-31", 7e9, K, "neu", 0]); }
  const x = done(B.build(a, opt)), y = done(B.build(b, opt)); let seen = 0;
  x.head.periods.forEach((p, k) => { if (p.decision >= K) return; seen++; const q = y.head.periods[k]; assert.equal(q.decision, p.decision);
    for (const f of x.head.factors) assert.deepEqual(x.factor[f].slice(p.at, p.at + p.eligible), y.factor[f].slice(q.at, q.at + q.eligible), f); });
  assert.ok(seen >= 8, "geprüfte Perioden: " + seen);
});
test("SL7 · Delistete Titel: Endwert nach Art, ohne Kürzel, als beendet gekennzeichnet", () => {
  const p = raw(), z = p.securities[5]; z.terminal = { lastIdx: 90, kind: "DISTRESS" }; for (let t = 91; t < p.calendar.length; t++) z.adj[t] = z.raw[t] = NaN;
  const out = done(B.build(p, opt)), id = out.head.titles.findIndex(t => t[1]); assert.equal(out.head.titles[id][0], null); assert.equal(out.head.includesDelisted, true); assert.equal(out.head.counts.delisted, 1);
  const k = out.head.periods.findIndex(q => q.from <= p.calendar[90] && q.to > p.calendar[90]), q = out.head.periods[k], at = Array.from(out.title.slice(q.at, q.at + q.rows)).indexOf(id);
  assert.equal(out.ret[q.at + at], 0, "Totalverlust"); assert.equal(Array.from(out.title.slice(out.head.periods[k + 1].at, out.head.periods[k + 1].at + out.head.periods[k + 1].rows)).includes(id), false);
  assert.ok(!JSON.stringify(out.head).includes("ref_"), "keine internen Kennungen");
});
test("SL8 · Ertrag der Periode: Ausführung zum letzten Wochenschluss, Sprung auf das Fünffache zählt nicht", () => {
  const s = { adj: [10, 11, 12, 120, 132], terminal: null }; near(B.periodReturn(s, 1, 2, 4), 12 / 11 - 1); near(B.periodReturn(s, 2, 4, 4), 0.1);
  near(B.periodReturn({ adj: [10, 8], terminal: { lastIdx: 1, kind: "UNKNOWN" } }, 0, 3, 1), 0.8 * 0.7 - 1);
});
test("SL9 · Aktienzahl: Tausender-Fehler, fehlender Bestand, Fremdwährung, Split nach der Meldung", () => {
  const r = (fy, v) => [fy, "FY", fy + "-12-31", v, fy + 1 + "-02-20", "a", 0], b = (o, u = "USD", c = {}) => ({ units: { revenue: u }, conceptsUsed: c, annual: o });
  assert.equal(B.cleanBundle(b({ shares_outstanding: [r(2025, 89e9)], diluted_weighted_average_shares: [r(2025, 89e6)] })).annual.shares_outstanding[0][3], 89e6);
  assert.equal(B.cleanBundle(b({ diluted_weighted_average_shares: [r(2025, 5)] })).annual.shares_outstanding[0][3], 5);
  assert.equal(B.cleanBundle(b({}, "JPY")), null); assert.equal(B.cleanBundle(b({}, "USD", { revenue: ["ifrs-full:Revenue"] })), null);
  const cal = ["2024-01-05", "2024-01-12", "2024-01-19"]; near(B.splitSince({ raw: [1000, 1000, 100], adj: [100, 100, 100] }, cal, "2024-01-06", 2), 10); near(B.splitSince({ raw: [100, 100, 100], adj: [97, 98, 100] }, cal, "2024-01-06", 2), 1);
});
test("SL10 · Heutige Ränge: keine Kurse, keine Renditen, nur gelistete Titel", () => {
  const p = raw(), listed = new Map(p.securities.slice(0, 310).map(s => [s.id, { s: s.id.slice(4), n: "Firma " + s.id }])), d = B.current(p, listed);
  assert.equal(P.validate(d), null); assert.equal(d.rows.length, 310); assert.deepEqual(d.columns, ["ticker", "name", "marketCapMillion", "ranks", "sector", "volatility"]); assert.ok(d.rows.every(r => r.length === 6 && r[5] > 0 && r[3].length === 8 && r[3].every(v => v === null || (v >= 0 && v <= 100))));
  assert.ok(d.rows[0][2] > d.rows[300][2]); assert.ok(d.rows[0][3][7] < d.rows[300][3][7], "kleinere Firma, höherer Rang");
});

/* Seite */
const doc = { schemaVersion: "strategy-lab-current-1.0.0", recommendation: false, asOf: "2026-12-23", factors: B.FACTORS, rows: [["A", "Alpha", 9, [90, 10, 10, 10, 10, 10, null, 1]], ["B", "Beta", 8, [10, 90, 10, 10, 10, 10, 80, 2]], ["C", "Gamma <b>", 7, [50, 50, 50, 50, 50, 50, 50, 3]]] };
test("SL11 · Mischer: Gewicht dreht die Reihenfolge, Ausgabe ist maskiert und ohne Rendite", () => {
  assert.equal(P.choose(doc, { weights: { momentum: 5 }, n: 1, universe: 500 })[0].ticker, "A"); assert.equal(P.choose(doc, { weights: { quality: 5 }, n: 1, universe: 500 })[0].ticker, "B");
  assert.deepEqual(P.choose(doc, { weights: { dividend: 1 }, n: 9, universe: 500 }).map(r => r.ticker), ["B", "C"]);
  const html = P.listing(doc, P.clean({ weights: { momentum: 5 }, n: 20, every: 3, universe: 500 })); assert.ok(!html.includes("Gamma <b>")); assert.doesNotMatch(html, /Rendite|Backtest|kaufen|Empfehlung für/i);
  assert.deepEqual(P.clean({ weights: { momentum: 99, x: 5, value: -1 }, n: 7, every: 9 }), { weights: { momentum: 10 }, n: 20, every: 3, universe: 1000, neutral: 0, maxSector: 0, weighting: "equal", from: null });
});
test("SL12 · Meine Strategien: Stand, Änderungen, Fälligkeit, neuer Stand", () => {
  const mem = {}, st = P.store({ getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } }), s = st.add("Test", { weights: { momentum: 5 }, n: 5, every: 1, universe: 500 }, doc);
  assert.deepEqual(s.stand.tickers, ["A", "C", "B"]); assert.equal(P.follow(s, doc).due, false);
  const later = { ...doc, asOf: "2027-01-23", rows: [...doc.rows.slice(0, 2), ["D", "Delta", 6, [95, 1, 1, 1, 1, 1, 1, 1]]] }, f = P.follow(s, later); assert.deepEqual([f.due, f.inn, f.out], [true, ["D"], ["C"]]);
  st.advance(s.id, later); assert.equal(P.follow(st.list()[0], later).inn.length, 0); assert.equal(st.list()[0].log.length, 1); st.remove(s.id); assert.equal(st.list().length, 0);
  assert.equal(P.addMonths("2026-11-30", 3), "2027-02-28"); assert.match(P.mine([s], later), /Neu sortieren fällig/);
});
test("SL13 · Backtest-Ansicht: Kennzeichnung, Pflichtangaben und Paket; die Seite wirbt ohne Zugang nicht mit Renditen", async () => {
  const b = B.build(raw(), opt), p = await P.unpack({ schemaVersion: "strategy-lab-package-1.0.0", gzip: gzipSync(L.encode(b.head, b.cols)).toString("base64") }), html = P.backtest(p, P.clean({ weights: { momentum: 5 }, n: 20, every: 1, universe: 500 }), 3);
  assert.match(html, /Rückrechnung, keine Prognose/); assert.match(html, /Ehrlichkeits-Check/); assert.match(html, /Kennzahlen für Profis/); assert.match(html, /Trennt die Regel/); assert.match(html, /Auch der Termin zählt/); assert.match(html, /nur an diesen Terminen gemessen/); assert.match(html, /3 in dieser Sitzung/); assert.match(html, /Interne Ansicht/); assert.doesNotMatch(html, /undefined|NaN/);
  assert.doesNotMatch(readFileSync(new URL("../labor/index.html", import.meta.url), "utf8"), /Backtest|Rendite/);
});

test("SL14 · Feste Vorlagen sind unsere fünf Quant-Profile: gleiche Familien, gleiches Gewicht, 25 Aktien im Monat", () => {
  const F = require("../engines/portfolio-pit-factors.cjs"), MD = require("../../scripts/quant/portfolio/model-depots.cjs");
  const ids = [...readFileSync(new URL("../../scripts/quant/portfolio/model-depots.cjs", import.meta.url), "utf8").match(/const PROFILES = \[([^\]]+)\]/)[1].matchAll(/'([a-z-]+)'/g)].map(m => m[1]);
  assert.ok(MD); assert.deepEqual(P.HOUSE.map(h => h.id), ids);
  for (const h of P.HOUSE) { assert.deepEqual(Object.keys(h.config.weights).sort(), [...F.PROFILES[h.id]].sort()); assert.equal(new Set(Object.values(h.config.weights)).size, 1); assert.deepEqual(P.clean(h.config), { ...h.config, neutral: 0, from: null }); }
  for (const h of P.HOUSE) assert.ok(P.mixer(P.clean(h.config)).includes('data-house="' + h.id + '"'));
});

test("SL15 · Zeitraum: ab dem gewählten Jahr beginnt alles bei 100, ungültige Werte fallen auf den ganzen Zeitraum", () => {
  const rows = r => ({ rows: [[0, r, 0, 90]], bench: 0.01 }), p = hand([rows(-0.5), rows(0.1), rows(0.1)], [["A", 0]]);
  const all = L.summarize(L.run(p, cfg)), late = L.run(p, { ...cfg, from: "2020-02-01" });
  near(all.portfolio.total, 0.5 * 1.21 - 1); near(L.summarize(late).portfolio.total, 0.21); near(late.months[0].benchNav, 1.01);
  assert.equal(P.clean({ from: "2018-01-01" }).from, "2018-01-01"); assert.equal(P.clean({ from: '2018"><b' }).from, null); assert.equal(P.clean({}).from, null);
  const P40 = Array.from({ length: 40 }, (_, i) => ({ from: (2010 + Math.floor(i / 12)) + "-" + String(i % 12 + 1).padStart(2, "0") + "-28", open: i === 39 })), html = P.period({ head: { periods: P40 } }, { from: "2011-01-01" });
  assert.match(html, /value="2011-01-01" selected/); assert.match(html, /Gesamter Zeitraum ab 2010/); assert.ok(!html.includes("2013-01-01"), "weniger als zwölf Monate");
});

test("SL16 · Übergabe aus dem Screener: nur bekannte Faktoren, sonst nichts", () => {
  assert.deepEqual(P.fromHash("#f=momentum.value&von=screener").weights, { momentum: 5, value: 5 });
  assert.equal(P.fromHash("#f=quatsch"), null); assert.equal(P.fromHash(""), null); assert.equal(P.fromHash("#x=momentum"), null);
});

test("SL17 · Gegenprobe: mit gleichen Regeln sieht die Referenz-Engine nur die Titel der jeweiligen Monatsliste", () => {
  const cal = ["a", "b", "c", "d"], panel = { calendar: cal, securities: [{ id: "x", bundle: 1 }, { id: "y", bundle: 2 }] };
  const q = B.sameRules(panel, [[1, new Set([0])], [3, new Set([1])]], [{ bundle: 3 }, { bundle: 4 }]);
  assert.deepEqual(q.securities.map(s => s.sectorAt), [[null, "ALLE", "ALLE", null], [null, null, null, "ALLE"]]); assert.deepEqual(q.securities.map(s => s.bundle), [3, 4]);
});

test("SL18 · Kennzahlen zum Index: von Hand nachgerechnet", () => {
  const port = [0.02, -0.1, 0.04, 0.01, 0.03, -0.02, 0.05, 0, 0.01, 0.02, -0.01, 0.03, 0.06], bench = port.map((r, i) => r / 2 + (i % 2 ? 0.01 : 0)); let nav = 1;
  const months = port.map((r, i) => ({ port: r, bench: bench[i], nav: nav *= 1 + r, to: "m" + i })), x = L.relative({ months }), n = port.length, avg = a => a.reduce((s, v) => s + v, 0) / n, d = port.map((r, i) => r - bench[i]);
  const te = Math.sqrt(d.reduce((s, v) => s + (v - avg(d)) ** 2, 0) / (n - 1) * 12), mb = avg(bench), mp = avg(port);
  near(x.trackingError, te); near(x.informationRatio, avg(d) * 12 / te); near(x.beta, port.reduce((s, v, i) => s + (v - mp) * (bench[i] - mb), 0) / bench.reduce((s, v) => s + (v - mb) ** 2, 0));
  assert.equal(x.monthsAhead, d.filter(v => v > 0).length); near(x.worstYear.value, months[11].nav - 1); assert.equal(x.worstYear.to, "m11"); assert.equal(x.longestUnderwater, 5);
  assert.equal(L.relative({ months: months.slice(0, 11) }), null);
});
test("SL19 · Fünftel-Test: Rang gleich Ertrag ergibt IC 1, umgekehrt −1, Gruppen fallen der Reihe nach", () => {
  const mk = sign => hand(Array.from({ length: 13 }, () => ({ rows: Array.from({ length: 100 }, (_, i) => [i, sign * (i - 50) / 1000, 0, i]), bench: 0 })), Array.from({ length: 100 }, (_, i) => ["T" + i, 0]));
  const big = s => { const p = mk(s); p.head.maxUniverse = 100; return p; }, up = L.layers(big(1), { ...cfg, universe: 100 }), dn = L.layers(big(-1), { ...cfg, universe: 100 });
  near(up.ic, 1); near(dn.ic, -1); assert.equal(up.topAhead, 13); assert.equal(dn.topAhead, 0); for (let i = 1; i < 5; i++) assert.ok(up.cagr[i - 1] > up.cagr[i]);
  near(up.cagr[0], Math.pow(1 + Array.from({ length: 20 }, (_, i) => (i + 30) / 1000).reduce((a, b) => a + b, 0) / 20, 12) - 1);
});

/* Branchen und Gewichtung (1.2.0) */
test("SL20 · Branchen-Ausgleich: Rang in der eigenen Branche; kleine Branchen und fehlende Angabe messen sich am ganzen Markt", () => {
  const list = [...Array.from({ length: 20 }, (_, i) => ({ score: 80 + i, order: i, sector: 11 })), ...Array.from({ length: 20 }, (_, i) => ({ score: 10 + i, order: 20 + i, sector: 6 })), { score: 50, order: 40, sector: 8 }];
  const copy = () => list.map(x => ({ ...x })), plain = L.choose(copy(), { n: 10 }), neutral = L.choose(copy(), { n: 10, neutral: 1 });
  assert.ok(plain.every(x => x.sector === 11)); assert.equal(neutral.filter(x => x.sector === 11).length, 5); assert.equal(neutral.filter(x => x.sector === 6).length, 5);
  near(neutral[0].eff, 97.5); const small = L.choose(copy(), { n: 41, neutral: 1 }).find(x => x.sector === 8); near(small.eff, 100 * 20.5 / 41);
});
test("SL21 · Obergrenze je Branche: höchstens so viele Titel, mindestens einer, Rest rückt nach", () => {
  const list = Array.from({ length: 30 }, (_, i) => ({ score: 100 - i, order: i, sector: i < 20 ? 11 : 1 + i % 10 })), out = L.choose(list, { n: 8, maxSector: 25 });
  assert.equal(out.length, 8); assert.equal(out.filter(x => x.sector === 11).length, 2); assert.equal(L.choose(list, { n: 3, maxSector: 25 }).filter(x => x.sector === 11).length, 1);
});
test("SL22 · Gewichtung: Summe eins, Höchstgewicht, Überschuss anteilig, fehlende Werte", () => {
  const sum = a => a.reduce((x, y) => x + y, 0), big = Array.from({ length: 20 }, (_, i) => ({ cap: i ? 10 * i : 1e5, vol: 0.1 + i / 100 })), w = L.weigh(big, "size");
  near(sum(w), 1); near(w[0], 0.1); near(w[2] / w[1], 2); assert.ok(Math.max(...w) <= 0.1 + 1e-9);
  const r = L.weigh(big, "risk"); near(sum(r), 1); near(r[0] / r[10], 2); near(L.weigh(big.slice(0, 5), "size")[0], 0.4);
  const gap = L.weigh([{ cap: 1 }, { cap: 1 }, { cap: null }, { cap: 1 }], "size"); gap.forEach(v => near(v, 0.25)); assert.deepEqual(L.weigh([{}, {}], "risk"), [0.5, 0.5]); assert.deepEqual(L.weigh([], "size"), []);
});
test("SL23 · Lauf mit Gewichten und Grenze von Hand; altes Panel rechnet weiter, aber nicht mit Branchen", () => {
  const rows = [[0, 0.1, 4, 90, null, 11, 300, 0.2], [1, -0.1, 4, 80, null, 11, 100, 0.4], [2, 0.2, 4, 10, null, 6, 100, 0.4]], p = hand([{ rows }], [["A", 0], ["B", 0], ["C", 0]]);
  near(L.run(p, { ...cfg, n: 2, weighting: "size" }).months[0].nav, 1 + 0.75 * 0.1 - 0.25 * 0.1, 1e-3); near(L.run(p, { ...cfg, n: 2, weighting: "risk" }).months[0].nav, 1 + (2 * 0.1 - 0.1) / 3);
  near(L.run(p, { ...cfg, n: 2, maxSector: 40 }).months[0].nav, 1.15); assert.deepEqual(L.run(p, { ...cfg, n: 2, maxSector: 40 }).rebalances[0].sectors, [11, 6]);
  for (const [o, code] of [[{ weighting: "x" }, "WEIGHTING_INVALID"], [{ maxSector: 200 }, "MAX_SECTOR_INVALID"]]) assert.throws(() => L.run(p, { ...cfg, ...o }), { message: code });
  const old = L.encode({ ...p.head, schemaVersion: "strategy-lab-panel-1.1.0" }, { title: p.title, ret: p.ret, spread: p.spread, sector: p.sector, cap: p.cap, vol: p.vol, factor: p.factor }).slice(0);
  const head = 4 + new DataView(old.buffer).getUint32(0, true), n = 3, cut = new Uint8Array(old.length - 5 * n); cut.set(old.subarray(0, head + 5 * n)); cut.set(old.subarray(head + 10 * n), head + 5 * n);
  const q = L.decode(cut); near(L.run(q, cfg).months[0].nav, 1.1); assert.throws(() => L.run(q, { ...cfg, neutral: 1 }), { message: "PANEL_WITHOUT_SECTORS" });
  assert.match(P.backtest(Object.assign(q, { head: { ...q.head, factors: ["momentum", "q"] } }), P.clean({ weights: { momentum: 1 }, neutral: 1 }), 1), /nächsten Datenlauf/);
});
test("SL24 · Seite: Regler für Branche und Gewicht nur mit passenden Daten; Liste zeigt Aufteilung", () => {
  const c = P.clean({ weights: { momentum: 5 }, n: 20, weighting: "size", neutral: 1, maxSector: 25 }); assert.deepEqual([c.weighting, c.neutral, c.maxSector], ["size", 1, 25]); assert.equal(P.clean({ weighting: "<b>", maxSector: 33 }).weighting, "equal");
  assert.doesNotMatch(P.mixer(c), /Womit sich/); assert.match(P.mixer(c, true), /Womit sich/); assert.doesNotMatch(P.listing(doc, c), /Gewicht ·/);
  const neu = { ...doc, sectors: L.SECTORS, rows: doc.rows.map((r, i) => [...r, [6, 11, 11][i], 20 + i]) }, html = P.listing(neu, c); assert.match(html, /Finanzen und Immobilien/); assert.match(html, /Gewicht ·/); assert.doesNotMatch(html, /undefined|NaN/); assert.doesNotMatch(P.listing(neu, P.clean({ weights: { momentum: 5 } })), /Gewicht ·/);
});

test("SL25 · Depot-Röntgen: Eingabe, Anteile, Abdeckung und Klumpen von Hand", () => {
  const sum = l => l.reduce((a, x) => a + x.w, 0), a = P.parse("aapl 30, msft 10\nbrk.b"); assert.deepEqual(a.map(x => x.ticker), ["AAPL", "MSFT", "BRK.B"]); near(sum(a), 1); near(a[0].w, 30 / 70); near(a[2].w, 30 / 70);
  near(P.parse("A 12,5% B 37.5")[1].w, 0.75); assert.deepEqual(P.parse("A, B, a").map(x => x.w), [0.5, 0.5]); assert.deepEqual(P.parse(" ,; "), []); assert.deepEqual(P.parse("A 0, B").map(x => x.ticker), ["B"]);
  const neu = { ...doc, sectors: L.SECTORS, rows: doc.rows.map((r, i) => [...r, [6, 11, 11][i], 20]) }, x = P.xray(neu, P.parse("A 50, B 30, ZZZ 20"));
  near(x.covered, 0.8); assert.deepEqual(x.missing, ["ZZZ"]); near(x.factors.find(f => f.id === "momentum").value, (50 * 90 + 30 * 10) / 80); near(x.effective, 1 / (0.25 + 0.09 + 0.04)); assert.deepEqual(x.sectors[0][0], "Technik"); near(x.sectors[0][1], 50 / 80);
  assert.equal(x.factors.find(f => f.id === "dividend").value, null, "unter der Hälfte belegt");
  const html = P.xrayView(neu, P.parse("A 50, C 30, <IMG 20")); assert.doesNotMatch(html, /<IMG|undefined|NaN|[Kk]aufen|[Ee]mpfehlung/); assert.match(html, /bewertet sie nicht/); assert.match(P.xrayView(neu, P.parse("ZZZ")), /Keine dieser Aktien/); assert.match(P.xrayView(neu, []), /Keine Aktie erkannt/);
});
test("SL26 · Branchenvergleich: dieselben vier Regeln wie die Vorlagen der Seite, vorab festgelegt", () => {
  assert.deepEqual(Object.values(B.SECTOR_RULES), P.PRESETS.map(p => p[1]));
  const out = B.sectorCheck(done(B.build(raw(), opt)));
  assert.equal(out.length, 4); assert.deepEqual(Object.keys(out[0]), ["regel", "ohne", "neutral", "grenze25", "neutralUndGrenze"]); assert.ok(Number.isFinite(out[0].neutral.cagr));
});
test("SL27 · Herkunft der Rendite: Teile ergeben genau den Abstand, Vorzeichen von Hand, Voreinstellung 25 % je Branche", () => {
  const names = [["A", 0], ["B", 0], ["C", 0], ["D", 0]], flat = Array.from({ length: 12 }, () => ({ bench: 0.01, rows: [[0, 0.04, 4, 90, null, 6], [1, 0.02, 4, 10, null, 6], [2, 0, 4, 20, null, 11], [3, 0, 4, 30, null, 11]] }));
  const a = L.attribute(L.run(hand(flat, names), { ...cfg, detail: true })); // A allein: alle 1,5 %, Technik 3 %, A 4 %
  const total = x => Object.values(x.parts).reduce((s, v) => s + v, 0); near(total(a), a.excess, 1e-9); near(a.parts.pool / a.parts.sectors, 0.5 / 1.5, 1e-6); near(a.parts.stocks / a.parts.sectors, 1 / 1.5, 1e-6); near(a.parts.costs, 0);
  assert.equal(a.titles.count, 1); near(a.titles.gross, 1.04 ** 12 - 1, 1e-9); near(a.titles.withoutTop, 0, 1e-9); near(a.sectors.find(s => s.sector === 11).base, 0.5); near(a.sectors.find(s => s.sector === 6).weight, 1);
  let z = 7; const rnd = () => (z = z * 16807 % 2147483647) / 2147483647, wild = Array.from({ length: 30 }, () => ({ bench: rnd() * 0.1 - 0.045, rows: names.map((_, i) => [i, rnd() * 0.3 - 0.14, 20, Math.floor(rnd() * 100), null, [6, 6, 11, 4][i], 100 + i, 0.3]).filter(r => r[0] !== 3 || rnd() > 0.4) }));
  for (const o of [{}, { n: 2, every: 3, weighting: "size" }, { n: 3, every: 6, maxSector: 40 }]) { const r = L.run(hand(wild, names), { ...cfg, ...o, costs: true, detail: true }), b = L.attribute(r), s = L.summarize(r); near(b.excess, s.portfolio.cagr - s.benchmark.cagr, 1e-9); near(total(b), b.excess, 1e-9); assert.ok(b.parts.costs < 0); near(b.sectors.reduce((x, q) => x + q.allocation, 0), b.parts.sectors, 1e-9); }
  assert.equal(L.attribute(L.run(hand(flat, names), cfg)), null, "nur auf Anforderung");
  assert.equal(P.clean({ weights: { momentum: 1 } }).maxSector, 0, "gespeicherte Regeln bleiben, wie sie waren");
  const p = done(B.build(raw(), opt)), html = P.backtest(p, P.clean({ weights: { momentum: 5 }, universe: 1000, n: 20, maxSector: 25 }), 1); assert.match(html, /Woher kam die Rendite/); assert.match(html, /Branche für Branche/); assert.doesNotMatch(html, /undefined|NaN/);
});
