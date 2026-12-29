/* Vorsorge · gepruefte Kursreihe je ETF (QA 25.12.2026).

   Eine Reihe wird nur veroeffentlicht, wenn sie stimmt; lieber keine als eine falsche:
   - sortiert nach Datum (SPDR, Invesco, BNP, Franklin liefern die neuesten Werte zuerst),
   - in Euro ueber dieselben EZB-Referenzkurse je Tag und dieselbe Umrechnung wie die Wertentwicklung
     (scripts/vorsorge/lib/performance.mjs); ohne Kurs keine Reihe, auch keine halb umgerechnete,
   - kein Skalenbruch (Wochenwechsel hoechstens Faktor 2),
   - deckt sich mit der ausgewiesenen Wertentwicklung. */
import { cleanSeries, splitAdjust, toEur, performance } from "../../../../scripts/vorsorge/lib/performance.mjs";

export const MAX_WOCHENSPRUNG = 2;
export const MAX_ABWEICHUNG = 0.05;
const TAG = 864e5;

/* Wochenkurve kompakt: Werte x 10000 relativ zum ersten Wert; c = Waehrung der Reihe. */
export function packWeekly(series, c) {
  const s = cleanSeries(series);
  if (s.length < 2) return null;
  const out = []; let lastWk = null;
  for (const [d, v] of s) {
    const wk = Math.floor((Date.parse(d + "T00:00:00Z") / TAG + 3) / 7);
    if (wk === lastWk) out[out.length - 1] = [d, v]; else { out.push([d, v]); lastWk = wk; }
  }
  const base = out[0][1];
  return { von: out[0][0], bis: out.at(-1)[0], w: out.map(([, v]) => Math.round((v / base) * 10000)), ...(c ? { c } : {}) };
}

