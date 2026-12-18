#!/usr/bin/env node
/* Vorsorge · ETF-Sammler (Altersvorsorgedepot, Stufe 3).

   Holt je ETF direkt beim Emittenten (Eigentuemerentscheidung 18.12.2026,
   docs/ETF_DATA_RIGHTS.md Punkt 5):
     - Kennzahlen: TER, Fondsvolumen, Auflage, Replikation (Swap-Markierung), Ertragsverwendung, Waehrung
     - Basisinformationsblatt: Risikoklasse (SRI), laufende Kosten, Transaktionskosten, Haltedauer
     - Bestaende (alle Positionen mit Gewicht, Land, Sektor)
     - NAV-Historie, wo der Emittent sie liefert, und daraus die Wertentwicklung in Euro
       (1T, 1W, 1M, 6M, 1J, 3J, 5J, 10J, 30J, seit Beginn; scripts/vorsorge/lib/performance.mjs)
   Altersvorsorgedepot-faehig: Risikoklasse hoechstens 5 (Gesetz, products/vorsorge/data/funding-rules).

   Umfang:  --scope avd  Fokusliste (Erstattungslisten Trade Republic/Scalable + Vergleich + Themen)
            --scope all  alle Xetra-ETFs der angebundenen Emittenten
   Ausgabe: --private <Pfad>  vollstaendige Daten (Fonds, Bestaende, Wertentwicklung), privat;
                              mit VU_HISTORY_S3_* zusaetzlich unter v1/vorsorge/etf-collector/<Datum>/
            --report <Datei>  Bericht nur mit Anzahlen (Abdeckung je Emittent und Feld), keine Fondswerte.
   Das Repository ist oeffentlich: Wertentwicklung ist eine Owner-Freigabe (CLAUDE.md) und bleibt privat. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { loadXetra, focusSet, issuerOf } from "./marketstack-etf-probe.mjs";
import { ADAPTERS, BRAND_TO_ADAPTER, adapterForName, makeHttp, kidFacts } from "./lib/issuers.mjs";
import { performance, toEur, parseEcbHist } from "./lib/performance.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const COLLECTOR_LIMITS = { spacingMs: 700, maxFunds: 4000, topHoldings: 10, avdMaxSri: 5 };

/** Ein Fondsdatensatz aus Adapter- und KID-Ergebnis (ohne Bestaende). */
export function buildRecord({ isin, xetra, adapter, res, kid, gruppen, perf }) {
  const f = res?.fakten || {};
  const sri = f.sri ?? kid?.sri ?? null;
  const replikation = f.replikation || null;
  const pos = res?.holdings?.positionen || [];
  const summe = pos.reduce((s, p) => s + (p.gewicht || 0), 0);
  return {
    isin, kuerzel: xetra?.mnemonic || null, name: f.name || xetra?.name || null, emittent: adapter, gruppen: gruppen || [],
    ter: f.ter ?? null, laufendeKosten: f.laufendeKosten ?? kid?.laufendeKosten ?? null, transaktionskosten: f.transaktionskosten ?? kid?.transaktionskosten ?? null,
    sri, avdGeeignet: sri == null ? null : sri <= COLLECTOR_LIMITS.avdMaxSri, haltedauerJahre: kid?.haltedauerJahre ?? null,
    auflage: f.auflage || null, xetraErsterHandel: xetra?.firstTradingDate || null, replikation, swap: replikation ? /swap|synth|indirect|indirekt/i.test(replikation) : null,
    ertragsverwendung: f.ertragsverwendung || null, fondsvolumen: f.fondsvolumen ?? null, waehrung: f.waehrung || null, index: f.index || null,
    kidUrl: res?.kidUrl || null, kidStand: kid?.stand || null,
    bestaende: { stand: res?.holdings?.stand || null, anzahl: pos.length, summeGewicht: Math.round(summe * 100) / 100, top: [...pos].sort((a, b) => b.gewicht - a.gewicht).slice(0, COLLECTOR_LIMITS.topHoldings) },
    wertentwicklung: perf || null,
  };
}

