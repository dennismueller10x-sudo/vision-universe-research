/* Europa-Aktien in Technical und Elliott (Owner-Freigabe 20.12.2026): Tore der Analyse-Eingabe.
   Synthetische Reihen auf dem echten XETR-Regelkalender; keine Produktionsdaten. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const EAI = require("../europe-analysis-input.js");
const Cal = require("../europe-exchange-calendar.js");

const ID = "ref_SAP_DE_XETR";
function sessions(from, to) { return Cal.sessions("XETR", from, to).map((s) => s.date); }
/** Reihe auf allen XETR-Sitzungen, sanfter Trend, ohne Sprung. */
function series(from = "2023-01-02", to = "2024-12-30", opts = {}) {
  const days = sessions(from, to).filter((d) => !(opts.drop || []).includes(d));
  return { securityId: ID, currency: "EUR", quoteUnit: "EUR", points: days.map((d, i) => [d, 100 + i * 0.05 + Math.sin(i / 7)]),
    provenance: { fill: { dates: opts.fill || [] } }, ohlc: opts.ohlc ? { rows: days.map((d, i) => { const c = 100 + i * 0.05 + Math.sin(i / 7); return [d, c, c * 1.01, c * 0.99]; }) } : undefined };
}

test("EAI · Tagesbalken: echte Reihe READY, Schlusskurs-Reihe ohne Hoch/Tief ehrlich closeOnly", () => {
  const r = EAI.daily(series("2022-01-03"), { securityId: ID });
  assert.equal(r.status, "READY");
  assert.equal(r.rows.length, EAI.RULES.dailyBars, "Fenster: die letzten 520 Handelstage");
  assert.equal(r.closeOnly, true);
  assert.ok(r.rows.every((b) => b.open === b.close && b.high === b.close && b.low === b.close && b.volume === null));
  assert.equal(r.missingSessions, 0);
});

test("EAI · Hoch/Tief nur, wenn jeder Tag einen echten Balken hat; ein gefuellter Tag macht das Fenster closeOnly", () => {
  const full = EAI.daily(series(undefined, undefined, { ohlc: true }), { securityId: ID });
  assert.equal(full.closeOnly, false);
  assert.ok(full.rows.every((b) => b.high >= b.close && b.low <= b.close && b.high > b.low));
  const days = sessions("2023-01-02", "2024-12-30");
  const filled = EAI.daily(series(undefined, undefined, { ohlc: true, fill: [days[days.length - 10]] }), { securityId: ID });
  assert.equal(filled.closeOnly, true, "gefuellter Tag: nur Schluss, keine erfundene Spanne");
  assert.equal(filled.fillDays, 1);
});

test("EAI · Tore: gesperrt, zu kurz, fehlende Sitzungen, unbekannte Boerse, ungueltige Reihe", () => {
  assert.equal(EAI.daily(series(), { securityId: ID, blocked: "PRICE_DISCONTINUITY_UNRESOLVED" }).reason, "PUBLICATION_BLOCKED");
  const short = EAI.daily(series("2024-03-01", "2024-12-30"), { securityId: ID });
  assert.equal(short.reason, "INSUFFICIENT_HISTORY");
  assert.match(EAI.explain(short), /Vorhanden: \d+ Handelstage, nötig: 300 Handelstage\./);
  const days = sessions("2023-01-02", "2024-12-30");
  const gaps = EAI.daily(series(undefined, undefined, { drop: days.slice(-30, -25) }), { securityId: ID });
  assert.equal(gaps.reason, "SESSIONS_MISSING", "5 fehlende Sitzungen: nie erfundene Balken");
  assert.equal(gaps.detail.missing, 5);
  assert.match(EAI.explain(gaps), /Es fehlen 5 von 260 Handelstagen \(zulässig: 3\)\./);
  const few = EAI.daily(series(undefined, undefined, { drop: days.slice(-30, -28) }), { securityId: ID });
  assert.equal(few.status, "READY");
  assert.equal(few.missingSessions, 2);
  assert.equal(EAI.daily(series(), { securityId: "ref_SAP_DE_XXXX" }).reason, "CALENDAR_UNAVAILABLE");
  const bad = series(); bad.points[5] = ["2023-02-30", 100];
  assert.equal(EAI.daily(bad, { securityId: ID }).reason, "SERIES_INVALID", "kein 30. Februar");
  const leap = series("2023-06-01", "2024-12-30");
  assert.ok(leap.points.some((p) => p[0] === "2024-02-29"));
  assert.notEqual(EAI.daily(leap, { securityId: ID }).reason, "SERIES_INVALID", "29.02.2024 ist ein gueltiger Tag");
});