/** Waehrung, gegen die eine Klasse laut Name gesichert ist ("EUR Hedged", "GBP Hdg"), sonst null. */
export function hedgeWaehrung(name) {
  const s = String(name || "");
  const m = /\b(EUR|USD|GBP|CHF|JPY|SEK|MXN)\s*[- ]?\s*(?:Hedged|Hgd|Hdg|Hg|H)\b/i.exec(s) || /\b(?:Hedged|Hgd|Hdg)\s*(?:to\s*)?\(?(EUR|USD|GBP|CHF|JPY|SEK|MXN)\b/i.exec(s);
  return m ? m[1].toUpperCase() : null;
}

/** Waehrung einer reinen NAV-Reihe, die der Anbieter nicht nennt (HANetf), am LS-Kurs in Euro erkannt: Anteilswert und Kurs
    gehoeren zum selben Anteil, das mittlere Verhaeltnis liegt nur in der richtigen Waehrung bei 1. Nicht eindeutig: null. */
export function waehrungAusKurs(nav, lx, ecb) {
  const s = cleanSeries(nav?.reihe), ls = cleanSeries(lx?.reihe).slice(-26);
  if (nav?.art !== "nav" || !s.length) return null;
  const k = ["EUR", "USD", "GBP"].map((c) => {
    const e = c === "EUR" ? s : toEur(s, ecb?.get?.(c) || []), v = [];
    for (const [d, w] of ls) { const p = e.findLast((x) => x[0] <= d); if (p && Date.parse(d) - Date.parse(p[0]) <= 4 * TAG) v.push(w / p[1]); }
    v.sort((a, b) => a - b);
    return [c, v.length < 3 ? Infinity : Math.abs(v[v.length >> 1] - 1)];
  }).sort((a, b) => a[1] - b[1]);
  return k[0][1] <= 0.02 && k[1][1] >= k[0][1] + 0.025 ? k[0][0] : null;
}

/** NAV-Reihe eines Anbieters als Tagesreihe in Euro, oder null. ecb: Map Waehrung -> [[Datum, Kurs]]. */
export function navInEuro(nav, { waehrung = null, name = "", ecb = null } = {}) {
  let s = cleanSeries(nav?.reihe);
  if (s.length < 2) return null;
  const cur = nav.waehrung || waehrung || null, gesichert = hedgeWaehrung(name);
  if (!cur || (gesichert && gesichert !== cur)) return null;
  if (nav.art === "nav") s = splitAdjust(s);
  if (cur === "EUR") return s;
  const kurse = cleanSeries(ecb?.get?.(cur));
  // Eine eingestellte Waehrungsreihe (letzter Kurs aelter als der letzte NAV) wuerde das Ende mit altem Kurs umrechnen.
  if (!kurse.length || Date.parse(s.at(-1)[0]) - Date.parse(kurse.at(-1)[0]) > 10 * TAG) return null;
  const e = toEur(s, kurse);
  return e.length < 2 ? null : e;
}

/** Skalenbruch: groesster Wechsel zwischen zwei Wochenwerten. */
export function ohneBruch(series) {
  const p = packWeekly(series);
  if (!p) return false;
  for (let i = 1; i < p.w.length; i++) { const r = p.w[i] / p.w[i - 1]; if (!(r <= MAX_WOCHENSPRUNG && r >= 1 / MAX_WOCHENSPRUNG)) return false; }
  return true;
}

/** Deckt sich die Reihe mit der ausgewiesenen Wertentwicklung (1, 3, 5, 10 Jahre)? */
export function passtZu(series, zeitraeume) {
  const eigen = performance(series).zeitraeume;
  for (const k of ["1J", "3J", "5J", "10J"]) {
    const a = eigen[k]?.prozent, b = zeitraeume?.[k]?.prozent;
    if (a == null || b == null) continue;
    if (Math.abs((1 + a / 100) / (1 + b / 100) - 1) > MAX_ABWEICHUNG) return false;
  }
  return true;
}

/** Erste Tagesreihe (Euro), die alle Pruefungen besteht, sonst null. */
export function gepruefteReihe(kandidaten, zeitraeume) {
  for (const s of kandidaten) if (s?.length > 1 && ohneBruch(s) && passtZu(s, zeitraeume)) return s;
  return null;
}

/* ---- Bestandsposition -> Ticker des Aktienstamms ---- */
/* Laender, deren ISIN die neunstellige CUSIP/CINS enthaelt; IE, CH, GB, NL u. a. verwenden eigene Nummern. */
const CUSIP_LAND = /^(US|CA|BM|KY|VG|PR|PA|MH|LR|BS)[A-Z0-9]{10}$/;
/* Anleihen, Kasse und Derivate tragen oft den Ticker ihrer Schuldnerin ("JPM") oder einer Waehrung ("USD") und sind
   trotzdem keine Aktie. Zuerst zaehlt die Klasse des Anbieters, dann die Emissionsnummer der CUSIP (Aktien: zwei Ziffern),
   zuletzt der Name (Kupon, Laufzeit). */
const AKTIE_KLASSE = /EQUITY|AKTIE|STOCK|SHARE|RECEIPT/i;
const KEINE_AKTIE_KLASSE = /BOND|FIXED|ANLEIH|RENTEN|DEBT|NOTE|LOAN|CREDIT|TREASUR|GOVERNMENT|GELD|MONEY|CASH|LIQU|FX|FORWARD|FUTURE|SWAP|OPTION|COLLATERAL/i;
const KEINE_AKTIE_NAME = /\d\s*%|\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\b(MTN|EMTN|GMTN|FRN|RegS|144A|TSY|VAR|CASH)\b/i;
export function istAktie(p) {
  const i = String(p?.isin || ""), k = p?.klasse || "";
  if (/^XS|^AU3/.test(i) || (KEINE_AKTIE_KLASSE.test(k) && !AKTIE_KLASSE.test(k))) return false;
  if (CUSIP_LAND.test(i)) return /^\d\d$/.test(i.slice(8, 10));
  return AKTIE_KLASSE.test(k) || !KEINE_AKTIE_NAME.test(p?.name || "");
}
const FUELL = new Set(["THE", "INC", "PLC", "LTD", "CORP", "GROUP", "HOLDINGS", "CLASS", "SA", "NV", "AG", "SE", "CO", "LIMITED", "PUBLIC", "COMPANY"]);
const kern = (n) => String(n || "").toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter((w) => w && !FUELL.has(w));
/** Gleiche Firma (zusaetzlich zum gleichen Ticker): das erste kennzeichnende Wort stimmt ueberein, bei Kuerzeln
    ("SM Energy" / "SM Investments") auch das zweite. */
export function gleicheFirma(a, b) { const x = kern(a), y = kern(b); return !!x[0] && x[0] === y[0] && (x[0].length > 3 || x[1] === y[1]); }

/** stamm: Map Ticker -> Eintrag des Aktienstamms (US-notiert, {n}); cusip: hedgefonds/data/cusip-map.json;
    matchKey aus core/identity.js; heim: ISINs, die der Stamm mit eigener Heimatnotiz fuehrt. */
export function tickerZuordnung({ stamm, cusip, matchKey, heim = new Set(), best = {} }) {
  const jeSchluessel = new Map();
  for (const t of stamm.keys()) { const k = matchKey(t); jeSchluessel.set(k, jeSchluessel.has(k) ? null : t); }
  const imStamm = (t) => { const u = String(t || "").split(/\s/)[0].toUpperCase(); return !u ? null : stamm.has(u) ? u : jeSchluessel.get(matchKey(u)) || null; };
  const direkt = (p) => {
    if (!istAktie(p)) return null;
    const us = p.isin?.startsWith("US");
    if (CUSIP_LAND.test(p.isin || "")) { const t = cusip[p.isin.slice(2, 11)]?.ticker; if (t && (us || (stamm.has(t) && !heim.has(p.isin)))) return t; }
    if (!p.ticker) return null;
    if (!p.isin || us) { const u = String(p.ticker).split(/\s/)[0].toUpperCase(); return stamm.has(u) ? u : null; }
    if (heim.has(p.isin)) return null;
    const t = imStamm(p.ticker);
    return t && gleicheFirma(p.name, stamm.get(t).n) ? t : null;
  };
  /* Anbieter ohne Ticker (z. B. Vanguard): dieselbe ISIN aus der Liste eines Anbieters mit Ticker. Widerspruch = keiner. */
  const jeIsin = new Map();
  for (const b of Object.values(best)) for (const p of b?.positionen || []) {
    if (!p.isin || p.isin.startsWith("US")) continue;
    const t = direkt(p); if (!t) continue;
    jeIsin.set(p.isin, jeIsin.has(p.isin) && jeIsin.get(p.isin) !== t ? null : t);
  }
  return (p) => direkt(p) || (istAktie(p) ? jeIsin.get(p.isin) || null : null);
}