/** NAV-Reihe des Emittenten -> Wertentwicklung in Euro. Ausschuettende Fonds mit reinem
    NAV (ohne Ausschuettungen) bekommen einen Hinweis; Gesamtrendite-Reihen nicht. */
export function perfFromNav(res, ecb, quelle) {
  const nav = res?.nav;
  if (!nav?.reihe?.length) return null;
  const cur = nav.waehrung || res.fakten?.waehrung || null;
  const fx = cur && cur !== "EUR" ? ecb?.get(cur) : null;
  const reihe = fx ? toEur(nav.reihe, fx) : nav.reihe;
  const ausschuettend = /dist|aussch|distributing/i.test(String(res.fakten?.ertragsverwendung || ""));
  return {
    quelle: "Emittent " + quelle, art: nav.art,
    waehrung: fx ? "EUR (aus " + cur + ", EZB-Referenzkurs)" : cur === "EUR" ? "EUR" : (cur || "unbekannt") + " (nicht umgerechnet)",
    hinweis: nav.art === "nav" && ausschuettend ? "ohne Ausschuettungen" : null,
    ...performance(reihe),
  };
}

/** Bericht nur mit Anzahlen: Abdeckung je Emittent und je Feld. */
export function coverageReport(records, failures, meta) {
  const fields = ["ter", "laufendeKosten", "transaktionskosten", "sri", "auflage", "replikation", "fondsvolumen", "kidUrl"];
  const per = {};
  for (const r of records) {
    const e = (per[r.emittent] ||= { fonds: 0, mitBestaenden: 0, mitWertentwicklung: 0, avdGeeignet: 0, swap: 0, felder: Object.fromEntries(fields.map((k) => [k, 0])) });
    e.fonds++;
    if (r.bestaende.anzahl > 0) e.mitBestaenden++;
    if (r.wertentwicklung?.zeitraeume?.["1J"] || r.wertentwicklung?.zeitraeume?.seitBeginn) e.mitWertentwicklung++;
    if (r.avdGeeignet) e.avdGeeignet++;
    if (r.swap) e.swap++;
    for (const k of fields) if (r[k] != null) e.felder[k]++;
  }
  const fehlerJeGrund = {};
  for (const f of failures) fehlerJeGrund[f.grund] = (fehlerJeGrund[f.grund] || 0) + 1;
  const gruppen = {};
  for (const r of records) for (const g of r.gruppen) { const x = (gruppen[g] ||= { erfasst: 0, mitBestaenden: 0, mitSri: 0 }); x.erfasst++; if (r.bestaende.anzahl) x.mitBestaenden++; if (r.sri != null) x.mitSri++; }
  return { ...meta, erfasst: records.length, nichtErfasst: failures.length, fehlerJeGrund, jeEmittent: per, jeGruppe: gruppen, nichtErfasstListe: failures.map((f) => ({ isin: f.isin, emittent: f.emittent, grund: f.grund })) };
}

