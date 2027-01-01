/* Musterdepot „Bilanz-Depot“: Erzeuger (Euro-Rechnung, Rückrechnung und Live-Teil getrennt), ausgelieferte Datei und Seite. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { bauen, kursAm, SCHEMA } from "../producer/build-bericht-kurs.mjs";
const require = createRequire(import.meta.url), root = new URL("../../../", import.meta.url);
globalThis.VUUI = require("../../../assets/vu-ui.js");
const P = require("../../../portfolios/portfolios.js"), B = require("../../../portfolios/bericht-kurs.js");
const T = ["2026-10-30", "2026-11-30", "2026-12-31", "2027-01-29"], usd = [["2026-10-30", 1.25], ["2026-11-30", 1], ["2026-12-30", 1], ["2027-01-29", 1]], N = new Map([["ref_NVDA", "NVDA"], ["ref_PLTR", "PLTR"], ["ref_TSLA", "TSLA"], ["ref_AAA", "AAA"]]);
const roh = (bis) => ({ schema: "vu-berichts-score-1", stand: T[bis], kurve: T.slice(0, bis).map((t, i) => [t, T[i + 1], 0.1, 0.05, 0.02, 2]),
  wechsel: [[T[0], ["ref_AAA", "ref_NVDA"], []], [T[1], ["ref_TSLA"], ["ref_AAA"]], [T[2], [], ["ref_TSLA"]], [T[3], [], []]].slice(0, bis + 1),
  firmen: { ref_NVDA: { ab: "2026-10", score: [90, 91, 92, 93].slice(0, bis + 1), wenden: [["2026-11", 1]], depot: [[T[0], null]] }, ref_AAA: { ab: "2026-10", score: [85, 40, 41, 42].slice(0, bis + 1), wenden: [], depot: [[T[0], T[1]]] }, ref_TSLA: { ab: "2026-10", score: [70, 88, 60, 61].slice(0, bis + 1), wenden: [], depot: [[T[1], T[2]]] } } });
test("Euro: jeder Monat mit dem EZB-Kurs umgerechnet; Kurs vom letzten Handelstag davor", () => {
  assert.equal(kursAm(usd, "2026-12-31"), 1); assert.throws(() => kursAm(usd, "2020-01-01"));
  const e = bauen(roh(2), usd, N); assert.equal(e.schemaVersion, SCHEMA); assert.deepEqual(e.rueckrechnung.depot, [10000, 13750, 15125]); assert.deepEqual(e.rueckrechnung.sp500, [10000, 12750, 13005]); assert.equal(e.live, null);
  assert.deepEqual(e.bestand, [["NVDA", 92, "2026-10-30"]]); assert.deepEqual(e.wechsel[1], { datum: "2026-11-30", rein: [["TSLA", 88]], raus: [["AAA", 40, "bericht"]] }); assert.equal(e.wechsel[0].raus[0][2], "kurs");
});
test("Rückrechnung endet am 31.12.2026, danach zählt der Live-Teil getrennt; Lücken und falscher Bestand brechen ab", () => {
  const e = bauen(roh(3), usd, N); assert.equal(e.rueckrechnung.bis, "2026-12-31"); assert.deepEqual({ ...e.live, verlauf: null }, { von: "2026-12-31", bis: "2027-01-29", depot: 10, sp500: 2, verlauf: null });
  const l = roh(3); l.kurve.splice(1, 1); assert.throws(() => bauen(l, usd, N), /Luecke/); const f = roh(2); f.firmen.ref_NVDA.depot[0][1] = T[2]; assert.throws(() => bauen(f, usd, N), /Bestand/);
});
test("Die zehn besten: eigene Kurve und eigener Bestand auf denselben Stichtagen; Fehler brechen ab", () => {
  const z = (bis) => ({ kurve: T.slice(0, bis).map((t, i) => [t, T[i + 1], 0.2, 0.05, 0.02, 1]), wechsel: [[T[0], ["ref_NVDA"], []], [T[bis], [], []]] }), d = { ...roh(2), zehn: z(2) }, e = bauen(d, usd, N);
  assert.deepEqual(e.zehn.depot, [10000, 15000, 18000]); assert.deepEqual(e.zehn.bestand, [["NVDA", 92, "2026-10-30"]]); assert.equal(e.zehn.live, null); assert.equal(e.zehn.jahreVorn, 1); assert.equal(bauen(roh(2), usd, N).zehn, null);
  assert.equal(bauen({ ...roh(3), zehn: z(3) }, usd, N).zehn.live, 20); assert.throws(() => bauen({ ...roh(2), zehn: z(3) }, usd, N), /Stichtage/);
  const h = P.render(P.collect({ bericht: e }), "#/bericht"); for (const x of ["Nur die 10 besten", "Der Preis dafür", "nicht bestanden", "Die 10 heute", "Alle Tests offen", "Keine dieser Varianten hat die strenge Prüfung bestanden", "Top 10", "erst einen Monat später"]) assert.ok(h.includes(x), x); assert.doesNotMatch(h, /undefined|NaN/);
});
test("Veröffentlichte Monate bleiben stehen: ein neuer Lauf hängt nur an, auch im Live-Teil und bei den zehn besten", () => {
  const z = (bis, x) => ({ kurve: T.slice(0, bis).map((t, i) => [t, T[i + 1], x, 0.05, 0.02, 1]), wechsel: [[T[0], ["ref_NVDA"], []], [T[bis], [], []]] }), alt = bauen({ ...roh(2), zehn: z(2, 0.2) }, usd, N), R = alt.rueckrechnung;
  for (const o of [R, R, R, alt.zehn].map((o, i) => [o, ["tage", "depot", "sp500", "depot"][i]])) o[0][o[1]] = o[0][o[1]].slice(0, 2); // nur der erste Monat war veroeffentlicht
  const d = { ...roh(3), zehn: z(3, 0.5) }; d.kurve = d.kurve.map((k) => [k[0], k[1], 0.3, 0.05, 0.1, 2]);
  const e = bauen(d, usd, N, alt); assert.deepEqual(e.rueckrechnung.depot, [10000, 13750, 17875]); assert.equal(e.rueckrechnung.sp500[1], alt.rueckrechnung.sp500[1]); assert.deepEqual(e.zehn.depot, [10000, 15000, 22500]);
  assert.deepEqual(e.live.verlauf, { tage: [T[3]], depot: [23238], sp500: [Math.round(12750 * 1.21)], zehn: [33750] }); const f = bauen(roh(3), usd, N, e); assert.deepEqual([f.rueckrechnung, f.live.depot, f.live.verlauf.depot].slice(1), [30, [23238]]); assert.deepEqual(f.rueckrechnung.depot, e.rueckrechnung.depot);
  assert.throws(() => bauen(roh(2), usd, N, e), /Stichtage/);
});
test("Alle Tests: jede Zeile mit Endwert, Rendite und Rückgang; Grundregel passt zum Musterdepot", () => {
  const t = JSON.parse(readFileSync(new URL("products/portfolios/producer/bericht-tests.json", root), "utf8")); assert.ok(t.gruppen.reduce((n, g) => n + g.zeilen.length, 0) >= 36); assert.ok(t.gruppen.every((g) => g.zeilen.every(([n, w, j, r]) => n && w > 0 && Number.isFinite(j) && r < 0))); assert.ok(t.gruppen.some((g) => g.zeilen.some((z) => z[1] < t.grundregel.endwert)));
});
test("Seite: Pflichtangaben, Gegenüberstellung, neutrale Worte; ohne Datei bleibt die Übersicht heil", () => {
  const f = new URL("portfolios/data/bericht-kurs-v1.json", root), alle = [bauen(roh(3), usd, N), ...(existsSync(f) ? [JSON.parse(readFileSync(f, "utf8"))] : [])];
  for (const d of alle) {
    assert.ok(B.valid(d)); const all = P.collect({ bericht: d }), h = P.render(all, "#/bericht");
    for (const x of ["Rechenmodell", "Rückrechnung", "Forschung, nicht zertifiziert", "statistisch nicht gesichert", "S&amp;P 500", "Kosten je Trade", "delistete", "Alle Tests offen", d.live ? "Live seit Januar 2027" : "Live ab Januar 2027"]) assert.ok(h.includes(x), x);
    assert.doesNotMatch(h, /undefined|NaN|\bkauf(en|t|e)?\b|verkauf(en|t|e)\b|schlägt den|signal/i); assert.match(P.render(all, "#/"), /Bilanz-Depot/);
  }
  assert.doesNotMatch(P.render(P.collect({}), "#/"), /Bilanz-Depot/);
});
if (existsSync(new URL("portfolios/data/bericht-kurs-v1.json", root))) test("Ausgelieferte Datei: Verlauf, Bestand und Wechsel passen zusammen", () => {
  const d = JSON.parse(readFileSync(new URL("portfolios/data/bericht-kurs-v1.json", root), "utf8")), R = d.rueckrechnung; assert.equal(d.schemaVersion, SCHEMA); assert.equal(R.tage[0], "2013-01-31"); assert.ok(R.bis <= d.liveAb && R.monate === R.tage.length - 1 && R.monate >= 160);
  assert.ok(d.bestand.length > 30 && d.bestand.every(([t, s]) => t && s >= 50)); assert.ok(d.wechsel[0].datum === d.asOf && d.wechsel[0].rein.every(([t]) => d.bestand.some((x) => x[0] === t)) && d.wechsel[0].raus.every(([t]) => !d.bestand.some((x) => x[0] === t)));
});
