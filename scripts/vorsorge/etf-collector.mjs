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
            --scope all  alle Xetra-ETFs und (mit --universe) alle europaeischen ETFs des ESMA-Universums
                         (Owner 21.12.2026: fehlende Risikoklassen schliessen; auch ETFs nur an LS/gettex)
   Ausgabe: --private <Pfad>  vollstaendige Daten (Fonds, Bestaende, Wertentwicklung), privat;
                              mit VU_HISTORY_S3_* zusaetzlich unter v1/vorsorge/etf-collector/<Datum>/
            --report <Datei>  Bericht nur mit Anzahlen (Abdeckung je Emittent und Feld), keine Fondswerte.
   Das Repository ist oeffentlich: Wertentwicklung ist eine Owner-Freigabe (CLAUDE.md) und bleibt privat. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { loadXetra, focusSet, issuerOf } from "./marketstack-etf-probe.mjs";
import { ADAPTERS as BASE_ADAPTERS, BRAND_TO_ADAPTER, adapterForName, makeHttp, kidFacts } from "./lib/issuers.mjs";
import { kidCandidates, eptSources, readEptSri } from "./lib/kid-search.mjs";
import { xlsxRows } from "./lib/xlsx.mjs";
import { EXTRA_ADAPTERS } from "./lib/issuers-extra.mjs";
import { ZIELGRUPPE } from "./lib/issuers-zielgruppe.mjs";
const ADAPTERS = { ...BASE_ADAPTERS, ...EXTRA_ADAPTERS };
import { performance, toEur, parseEcbHist, splitAdjust, cleanSeries } from "./lib/performance.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const COLLECTOR_LIMITS = { spacingMs: 700, maxFunds: 6000, topHoldings: 10, avdMaxSri: 5 };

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
  const base = nav.art === "nav" ? splitAdjust(cleanSeries(nav.reihe)) : nav.reihe;
  const reihe = fx ? toEur(base, fx) : base;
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

  const xetra = await loadXetra();
  const byIsin = new Map(xetra.rows.map((r) => [r.isin, r]));
  // ETFs ausserhalb von Xetra (z. B. nur LS Exchange/Trade Republic): Namen aus dem ESMA-Universum.
  const uniRows = a.universe ? JSON.parse(readFileSync(a.universe, "utf8")).rows : [];
  const leiOf = new Map(uniRows.map((r) => [r.isin, r.lei || null]));
  const esmaName = new Map(uniRows.map((r) => [r.isin, r.name])); // der Xetra-Kurzname verraet den Anbieter nicht immer
  for (const r of uniRows) if (!byIsin.has(r.isin)) byIsin.set(r.isin, { isin: r.isin, name: r.name, waehrung: r.waehrung, nurAusserhalbXetra: true });
  const lists = JSON.parse(readFileSync(join(ROOT, "products/vorsorge/avd/erstattungslisten.json"), "utf8"));
  const focus = focusSet(lists, xetra.rows);
  // Europaeischer Fondssitz (OGAW mit Basisinformationsblatt); US-, kanadische und australische Fonds bekommen kein KID.
  const EU = /^(IE|LU|DE|FR|AT|NL|BE|ES|IT|PT|FI|SE|DK|NO|IS|LI|CH|GB|JE|GG|IM|MT|CY|PL|CZ|HU|GR|SK|SI|EE|LV|LT|RO|BG|HR)/;
  let targets = scope === "all" ? [...new Set([...xetra.rows.map((r) => r.isin), ...uniRows.map((r) => r.isin)])].filter((i) => EU.test(i)) : [...focus.keys()];
  if (a.isins) targets = a.isins.split(",");
  targets = targets.slice(0, Number(a.limit || COLLECTOR_LIMITS.maxFunds));
  console.log(`Umfang ${scope}: ${targets.length} ETFs`);

  // Ein HTTP-Client je Emittent: Emittenten laufen parallel, innerhalb eines Emittenten mit Abstand.
  const spacing = Number(a["spacing-ms"] || COLLECTOR_LIMITS.spacingMs);
  const clients = Object.fromEntries(only.map((id) => [id, makeHttp({ spacingMs: id === "hanetf" ? Math.max(spacing, 4000) : ZIELGRUPPE.has(id) ? Math.max(spacing, 1500) : spacing, sperreSofort: ZIELGRUPPE.has(id), log })]));
  const shared = makeHttp({ spacingMs: spacing, log });
  const indexes = {};
  await Promise.all(only.map(async (id) => {
    try { indexes[id] = await ADAPTERS[id].index(clients[id]); console.log(`Verzeichnis ${id}: ${indexes[id].size}`); }
    catch (e) { indexes[id] = new Map(); console.log(`Verzeichnis ${id}: Fehler ${e.message}`); }
  }));
  const assigned = new Map();
  const unknown = [];
  for (const isin of targets) {
    let id = only.find((x) => indexes[x].has(isin));
    if (!id) {
      const esma = adapterForName(esmaName.get(isin)); // First Trust steht auf Xetra als "FT" wie Franklin Templeton
      const brand = (esma === "firsttrust" && esma) || BRAND_TO_ADAPTER[issuerOf(byIsin.get(isin)?.name)] || adapterForName(byIsin.get(isin)?.name) || esma;
      if (brand && only.includes(brand)) id = brand;
    }
    if (id) assigned.set(isin, id); else unknown.push(isin);
  }
  // Unbekannte Namen: Emittenten fragen, die ISINs direkt aufloesen (Vanguard, Xtrackers).
  const probeOrder = ["xtrackers", "vanguard"].filter((x) => only.includes(x) && a["ohne-suche"] !== "true");
  const resolved = new Map();
  const probed = Object.fromEntries(probeOrder.map((x) => [x, 0]));
  console.log(`Ohne Zuordnung ueber Verzeichnis/Name: ${unknown.length}`);
  await Promise.all(probeOrder.map(async (id) => {
    for (const isin of unknown) {
      if (resolved.has(isin)) continue;
      if (id === "vanguard" && !/^V/i.test(byIsin.get(isin)?.name || "")) continue; // Vanguard-Kurznamen beginnen mit V
      const hit = await ADAPTERS[id].probe?.(clients[id], isin).catch(() => null);
      if (++probed[id] % 200 === 0) console.log(`  Suche ${id}: ${probed[id]} geprueft`);
      if (hit && !resolved.has(isin)) { resolved.set(isin, { id, meta: hit === true ? null : hit }); assigned.set(isin, id); }
    }
  }));
  // Gleiche Fondsgesellschaft (LEI des Emittenten aus ESMA FIRDS) -> gleicher Adapter, wenn die LEI eindeutig einem Adapter gehoert.
  const leiVotes = new Map();
  for (const [isin, id] of assigned) { const l = leiOf.get(isin); if (!l) continue; const v = leiVotes.get(l) || new Map(); v.set(id, (v.get(id) || 0) + 1); leiVotes.set(l, v); }
  let perLei = 0;
  for (const isin of targets) {
    if (assigned.has(isin)) continue;
    const v = leiVotes.get(leiOf.get(isin)); if (!v || v.size !== 1) continue;
    assigned.set(isin, [...v.keys()][0]); perLei++;
  }
  console.log(`Zugeordnet ${assigned.size} (davon per Suche ${resolved.size}, per LEI ${perLei}), ohne Emittent ${targets.length - assigned.size}`);

  // Pflichtdateien EPT (PRIIPs-Vorlage, SRI) der Emittenten, je einmal geladen: Risikoklasse fuer alle ETFs des Hauses.
  const eptSri = new Map();
  for (const src of eptSources()) {
    try {
      let url = src.url;
      if (!url && src.page) { const html = await shared.req(src.page, { as: "text" }); url = (String(html).match(src.link) || [])[0] || null; if (!url) throw new Error("kein Datei-Link auf der Literaturseite"); }
      const body = src.format === "xlsx" ? xlsxRows(await shared.req(url, { as: "buffer", headers: src.accept ? { accept: src.accept } : {} })) : await shared.req(url, { as: "text", headers: src.accept ? { accept: src.accept } : {} });
      const n0 = eptSri.size; for (const [isin, v] of readEptSri(body, src)) if (!eptSri.has(isin)) eptSri.set(isin, v);
      console.log(`EPT/EMT ${src.id}: ${eptSri.size - n0} ISINs mit SRI`);
    }
    catch (e) { console.log(`EPT ${src.id}: ${String(e.message).slice(0, 80)}`); }
  }
  const kidStat = {};
  /** Fehlt die Risikoklasse: EPT, dann die Kandidaten-URLs fuer das Basisinformationsblatt (Emittent, oeffentliche Dokumentenportale). */
  async function fillKid(http, isin, adapterId, res, kid) {
    if ((res?.fakten?.sri ?? kid?.sri) != null) return { res, kid };
    const e = eptSri.get(isin);
    if (e) { kidStat["ept:" + e.quelle] = (kidStat["ept:" + e.quelle] || 0) + 1; return { res: { ...res, fakten: { ...(res?.fakten || {}), sri: e.sri, laufendeKosten: res?.fakten?.laufendeKosten ?? e.laufendeKosten ?? null } }, kid }; }
    for (const c of kidCandidates(isin, adapterId)) {
      if (c.url === res?.kidUrl) continue;
      let k = null;
      try { k = await kidFacts(http, c.url); } catch { continue; }
      if (k && k.sri != null) { kidStat[c.id] = (kidStat[c.id] || 0) + 1; return { res: { ...(res || {}), kidUrl: c.url }, kid: k }; }
    }
    kidStat.ohne = (kidStat.ohne || 0) + 1;
    return { res, kid };
  }

  let ecb = null;
  try { ecb = parseEcbHist(await shared.req("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml", { as: "text" })); }
  catch (e) { log("EZB-Kurse nicht geladen: " + e.message); }

  const records = [], failures = [], holdingsAll = {}, navAll = {};
  // Ohne angebundenen Emittenten: nur Basisinformationsblatt/EPT (Risikoklasse, Kosten) ueber oeffentliche Quellen.
  const ohne = targets.filter((isin) => !assigned.has(isin));
  const genericHttp = makeHttp({ spacingMs: spacing, log });
  const genericDone = (async () => {
    for (const isin of ohne) {
      const { res, kid } = await fillKid(genericHttp, isin, null, { fakten: {}, holdings: { stand: null, positionen: [] }, kidUrl: null, nav: null }, null);
      if ((res?.fakten?.sri ?? kid?.sri) == null) { failures.push({ isin, emittent: issuerOf(byIsin.get(isin)?.name), grund: "EMITTENT_NICHT_ANGEBUNDEN" }); continue; }
      records.push(buildRecord({ isin, xetra: byIsin.get(isin), adapter: "andere", res, kid, gruppen: focus.get(isin), perf: null }));
      holdingsAll[isin] = res.holdings;
    }
    console.log(`Ohne Emittent: ${ohne.length} versucht ueber EPT/Basisinformationsblatt`);
  })();
  let done = 0;
  const byAdapter = {};
  for (const [isin, id] of assigned) (byAdapter[id] ||= []).push(isin);
  await Promise.all(Object.entries(byAdapter).map(async ([id, list]) => {
    const http = clients[id];
    let captcha = 0;
    for (const isin of list) {
      const xr = byIsin.get(isin);
      if (captcha >= (ZIELGRUPPE.has(id) ? 1 : 3)) { failures.push({ isin, emittent: id, grund: "BOT_SCHUTZ_ABBRUCH" }); continue; }
      try {
        let meta = indexes[id].get(isin) || resolved.get(isin)?.meta || null;
        if (!meta && ADAPTERS[id].resolve) meta = await ADAPTERS[id].resolve(http, isin).catch(() => null);
        let res = await ADAPTERS[id].fund(http, isin, meta || { id: isin });
        let kid = null;
        if (res.kidUrl && (res.fakten?.sri == null || res.fakten?.laufendeKosten == null || a["kid-immer"] === "true")) {
          try { kid = await kidFacts(http, res.kidUrl); } catch (e) { kid = { fehler: e.message }; }
        }
        ({ res, kid } = await fillKid(http, isin, id, res, kid));
        const perf = perfFromNav(res, ecb, id);
        if (res.nav?.reihe?.length) navAll[isin] = res.nav;
        const rec = buildRecord({ isin, xetra: xr, adapter: id, res, kid, gruppen: focus.get(isin), perf });
        records.push(rec);
        holdingsAll[isin] = res.holdings;
        if (++done % 25 === 0) console.log(`  ${done}/${assigned.size} erfasst`);
      } catch (e) {
        if (/CAPTCHA|HTTP_403|HTTP_406|HTTP_429/.test(e.message)) captcha++;
        failures.push({ isin, emittent: id, grund: String(e.message).split(":")[0].slice(0, 60) });
      }
    }
    console.log(`Emittent ${id}: ${list.length} versucht`);
  }));
  await genericDone;
  console.log("Risikoklasse nachgeholt je Quelle: " + JSON.stringify(kidStat));
  const http = { count: shared.count + genericHttp.count + Object.values(clients).reduce((s, c) => s + c.count, 0) };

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
    const report = coverageReport(records, failures, { schema: "vu-vorsorge-etf-collector-1", erstellt: new Date().toISOString(), forschung: "Forschung, nicht veroeffentlicht", umfang: scope, ziele: targets.length, anfragen: http.count, risikoklasseNachgeholt: kidStat, hinweis: "Nur Anzahlen; Fondswerte, Bestaende und Wertentwicklung liegen privat." });
    mkdirSync(dirname(resolve(a.report)), { recursive: true });
    writeFileSync(resolve(a.report), JSON.stringify(report, null, 1) + "\n");
  }
  console.log(`Erfasst ${records.length}, nicht erfasst ${failures.length}, Anfragen ${http.count}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e?.message || e); process.exit(1); });
