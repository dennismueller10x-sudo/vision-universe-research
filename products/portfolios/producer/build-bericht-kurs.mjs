#!/usr/bin/env node
/* Musterdepot „Bilanz-Depot“ (Regel L1, scripts/research/gross/PROTOKOLL.md) fuer /portfolios/#/bericht. Forschung, nicht zertifiziert.
   Eingabe: Ergebnis von scripts/research/gross/kombi.mjs --produkt=1 und die EZB-Tageskurse. Alle Betraege in Euro (Owner, 28.12.2026).
   Rueckrechnung bis LIVE_AB, danach getrennt der Live-Teil; keine Kursreihen, nur Depotwerte je Monatsende.
   Veroeffentlichte Monatswerte bleiben stehen: Jeder Lauf haengt nur die neuen Monate an (nachgereichte SEC-Zahlen verschieben sonst die ganze
   Vergangenheit). --neu=1 rechnet alles neu; nur nach einer Aenderung der Methode und mit Owner-Freigabe.
   Aufruf: node products/portfolios/producer/build-bericht-kurs.mjs --ein=kombi.json --ecb=eurofxref-hist.xml [--out=portfolios/data/bericht-kurs-v1.json] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { parseEcbHist } from "../../../scripts/vorsorge/lib/performance.mjs";
const { securityIdForTicker } = createRequire(import.meta.url)("../../../core/identity.js");
export const SCHEMA = "bericht-kurs-1.0.0", LIVE_AB = "2026-12-31", START = 10000, NAMEN = Object.freeze(["PLTR", "NVDA", "TSLA"]), MONATE_LISTE = 6;
/* Alle uebrigen Tests (build-bericht-tests.mjs), abgeschlossene Studien mit festem Zeitraum. */
const { schema: _t, quelle: _r, ...TESTS } = JSON.parse(fs.readFileSync(new URL("./bericht-tests.json", import.meta.url), "utf8"));
const r1 = (x) => Math.round(x * 1000) / 10;
/** Dollar je Euro am Tag oder am letzten Handelstag davor. */
export function kursAm(reihe, tag) { let a = 0, b = reihe.length; while (a < b) { const c = (a + b) >> 1; if (reihe[c][0] <= tag) a = c + 1; else b = c; } if (!a) throw new Error("Kein EZB-Kurs vor " + tag); return reihe[a - 1][1]; }
function bahn(w) { let h = w[0], t = 0; for (const x of w) { h = Math.max(h, x); t = Math.min(t, x / h - 1); } return { jahr: r1((w.at(-1) / w[0]) ** (12 / (w.length - 1)) - 1), rueck: r1(t) }; }
/** Bereits veroeffentlichte Monatswerte in Euro: {tage, depot, sp500, zehn}. */
export function veroeffentlicht(e) {
  if (!e) return null; const R = e.rueckrechnung, V = e.live?.verlauf; if (e.live && !V) throw new Error("Musterdepot: Live-Verlauf fehlt");
  const zu = (a, b) => (a && (!V || b) ? [...a, ...(V ? b : [])] : null); return { tage: zu(R.tage, V?.tage), depot: zu(R.depot, V?.depot), sp500: zu(R.sp500, V?.sp500), zehn: zu(e.zehn?.depot, V?.zehn) };
}
export function bauen(d, usd, tickerVon, bisher = null) {
  if (d.schema !== "vu-berichts-score-1" || !Array.isArray(d.wechsel) || !d.kurve?.length) throw new Error("Musterdepot: Eingabe fehlt");
  const K = d.kurve.filter((k) => k[1] && k.slice(2, 5).every(Number.isFinite)), F = veroeffentlicht(bisher), kette = (Z, ix, fest) => { const o = fest ? [...fest] : [START]; for (const k of Z.slice(o.length - 1)) o.push(o.at(-1) * (1 + k[ix]) * kursAm(usd, k[0]) / kursAm(usd, k[1])); return o; };
  K.forEach((k, i) => { if (i && K[i - 1][1] !== k[0]) throw new Error("Musterdepot: Luecke in der Kurve bei " + k[0]); });
  if (F && (F.tage.length > K.length + 1 || F.tage.some((t, i) => t !== (i ? K[i - 1][1] : K[0][0])))) throw new Error("Musterdepot: Stichtage passen nicht zum veroeffentlichten Verlauf");
  const T = [K[0][0], ...K.map((k) => k[1])], A = kette(K, 2, F?.depot), S = kette(K, 4, F?.sp500), n = T.filter((t) => t <= LIVE_AB).length, a = A.slice(0, n), s = S.slice(0, n), tage = T.slice(0, n);
  const jahre = [...new Set(tage.map((t) => t.slice(0, 4)))].map((y) => { const i = tage.findIndex((t) => t.startsWith(y)), e = tage.findLastIndex((t) => t.startsWith(y)), v = Math.max(0, i - 1); return [+y, Math.round((a[e] / a[v] - 1) * 100), Math.round((s[e] / s[v] - 1) * 100), a[e] / a[v] > s[e] / s[v]]; });
  const id = (x) => { const t = tickerVon.get(x); if (!t) throw new Error("Kein Kuerzel zu " + x); return t; }, L = d.wechsel.at(-1)[0]; if (L !== d.stand) throw new Error("Musterdepot: letzter Bestand passt nicht zum Stand");
  const am = (f, tag) => { if (!f) return null; const [y, m] = f.ab.split("-").map(Number), [Y, M] = tag.split("-").map(Number); return f.score[(Y - y) * 12 + M - m] ?? null; };
  const bestand = Object.entries(d.firmen).filter(([, f]) => f.depot.at(-1)?.[1] === null).map(([k, f]) => [id(k), am(f, L), f.depot.at(-1)[0]]).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
  const zahl = d.wechsel.reduce((m, w) => m + w[1].length - w[2].length, 0); if (zahl !== bestand.length) throw new Error("Musterdepot: Bestand " + bestand.length + " gegen Wechsel " + zahl);
  const wechsel = d.wechsel.slice(-MONATE_LISTE).reverse().map(([tag, rein, raus]) => ({ datum: tag, rein: rein.map((x) => [id(x), am(d.firmen[x], tag)]), raus: raus.map((x) => { const p = am(d.firmen[x], tag); return [id(x), p, p === null ? "ohne" : p < 50 ? "bericht" : "kurs"]; }) }));
  const ab = d.wechsel.slice(-3).map((w) => w[0].slice(0, 7))[0], gedreht = Object.entries(d.firmen).flatMap(([k, f]) => f.wenden.filter((w) => w[0] >= ab).map((w) => [id(k), w[0], w[1], am(f, L)])).filter((x) => x[3] !== null).sort((x, y) => (x[1] < y[1] ? 1 : x[1] > y[1] ? -1 : y[3] - x[3]));
  const namen = NAMEN.map((t) => { const f = d.firmen[securityIdForTicker(t)]; if (!f) return null; const i = f.score.findIndex((x) => x !== null && x >= 80), [y, m] = f.ab.split("-").map(Number), e = i < 0 ? null : new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7); return { ticker: t, score: am(f, L), stark: e, zeiten: f.depot }; }).filter(Boolean);
  const live = T.length > n ? { von: T[n - 1], bis: T.at(-1), depot: r1(A.at(-1) / A[n - 1] - 1), sp500: r1(S.at(-1) / S[n - 1] - 1), verlauf: { tage: T.slice(n), depot: A.slice(n).map(Math.round), sp500: S.slice(n).map(Math.round) } } : null, da = d.wechsel.filter((w) => w[0] < tage.at(-1)), jj = (n - 1) / 12;
  /* Die zehn hoechsten Scores aus derselben Regel (Folgetest U): eigene Kurve, eigener Bestand, gleiche Stichtage. */
  let zehn = null;
  if (d.zehn) {
    const Z = d.zehn.kurve.filter((k) => k[1] && Number.isFinite(k[2])); if (Z.length !== K.length || Z.some((k, i) => k[0] !== K[i][0] || k[1] !== K[i][1])) throw new Error("Zehn: Stichtage passen nicht"); if (d.zehn.wechsel.at(-1)[0] !== L) throw new Error("Zehn: Bestand passt nicht zum Stand");
    const w = kette(Z, 2, F?.zehn); if (live) live.verlauf.zehn = w.slice(n).map(Math.round); const b = w.slice(0, n), seit = new Map(); for (const [tag, rein, raus] of d.zehn.wechsel) { for (const x of raus) seit.delete(x); for (const x of rein) seit.set(x, tag); } if (seit.size > 10) throw new Error("Zehn: zu viele Aktien");
    const jz = jahre.map(([y]) => { const i = tage.findIndex((t) => t.startsWith(String(y))), e = tage.findLastIndex((t) => t.startsWith(String(y))); return b[e] / b[Math.max(0, i - 1)]; }), js = jahre.map(([y]) => { const i = tage.findIndex((t) => t.startsWith(String(y))), e = tage.findLastIndex((t) => t.startsWith(String(y))); return s[e] / s[Math.max(0, i - 1)]; }), l = d.zehn.wechsel.at(-1);
    zehn = { depot: b.map(Math.round), kennzahlen: bahn(b), jahreVorn: jz.filter((x, i) => x > js[i]).length, jahre: jz.map((x) => Math.round((x - 1) * 100)), aufnahmenJeJahr: Math.round(d.zehn.wechsel.filter((x) => x[0] < tage.at(-1)).slice(1).reduce((q, x) => q + x[1].length, 0) / jj), bestand: [...seit].map(([x, tag]) => [id(x), d.firmen[x] ? am(d.firmen[x], L) : null, tag]).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0) || (x[0] < y[0] ? -1 : 1)), raus: l[2].map(id).sort(), live: T.length > n ? r1(w.at(-1) / w[n - 1] - 1) : null };
  }
  return { schemaVersion: SCHEMA, label: "Rechenmodell, kein echtes Geld", research: "Forschung, nicht zertifiziert", recommendation: false, asOf: L, waehrung: "EUR", liveAb: LIVE_AB, startwert: START,
    rueckrechnung: { von: tage[0], bis: tage.at(-1), monate: n - 1, tage, depot: a.map(Math.round), sp500: s.map(Math.round), kennzahlen: { depot: bahn(a), sp500: bahn(s), jahreVorn: jahre.filter((x) => x[3]).length, jahre: jahre.length, titel: Math.round(K.slice(0, n - 1).reduce((q, k) => q + k[5], 0) / (n - 1)), aufnahmenJeJahr: Math.round(da.slice(1).reduce((q, w) => q + w[1].length, 0) / jj) }, jahre: jahre.map((x) => x.slice(0, 3)) },
    live, bestand, wechsel, gedreht, namen, zehn, tests: TESTS };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, v) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3) || v, d = JSON.parse(fs.readFileSync(arg("ein"), "utf8")), usd = [...parseEcbHist(fs.readFileSync(arg("ecb"), "utf8")).get("USD")].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const zlib = await import("node:zlib"), liste = JSON.parse(zlib.gunzipSync(fs.readFileSync("quant/data/product/universe-list-v1.json.gz"))).entries, map = new Map(Object.keys(d.firmen).map((k) => [k, k.replace(/^ref_/, "")])); for (const e of liste) map.set(securityIdForTicker(e.s), e.s);
  /* --zehn=wenige.json: die zehn besten aus einem eigenen Lauf zum selben Stand, wenn die Eingabe sie noch nicht enthaelt. */
  if (!d.zehn && arg("zehn")) d.zehn = JSON.parse(fs.readFileSync(arg("zehn"), "utf8")).zehn;
  for (const [x] of [...(d.zehn?.wechsel || [])].flatMap(([, a, b]) => [...a, ...b].map((y) => [y]))) if (!map.has(x)) map.set(x, x.replace(/^ref_/, ""));
  for (const [, rein, raus] of d.wechsel.slice(-MONATE_LISTE)) for (const x of [...rein, ...raus]) if (!map.has(x)) map.set(x, x.replace(/^ref_/, ""));
  const out = arg("out", "portfolios/data/bericht-kurs-v1.json"), bisher = arg("neu") !== "1" && fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")) : null, e = bauen(d, usd, map, bisher); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, JSON.stringify(e) + "\n");
  console.log(`Musterdepot: ${e.bestand.length} Aktien, Stand ${e.asOf}, ${e.rueckrechnung.monate} Monate, ${e.rueckrechnung.depot.at(-1)} EUR gegen ${e.rueckrechnung.sp500.at(-1)} EUR`);
}
