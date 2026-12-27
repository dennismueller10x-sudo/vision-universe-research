#!/usr/bin/env node
/* Vorsorge · taegliche Anteilswerte (NAV) der ETF-Anbieter, schlank.

   Der Vollauf (etf-collector.mjs, samstags) liest je Fonds Kennzahlen, Bestaende, Basisinformationsblatt und NAV:
   rund 16.500 Anfragen, 70 Minuten. Hier geht es nur um neue Anteilswerte:
     Amundi        Sammelabruf, 50 Fonds je Anfrage, nur die letzten Tage
     BNP Paribas   Sammelabruf, 20 Klassen je Anfrage
     iShares, HSBC Sammelabruf der Fondsliste mit Anteilswert und Stand; thesaurierende Klassen werden daraus fortgesetzt
     iShares (ausschuettend), SPDR   eine Anfrage je Fonds, nur wenn die Fondsliste einen neueren Stand nennt
     uebrige       eine Anfrage je Fonds (nur die NAV-Reihe)
   Fonds ohne taegliche Reihe (iShares unter einem Jahr, Global X, Janus Henderson, Goldman Sachs, Deka): nur der letzte Anteilswert,
     gesammelt in punkte.json; damit setzt der Bau die LS-Reihe fort (lib/punkte.mjs). Ausser bei Goldman Sachs und Deka ein Sammelabruf.
   Regeln: ein Client je Anbieter mit Abstand; bei der ersten Sperre (HTTP 403, 406, 429, Captcha) ist fuer diesen Anbieter
   Schluss, der bisherige Stand bleibt mit seinem Datum stehen. Nichts wird umgangen.

   Aufruf: node scripts/vorsorge/etf-nav-tag.mjs --stand <dir mit fonds.json, nav.json.gz> --out <dir>
           [--anbieter a,b] [--limit N je Anbieter] [--spacing-ms 700] [--max-minutes 60]
   Ausgabe: <out>/nav.json { isin: { art, waehrung, reihe, roh? } } nur mit den aufgefrischten Reihen, <out>/nav-bericht.json,
            <out>/punkte.json { isin: { waehrung, punkte: [[datum, anteilswert]] } } */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { ADAPTERS as BASIS, makeHttp } from "./lib/issuers.mjs";
import { EXTRA_ADAPTERS } from "./lib/issuers-extra.mjs";
import { ZIELGRUPPE } from "./lib/issuers-zielgruppe.mjs";
import { letzterSchluss, ehrlichesEnde, alter } from "./lib/frische.mjs";
import { PUNKT_ANBIETER, mischePunkte } from "./lib/punkte.mjs";
const ADAPTERS = { ...BASIS, ...EXTRA_ADAPTERS };

export const SPERRE = /HTTP_(403|406|429)|CAPTCHA/;
export const NUR_WOECHENTLICH = new Set(["goldman"]);
/** Letzte Anteilswerte der Fonds ohne taegliche Reihe sammeln. liste: [{ isin }]; vorher: punkte.json des letzten Stands. */
export async function sammlePunkte(id, liste, { http, heute, index = null, vorher = {}, bis = Infinity, adapter = ADAPTERS[id] }) {
  const out = {}, b = { fonds: liste.length, neu: 0, ohneNeuen: 0, fehler: 0, gestoppt: null };
  const fehler = (e) => { b.fehler++; if (SPERRE.test(e.message)) b.gestoppt = e.message; };
  if (!index) { try { index = await adapter.index(http); } catch (e) { fehler(e); index = new Map(); } }
  for (const { isin } of liste) {
    if (b.gestoppt) break;
    if (Date.now() > bis) { b.gestoppt = "ZEIT"; break; }
    let m = index.get(isin);
    if (m && adapter.navPunkt) { try { m = await adapter.navPunkt(http, isin, m); } catch (e) { fehler(e); continue; } }
    if (!m?.stichtag || !(m.navWert > 0) || !m.navWaehrung || m.stichtag > heute || vorher[isin]?.punkte?.at(-1)?.[0] >= m.stichtag) { b.ohneNeuen++; continue; }
    out[isin] = mischePunkte(vorher[isin], { waehrung: m.navWaehrung, punkte: [[m.stichtag, m.navWert]] }); b.neu++;
  }
  return { punkte: out, bericht: b };
}
export const AMUNDI_STAPEL = 50, BNP_STAPEL = 20;

/** Neue Punkte anfuegen. Weicht ein gemeinsamer Tag um mehr als 0,1 % ab (neu skalierte Reihe), wird nichts angefuegt (null). */
export function anfuegen(alt, neu) {
  const m = new Map(alt.reihe.map((p) => [p[0], p[1]]));
  let gemeinsam = 0;
  for (const [d, v] of neu.reihe) if (m.has(d)) { gemeinsam++; if (Math.abs(v / m.get(d) - 1) > 0.001) return null; }
  if (!gemeinsam || alt.art !== neu.art) return null;
  const letzter = alt.reihe.at(-1)[0];
  return { ...alt, reihe: [...alt.reihe, ...neu.reihe.filter(([d]) => d > letzter).sort((a, b) => (a[0] < b[0] ? -1 : 1))] };
}