function args(argv) {
  const o = {};
  for (let i = 2; i < argv.length; i++) { const k = argv[i].replace(/^--/, ""); const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true"; o[k] = v; }
  return o;
}

async function main() {
  const a = args(process.argv);
  const scope = a.scope || "avd";
  const only = a.issuers ? a.issuers.split(",") : Object.keys(ADAPTERS);
  const log = (m) => console.log("  " + m);
  const http = makeHttp({ spacingMs: Number(a["spacing-ms"] || COLLECTOR_LIMITS.spacingMs), log });

  const xetra = await loadXetra();
  const byIsin = new Map(xetra.rows.map((r) => [r.isin, r]));
  const lists = JSON.parse(readFileSync(join(ROOT, "products/vorsorge/avd/erstattungslisten.json"), "utf8"));
  const focus = focusSet(lists, xetra.rows);
  let targets = scope === "all" ? xetra.rows.map((r) => r.isin) : [...focus.keys()];
  if (a.isins) targets = a.isins.split(",");
  targets = targets.slice(0, Number(a.limit || COLLECTOR_LIMITS.maxFunds));
  console.log(`Umfang ${scope}: ${targets.length} ETFs`);

  const indexes = {};
  for (const id of only) {
    try { indexes[id] = await ADAPTERS[id].index(http); console.log(`Verzeichnis ${id}: ${indexes[id].size}`); }
    catch (e) { indexes[id] = new Map(); console.log(`Verzeichnis ${id}: Fehler ${e.message}`); }
  }
  const adapterFor = (isin) => {
    for (const id of only) if (indexes[id].has(isin)) return id;
    const brand = BRAND_TO_ADAPTER[issuerOf(byIsin.get(isin)?.name)] || adapterForName(byIsin.get(isin)?.name);
    return brand && only.includes(brand) ? brand : null;
  };

  let ecb = null;
  try { ecb = parseEcbHist(await http.req("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml", { as: "text" })); }
  catch (e) { log("EZB-Kurse nicht geladen: " + e.message); }

  const records = [], failures = [], holdingsAll = {}, navAll = {};
  for (const isin of targets) {
    const id = adapterFor(isin);
    const xr = byIsin.get(isin);
    if (!id) { failures.push({ isin, emittent: issuerOf(xr?.name), grund: "EMITTENT_NICHT_ANGEBUNDEN" }); continue; }
    try {
      let meta = indexes[id].get(isin);
      if (!meta && ADAPTERS[id].resolve) meta = await ADAPTERS[id].resolve(http, isin).catch(() => null);
      const res = await ADAPTERS[id].fund(http, isin, meta || { id: isin });
      let kid = null;
      if (res.kidUrl && (res.fakten?.sri == null || res.fakten?.laufendeKosten == null || a["kid-immer"] === "true")) {
        try { kid = await kidFacts(http, res.kidUrl); } catch (e) { kid = { fehler: e.message }; }
      }
      const perf = perfFromNav(res, ecb, id);
      if (res.nav?.reihe?.length) navAll[isin] = res.nav;
      const rec = buildRecord({ isin, xetra: xr, adapter: id, res, kid, gruppen: focus.get(isin), perf });
      records.push(rec);
      holdingsAll[isin] = res.holdings;
      console.log(`${isin} ${id} pos=${rec.bestaende.anzahl} ter=${rec.ter} sri=${rec.sri} nav=${res.nav?.reihe?.length || 0}`);
    } catch (e) {
      failures.push({ isin, emittent: id, grund: String(e.message).split(":")[0].slice(0, 60) });
      console.log(`${isin} ${id} FEHLER ${e.message}`);
    }
  }

  const today = new Date().toISOString().slice(0, 10);
  if (a.private) {
    const dir = resolve(a.private);
    mkdirSync(dir, { recursive: true });
    const files = { "fonds.json": records, "bestaende.json": holdingsAll, "nav.json": navAll, "nicht-erfasst.json": failures };
    for (const [f, v] of Object.entries(files)) writeFileSync(join(dir, f), JSON.stringify(v));
    if (process.env.VU_HISTORY_S3_BUCKET) {
      const { createS3DriverFromEnv } = await import("../market/storage/s3-driver.mjs");
      const s3 = createS3DriverFromEnv(process.env);
      for (const f of Object.keys(files)) await s3.put(`v1/vorsorge/etf-collector/${today}/${f}.gz`, gzipSync(readFileSync(join(dir, f))), { contentType: "application/gzip" });
      console.log("Privat gespeichert unter v1/vorsorge/etf-collector/" + today + "/");
    }
  }
  if (a.report) {
    const report = coverageReport(records, failures, { schema: "vu-vorsorge-etf-collector-1", erstellt: new Date().toISOString(), forschung: "Forschung, nicht veroeffentlicht", umfang: scope, ziele: targets.length, anfragen: http.count, hinweis: "Nur Anzahlen; Fondswerte, Bestaende und Wertentwicklung liegen privat." });
    mkdirSync(dirname(resolve(a.report)), { recursive: true });
    writeFileSync(resolve(a.report), JSON.stringify(report, null, 1) + "\n");
  }
  console.log(`Erfasst ${records.length}, nicht erfasst ${failures.length}, Anfragen ${http.count}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e?.message || e); process.exit(1); });
