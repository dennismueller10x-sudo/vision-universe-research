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
        const s = await lsxHistory(http, l.id);
        out[isin] = { id: l.id, name: l.name, wkn: l.wkn, kat: l.kategorie, perf: s.length > 1 ? perf(s) : null, reihe: weekly(s) };
      } catch (e) { fehler++; out[isin] = { fehler: e.message }; }
      if (++n % 100 === 0) { writeFileSync(file, JSON.stringify(out)); console.log(n, "von", todo.length, "Fehler", fehler); }
    }
  }));
  writeFileSync(file, JSON.stringify(out));
  console.log("fertig", Object.keys(out).length, "Fehler", fehler);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