/** Thesaurierende Klasse aus dem Sammelabruf fortsetzen: Gesamtrendite = Anteilswert, also Reihe mal Verhaeltnis der Anteilswerte.
    Nur mit bekanntem Anteilswert zum Ende der Reihe (roh) und ohne Sprung; sonst null (dann Einzelabruf). */
export function fortsetzen(alt, stichtag, navWert) {
  const [d, v] = alt.reihe.at(-1), basis = alt.roh?.[0] === d ? alt.roh[1] : null;
  if (!basis || !(navWert > 0) || !stichtag || stichtag <= d) return null;
  const r = navWert / basis;
  if (r < 0.8 || r > 1.25) return null;
  return { ...alt, reihe: [...alt.reihe, [stichtag, v * r]], roh: [stichtag, navWert] };
}
const ANTEILSWERT = new Set(["hsbc", "lg"]); // Sammelliste und Reihe sind dieselbe Groesse
const thesaurierend = (f) => /^acc|thes|kapitalis/i.test(String(f?.ertragsverwendung || ""));

/** Einen Anbieter auffrischen. -> { neu: Map isin -> nav, bericht } */
export async function frischeAnbieter(id, liste, { http, heute, limit = Infinity, bis = Infinity, adapter = ADAPTERS[id] }) {
  const neu = new Map(), b = { fonds: liste.length, aktuell: 0, neu: 0, ohneNeuen: 0, fehler: 0, gestoppt: null, anfragen: 0 };
  const anfang = http.count;
  const letzter = (x) => x.nav.reihe.at(-1)[0];
  const setze = (x, nav) => {
    const reihe = ehrlichesEnde(nav?.reihe, heute);
    if (!reihe.length || reihe.at(-1)[0] <= letzter(x)) { b.ohneNeuen++; return; }
    // Waehrung und Art bleiben, wo der schlanke Abruf sie nicht nennt.
    neu.set(x.isin, { ...nav, waehrung: nav.waehrung ?? x.nav.waehrung ?? null, reihe }); b.neu++;
  };
  const versuch = async (fn) => {
    if (b.gestoppt || Date.now() > bis) { b.gestoppt ||= "ZEIT"; return undefined; }
    try { return await fn(); } catch (e) { b.fehler++; if (SPERRE.test(e.message)) b.gestoppt = e.message; return undefined; }
  };
  let index = null;
  let offen = liste.filter((x) => { if (letzter(x) >= heute) { b.aktuell++; return false; } return true; }).slice(0, limit);
  if (adapter.navSammel) {
    // Stapel: nur die letzten Tage mit Ueberlappung; passt die Ueberlappung nicht, ganze Reihe neu.
    const ganz = [], je = {};
    for (const x of offen) (je[id === "bnp" ? x.nav.waehrung || "EUR" : ""] ||= []).push(x);
    for (const [cur, l] of Object.entries(je)) for (let k = 0; k < l.length; k += id === "bnp" ? BNP_STAPEL : AMUNDI_STAPEL) {
      const teil = l.slice(k, k + (id === "bnp" ? BNP_STAPEL : AMUNDI_STAPEL));
      const ende = teil.map(letzter).sort(), von = new Date(Math.max(Date.parse(ende[0]), Date.parse(heute) - 45 * 864e5) - 7 * 864e5).toISOString().slice(0, 10);
      const m = await versuch(() => adapter.navSammel(http, teil.map((x) => x.isin), von, cur));
      if (!m) continue;
      for (const x of teil) {
        const n = m.get(x.isin); if (!n) { b.ohneNeuen++; continue; }
        const z = anfuegen(x.nav, n);
        if (z) setze(x, z); else ganz.push(x);
      }
    }
    for (const x of ganz) { const m = await versuch(() => adapter.navSammel(http, [x.isin], "1000-01-01", x.nav.waehrung || "EUR")); if (m?.get(x.isin)) setze(x, m.get(x.isin)); }
  } else {
    index = (await versuch(() => adapter.index(http))) || new Map();
    for (const x of offen) {
      const meta = index.get(x.isin) || {};
      if (id === "ishares" && meta.navWaehrung) x.nav = { ...x.nav, waehrung: meta.navWaehrung }; // Klassenwaehrung, auch bei fortgesetzten Reihen
      if (meta.stichtag && meta.stichtag <= letzter(x)) { b.ohneNeuen++; continue; }
      if (meta.navWert > 0 && (ANTEILSWERT.has(id) || (x.nav.art === "gesamtrendite" && thesaurierend(x.fonds)))) {
        // HSBC (auf zwei Stellen) und L&G liefern reine Anteilswerte: Reihe und Anteilswert sind dieselbe Groesse.
        // Nur in der Waehrung der Reihe: die Liste zeigt manche Dollarklasse in Pfund.
        const alt = ANTEILSWERT.has(id) ? { ...x.nav, roh: meta.navWaehrung === x.nav.waehrung ? x.nav.reihe.at(-1) : null } : x.nav;
        // iShares und L&G: fehlt mehr als ein Handelstag, holt der Einzelabruf die ganze Reihe (keine Luecke im Verlauf).
        const z = (id === "ishares" || id === "lg") && alter(letzter(x), meta.stichtag) > 1 ? null : fortsetzen(alt, meta.stichtag, meta.navWert);
        if (z) { if (ANTEILSWERT.has(id)) delete z.roh; setze(x, z); continue; }
      }
      if (!adapter.nav || (["ishares", "spdr", "vaneck", "franklin", "ossiam", "hanetf", "lg", "firsttrust"].includes(id) && !meta.id)) { b.ohneNeuen++; continue; }
      const n = await versuch(() => adapter.nav(http, x.isin, { ...meta, name: id === "invesco" || id === "ossiam" ? x.fonds?.name : meta.name, waehrung: x.nav.waehrung }));
      if (n === undefined && (b.gestoppt || Date.now() > bis)) break;
      if (n) setze(x, n);
    }
  }
  b.anfragen = http.count - anfang;
  return { neu, bericht: b, index };
}

