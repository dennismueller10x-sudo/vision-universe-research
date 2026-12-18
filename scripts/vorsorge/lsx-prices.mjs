#!/usr/bin/env node
/* Vorsorge · Tageskurse aller ETFs an der LS Exchange (Handelsplatz von Trade Republic).

   Quelle: oeffentliche Chart-Daten der LS-Webseite (ls-tc.de), Mittelkurs in Euro ab
   Handelsbeginn an der LS Exchange (fruehestens 2020). Owner 18.12.2026: Nutzung mit
   geringem Risiko akzeptiert; behutsam abfragen (Abstand je Anfrage).

   Das ist eine Kursreihe, keine NAV-Gesamtrendite: Ausschuettungen sind bei
   ausschuettenden ETFs nicht enthalten. Wo der Anbieter eine NAV-Reihe liefert, hat
   diese Vorrang (etf-collector).

   Aufruf: node scripts/vorsorge/lsx-prices.mjs --universe <universe.json> --out <dir>
           [--isins A,B] [--spacing-ms 400] [--workers 1..3] [--limit N] [--resume true]
   Ausgabe: <dir>/kurse.json { isin: { id, name, perf, reihe:[[datum, kurs]] (Wochenwerte) } }
*/
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { performance as perf } from "./lib/performance.mjs";
import { makeHttp } from "./lib/issuers.mjs";

const BASE = "https://www.ls-tc.de/_rpc/json";

export async function lsxLookup(http, isin) {
  const hits = await http.req(`${BASE}/.lstc/instrument/search/main?q=${isin}&localeId=2`);
  const h = (hits || []).find((x) => x.isin === isin);
  return h ? { id: h.instrumentId || h.id, name: h.displayname, wkn: h.wkn || null, kategorie: h.categorySymbol } : null;
}

export async function lsxHistory(http, id) {
  const d = await http.req(`${BASE}/instrument/chart/dataForInstrument?instrumentId=${id}&marketId=1&quotetype=mid&series=history&type=mountain&localeId=2`);
  const data = d?.series?.history?.data || [];
  return data.filter((p) => p && p[1] > 0).map(([t, v]) => [new Date(t).toISOString().slice(0, 10), +v.toFixed(6)]);
}

/** Aktiensplits der Boersennotiz herausrechnen: ein Sprung auf ein ganzzahliges Verhaeltnis (uebliche Verhaeltnisse 2:1 bis 1000:1, +-12 %)
 *  zwischen zwei Punkten ist ein Split, keine Wertentwicklung. Frueheren Werte werden mit dem Faktor skaliert. */
const SPLITS = [2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 100, 200, 250, 500, 1000];
export function splitBereinigt(series) {
  const s = series.map((p) => [p[0], p[1]]), splits = [];
  for (let i = s.length - 1; i > 0; i--) {
    const r = s[i][1] / s[i - 1][1];
    if (r > 0.55 && r < 1.8) continue;
    const n = r < 1 ? 1 / r : r, k = SPLITS.reduce((b, x) => (Math.abs(n / x - 1) < Math.abs(n / b - 1) ? x : b), 2);
    if (Math.abs(n / k - 1) > 0.12) continue;
    const f = r < 1 ? 1 / k : k;
    for (let j = 0; j < i; j++) s[j][1] = +(s[j][1] * f).toFixed(6);
    splits.push([s[i][0], r < 1 ? k + ":1" : "1:" + k]);
  }
  return { s, splits };
}

/** Wochenwerte (letzter Wert je ISO-Woche) fuer Kurven in der App. */
export function weekly(series) {
  const out = [];
  for (const p of series) {
    const d = new Date(p[0] + "T00:00:00Z"), wk = Math.floor((d.getTime() / 864e5 + 3) / 7);
    if (out.length && out[out.length - 1].wk === wk) out[out.length - 1] = { wk, p }; else out.push({ wk, p });
  }
  return out.map((x) => x.p);
}

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]]] : a), []));
  if (!args.out) throw Error("--out fehlt");
  mkdirSync(args.out, { recursive: true });
  const file = args.out + "/kurse.json";
  let isins = args.isins ? args.isins.split(",") : JSON.parse(readFileSync(args.universe, "utf8")).rows.filter((r) => r.lsx).map((r) => r.isin);
  if (args.limit) isins = isins.slice(0, +args.limit);
  const out = args.resume === "true" && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
  let n = 0, fehler = 0;
  const todo = isins.filter((i) => !out[i]);
  const workers = Math.max(1, Math.min(3, +(args.workers || 1)));
  await Promise.all(Array.from({ length: workers }, async (_, w) => {
    const http = makeHttp({ spacingMs: +(args["spacing-ms"] || 400), timeoutMs: 30000 });
    for (let k = w; k < todo.length; k += workers) {
      const isin = todo[k];
      try {
        const l = await lsxLookup(http, isin);
        if (!l) { out[isin] = { fehlt: true }; continue; }
        const { s, splits } = splitBereinigt(await lsxHistory(http, l.id));
        out[isin] = { id: l.id, name: l.name, wkn: l.wkn, kat: l.kategorie, perf: s.length > 1 ? perf(s) : null, reihe: weekly(s), splits: splits.length ? splits : undefined };
      } catch (e) { fehler++; out[isin] = { fehler: e.message }; }
      if (++n % 100 === 0) { writeFileSync(file, JSON.stringify(out)); console.log(n, "von", todo.length, "Fehler", fehler); }
    }
  }));
  writeFileSync(file, JSON.stringify(out));
  console.log("fertig", Object.keys(out).length, "Fehler", fehler);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
