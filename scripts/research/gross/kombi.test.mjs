import test from "node:test";
import assert from "node:assert/strict";
import { vorhersage, depot, pruefen, REGELN, VERSUCHE, haerte, mitlaufStand, mitlaufAuswertung, faelle, laufen, LAUFEN, produkt, begruender } from "./kombi.mjs";
import { pruefen as wenige } from "./wenige.mjs";
import { zufall } from "./suche.mjs";
/* Kunstwelt: hinweis (Bericht) verraet das Wachstum in 12 Monaten; verdient wird nur, wenn der Kurs schon mitdreht (rs3, rs6 oben). */
function welt(wirkung) {
  const z = zufall(9), S = 240, spalten = ["ttmUmsatz1", "ttmOp1", "umsatzSchub", "rs3", "rs6", "reaktion", "geschaeftVorKurs1", "lowVol"], K = spalten.length, M = 120, P = [], R = [], Sx = [], monate = [];
  const g = Array.from({ length: S }, () => { let x = z(); return Array.from({ length: M + 12 }, (_, e) => (e % 12 ? x : (x = z()))); }), k = Array.from({ length: S }, () => { let x = z(); return Array.from({ length: M }, (_, e) => (e % 6 ? x : (x = z()))); });
  for (let e = 0; e < M; e++) { monate.push({ date: `${2012 + Math.floor(e / 12)}-${String((e % 12) + 1).padStart(2, "0")}-28`, n: S, spy: [0, 0, 0, 0, 0] }); for (let s = 0; s < S; s++) { P.push(g[s][e], g[s][e], g[s][e + 12], k[s][e], k[s][e], z(), z(), z()); R.push(wirkung * (g[s][e + 12] >= 0.7 && k[s][e] >= 0.5 ? 1 : 0) + (z() - 0.5) * 0.1, NaN, NaN, NaN, NaN); Sx.push(s); } }
  const N = M * S; return { meta: { N, K, spalten, stetig: spalten, flaggen: [], horizonte: [1, 3, 6, 12, 24], monate, ids: Array.from({ length: S }, (_, i) => "t" + i) }, P: Float32Array.from(P), R: Float32Array.from(R), S: Int32Array.from(Sx), rang: Int32Array.from({ length: N }, (_, i) => (i % 2 ? 500 : 1500)), bps: new Float32Array(N).fill(5) };
}
const o = { baeume: 10, ab: 2015, minLern: 1000 };
test("Bericht plus Kurs wird gefunden und schlaegt den Kurs allein; ohne Zusammenhang besteht nichts", () => {
  const t = welt(0.03), r = pruefen(t, vorhersage(t, o)), a = r.find((x) => x.regel.startsWith("L1")); assert.equal(r.length, VERSUCHE);
  assert.ok(a.bestanden, JSON.stringify(a).slice(0, 600)); assert.ok(a.gegenKursAllein.jahr > 0.05 && a.gegenBerichtAllein.jahr > 0.05);
  const n = welt(0); assert.ok(pruefen(n, vorhersage(n, o)).every((x) => !x.bestanden));
});
test("Vorhersage nur mit frueher Bekanntem: spaetere Zeilen aendern sie nicht", () => {
  const t = welt(0.03), a = vorhersage(t, o), u = welt(0.03), ab = 240 * 48; for (let i = ab * u.meta.K; i < u.P.length; i++) u.P[i] = 0.5; const b = vorhersage(u, o);
  assert.ok(a.slice(0, 240 * 36).every((x) => x !== x)); assert.deepEqual(a.slice(0, ab), b.slice(0, ab)); assert.ok(a[ab] === a[ab]);
});
test("Verkauf bei kippendem Kurs oder schwacher Vorhersage; Kosten je Wechsel", () => {
  const t = welt(0), rang = new Float32Array(t.meta.N).fill(0.9), d = depot(t, rang, REGELN["L1 Kurs dreht mit"], "beides", [1, 1000]); assert.ok(d.every((x) => x.titel >= 10 && x.titel < 120));
  const still = depot(t, rang, null, "bericht", [1, 1000]); assert.equal(still[5].titel, 120); assert.equal(still[5].wechsel, 0); assert.ok(still[0].wechsel > 0); assert.ok(d.slice(1).some((x) => x.wechsel > 0));
  rang.fill(0.4, 240 * 10); assert.equal(depot(t, rang, null, "bericht", [1, 1000])[10], null);
});
test("Haerteprobe: echter Zusammenhang haelt, Zufall nicht; Verzug, Obergrenze und Branche", () => {
  const t = welt(0.03); t.meta.sic = Array.from({ length: 240 }, (_, i) => (i % 3 ? "7372" : "2834")); const v = vorhersage(t, o), h = haerte(t, [v, v, v, v], { zufaelle: 39 });
  assert.ok(h.zufall.p < 0.05 && h.nachbarn.length === 27 && h.punkte.dreifacheKosten && h.punkte.eigeneBranche && h.punkte.andereSaat, JSON.stringify(h).slice(0, 900));
  const u = welt(0); u.meta.sic = t.meta.sic; const w = vorhersage(u, o); assert.ok(!haerte(u, [w, w, w, w], { zufaelle: 39 }).bestanden);
  const rang = new Float32Array(t.meta.N).fill(0.9), L = REGELN["L1 Kurs dreht mit"], a = depot(t, rang, L, "beides", [1, 1000]), b = depot(t, rang, L, "beides", [1, 1000], { verzug: 1 }), c = depot(t, rang, null, "bericht", [1, 1000], { hoechstens: 25 });
  assert.equal(b[0], null); assert.equal(b[5].titel, a[4].titel); assert.equal(c[3].titel, 25);
});
test("Mitlauf: Liste zum offenen Monat, Frist, Auswertung erst mit Renditen und nur gueltige Listen", () => {
  const t = welt(0.03), n = 240, letzt = t.meta.monate.length - 1; for (let i = letzt * n; i < (letzt + 1) * n; i++) t.R[i * 5] = NaN; t.meta.monate[letzt].spy = [null, null, null, null, null];
  const v = vorhersage(t, o), s = mitlaufStand(t, v, "2022-01-05"); assert.equal(s.stichtag, "2021-12-28"); assert.ok(s.gueltig && s.halten.length > 10 && s.neu.every((x) => s.halten.includes(x))); assert.equal(mitlaufStand(t, v, "2022-01-20").gueltig, false);
  assert.deepEqual(mitlaufAuswertung(t, [s]), []); const frueh = { ...s, stichtag: "2021-10-28" }, e = mitlaufAuswertung(t, [frueh, { ...s, stichtag: "2021-11-28", gueltig: false }]); assert.equal(e.length, 1); assert.ok(e[0].titel === s.halten.length && Number.isFinite(e[0].netto) && Number.isFinite(e[0].gleichSchwankend));
});
test("Fallstudie: Abschnitte, Spruenge und Gegenrechnung", () => {
  const t = welt(0.03), H = 5; for (let i = 0; i < t.meta.N; i++) { const e = Math.floor(i / 240), s = i % 240; if (e + 24 >= 120) continue; let g = 1; for (let q = e; q < e + 24; q++) g *= 1 + t.R[(q * 240 + s) * H]; t.R[i * H + 4] = g - 1; }
  const f = faelle(t, vorhersage(t, o), ["t1", "gibtesnicht"]); assert.ok(f.einzeln[1].fehlt); const a = f.einzeln[0]; assert.ok(a.kaeufe.every((x) => x.verkauf === null || x.kauf < x.verkauf));
  assert.ok(Math.abs(a.kaeufe.reduce((g, x) => g * (1 + x.rendite), 1) - 1 - a.mitRegel) < 1e-6); assert.ok(f.alleTitel.anzahl > 100 && f.sprung.anzahl >= 0 && f.sprung.gekauft <= 1);
});
test("Gewinner laufen lassen: haelt laenger als L1 und verkauft bei schwachem Bericht", () => {
  const t = welt(0.03), e = laufen(t, vorhersage(t, o)); assert.equal(e.length, 2); assert.ok(e[1].titelImMittel >= e[0].titelImMittel && e.every((x) => Number.isFinite(x.gegenL1.jahr)));
  const P1 = LAUFEN["P1 starker Bericht haelt"], schwach = () => 0; assert.equal(P1.raus(0.9, schwach), false); assert.equal(P1.raus(0.7, schwach), true); assert.equal(P1.raus(0.4, () => 1), true); assert.equal(LAUFEN["P2 nur der Bericht verkauft"].raus(0.7, schwach), false);
});
test("Berichts-Score: Stufen folgen dem spaeteren Wachstum, Wenden erkannt, ohne Zusammenhang nicht bestanden", () => {
  const t = welt(0.03), v = vorhersage(t, o), p = produkt(t, v, [1, 1500]); assert.ok(p.test.bestanden, JSON.stringify(p.test).slice(0, 700));
  const f = Object.values(p.firmen); assert.equal(f.length, 240); assert.ok(f.every((x) => x.score.every((y) => y === null || (y >= 0 && y <= 100)))); assert.ok(f.some((x) => x.wenden.length) && f.some((x) => x.depot.length)); assert.ok(p.kurve.length > 12 && p.kurve[0].length === 6);
  /* Musterdepot: Aufnahmen und Abgaben fuehren genau zum Bestand; Abschnitte [von, bis] mit offenem Ende. */
  const h = new Set(); for (const [, rein, raus] of p.wechsel) { for (const x of raus) assert.ok(h.delete(x)); for (const x of rein) { assert.ok(!h.has(x)); h.add(x); } }
  assert.equal(p.wechsel.at(-1)[0], p.stand); assert.deepEqual([...h].sort(), Object.entries(p.firmen).filter(([, x]) => x.depot.length && x.depot.at(-1)[1] === null).map(([k]) => k).sort()); assert.ok(f.every((x) => x.depot.every(([a, b]) => b === null || a < b)));
  const z = zufall(3), n = produkt(t, v.map((x) => (x === x ? z() : x)), [1, 1500]); assert.ok(!n.test.bestanden);
});
test("Folgetest V: eine Gruppe ohne Zusammenhang bekommt keinen Score, die andere behaelt ihn", () => {
  const t = welt(0.03), v = vorhersage(t, o), z = zufall(5), g = Array.from({ length: 240 }, (_, i) => (i < 60 ? "B" : i < 120 ? "J" : null)); t.meta.gruppe = g;
  const p = produkt(t, v.map((x, i) => (x === x && g[t.S[i]] === "J" ? z() * 2 - 0.5 : x)), [1, 1500]); assert.ok(p.gruppen.B.bestanden, JSON.stringify(p.gruppen.B).slice(0, 500)); assert.ok(!p.gruppen.J.bestanden);
  assert.ok(p.firmen.t3 && !p.firmen.t63 && p.firmen.t200);
});
test("Gruende je Bericht: nur bei neuer Meldung, Thema mit Wirkung vorn, Vorhersage bleibt gleich", () => {
  const t = welt(0.03), M = t.meta.monate.length; t.meta.stetig = ["alterMeldung", "umsatz"]; t.roh = new Float32Array(t.meta.N * 2);
  t.meta.monate.forEach((m, e) => { for (let s = 0; s < 240; s++) { t.roh[(e * 240 + s) * 2] = (e % 3) * 30 + 5; t.roh[(e * 240 + s) * 2 + 1] = 0.25; } });
  const g = begruender(t), a = vorhersage(t, { ...o, mitModell: g.schritt }), b = vorhersage(t, o); assert.deepEqual(a, b);
  const l = [...g.berichte.values()]; assert.ok(l.length > 100); const x = l.flat(); assert.ok(x.every(([d, m, , w]) => d < m + "-29" && +m.slice(5) % 3 === 1 && w[0] === 0.25)); assert.ok(x.length < 240 * M / 2);
  const mittel = (k) => x.reduce((q, y) => q + Math.abs(y[2][k] || 0), 0) / x.length; assert.ok(mittel("umsatz") > 5 && mittel("umsatz") > mittel("gewinn") * 1.5, mittel("umsatz") + " " + mittel("gewinn"));
  const p = produkt(t, a, [1, 1000], g.berichte); assert.ok(Object.values(p.firmen).some((f) => f.berichte?.length > 5));
});

test("Weniger Aktien: Obergrenze haelt, Plaetze lassen Gehaltenes stehen, Grundregel unveraendert", () => {
  const t = welt(0.03), v = vorhersage(t, o), e = wenige(t, v); assert.equal(e.ergebnis.length, 8); assert.ok(e.basis.titel > 10);
  for (const x of e.ergebnis) assert.ok(x.titel <= +x.name.match(/\d+/)[0] && Number.isFinite(x.jahr) && x.reihe.length === x.monate, x.name);
  const h = new Set(); for (const [, rein, raus] of e.zehn.wechsel) { for (const x of raus) assert.ok(h.delete(x)); for (const x of rein) h.add(x); assert.ok(h.size <= 10); } assert.equal(h.size, 10); assert.equal(e.zehn.kurve.length, t.meta.monate.length - 36);
  assert.equal(Object.keys(e.kurs).length, 240); assert.deepEqual([...new Set(Object.values(e.kurs))].sort(), [-1, 0, 1]); assert.equal(e.nachbarn.length, 6);
  assert.ok(e.ergebnis[1].neuJeJahr < e.ergebnis[0].neuJeJahr, "Plaetze wechseln seltener");
});