async function main() {
  const a = Object.fromEntries(process.argv.slice(2).reduce((l, x, i, all) => (x.startsWith("--") ? [...l, [x.slice(2), all[i + 1]]] : l), []));
  if (!a.stand || !a.out) throw Error("--stand und --out noetig");
  mkdirSync(a.out, { recursive: true });
  const roh = [join(a.stand, "nav.json.gz"), join(a.stand, "nav.json")].find(existsSync);
  if (!roh) throw Error("NAV-Stand fehlt: zuerst einen Vollauf (umfang=voll) fahren");
  const navs = JSON.parse(roh.endsWith(".gz") ? gunzipSync(readFileSync(roh)) : readFileSync(roh, "utf8"));
  const F = JSON.parse(readFileSync(join(a.stand, "fonds.json"), "utf8")), fonds = Array.isArray(F) ? F : F.fonds;
  const lies = (n) => { const p = [join(a.stand, n + ".gz"), join(a.stand, n)].find(existsSync); return p ? JSON.parse(p.endsWith(".gz") ? gunzipSync(readFileSync(p)) : readFileSync(p, "utf8")) : {}; };
  const heute = new Date().toISOString().slice(0, 10), je = {}, ohne = {}, vorher = lies("punkte.json");
  for (const f of fonds) {
    const nav = navs[f.isin];
    if (PUNKT_ANBIETER.has(f.emittent) && (!nav?.reihe?.length || NUR_WOECHENTLICH.has(f.emittent))) (ohne[f.emittent] ||= []).push({ isin: f.isin });
    if (nav?.reihe?.length && ADAPTERS[f.emittent] && !NUR_WOECHENTLICH.has(f.emittent)) {
      nav.reihe = ehrlichesEnde(nav.reihe, heute);
      if (nav.reihe.length) (je[f.emittent] ||= []).push({ isin: f.isin, nav, fonds: f });
    }
  }
  // Aeltester Stand zuerst: haelt ein Anbieter an, bleibt der Rueckstand klein.
  for (const l of Object.values(je)) l.sort((x, y) => (x.nav.reihe.at(-1)[0] < y.nav.reihe.at(-1)[0] ? -1 : 1));
  const nur = a.anbieter ? a.anbieter.split(",") : [...new Set([...Object.keys(je), ...Object.keys(ohne)])], bis = Date.now() + 60000 * +(a["max-minutes"] || 60);
  const out = {}, punkte = {}, bericht = {};
  await Promise.all(nur.filter((id) => je[id] || ohne[id]).map(async (id) => {
    const http = makeHttp({ spacingMs: id === "hanetf" ? 4000 : Math.max(ZIELGRUPPE.has(id) ? 1500 : 0, +(a["spacing-ms"] || 700)), timeoutMs: 60000, sperreSofort: true });
    const r = je[id] ? await frischeAnbieter(id, je[id], { http, heute, limit: +(a.limit || Infinity), bis }) : { neu: [], bericht: {}, index: null };
    for (const [i, n] of r.neu) out[i] = n;
    bericht[id] = r.bericht;
    if (ohne[id] && !r.bericht.gestoppt) {
      const p = await sammlePunkte(id, ohne[id], { http, heute, index: r.index, vorher, bis });
      Object.assign(punkte, p.punkte); bericht[id].punkte = p.bericht; bericht[id].anfragen = http.count;
    }
    console.log(id, JSON.stringify(r.bericht));
  }));
  writeFileSync(join(a.out, "nav.json"), JSON.stringify(out));
  writeFileSync(join(a.out, "punkte.json"), JSON.stringify(punkte));
  writeFileSync(join(a.out, "nav-bericht.json"), JSON.stringify({ heute, letzterSchluss: letzterSchluss(), anbieter: bericht }, null, 1) + "\n");
  console.log("Anteilswerte gesammelt", Object.keys(punkte).length);
  console.log("NAV aufgefrischt", Object.keys(out).length, "von", Object.values(je).reduce((s, l) => s + l.length, 0), "· Anfragen", Object.values(bericht).reduce((s, b) => s + (b.anfragen || 0), 0));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message || e); process.exit(1); });