test("EAI · ungeklaerter Kurssprung (Split-Signatur) sperrt die Analyse", () => {
  const s = series();
  const k = s.points.length - 100;
  s.points = s.points.map((p, i) => (i >= k ? [p[0], p[1] / 2] : p));
  const r = EAI.daily(s, { securityId: ID });
  assert.equal(r.reason, "UNRESOLVED_PRICE_JUMP");
  assert.match(EAI.explain(r, (d) => d.split("-").reverse().join(".")), /Sprung am \d{2}\.\d{2}\.\d{4} \(Faktor 0,5\d*\)/);
});

test("EAI · Wochenschluesse nur aus vollstaendigen Wochen; Luecken und Laenge gated", () => {
  const long = series("2020-01-02", "2024-12-30");
  const w = EAI.weekly(long, { securityId: ID });
  assert.equal(w.status, "READY");
  assert.ok(w.points.length >= EAI.RULES.weeklyMinWeeks);
  const last = new Map(); sessions("2020-01-02", "2024-12-30").forEach((d) => last.set(EAI.isoWeek(d), d));
  assert.ok(w.points.every((p) => last.get(EAI.isoWeek(p[0])) === p[0]), "jeder Punkt ist die letzte Sitzung seiner Woche");
  /* Letzte Sitzung einer Woche fehlt: diese Woche hat keinen Wochenschluss (kein Ersatz durch den Vortag). */
  const days = sessions("2020-01-02", "2024-12-30"), lastOfWeek = [...last.values()];
  const victim = lastOfWeek[lastOfWeek.length - 20];
  const w2 = EAI.weekly(series("2020-01-02", "2024-12-30", { drop: [victim] }), { securityId: ID });
  assert.equal(w2.status, "READY");
  assert.equal(w2.points.length, w.points.length - 1);
  assert.ok(!w2.points.some((p) => EAI.isoWeek(p[0]) === EAI.isoWeek(victim)));
  const holes = lastOfWeek.slice(-12, -8);
  assert.equal(EAI.weekly(series("2020-01-02", "2024-12-30", { drop: holes }), { securityId: ID }).reason, "SESSIONS_MISSING");
  assert.equal(EAI.weekly(series("2023-06-01", "2024-12-30"), { securityId: ID }).reason, "INSUFFICIENT_HISTORY");
  assert.ok(days.length > 1000);
});

test("EAI · Euro-Umrechnung von Hoch/Tief mit dem Tagesfaktor des Schlusses", () => {
  const s = { points: [["2024-01-02", 100], ["2024-01-03", 200]], ohlc: { rows: [["2024-01-02", 99, 102, 98], ["2024-01-03", 190, 210, 185]] } };
  const eur = [["2024-01-02", 117], ["2024-01-03", 236]];
  const o = EAI.convertOhlc(s, eur);
  assert.deepEqual(o.rows[0].map((v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)), ["2024-01-02", 115.83, 119.34, 114.66]);
  assert.deepEqual(o.rows[1].map((v) => (typeof v === "number" ? Math.round(v * 100) / 100 : v)), ["2024-01-03", 224.2, 247.8, 218.3]);
});

test("EAI · Sperrgrund aus dem Manifest, MIC aus der securityId", () => {
  const m = { publication: { blocked: [{ securityId: "ref_X_DE_XETR", reasonClass: "DELISTED" }] } };
  assert.equal(EAI.blockedReason(m, "ref_X_DE_XETR"), "DELISTED");
  assert.equal(EAI.blockedReason(m, ID), null);
  assert.equal(EAI.micOf(ID), "XETR");
  assert.equal(EAI.micOf("SAP"), null);
  for (const k of Object.keys(EAI.REASON_TEXT)) assert.match(EAI.REASON_TEXT[k], /[a-zäöü]/, k);
});
