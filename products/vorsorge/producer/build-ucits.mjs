#!/usr/bin/env node
/* Vorsorge · Datenbau fuer den ETF-Bereich (alle in Deutschland handelbaren ETFs).

   Eingaben
     --universe <datei>   ESMA-Universum (scripts/vorsorge/ucits-universe.mjs)
     --collector <dir>    Anbieterdaten (scripts/vorsorge/etf-collector.mjs: fonds.json, bestaende.json, nav.json);
                          mehrere Verzeichnisse mit Komma, spaetere ueberschreiben fruehere
     --lsx <datei>        Kursreihen LS Exchange (scripts/vorsorge/lsx-prices.mjs: kurse.json)
     --out <dir>          Ausgabe (vorsorge/data/ucits)

   Ausgabe
     liste.json   alle ETFs als Spalten (fields + rows), fuer Suche, Filter, Reihen
     gruppen.json ETFs mit gleichem Index (S&P 500, Nasdaq-100, MSCI World ...) und Themen
     firmen.json  Aktien mit Quant-Gesamtwert und Kennzahlen (nur Aktien mit Ticker)
     d/NNN.json   je ETF: Details, Bestaende, Wochenkurve (128 Schards nach ISIN)

   Regeln
     - Wertentwicklung: NAV-Reihe des Anbieters (Gesamtrendite) vor Kursreihe der LS Exchange; ein NAV, der mehr als zehn
       Handelstage alt ist, weicht der juengeren Kursreihe. st = Datum des letzten Kurses; meta.frische = Anteil aktueller Kurse.
     - Quant-Gesamtwert eines ETFs: gewichteter Mittelwert ueber die Aktien mit Quant-Wert;
       angezeigt nur, wenn mindestens 50 % des Fonds einen Quant-Wert haben (Owner 18.12.2026).
     - Keine Xetra-Stammdaten (Kuerzel, Erstnotiz) in der Ausgabe (Owner 06.10.2026).
     - Anteilsklassen ohne eigene Anbieterdaten erben Bestaende der Schwesterklasse
       (gleiche Fonds-LEI im ESMA-Register oder gleicher bereinigter Name). */
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { land as normLand, sektor as normSektor } from "./lib/ucits-norm.mjs";
import { splitBereinigt, lsxLookup, lsxHistory, weekly } from "../../../scripts/vorsorge/lsx-prices.mjs";
import { makeHttp } from "../../../scripts/vorsorge/lib/issuers.mjs";
import { perfFromNav } from "../../../scripts/vorsorge/etf-collector.mjs";
import { letzterSchluss, alter, ehrlichesEnde, kennzahl, bestandKennzahl, istDuenn, istGeschlossen, NAV_ALT_TAGE, ERLOSCHEN_TAGE } from "../../../scripts/vorsorge/lib/frische.mjs";
import { ersatzFuer, ersatzText, ausschnitt, mische, ladeNport, ladeToplisten, NPORT_TAGE } from "./ersatzlisten.mjs";
import { bestandNetto, istKasse } from "../../../scripts/vorsorge/lib/bestand-netto.mjs";
import { performance as perfOf, parseEcbHist } from "../../../scripts/vorsorge/lib/performance.mjs";
import { mischePunkte, anschluss, fortschreiben } from "../../../scripts/vorsorge/lib/punkte.mjs";
import { packWeekly, navInEuro, waehrungAusKurs, gepruefteReihe, tickerZuordnung } from "./lib/ucits-serie.mjs";
export { packWeekly };

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(import.meta.url);
const T = require(join(ROOT, "vorsorge/engines/ucits-taxonomy.js"));
const PC = require(join(ROOT, "quant/engines/published-close.js"));
const ID = require(join(ROOT, "core/identity.js"));
const { matchKey } = ID;
const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]]] : a), []));
const J = (p) => JSON.parse(readFileSync(p, "utf8"));
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);
export const SHARDS = 128;

/** Kursveränderung in Prozent über die letzten 365 Tage einer Tagesreihe [[datum, kurs], ...] bis zum Punkt `bis`
 *  (Kurs, ohne Dividenden, in der Währung der Reihe). null, wenn die Reihe das Jahr nicht abdeckt (Anfang später als
 *  10 Tage nach dem Stichtag). `sprung`: im Jahr ein Tagessprung auf mehr als das Doppelte oder unter die Hälfte; das
 *  kann echt sein (MRNA 19.08.2026, an der LS Exchange bestätigt) oder eine fehlende Split-Bereinigung und wird darum
 *  gegen eine zweite Quelle geprüft (pruefeSprung). */
export function jahrAusPunkten(points, bis, close) {
  const ab = new Date(Date.parse(bis) - 365 * 864e5).toISOString().slice(0, 10);
  const spaet = new Date(Date.parse(ab) + 10 * 864e5).toISOString().slice(0, 10);
  const jahr = points.filter((x) => Array.isArray(x) && x[0] >= ab && x[0] <= bis && x[1] > 0);
  if (!jahr.length || jahr[0][0] > spaet) return null;
  let sprung = false;
  for (let i = 1; i < jahr.length; i++) { const q = jahr[i][1] / jahr[i - 1][1]; if (!(q > 0.5 && q < 2)) sprung = true; }
  const r1 = Math.round((close / jahr[0][1] - 1) * 1e4) / 100;
  return Number.isFinite(r1) ? { r1, von: jahr[0][0], bis, sprung } : null;
}
/** US-Aktie: veröffentlichte split-bereinigte Reihe (discover-series), letzter Punkt über published-close.js (ADR-002). */
export function kursJahr(series, today, pc) {
  const last = pc.lastPoint(series, today); if (!last) return null;
  return jahrAusPunkten(series.points, last.date, last.close);
}
/** Europäische Aktie: veröffentlichte Jahresreihe (discover/data/europe/series, Erzeuger europe-discover-publication.mjs). */
export function kursJahrEuropa(series, today) {
  const p = series?.points; if (!Array.isArray(p) || !p.length || !series.currency) return null;
  const last = p[p.length - 1]; if (!(last[1] > 0) || last[0] > today) return null;
  return jahrAusPunkten(p, last[0], last[1]);
}
/** In Euro umrechnen: fx = Kurs je Euro (EZB-Referenzkurse) als Map datum -> wert; GBX wie GBP (das Verhältnis kürzt sich). */
export function inEuro(k, cur, fx) {
  if (!k) return null;
  const c = cur === "GBX" || cur === "GBp" ? "GBP" : cur;
  if (c === "EUR") return k.r1;
  const reihe = fx && fx[c]; if (!reihe || !reihe.length) return null;
  const at = (d) => { let v = null; for (const [t, x] of reihe) { if (t > d) break; v = x; } return v; };
  const f0 = at(k.von), f1 = at(k.bis); if (!(f0 > 0 && f1 > 0)) return null;
  const r = Math.round(((1 + k.r1 / 100) * (f0 / f1) - 1) * 1e4) / 100;
  return Number.isFinite(r) ? r : null;
}
/** Zweite Quelle für einen Sprung: Kursveränderung derselben Aktie an der LS Exchange (Euro, Mittelkurs) über dieselben Tage.
 *  Bestätigt, wenn beide Werte weniger als 20 % auseinanderliegen (als Faktor gemessen). */
export function bestaetigt(rEur, lsx, von, bis) {
  if (rEur == null || !Array.isArray(lsx) || !lsx.length) return false;
  const at = (d) => { let v = null; for (const [t, x] of lsx) { if (t > d) break; v = x; } return v; };
  const a = at(von), b = at(bis); if (!(a > 0 && b > 0)) return false;
  return Math.abs(Math.log((1 + rEur / 100) / (b / a))) < Math.log(1.2);
}
export const shardOf = (isin) => { let h = 0; for (const c of isin) h = (h * 31 + c.charCodeAt(0)) >>> 0; return String(h % SHARDS).padStart(3, "0"); };
export const QUANT_MIN_COVER = 50;
/** Ertragsverwendung aus dem Namen, wenn der Anbieter sie nicht liefert ("(Acc)", "Distributing", "1C", "1D"). */
/** Ertragsverwendung der Anbieterangabe vereinheitlichen (deutsch/englisch, Umlaut oder nicht, Kurzformen). */
export function evNorm(x) {
  const s = String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (!s || /and\/or|und\/oder/.test(s)) return null;
  if (/^(thesaur|capitali|accumul|acc\b|reinvest|keine ertr)/.test(s)) return "T";
  if (/^(ausschu|distrib|dist\b|dis\b|income|semi-annual|annual|monthly|quarterly|jahrlich|halbjahr|quartal|monatlich)/.test(s)) return "A";
  return null;
}
export function evAusName(n) {
  const s = String(n || "");
  if (/\b(Dist|Dis|Distributing|Ausschüttend|Ausschuettend|Inc)\b|\b\d[Dd]\b/.test(s)) return "A";
  if (/\b(Acc|Accumulating|Thesaurierend|Cap)\b|\b\d[Cc]\b/.test(s)) return "T";
  return null;
}
/** Fondssitz in Europa (OGAW/AIF mit Basisinformationsblatt); sonst (USA, Kanada, Australien ...) fuer EU-Privatanleger meist nicht kaufbar. */
export const EU_SITZ = /^(IE|LU|DE|FR|AT|NL|BE|ES|IT|PT|FI|SE|DK|NO|IS|LI|CH|GB|JE|GG|IM|MT|CY|PL|CZ|HU|GR|SK|SI|EE|LV|LT|RO|BG|HR)/;
/** Synthetische Nachbildung (Swap): Anbieterangabe oder Name. */
// UBS kennzeichnet synthetische ETFs mit „SF“ (swap-finanziert) im Namen, z. B. „UBS S&P 500 Equal Weight SF UCITS ETF“.
export const isSynth = (f, name) => !!(f?.swap === true || /synth|swap/i.test(f?.replikation || "") || /\bswap\b|\bSF\s+UCITS\b/i.test(name || ""));
/** Quant-Durchschnitt nur, wenn mindestens 50 % des Fondsgewichts einen Quant-Wert haben (Owner 18.12.2026); der ETF bleibt sonst gelistet. */
export const quantSichtbar = (qw, qc) => qw > 0 && qc >= QUANT_MIN_COVER;
const MAXPOS = 600;
/** Recherche darf die Anlageklasse setzen, wenn der Name sie nicht verraet (z. B. "VANGUARD FUNDS PLC GBP Hedged"). */
const KLASSEN = new Set(["Aktien", "Anleihen", "Immobilien", "Rohstoffe", "Geldmarkt", "Multi-Asset", "Krypto"]);

export const ISSUERS = [
  ["ishares", "iShares", /^(ISHARES|ISH|IS\b|ISHS|ISHSV|ISHSII|ISHSIII|ISHSVII|ISIV|IS2|IS3)/],
  ["xtrackers", "Xtrackers", /^(XTRACKERS|XTR|X\(IE\)|XT[.-]|X\.|DBX)/],
  ["vanguard", "Vanguard", /^(VANGUARD|VANG)/],
  ["amundi", "Amundi", /^(AMUNDI|AIS|MUL|MUF|LYXOR|LYX)/],
  ["spdr", "SPDR", /^(SPDR|SSGA|STATE STREET|SSSPDR)/],
  ["invesco", "Invesco", /^(INVESCO|INV|IM2|IMII|IM3)/],
  ["vaneck", "VanEck", /^(VANECK|VAN ECK|VANE)/],
  ["wisdomtree", "WisdomTree", /^(WISDOMTREE|WISDOMTR|WT|WTI)/],
  ["ubs", "UBS", /^UBS/],
  ["hsbc", "HSBC", /^HSBC/],
  ["jpmorgan", "J.P. Morgan", /^(JPM|J\.P\.|JP MORGAN)/],
  ["bnp", "BNP Paribas", /^BNP/],
  ["deka", "Deka", /^(DEKA|DK)/],
  ["franklin", "Franklin Templeton", /^(FRANKLIN|FRK|FT)/],
  ["fidelity", "Fidelity", /^(FIDELITY|FID)/],
  ["globalx", "Global X", /^(GLOBAL X|GLX)/],
  ["hanetf", "HANetf", /^(HANETF|HAN)/],
  ["lg", "L&G", /^(L&G|LEGAL & GENERAL|LG)/],
  ["firsttrust", "First Trust", /^FIRST TRUST/],
  ["pimco", "PIMCO", /^PIMCO/],
  ["robeco", "Robeco", /^ROBECO/],
  ["ark", "ARK", /^ARK/],
  ["goldman", "Goldman Sachs", /^(GOLDMAN|GS)/],
  ["janus", "Janus Henderson", /^(JANUS|JH)/],
  ["ossiam", "Ossiam", /^OSSIAM/],
  ["expat", "Expat", /^EXPAT/],
  ["pictet", "Pictet", /^PICTET/],
  ["abrdn", "abrdn", /^ABRDN/],
  ["columbia", "Columbia Threadneedle", /^COLUMBIA/],
  ["krane", "KraneShares", /^KRANE/],
  ["rize", "Rize", /^RIZE/],
  ["sprott", "Sprott", /^SPROTT/],
  ["schwab", "Schwab", /^SCHWAB/],
  ["ab", "AllianceBernstein", /^AB\b/],
  ["avantis", "Avantis", /^AVANTIS/],
  ["dimensional", "Dimensional", /^DIMENSIONAL/],
  ["swisscanto", "Swisscanto", /^SWISSCANTO/],
  ["allianz", "Allianz", /^(ALLIANZ|AGI)/],
  ["defiance", "Defiance", /^DEFIANCE/],
  ["future", "Future of Defence / Tema", /^FUTURE/],
  ["jupiter", "Jupiter", /^JUPITER/],
  ["schroder", "Schroders", /^SCHR/],
  ["nordea", "Nordea", /^NORDEA/],
  ["morgan", "Morgan Stanley", /^MORGAN/],
  ["dz", "DZ Bank", /^DZ/],
  ["umweltbank", "UmweltBank", /^UMWELTBANK/],
  ["uniactive", "Union Investment", /^UNI/],
];
export function issuerOf(name, collectorId) {
  if (collectorId === "franklin" && /^FIRST TRUST/i.test(String(name || ""))) collectorId = "firsttrust"; // Xetra-Kuerzel "FT" (bis 27.12.2026 falsch zugeordnet)
  if (collectorId) { const x = ISSUERS.find((i) => i[0] === collectorId); return [collectorId, x ? x[1] : collectorId]; }
  const n = String(name || "").toUpperCase().replace(/&AMP;/g, "&").replace(/®/g, "").trim();
  for (const [id, label, re] of ISSUERS) if (re.test(n)) return [id, label];
  return ["andere", null];
}

/** ESMA-Namen lesbar machen: "Invesco Food & Beverage ETF ETFS" -> "Invesco Food & Beverage ETF". */
export function cleanName(n) {
  return String(n || "").replace(/&amp;/g, "&").replace(/\s+ETFS$/i, "").replace(/\s+(Registered|Reg\.)\s+(Shares|Units).*$/i, "").replace(/\s+o\.N\.$/i, "").replace(/\s+/g, " ").trim();
}
const KEEP = new Set(["ETF", "UCITS", "MSCI", "S&P", "USA", "EUR", "USD", "GBP", "CHF", "ESG", "SRI", "DAX", "MDAX", "SDAX", "TECDAX", "EM", "EMU", "ACWI", "IMI", "FTSE", "STOXX", "II", "III", "IV", "AG", "PLC", "ETC", "REIT", "ICE", "JPM", "BNP", "UBS", "HSBC", "SPDR", "PEA", "CTB", "PAB", "ESTR", "NASDAQ", "DJ", "CSI", "OMX", "ATX", "SMI", "SLI", "SPI", "AI", "US", "UK", "DE"]);
function titleCase(n) {
  if (/[a-z]/.test(n)) return n;
  return n.split(/(\s+)/).map((w) => { const core = w.replace(/[^A-Z&]/g, ""); return KEEP.has(core) || core.length <= 2 || /\d/.test(w) ? w : w.replace(/[A-Z]+/, (x) => x.charAt(0) + x.slice(1).toLowerCase()).replace(/(?<=[a-z])[A-Z]+/g, (x) => x.toLowerCase()); }).join("");
}
/** Anbietername vor ESMA-Name; abgekuerzte Boersen-Kurznamen ("XTR.DAX 1C") durch den ESMA-Namen ersetzen. */
export function pickName(collectorName, esmaName) {
  const c = collectorName ? String(collectorName).replace(/&amp;/g, "&").trim() : "";
  const gross = !/[a-z]/.test(c);
  const abgekuerzt = !c || (gross && (/\./.test(c) || /\b\w+\([A-Z]+\)-/.test(c) || (c.split(/\s+/).length <= 3 && /\d/.test(c))));
  if (!abgekuerzt) return gross ? titleCase(cleanName(c)) : c;
  /* "Xtrackers (IE) Plc - Xtrackers MSCI World" -> "Xtrackers MSCI World" */
  const dash = esmaName ? /^(\S+)\b.*?\s-\s(\1\b.*)$/i.exec(String(esmaName)) : null;
  if (dash) esmaName = dash[2];
  return esmaName ? titleCase(cleanName(esmaName).replace(/\s+(Reg\.?\s*Shs|Inhaber-Anteile).*$/i, "")) : c;
}
/** Kurzname fuer Karten: ohne "UCITS ETF", Anteilsklasse und Waehrungszusatz. */
export function shortName(n) {
  return String(n || "").replace(/&amp;/g, "&").replace(/[®™]/g, "").replace(/\bUCITS\s*ETF\b/gi, "").replace(/\bETF\b/g, "").replace(/\((USD|EUR|GBP|CHF)\)/g, "")
    .replace(/\b(Acc|Dist|Accumulating|Distributing|USD|EUR)\b/gi, "").replace(/\s*\[.*?\]/g, "").replace(/\(\s*\)/g, "").replace(/\s+\d[CD]\b/g, "").replace(/\s*[[(][^\])]*$/, "").replace(/\s*[-–]\s*$/, "").replace(/\s+/g, " ").trim();
}
const nameKey = (n) => cleanName(n).toUpperCase().replace(/\b(ACC|DIST|DIS|ACCUMULATING|DISTRIBUTING|USD|EUR|GBP|CHF|HEDGED|HDG|1C|1D|2C|C|D|A|B)\b/g, "").replace(/[^A-Z0-9]/g, "");

function risiko(series) {
  if (!series?.length) return null;
  const s = series.filter(([d, v]) => d && v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (s.length < 200) return null;
  const end = Date.parse(s.at(-1)[0]); const w = s.filter(([d]) => Date.parse(d) >= end - 3 * 365.25 * 864e5);
  if (w.length < 200) return null;
  let peak = 0, mdd = 0; const rets = [];
  for (let i = 0; i < w.length; i++) { peak = Math.max(peak, w[i][1]); mdd = Math.min(mdd, w[i][1] / peak - 1); if (i) { const r = w[i][1] / w[i - 1][1] - 1; if (Math.abs(r) < 0.25) rets.push(r); } }
  const m = rets.reduce((a, b) => a + b, 0) / rets.length; const sd = Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / rets.length);
  return { vol: r2(sd * Math.sqrt(252) * 100), mdd: r2(mdd * 100), jahre: r2((end - Date.parse(w[0][0])) / (365.25 * 864e5)) };
}

/** Risikoklasse nach der PRIIPs-Methode (Delegierte VO (EU) 2017/653, Anhang II: Marktrisikoklasse aus der
    Volatilitaet, VEV-Grenzen 0,5 / 5 / 12 / 20 / 30 / 80 %), wenn der Anbieter kein SRI liefert (Owner 21.12.2026:
    840 ETFs ohne Risikoklasse duerfen nicht einfach wegfallen). Aus bis zu 5 Jahren Kursverlauf, mindestens 1 Jahr.
    Nur Marktrisiko; Kreditrisiko (bei OGAW meist Klasse 1) bleibt unberuecksichtigt. Kennzeichnung „berechnet“. */
export const VEV_GRENZEN = [0.5, 5, 12, 20, 30, 80];
export function sriSchaetzung(series) {
  if (!series?.length) return null;
  const s = series.filter(([d, v]) => d && v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (s.length < 40) return null;
  const end = Date.parse(s.at(-1)[0]);
  const w = s.filter(([d]) => Date.parse(d) >= end - 5 * 365.25 * 864e5);
  const jahre = (end - Date.parse(w[0][0])) / (365.25 * 864e5);
  if (jahre < 1 || w.length < 40) return null;
  const rets = [];
  for (let i = 1; i < w.length; i++) { const r = Math.log(w[i][1] / w[i - 1][1]); if (Math.abs(r) < 0.3) rets.push(r); }
  if (rets.length < 30) return null;
  const m = rets.reduce((a, b) => a + b, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / (rets.length - 1));
  const vol = sd * Math.sqrt(rets.length / jahre) * 100;
  const k = 1 + VEV_GRENZEN.filter((g) => vol >= g).length;
  return { k, vol: r2(vol), jahre: r2(jahre) };
}
/** Altersvorsorgedepot (hoechstens Klasse 5) aus der berechneten Klasse: nur mit Abstand zur Grenze 30 %, sonst offen. */
const HEBEL_KRYPTO = /\b(2x|3x|4x|5x|leveraged|levered|inverse|short|daily|bitcoin|ethereum|crypto|krypto)\b/i;
export const avAusSchaetzung = (e, name) => (!e ? null : e.vol >= 33 ? false : HEBEL_KRYPTO.test(String(name || "")) ? null : e.vol < 27 ? true : null);

/* Einzelrecherche (Owner 21.12.2026): Werte, die kein Datenlauf liefert, aus dem Basisinformationsblatt bzw. Factsheet
   des Anbieters, je Eintrag mit Quelle und Datum (products/vorsorge/producer/recherche/etf-recherche.json).
   Ein Wert aus dem Datenlauf hat immer Vorrang; die Recherche fuellt nur Luecken. */
export const RECHERCHE_DATEI = join(ROOT, "products/vorsorge/producer/recherche/etf-recherche.json");
export function ladeRecherche(file = RECHERCHE_DATEI) {
  if (!existsSync(file)) return {};
  const j = J(file);
  return j?.eintraege || {};
}
export function mitRecherche(f, rq, isin) {
  if (!rq) return f;
  const g = { ...(f || { isin }) };
  if (g.sri == null && Number.isInteger(rq.sri) && rq.sri >= 1 && rq.sri <= 7) { g.sri = rq.sri; g.sriQuelle = "recherche"; }
  if (g.ter == null && g.laufendeKosten == null && typeof rq.ter === "number" && rq.ter >= 0 && rq.ter < 5) { g.ter = rq.ter; g.terGeprueft = rq.geprueft || rq.stand || null; }
  if (!evNorm(g.ertragsverwendung) && (rq.ertrag === "A" || rq.ertrag === "T")) g.ertragsverwendung = rq.ertrag === "A" ? "ausschüttend" : "thesaurierend";
  if (g.fondsvolumen == null && typeof rq.volumenMioEur === "number" && rq.volumenMioEur > 0) { g.fondsvolumen = rq.volumenMioEur * 1e6; g.volWaehrung = "EUR"; }
  if (!g.kidUrl && /^https:\/\//.test(rq.quelle || "")) g.kidUrl = rq.quelle;
  if (!g.auflage && /^\d{4}-\d{2}-\d{2}$/.test(rq.auflage || "")) g.auflage = rq.auflage;
  g.recherche = { quelle: rq.quelle || null, stand: rq.stand || null };
  return g;
}
/** Bestaende „laut Index“ nur fuer eindeutige, breite Indizes (Schluessel exakt; keine Laufzeit-, Sektor- oder Themenkoerbe)
 *  und nur, wenn der ETF keinen Zusatzfilter (ESG, Dividende, Faktor, Hebel ...) hat, den der Quell-ETF nicht hat. */
export const INDEXNAH = new Set(["msci-world", "msci-world:h", "msci-acwi", "msci-acwi:h", "msci-em", "msci-emu", "msci-emu:h", "msci-europe", "msci-usa", "msci-usa:h",
  "msci-japan", "msci-japan:h", "msci-china", "msci-china-a", "msci-india", "msci-em-exchina", "msci-world-exusa", "msci-world-exusa:h", "msci-world-sc", "sp500", "sp500:h",
  "sp500-ew", "nasdaq100", "nasdaq100:h", "eurostoxx50", "stoxx600", "ftse-allworld", "ftse-devworld", "ftse-em", "ftse100", "mdax", "nikkei225", "topix", "topix:h", "csi300", "russell2000"]);
const FILTER_RE = /ESG|SRI\b|PAB|CLIMATE|SCREENED|PARIS|ISLAMIC|EQUAL|COVERED|BUFFER|\b[23]X\b|LEVERAGED|SHORT|FACTOR|MOMENTUM|QUALITY|VALUE|DIVIDEND|MIN(IMUM)?\s*VOL|ENHANCED|ACTIVE|SMALL|MID\s*CAP|UNIVERSAL|MEGA|TECH|METAL|ROBOT|LAT\.?\s*AM|\bCLI\b|\bHIG\b|\bSCR\b|\bA\s*50\b|ALL\s*SHARES|STOCK\s*CONNECT|SELECT|SECTOR|INCOME|GROWTH|FILTERED|TILT|SUSTAIN|CTB|\bIMI\b|ISLAM|OPTIM|OPT\s+[A-Z&]+\s+UC|LEVERAG|LEVLER|INVERSE|DAILY|BEAR|BULL|BANKS?\b/i;
/** Puffer-, Prämien- und Hebel-ETFs, deren Vermoegen ueber Optionen oder Swaps einem Index folgt (31.12.2026): Gezeigt wird der Index
 *  dahinter, gekennzeichnet als „basis“ und ohne Quant-Wert, weil das Auszahlungsprofil ein anderes ist. Nur Namen, die den Index eindeutig festlegen. */
const BASIS = [[/^ISHARES US LARGE CAP\b.*\bBUFFER\b/i, "sp500"], [/^FIRST TRUST VEST U\.?S\.? EQUITY\b.*\bBUFFER\b/i, "sp500"], [/^FIRST TRUST VEST NASDAQ-?100\b.*\bBUFFER\b/i, "nasdaq100"], [/^(GLOBAL X )?NASDAQ[- ]?100 COVERED CALL\b/i, "nasdaq100"],
  [/^L&G DAX DAILY 2X (LONG|SHORT)\b/i, "dax"], [/^L&G FTSE 100 (LEVERAGED|SUPER SHORT STRATEGY) \(DAILY 2X\)/i, "ftse100"]];
export const basisIndex = (name) => { const n = String(name || "").replace(/[®™]/g, "").trim(); return (BASIS.find(([re]) => re.test(n)) || [])[1] || null; };
/** Swap-ETFs auf Indizes ohne eigenen Schluessel in der Taxonomie: ISIN -> physischer ETF auf denselben Index. */
const INDEX_QUELLE = { IE000H444PH5: "IE00B4YBJ215", // S&P MidCap 400
  IE0000ZUYO74: "IE00B3YLTY66", IE000AXZGHD3: "IE00B3YLTY66", // MSCI ACWI IMI
  IE00BVDPJP67: "IE00B14X4N27" }; // MSCI Europe ex-UK, in Pfund gesichert
export function indexNahErlaubt(key, name, quelleName) {
  if (!key || !INDEXNAH.has(key)) return false;
  const a = String(name || "").match(new RegExp(FILTER_RE.source, "gi")) || [], b = String(quelleName || "").match(new RegExp(FILTER_RE.source, "gi")) || [];
  const norm = (l) => [...new Set(l.map((x) => x.toUpperCase().replace(/\s+/g, " ")))].sort().join("|");
  return norm(a) === norm(b);
}
/** Vollstaendig = Risikoklasse (offiziell, recherchiert oder berechnet), Kosten, Ertragsverwendung, Wertentwicklung und
 *  (ausser bei Fonds juenger als 18 Monate) und bei Aktien-ETFs die Region. Nur vollstaendige ETFs zeigt die App (Owner 21.12.2026). */
export function vollstaendig(r, auflageNach) {
  // Wertentwicklung: junge Fonds (Auflage < 18 Monate) duerfen noch keine haben. auflageNach: laut
  // recherchiertem KID war der Fonds an diesem Datum noch nicht aufgelegt (Auflagedatum selbst unbelegt).
  const seit = r.au || auflageNach;
  const jung = !!seit && Date.now() - Date.parse(seit) < 548 * 864e5;
  return (r.s != null || r.sx != null) && r.t != null && !!r.ev && (jung || !!(r.p && Object.values(r.p).some((v) => v != null))) && (r.kl !== "Aktien" || !!r.re);
}

/** ISIN -> {l, s}: haeufigster normierter Land- und Branchenwert ueber alle Bestandslisten. */
export function stammAusBestaenden(best) {
  const z = new Map();
  for (const b of Object.values(best)) for (const p of b?.positionen || []) {
    if (!p.isin || !/^[A-Z]{2}[A-Z0-9]{10}$/.test(p.isin)) continue;
    const l = normLand(p.land), s = normSektor(p.sektor); if (!l && !s) continue;
    let e = z.get(p.isin); if (!e) z.set(p.isin, (e = { l: {}, s: {} }));
    if (l) e.l[l] = (e.l[l] || 0) + 1; if (s) e.s[s] = (e.s[s] || 0) + 1;
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return new Map([...z].map(([i, e]) => [i, { l: top(e.l), s: top(e.s) }]));
}
const SITZ_NICHT_GESCHAEFT = new Set(["KY", "BM", "VG", "JE", "GG", "IM", "PA", "BS", "CW", "MH", "LR", "XS", "EU", "QS"]);
/** Land aus dem ISIN-Kennzeichen, nur fuer Aktien (bei Anleihen und Fonds sagt es wenig) und nicht fuer Sitzlaender. */
export function isinLand(isin, klasse) {
  if (klasse && !/EQUITY|AKTIE|STOCK|SHARE/i.test(klasse)) return null;
  const c = String(isin || "").slice(0, 2);
  return /^[A-Z]{2}$/.test(c) && !SITZ_NICHT_GESCHAEFT.has(c) ? normLand(c) : null;
}

/** Land einer Position (29.12.2026). Vorher galt jede Aktie mit US-Ticker als "Vereinigte Staaten": TSMC, ASML und SK Hynix
    standen so im VanEck Semiconductor als USA (99 %), obwohl der Anbieter Taiwan, Niederlande und Suedkorea liefert.
    Reihenfolge: Angabe des Anbieters; bei US-ISINs der Mehrheitswert aller Anbieter vor der einzelnen Angabe (manche nennen bei
    Hinterlegungsscheinen das Boersenland); sonst Mehrheitswert je ISIN, Sitzland, ISIN-Kennzeichen. Ein Hinterlegungsschein ohne
    jede Angabe bleibt offen, statt als USA zu zaehlen. */
const SCHEIN_RE = /\b(ADR|ADS|GDR|NY REG|DEPOSITA?RY|SPON(SORED)?)\b/i;
const FONDS_RE = /\bUCITS\b/i; // Dach-ETF: Sitz des enthaltenen Fonds (Irland, Luxemburg) ist kein Anlageland
export const istFonds = (p, etfs = null) => FONDS_RE.test(p.name || "") || !!(p.isin && etfs?.has(p.isin));
/** Dach-ETF aus Aktien- und Anleihen-ETFs (je ab 15 %, Fonds ab der Haelfte): Multi-Asset, auch wenn eine Klasse ueberwiegt (IE00B3Y8D011: 68 % Anleihen). */
export const istMischfonds = (fondsPct, kl) => fondsPct >= 50 && (kl?.Aktien || 0) >= 15 && (kl?.Anleihen || 0) >= 15;
export function positionsLand(p, { stamm = null, usTicker = false, euLand = null, etfs = null } = {}) {
  if (istFonds(p, etfs)) return null;
  const us = /^US/.test(p.isin || ""), eigen = normLand(p.land), mehrheit = (p.isin && stamm?.get(p.isin)?.l) || null;
  const l = us ? mehrheit || eigen : eigen || mehrheit;
  if (l) return l;
  if (euLand) return normLand(euLand);
  if (SCHEIN_RE.test(p.name || "")) return null;
  if (usTicker && (us || !p.isin)) return "Vereinigte Staaten";
  return (p.isin ? isinLand(p.isin, p.klasse) : null) || (usTicker ? "Vereinigte Staaten" : null);
}

/** fonds.json zweier Sammlerstaende feldweise: spaeterer Wert gewinnt, ausser er ist leer. */
export function mergeFonds(a, b) {
  if (!a) return b;
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) {
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
    if (k === "bestaende" && !(v.anzahl > 0) && a.bestaende?.anzahl > 0) continue;
    if (k === "wertentwicklung" && !Object.values(v.zeitraeume || {}).some((x) => x?.prozent != null) && a.wertentwicklung) continue;
    o[k] = v;
  }
  return o;
}
function ladeJsonOderGz(p) {
  if (existsSync(p)) return J(p);
  if (existsSync(p + ".gz")) return JSON.parse(gunzipSync(readFileSync(p + ".gz")).toString("utf8"));
  return null;
}

async function main() {
  if (!args.out || !args.universe) throw Error("--universe und --out noetig");
  const uni = J(args.universe);
  const fonds = new Map(), best = {}, navs = {}, punkte = {};
  const HEUTE = new Date().toISOString().slice(0, 10), STICHTAG = args.stichtag || letzterSchluss();
  // Mehrere Sammlerstaende (z. B. Ergaenzung aus data/etf-ergaenzung, dann der Lauf selbst): feldweise zusammenfuehren,
  // damit ein leerer Wert oder eine leere Bestandsliste des spaeteren Stands keinen vorhandenen Wert verdraengt.
  for (const dir of String(args.collector || "").split(",").filter(Boolean)) {
    const F = ladeJsonOderGz(join(dir, "fonds.json")) || []; for (const f of Array.isArray(F) ? F : F.fonds) fonds.set(f.isin, mergeFonds(fonds.get(f.isin), f));
    const B = ladeJsonOderGz(join(dir, "bestaende.json"));
    if (B) for (const [isin, h] of Object.entries(B)) if (h?.positionen?.length || !best[isin]?.positionen?.length) best[isin] = h;
    const N = ladeJsonOderGz(join(dir, "nav.json"));
    if (N) for (const [isin, n] of Object.entries(N)) {
      // Je Fonds gewinnt die Reihe mit dem juengsten Anteilswert; faellt ein Anbieter aus, bleibt der letzte Stand mit seinem Datum.
      const reihe = ehrlichesEnde(n?.reihe, HEUTE);
      if (reihe.length && !(navs[isin]?.reihe.at(-1)[0] > reihe.at(-1)[0])) navs[isin] = { ...n, reihe };
    }
  }
  // Gesammelte Anteilswerte der Fonds ohne taegliche Reihe (etf-nav-tag.mjs, lib/punkte.mjs).
  for (const dir of String(args.collector || "").split(",").filter(Boolean)) for (const [isin, p] of Object.entries(ladeJsonOderGz(join(dir, "punkte.json")) || {})) punkte[isin] = mischePunkte(punkte[isin], p);
  // Letzter guter Stand (Owner 22.12.2026, keine Luecken durch den Ausfall eines Anbieters): der zusammengefuehrte
  // Sammlerstand mit NAV-Reihen (Grundlage des taeglichen Kurslaufs); der naechste Lauf liest ihn als ersten
  // (schwaechsten) Stand ein. Die Wertentwicklung fehlt darin: sie wird unten immer aus der Reihe gerechnet.
  if (args["stand-out"]) {
    const d = resolve(args["stand-out"]); mkdirSync(d, { recursive: true });
    writeFileSync(join(d, "fonds.json"), JSON.stringify({ fonds: [...fonds.values()].map(({ wertentwicklung, ...f }) => f) }));
    writeFileSync(join(d, "bestaende.json.gz"), gzipSync(JSON.stringify(best)));
    writeFileSync(join(d, "nav.json.gz"), gzipSync(JSON.stringify(navs)));
    writeFileSync(join(d, "punkte.json"), JSON.stringify(punkte));
  }
  // Buchungszeilen und Tauschkoerbe verrechnen; der Stand oben behaelt die Rohlisten.
  for (const [isin, b] of Object.entries(best)) if (b?.positionen?.length) best[isin] = { ...b, positionen: bestandNetto(b.positionen) };
  const lsx = args.lsx && existsSync(args.lsx) ? J(args.lsx) : {};
  const RECH = ladeRecherche(args.recherche || RECHERCHE_DATEI);

  /* Waehrungen fuer Fondsvolumen */
  let FX = { EUR: 1 };
  try {
    const ecb = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml").then((r) => r.text());
    FX = Object.fromEntries([...ecb.matchAll(/currency='([A-Z]{3})' rate='([\d.]+)'/g)].map((m) => [m[1], Number(m[2])])); FX.EUR = 1; FX.GBX = FX.GBP * 100;
  } catch { /* ohne Kurse kein Volumen in Fremdwaehrung */ }
  const eur = (v, w) => (v == null || !FX[w || "EUR"] ? null : v / FX[w || "EUR"]);

  /* EZB-Reihen je Tag fuer Kursreihen in Euro (dieselbe Quelle wie die Wertentwicklung im Sammler); --ecb: lokale Datei. */
  let ecb = null;
  try {
    ecb = parseEcbHist(args.ecb ? readFileSync(args.ecb, "utf8") : await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist.xml").then((r) => { if (!r.ok) throw Error("HTTP " + r.status); return r.text(); }));
  } catch (e) { console.warn("EZB-Reihen nicht geladen: " + e.message + " (Reihen in Fremdwaehrung entfallen)"); }
  /* Dieselben EZB-Reihen für die Jahres-Kursveränderung der Aktien in Euro (ETF-Reel „Die Firmen dahinter“). Ohne sie
     bekommt keine Aktie in Fremdwährung einen Jahreswert (kein Mischen von Dollar und Euro). */
  const FXJ = Object.fromEntries([...(ecb || new Map())].map(([c, r]) => [c, r.slice().sort((a, b) => (a[0] < b[0] ? -1 : 1))]));

  /* Wertentwicklung aus der NAV-Reihe (dieselbe Funktion wie im Sammler), damit sie immer zum gezeigten Stand gehoert. */
  for (const [isin, nav0] of Object.entries(navs)) {
    const f = fonds.get(isin);
    let nav = nav0;
    if (f && !nav.waehrung && !f.waehrung) {
      // Waehrung unbekannt: am LS-Kurs erkennen; sonst zaehlt die LS-Reihe (keine Dollarwerte als Euro ausgeben).
      const w = waehrungAusKurs(nav, lsx[isin], ecb);
      if (!w) { delete navs[isin]; fonds.set(isin, { ...f, wertentwicklung: null }); continue; }
      nav = navs[isin] = { ...nav, waehrung: w };
    }
    const cur = nav.waehrung || f?.waehrung || null;
    if (!f || (cur && cur !== "EUR" && !ecb?.get(cur))) continue; // ohne EZB-Reihe: Wert des Sammlers, falls vorhanden
    fonds.set(isin, { ...f, wertentwicklung: perfFromNav({ nav, fakten: f }, ecb, f.emittent) });
  }

  /* Aktienstamm: CUSIP -> Ticker, Quant-Faktoren, Geschaeftszahlen */
  const cusip = existsSync(join(ROOT, "hedgefonds/data/cusip-map.json")) ? J(join(ROOT, "hedgefonds/data/cusip-map.json")) : {};
  const glob = existsSync(join(ROOT, "discover/data/search/GLOBAL.json")) ? J(join(ROOT, "discover/data/search/GLOBAL.json")).entries : [];
  const euByIsin = new Map(glob.filter((e) => e.isin).map((e) => [e.isin, e]));
  const usByTicker = new Map(glob.filter((e) => e.region === "US").map((e) => [e.ticker, e]));
  const shardKey = (t) => { const k = String(t).toUpperCase().replace(/[^A-Z0-9]/g, "_"); return (k + "_").slice(0, 2); };
  const fe = new Map();
  const feSecurity = (t) => {
    const k = shardKey(t);
    if (!fe.has(k)) { const p = join(ROOT, `quant/data/product/factor-evidence-v1/${k}.json.gz`); fe.set(k, existsSync(p) ? JSON.parse(gunzipSync(readFileSync(p))).securities || {} : {}); }
    return fe.get(k)[t] || null;
  };
  const FACT = ["quality", "growth", "momentum", "value", "profitability", "revisions", "risk"];
  const comp = (rec, f, id) => rec?.factors?.[f]?.components?.find((c) => c.id === id)?.raw ?? null;
  const stockFile = (t) => { const p = join(ROOT, `discover/data/stocks/US_REAL/${t}.json`); if (!existsSync(p)) return null; try { return J(p); } catch { return null; } };
  const tickerFor = tickerZuordnung({ stamm: usByTicker, cusip, matchKey, heim: new Set(euByIsin.keys()), best });
  /* Kursveränderung über ein Jahr je Aktie (ETF-Reel „Die Firmen dahinter“, 25.12.2026): aus der veröffentlichten
     split-bereinigten Tagesreihe (discover-series); letzter Punkt über published-close.js (ADR-002). */
  const heute = new Date().toISOString().slice(0, 10), kursBis = new Map();
  const seriesDir = args.series || join(ROOT, "quant/data/market/discover-series");
  const einJahr = (t) => {
    let sid; try { sid = ID.securityIdForTicker(t); } catch { return null; }
    const p = join(seriesDir, sid + ".json"); if (!existsSync(p)) return null;
    let s; try { s = J(p); } catch { return null; }
    return kursJahr(s, heute, PC);
  };
  const frisch = (k) => k && k.bis >= new Date(Date.parse(heute) - 10 * 864e5).toISOString().slice(0, 10);
  const firmenEU = new Map(), spruenge = []; // securityId -> {n, r1}; Sprünge zur Prüfung an der LS Exchange
  const jahrSetzen = (f, k, cur, isin) => {
    if (!frisch(k)) return;
    const r = inEuro(k, cur, FXJ); if (r == null) return;
    if (k.sprung) { if (isin) spruenge.push({ f, r, k, isin }); return; }
    f.r1 = r; kursBis.set(k.bis, (kursBis.get(k.bis) || 0) + 1);
  };
  const euDir = args["eu-series"] || join(ROOT, "discover/data/europe/series");
  const euAktie = (e, p) => {
    if (firmenEU.has(e.securityId)) return firmenEU.get(e.securityId);
    const f = { n: e.n || p.name }; firmenEU.set(e.securityId, f);
    const q = join(euDir, e.securityId + ".json");
    if (existsSync(q)) { try { const ser = J(q); jahrSetzen(f, kursJahrEuropa(ser, heute), ser.currency, p.isin); } catch { /* ohne Reihe kein Wert */ } }
    return f;
  };
  /* Land und Branche je Wertpapier-ISIN aus allen Bestandslisten (Owner 23.12.2026, keine Luecken): manche Anbieter
     (z. B. Invesco) liefern ausserhalb der USA weder Land noch Branche; dieselbe ISIN steht meist mit beidem in der
     Liste eines anderen Anbieters. Mehrheitswert je ISIN; fuer das Land zuletzt das ISIN-Laenderkennzeichen, ausser
     bei Sitzlaendern, die nicht das Geschaeftsland sind (Kaimaninseln, Bermuda u. a.). */
  const isinStamm = stammAusBestaenden(best);
  const ETFS = new Set([...uni.rows.map((r) => r.isin), ...fonds.keys()]);
  const firmen = new Map(); // ticker -> Aktie mit Kennzahlen
  function aktie(t, p) {
    if (firmen.has(t)) return firmen.get(t);
    const e = usByTicker.get(t), rec = feSecurity(t);
    const f = { t, n: e?.n || p.name, l: positionsLand(p, { stamm: isinStamm, usTicker: true }), s: normSektor(p.sektor) };
    if (rec) {
      f.q = rec.profileMean?.state === "AVAILABLE" ? r2(rec.profileMean.score) : null;
      f.fx = FACT.map((x) => (rec.factors?.[x]?.score == null ? null : Math.round(rec.factors[x].score)));
      const y = { e: comp(rec, "value", "earningsYield"), s: comp(rec, "value", "salesYield"), b: comp(rec, "value", "ebitdaYield"), k: comp(rec, "value", "bookToMarket"), f: comp(rec, "value", "fcfYield") };
      f.y = Object.fromEntries(Object.entries(y).map(([k, v]) => [k, v == null || !isFinite(v) ? null : Math.round(v * 1e5) / 1e5]));
      const inv = (v) => (v > 0 ? r2(1 / v) : null);
      f.kgv = inv(y.e); f.evs = inv(y.s); f.eve = inv(y.b); f.kbv = inv(y.k); f.fcf = y.f == null ? null : r2(y.f * 100);
      f.wg = r2((comp(rec, "growth", "revenueGrowthTtmYoy") ?? NaN) * 100);
      f.mg = r2((comp(rec, "profitability", "operatingMarginTtm") ?? NaN) * 100);
    }
    const sf = stockFile(t);
    if (sf) {
      f.s = normSektor(sf.sectorLabel || sf.sector) || f.s;
      const g = sf.geschaeftszahlen; if (g) { if (g.kgvStatus === "CALCULATED" && g.kgv) f.kgv = r2(g.kgv); f.dr = g.dividendenRendite != null ? r2(g.dividendenRendite * 100) : null; }
    }
    jahrSetzen(f, einJahr(t), "USD", p.isin);
    firmen.set(t, f);
    return f;
  }

  function analyse(isin) {
    const B = best[isin] || zusatz[isin], pos = B?.positionen || [];
    if (!pos.length) return null;
    // Teilliste (UBS nennt bei Anleihen nur die groessten Papiere): der fehlende Teil zaehlt als "Ohne Angabe".
    const summe = pos.reduce((s, p) => s + p.gewicht, 0), fehlt = summe < 97 ? 100 - summe : 0, total = summe + fehlt;
    let qw = 0, qs = 0, fw = 0; const ys = { e: [0, 0], s: [0, 0], b: [0, 0], k: [0, 0], f: [0, 0] };
    const fx = FACT.map(() => [0, 0]);
    const land = fehlt ? { "Ohne Angabe": fehlt } : {}, sektor = { ...land }, klassen = {}; let fondsW = 0;
    const h = [];
    pos.forEach((p, j) => {
      const t = tickerFor(p); const A = t ? aktie(t, p) : null; const w = p.gewicht;
      if (A?.q != null) { qw += w; qs += A.q * w; A.fx?.forEach((v, k) => { if (v != null) { fx[k][0] += v * w; fx[k][1] += w; } }); }
      if (A && (A.kgv != null || A.y)) fw += w;
      if (A?.y) for (const k of Object.keys(ys)) if (A.y[k] != null) { ys[k][0] += A.y[k] * w; ys[k][1] += w; }
      if (istFonds(p, ETFS)) fondsW += w;
      let l = positionsLand(p, { stamm: isinStamm, etfs: ETFS, usTicker: !!A, euLand: euByIsin.get(p.isin)?.country }), s = A?.s || normSektor(p.sektor) || isinStamm.get(p.isin)?.s || null;
      // Kasse, Forderungen, Margin, Devisengeschaefte (z. B. HSBC "Capital Cash Ctrl"): kein Land, aber auch keine Luecke
      if (!l && istKasse(p)) { l = "Liquidität"; s = s || "Liquidität & Derivate"; }
      land[l || "Ohne Angabe"] = (land[l || "Ohne Angabe"] || 0) + w;
      sektor[s || "Ohne Angabe"] = (sektor[s || "Ohne Angabe"] || 0) + w;
      const k = /EQUITY|AKTIE|STOCK|SHARE/i.test(p.klasse || "") ? "Aktien" : /BOND|FIXED|ANLEIH|RENTEN|DEBT/i.test(p.klasse || "") ? "Anleihen" : /CASH|MONEY|GELD|LIQU/i.test(p.klasse || "") ? "Liquidität" : p.klasse ? "Sonstige" : null;
      if (k) klassen[k] = (klassen[k] || 0) + w;
      if (j < MAXPOS) {
        const eu = !t && p.isin ? euByIsin.get(p.isin) : null;
        if (eu?.securityId) euAktie(eu, p);
        // [Name, Gewicht in Basispunkten, Ticker|null, Land, Branche, Link-Kennung]
        h.push([A?.n || p.name, Math.round(w * 100), t, l || null, s || null, eu?.href || null]);
      }
    });
    const hm = (k) => { const [a, b] = ys[k]; const y = b ? a / b : null; return y > 0 ? r2(1 / y) : null; };
    const qc = r2((qw / total) * 100);
    const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, r2((v / total) * 100)]);
    const klPct = Object.fromEntries(Object.entries(klassen).map(([k, v]) => [k, (v / total) * 100]));
    return {
      h, n: B.anzahl || pos.length, stand: B.stand || null, rest: r2(Math.max(0, total - pos.slice(0, MAXPOS).reduce((s, p) => s + p.gewicht, 0))),
      q: quantSichtbar(qw, qc) ? r2(qs / qw) : null, qc, fc: r2((fw / total) * 100),
      fx: quantSichtbar(qw, qc) ? fx.map(([a, b]) => (b ? Math.round(a / b) : null)) : null,
      mu: { kgv: hm("e"), evs: hm("s"), eve: hm("b"), kbv: hm("k"), fcf: ys.f[1] ? r2((ys.f[0] / ys.f[1]) * 100) : null, abd: r2((ys.e[1] / total) * 100) },
      top10: r2(pos.slice(0, 10).reduce((s, p) => s + p.gewicht, 0) / total * 100), la: B.la || top(land), se: B.nurTop ? null : top(sektor), kl: klPct, misch: istMischfonds((fondsW / total) * 100, klPct),
    };
  }

  /* Ersatzlisten ohne Abruf beim Anbieter (ersatzlisten.mjs): Ausschnitt, anderer ETF, US-Schwesterfonds laut SEC. */
  const nport = ladeNport(args.holdings || join(ROOT, "vorsorge/data/holdings"), normLand), toplisten = ladeToplisten(args.toplisten || join(ROOT, "products/vorsorge/producer/recherche/etf-toplisten.json"), STICHTAG, normLand), traeger = new Map(), zusatz = {}; // zusatz getrennt von best, damit nichts davon in den gespeicherten Sammlerstand geraet
  const ersatz = (isin, name) => {
    const e = ersatzFuer(isin, name); if (!e || e.key === isin) return null;
    if (e.art === "ucits") return best[e.key]?.positionen?.length ? { e, src: e.key, text: ersatzText(e) } : null;
    const src = e.art + ":" + e.key;
    if (!(src in zusatz)) zusatz[src] = e.art === "teil" ? ausschnitt(best.IE000OL3XN92, e.key) : e.art === "mix" ? mische(e.key, best) : e.art === "top" ? toplisten[e.key] || null : nport[e.key] && Date.parse(STICHTAG) - Date.parse(nport[e.key].stand) <= NPORT_TAGE * 864e5 ? nport[e.key] : null;
    return zusatz[src]?.positionen?.length ? { e, src, text: ersatzText(e, zusatz[src]) } : null;
  };

  /* Schwesterklassen: LEI und bereinigter Name */
  const byLei = new Map(), byName = new Map();
  for (const r of uni.rows) if (fonds.has(r.isin) && best[r.isin]?.positionen?.length) { if (r.lei) byLei.set(r.lei, r.isin); byName.set(nameKey(fonds.get(r.isin).name), r.isin); }

  const K = ["1T", "1W", "1M", "6M", "1J", "3J", "5J", "10J"];
  const anteilswerte = {}; // ISIN -> letzter Anteilswert, der die LS-Reihe fortsetzen kann (Tagesplan in lsx-prices.mjs)
  const rows = [], detail = {}, analysed = new Map(), reihen0 = { nav: 0, kurs: 0, verworfen: 0, fortgesetzt: 0 };
  const universe = uni.rows.filter((r) => !r.isin.startsWith("US") || r.lsx);
  // ETFs mit Anbieterdaten, die ESMA (noch) nicht als ETF fuehrt, kommen dazu.
  const known = new Set(universe.map((r) => r.isin));
  for (const [isin, f] of fonds) if (!known.has(isin)) universe.push({ isin, name: f.name, waehrung: f.waehrung, lsx: false, gettex: false, xetra: true, tradegate: false, nurAnbieter: true });

  /* Swap-ETFs melden ihren Traegerkorb, nicht den Index: Bestaende vom groessten physischen ETF desselben Index. */
  const ixPhys = new Map();
  for (const u of universe) {
    const f = fonds.get(u.isin);
    if (!f || !best[u.isin]?.positionen?.length) continue;
    const nm = pickName(f.name, u.nurAnbieter ? null : u.name);
    if (isSynth(f, nm)) continue;
    const ix = T.classify(nm, { index: f.index }).indexKey, vol = eur(f.fondsvolumen, f.waehrung) || 0;
    if (ix && (!ixPhys.has(ix) || ixPhys.get(ix)[1] < vol)) ixPhys.set(ix, [u.isin, vol]);
  }

  /* Index-Bestaende ueber die Schwesterklasse: Klassen, deren Stammdatenname den Index nicht nennt
     (z. B. "VANGUARD FUNDS PLC (USD) Distributing"), uebernehmen den Index-Bezug einer Klasse mit derselben LEI.
     Nur kleine LEI-Gruppen (Teilfonds, keine Schirm-LEI). */
  const leiGroesse = new Map();
  for (const u of universe) if (u.lei) leiGroesse.set(u.lei, (leiGroesse.get(u.lei) || 0) + 1);
  const leiProxy = new Map();
  for (const u of universe) {
    if (!u.lei || leiGroesse.get(u.lei) > 8 || leiProxy.has(u.lei)) continue;
    const f = fonds.get(u.isin), nm = pickName(f?.name, u.nurAnbieter ? null : u.name);
    if (isSynth(f, nm)) continue;
    const key = T.classify(nm, { index: f?.index }).indexKey, quelle = ixPhys.get(key)?.[0];
    if (quelle && indexNahErlaubt(key, nm, fonds.get(quelle)?.name)) leiProxy.set(u.lei, quelle);
  }

  // Offizielle Risikoklasse einer Schwester-Anteilsklasse desselben Fonds (gleicher Name ohne Klassen-/Waehrungszusatz).
  const sriKlasse = new Map();
  for (const [, f] of fonds) if (f.sri != null && f.name) { const k = nameKey(f.name); if (k && !sriKlasse.has(k)) sriKlasse.set(k, f.sri); }
  for (const u of universe) {
    const f = mitRecherche(fonds.get(u.isin) || null, RECH[u.isin], u.isin);
    let lx = lsx[u.isin] && lsx[u.isin].perf ? lsx[u.isin] : null;
    // Aeltere Kursdateien ohne Split-Bereinigung: auf den Wochenwerten nachholen; Zeitraeume vor dem Split neu rechnen.
    if (lx && !lx.splits && lx.reihe?.length > 1) {
      const { s, splits } = splitBereinigt(lx.reihe);
      if (splits.length) {
        const neu = perfOf(s).zeitraeume, first = splits.map((x) => x[0]).sort()[0], z = { ...lx.perf.zeitraeume };
        for (const k of Object.keys(z)) if (z[k] && z[k].von < first) z[k] = neu[k] ?? null;
        lx = { ...lx, reihe: s, splits, perf: { ...lx.perf, zeitraeume: z } };
      }
    }
    // Anbieter mit taeglichem Anteilswert, aber ohne Reihe: die LS-Reihe damit fortsetzen (ohne Sprung, sonst gar nicht).
    const an = lx && punkte[u.isin] ? anschluss(lx, punkte[u.isin], { ecb, heute: HEUTE }) : null, fs = fortschreiben(an);
    if (an) anteilswerte[u.isin] = an.bis;
    if (fs) lx = { ...lx, reihe: weekly(fs.reihe), perf: perfOf(fs.reihe) };
    const nm0 = pickName(f?.name, u.nurAnbieter ? null : u.name);
    const ixPhysIsin = ixPhys.get(T.classify(nm0, { index: f?.index }).indexKey)?.[0] || null;
    const ixSwap = isSynth(f, nm0) ? ixPhysIsin || (best[INDEX_QUELLE[u.isin]] ? INDEX_QUELLE[u.isin] : null) : null;
    let sib = null, ixProxy = null, basis = null;
    if (ixSwap && ixSwap !== u.isin) sib = ixSwap;
    else if (!best[u.isin]?.positionen?.length) {
      sib = (u.lei && byLei.get(u.lei)) || byName.get(nameKey(f?.name || u.name)) || null;
      // Owner 22.12.2026 (keine Luecken bei Positionslisten): ohne eigene Liste und ohne Schwesterklasse die Bestaende
      // des groessten physischen ETF auf denselben Index, gekennzeichnet als „laut Index“.
      if ((!sib || sib === u.isin) && ixPhysIsin && ixPhysIsin !== u.isin && indexNahErlaubt(T.classify(nm0, { index: f?.index }).indexKey, nm0, fonds.get(ixPhysIsin)?.name)) sib = ixProxy = ixPhysIsin;
      if ((!sib || sib === u.isin) && u.lei && leiProxy.get(u.lei) && leiProxy.get(u.lei) !== u.isin) sib = ixProxy = leiProxy.get(u.lei);
    }
    if (!best[u.isin]?.positionen?.length && (!sib || sib === u.isin)) {
      const q = INDEX_QUELLE[u.isin]; if (best[q]?.positionen?.length) sib = ixProxy = q;
      const b = ixPhys.get(basisIndex(nm0))?.[0]; if (b && !q) sib = basis = b;
    }
    if (sib === u.isin) sib = null;
    const er = !sib && !best[u.isin]?.positionen?.length ? ersatz(u.isin, nm0) : null, erUs = er?.e.art === "us" || er?.e.art === "top";
    if (er) sib = er.src;
    const ohneQ = basis || erUs;
    const src = sib && ixSwap === sib ? sib : best[u.isin]?.positionen?.length ? u.isin : sib;
    if (src && !analysed.has(src)) analysed.set(src, analyse(src));
    const A = src ? analysed.get(src) : null;
    const name = pickName(f?.name, u.nurAnbieter ? null : u.name);
    const [eid, elabel] = issuerOf(name, f?.emittent);
    const tax = T.classify(name, { index: f?.index, klassen: A?.kl });
    if (A?.misch) tax.klasse = "Multi-Asset";
    if (er?.e.klasse) tax.klasse = er.e.klasse; // Stammdatenname nennt nur "VANGUARD FUNDS PLC"
    // Wertentwicklung: Anbieter-NAV vor LS-Kurs
    const z = f?.wertentwicklung?.zeitraeume;
    const navTag = f?.wertentwicklung?.stichtag || null, lxTag = lx?.perf?.stichtag || null;
    // Ein NAV, der mehr als zehn Handelstage alt ist (Monatswerte, eingestellte Veroeffentlichung), weicht einer juengeren Boersenreihe.
    const navAlt = navTag && lxTag > navTag && (alter(navTag, STICHTAG) > NAV_ALT_TAGE || istDuenn(navs[u.isin]?.reihe));
    const navOk = !navAlt && z && Object.values(z).some((x) => x?.prozent != null);
    const pstand = navOk ? navTag : lxTag || navTag;
    // Aelter als rund drei Monate: keine Wertentwicklung und keine Kurve, nur das Datum des letzten Kurses.
    const erloschen = alter(pstand, STICHTAG) > ERLOSCHEN_TAGE;
    const zz = erloschen ? {} : navOk ? z : lx?.perf?.zeitraeume || {};
    const ps = erloschen ? null : navOk ? "nav" : lx ? "kurs" : null;
    // Nur gepruefte Reihen in Euro (lib/ucits-serie.mjs); LS Exchange notiert in Euro und springt ein, wenn sie zum NAV passt.
    const navE = navOk ? navInEuro(navs[u.isin], { waehrung: f?.waehrung || u.waehrung, name: f?.name || u.name, ecb }) : null;
    const reihe = erloschen ? null : gepruefteReihe([navE, lx?.reihe], zz);
    if ((navOk && navs[u.isin]?.reihe?.length) || lx?.reihe?.length) reihen0[reihe ? (reihe === navE ? "nav" : "kurs") : "verworfen"]++;
    const serie = reihe ? packWeekly(reihe, "EUR") : null;
    const ri = navOk && reihe ? risiko(reihe) : null;
    const vol = f ? eur(f.fondsvolumen, f.volWaehrung || f.waehrung) : null;
    // Risikoklasse: offiziell (KID/EPT) > Schwester-Anteilsklasse (offiziell) > berechnet nach PRIIPs aus dem Kursverlauf.
    let sx = null, sq = null, avx = null;
    if (f?.sri == null) {
      const kl = sriKlasse.get(nameKey(f?.name || u.name));
      if (kl != null) { sx = kl; sq = "klasse"; avx = kl <= 5; }
      else {
        const e = sriSchaetzung(navOk && navs[u.isin]?.reihe?.length ? navs[u.isin].reihe : lx?.reihe);
        if (e) { sx = e.k; sq = "kurs:" + e.vol; avx = avAusSchaetzung(e, f?.name || u.name); }
      }
    }
    if (fs && ps === "kurs") reihen0.fortgesetzt++;
    const evR = evNorm(f?.ertragsverwendung) || evAusName(name);
    const row = {
      i: u.isin, wkn: lx?.wkn || null, n: name, e: eid, el: elabel, w: f?.waehrung || u.waehrung || null,
      t: r2(f?.ter ?? f?.laufendeKosten ?? null), lk: r2(f?.laufendeKosten ?? null), tk: r2(f?.transaktionskosten ?? null), s: f?.sri ?? null,
      av: (f ? (f.avdGeeignet ?? (f.sri != null ? f.sri <= 5 : null)) : null) ?? avx, sx, sq,
      v: vol ? Math.round(vol / 1e6) : null, ev: evR,
      sw: f?.swap ?? null, rp: f?.replikation || null, au: f?.auflage || null,
      tr: !!u.lsx, sc: !!(u.gettex || u.xetra), xe: !!u.xetra, tg: !!u.tradegate, us: !EU_SITZ.test(u.isin),
      ix: tax.indexKey, kl: KLASSEN.has(RECH[u.isin]?.klasse) ? RECH[u.isin].klasse : tax.klasse, re: RECH[u.isin]?.region || tax.region, th: tax.themen, sti: tax.stil,
      p: Object.fromEntries(K.map((k) => [k, zz[k]?.prozent ?? null])), pa5: zz["5J"]?.proJahr ?? null, ps, st: pstand,
      q: ohneQ ? null : A?.q ?? null, qc: ohneQ ? null : A?.qc ?? null, fc: ohneQ ? null : A?.fc ?? null, hn: A?.n ?? null, kgv: ohneQ ? null : A?.mu?.kgv ?? null, sib: er ? null : sib || null,
      d: f ? 2 : A || lx ? 1 : 0,
    };
    rows.push(row);
    const sk = shardOf(u.isin);
    // Ausschnitt und US-Liste haben keine eigene ETF-Seite: Die erste Klasse traegt die Liste, die uebrigen verweisen auf sie.
    const eigenSrc = er && er.e.art !== "ucits", erst = eigenSrc ? traeger.get(src) || (traeger.set(src, u.isin), u.isin) : null;
    const hsrc = eigenSrc ? (erst === u.isin ? null : erst) : src && src !== u.isin ? src : null;
    (detail[sk] ||= {})[u.isin] = {
      kid: f?.kidUrl || null, kidStand: f?.kidStand || f?.recherche?.stand || null, rq: f?.recherche || null, tgp: f?.terGeprueft || null, idx: f?.index || null, halte: f?.haltedauerJahre ?? null,
      perf: zz, pstand, // Reiner Anteilswert einer ausschuettenden Klasse: wie ein Boersenkurs ohne Ausschuettungen.
      phinweis: ps === "nav" && (f?.wertentwicklung?.hinweis || (navs[u.isin]?.art === "nav" && evR === "A")) ? "ohne Ausschuettungen" : null,
      pab: ps === "kurs" && fs ? fs.ab : null, // ab hier Anteilswerte des Anbieters statt LS-Kurs
      serie, ri, h: src === u.isin || erst === u.isin ? A?.h || null : null, hsrc, htext: er?.text || null, hart: src && src !== u.isin ? (er ? er.e.art : src === basis ? "basis" : src === ixSwap ? "index" : src === ixProxy ? "indexnah" : "klasse") : null,
      hstand: A?.stand || null, rest: A?.rest ?? null, fx: erUs ? null : A?.fx || null, mu: erUs ? null : A?.mu || null, top10: A?.top10 ?? null, la: A?.la || null, se: A?.se || null, kl: A?.kl || null,
      lsxName: lx?.name || null, esma: u.nurAnbieter ? null : { name: u.name, cfi: u.cfi, lei: u.lei },
    };
  }
  // Dritte Stufe: weder offiziell noch Schwesterklasse noch Kursverlauf -> Median der offiziellen Klassen anderer ETFs
  // auf denselben Index (mindestens drei). Fondssitz Schweiz: kein OGAW, fuers Altersvorsorgedepot nicht zugelassen.
  const ixSri = {};
  for (const r of rows) if (r.s != null && r.ix) (ixSri[r.ix] ||= []).push(r.s);
  for (const r of rows) {
    if (/^CH/.test(r.i)) { r.av = false; r.sq = r.sq || "sitz:CH"; }
    if (r.s != null || r.sx != null || !r.ix) continue;
    const l = (ixSri[r.ix] || []).slice().sort((a, b) => a - b);
    if (l.length < 3) continue;
    r.sx = l[Math.floor(l.length / 2)]; r.sq = "index";
    if (r.av == null && !/\b(2x|3x|leveraged|inverse|short|daily)\b/i.test(r.n || "")) r.av = r.sx <= 5;
  }
  for (const r of rows) r.vz = vollstaendig(r, RECH[r.i]?.auflageNach) && !RECH[r.i]?.aufgeloest && !istGeschlossen(r, STICHTAG) ? 1 : 0;

  /* Gruppen: gleicher Index, Themen */
  const gruppen = {};
  for (const r of rows) if (r.ix && !r.us && r.vz) (gruppen[r.ix] ||= []).push(r.i);
  const idx = Object.entries(gruppen).filter(([, v]) => v.length >= 2).map(([k, v]) => {
    const base = k.split(":")[0];
    let label = T.LABELS.index[base] || k;
    if (k.endsWith(":h")) label += " (währungsgesichert)"; if (k.endsWith(":esg")) label += " (ESG)"; if (k.endsWith(":hebel")) label += " (Hebel/Short)"; if (k.endsWith(":cc")) label += " (Optionen)";
    return { k, label, n: v.length, isins: v };
  }).sort((a, b) => b.n - a.n);

  /* Startseite: Reihen mit kleinen Kurven (52 Wochen), damit die Startseite ohne die volle Liste auskommt */
  const serieOf = new Map();
  for (const sh of Object.values(detail)) for (const [isin, d] of Object.entries(sh)) if (d.serie) serieOf.set(isin, d.serie);
  const spark = (isin) => { const s = serieOf.get(isin); if (!s) return null; const w = s.w.slice(-53); const b = w[0]; return w.filter((_, i) => i % 2 === 0 || i === w.length - 1).map((v) => Math.round((v / b) * 1000)); };
  const mini = (r) => [r.i, shortName(r.n), r.el, r.t, r.p["1J"], r.q, spark(r.i), r.v, r.s, r.tr ? 1 : 0, r.sc ? 1 : 0, r.av ? 1 : 0];
  const pool = rows.filter((r) => !r.us && r.d >= 1 && r.vz);
  const big = (r) => (r.v || 0) >= 100;
  const hasP = (r) => (r.p["1J"] != null ? 1 : 0) + (serieOf.has(r.i) ? 1 : 0);
  const byVol = (a, b) => (b.v || 0) - (a.v || 0) || hasP(b) - hasP(a) || (a.t ?? 9) - (b.t ?? 9);
  const take = (list, n = 15) => { const seen = new Set(), out = []; for (const r of list) { const k = r.ix || nameKey(r.n); if (seen.has(k + r.e)) continue; seen.add(k + r.e); out.push(r); if (out.length >= n) break; } return out; };
  const reihen = [];
  const add = (id, titel, sub, list, link) => { if (list.length >= 4) reihen.push({ id, titel, sub, link, etfs: list.map(mini) }); };
  add("top10", "Die 10 größten ETFs", "nach Fondsvolumen", take(pool.filter((r) => r.kl === "Aktien").sort(byVol), 10), "#/etfs?sort=v");
  const REG = [["welt", "Die ganze Welt"], ["usa", "USA"], ["europa", "Europa"], ["deutschland", "Deutschland"], ["em", "Schwellenländer"], ["japan", "Japan"], ["asien", "Asien-Pazifik"], ["china", "China"], ["indien", "Indien"]];
  for (const [re, t] of REG) add("re-" + re, t, "Aktien-ETFs, größte zuerst", take(pool.filter((r) => r.re === re && r.kl === "Aktien" && !r.th.length && !r.sti.includes("hedged")).sort(byVol)), "#/etfs?re=" + re + "&kl=Aktien");
  add("quant", "Höchster Quant-Gesamtwert", "Aktien-ETFs ab 100 Mio. € Volumen, mindestens 50 % der Aktien mit Quant-Wert", take(pool.filter((r) => r.q != null && big(r)).sort((a, b) => b.q - a.q)), "#/etfs?sort=q");
  add("kosten", "Niedrigste Kosten: Welt-Aktien", "laufende Kosten (TER) pro Jahr, ab 100 Mio. € Volumen", take(pool.filter((r) => r.re === "welt" && r.kl === "Aktien" && r.t != null && big(r) && !r.th.length).sort((a, b) => a.t - b.t || byVol(a, b))), "#/etfs?re=welt&kl=Aktien&sort=t");
  add("dividende", "Dividende", "ausschüttende Dividenden-Strategien", take(pool.filter((r) => r.sti.includes("dividende") && r.kl === "Aktien").sort(byVol)), "#/etfs?sti=dividende");
  add("esg", "Nachhaltig (ESG)", "größte ESG- und SRI-ETFs", take(pool.filter((r) => r.sti.includes("esg") && r.kl === "Aktien").sort(byVol)), "#/etfs?sti=esg");
  add("anleihen", "Anleihen", "Staats- und Unternehmensanleihen", take(pool.filter((r) => r.kl === "Anleihen").sort(byVol)), "#/etfs?kl=Anleihen");
  add("geldmarkt", "Geldmarkt", "Tagesgeld-ähnliche ETFs", take(pool.filter((r) => r.kl === "Geldmarkt").sort(byVol)), "#/etfs?kl=Geldmarkt");
  add("immo", "Immobilien & Rohstoffe", "REITs, Gold, Rohstoffe", take(pool.filter((r) => r.kl === "Immobilien" || r.kl === "Rohstoffe").sort(byVol)), "#/etfs?kl=Immobilien");
  const jahr = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
  add("neu", "Neu aufgelegt", "in den letzten 12 Monaten", pool.filter((r) => r.au && r.au >= jahr).sort((a, b) => (b.au < a.au ? -1 : 1)).slice(0, 15), "#/etfs?sort=au");
  add("nurtr", "Nur außerbörslich", "bei Trade Republic handelbar, nicht an Xetra", take(pool.filter((r) => r.tr && !r.xe).sort(byVol)), "#/etfs?tr=1&xe=0");
  // Themen: Kachel je Thema mit Anzahl, Median 1 Jahr, "x von y im Plus"
  const themen = Object.entries(T.LABELS.themen).map(([k, label]) => {
    const list = pool.filter((r) => r.th.includes(k));
    const p = list.map((r) => r.p["1J"]).filter((v) => v != null).sort((a, b) => a - b);
    return { k, label, n: list.length, plus: p.filter((v) => v > 0).length, mitP: p.length, median: p.length ? r2(p[Math.floor(p.length / 2)]) : null, top: take(list.sort(byVol), 15).map(mini) };
  }).filter((t) => t.n >= 3).sort((a, b) => b.n - a.n);
  // Gleicher Index, viele Anbieter: Kachel je Indexgruppe
  const gIndex = idx.filter((g) => !/:hebel|:cc/.test(g.k)).map((g) => {
    const list = g.isins.map((i) => rows.find((r) => r.i === i)).filter(Boolean);
    const ts = list.map((r) => r.t).filter((v) => v != null);
    const p = list.map((r) => r.p["1J"]).filter((v) => v != null);
    const largest = list.slice().sort(byVol).find((r) => serieOf.has(r.i)) || list.slice().sort(byVol)[0];
    return { k: g.k, label: g.label, n: g.n, anbieter: new Set(list.map((r) => r.e)).size, tMin: ts.length ? Math.min(...ts) : null, tMax: ts.length ? Math.max(...ts) : null, pMin: p.length ? Math.min(...p) : null, pMax: p.length ? Math.max(...p) : null, vol: list.reduce((s, r) => s + (r.v || 0), 0), spark: largest ? spark(largest.i) : null, groesster: largest ? mini(largest) : null };
  }).sort((a, b) => b.vol - a.vol);
  const start = { schema: "vu-vorsorge-ucits-start-1.0.0", generatedAt: new Date().toISOString().slice(0, 10), held: gIndex.slice(0, 6), gruppen: gIndex.slice(0, 30), reihen, themen,
    anzahl: (() => { const v = rows.filter((r) => r.vz); return { alle: v.length, tradeRepublic: v.filter((r) => r.tr).length, scalable: v.filter((r) => r.sc).length, avd: v.filter((r) => r.av === true).length, anbieter: new Set(v.map((r) => r.e)).size, ausgeblendet: rows.length - v.length }; })() };

  /* Ausgabe */
  const out = resolve(args.out);
  if (existsSync(join(out, "d"))) rmSync(join(out, "d"), { recursive: true });
  mkdirSync(join(out, "d"), { recursive: true });
  const FIELDS = ["i", "wkn", "n", "e", "el", "w", "t", "lk", "tk", "s", "av", "sx", "sq", "v", "ev", "sw", "rp", "au", "tr", "sc", "xe", "tg", "us", "ix", "kl", "re", "th", "sti", "p", "pa5", "ps", "st", "q", "qc", "fc", "hn", "kgv", "sib", "d", "vz"];
  const stand = uni.stand;
  const count = (fn) => rows.filter(fn).length;
  const meta = {
    schema: "vu-vorsorge-ucits-liste-1.0.0", generatedAt: new Date().toISOString().slice(0, 10), esmaStand: stand,
    quellen: { universum: "ESMA FIRDS", anbieter: "Anbieter-Webseiten und Basisinformationsblaetter", kurse: "LS Exchange (Kurs, ohne Ausschuettungen)", quant: "Vision Universe Quant" },
    regeln: { quantMinAbdeckung: QUANT_MIN_COVER },
    frische: kennzahl(rows, STICHTAG), bestaende: bestandKennzahl(rows.filter((r) => r.vz && best[r.i]?.positionen?.length).map((r) => ({ e: r.e, stand: best[r.i].stand })), STICHTAG), anteilswerte,
    anzahl: { alle: rows.length, tradeRepublic: count((r) => r.tr), scalable: count((r) => r.sc), mitAnbieterdaten: count((r) => r.d === 2), mitBestaenden: count((r) => r.hn), mitWertentwicklung: count((r) => r.ps), mitQuant: count((r) => r.q != null), avd: count((r) => r.av === true), us: count((r) => r.us) },
  };
  writeFileSync(join(out, "liste.json"), JSON.stringify({ ...meta, fields: FIELDS, rows: rows.map((r) => FIELDS.map((k) => r[k] ?? null)) }));
  writeFileSync(join(out, "start.json"), JSON.stringify(start));
  writeFileSync(join(out, "gruppen.json"), JSON.stringify({ schema: "vu-vorsorge-ucits-gruppen-1.0.0", index: idx, labels: T.LABELS }));
  /* Sprünge an der LS Exchange prüfen (behutsam, höchstens 250 Abfragen); bestätigt zählt der Wert, sonst nicht. */
  if (spruenge.length && args["sprung-pruefen"] !== "false") {
    const http = makeHttp({ spacingMs: 1200, timeoutMs: 30000 }); let ok = 0;
    for (const x of spruenge.slice(0, 250)) {
      try {
        const h = await lsxLookup(http, x.isin); if (!h) continue;
        if (bestaetigt(x.r, await lsxHistory(http, h.id), x.k.von, x.k.bis)) { x.f.r1 = x.r; kursBis.set(x.k.bis, (kursBis.get(x.k.bis) || 0) + 1); ok++; }
      } catch { /* ohne zweite Quelle kein Wert */ }
    }
    console.log("Kurssprünge geprüft", Math.min(spruenge.length, 250), "von", spruenge.length, "bestätigt", ok);
  }
  writeFileSync(join(out, "firmen.json"), JSON.stringify({ schema: "vu-vorsorge-ucits-firmen-1.0.0", faktoren: FACT, kurs1j: [...kursBis].sort((a, b) => b[1] - a[1])[0]?.[0] || null, r1Waehrung: "EUR",
    firmen: Object.fromEntries([...firmen].map(([t, f]) => [t, f])), eu: Object.fromEntries([...firmenEU].filter(([, f]) => f.r1 != null)) }));
  for (const [k, v] of Object.entries(detail)) writeFileSync(join(out, "d", k + ".json"), JSON.stringify(v));
  console.log(JSON.stringify(meta.anzahl), "Kursreihen", JSON.stringify(reihen0), "Indexgruppen", idx.length, "Aktien", firmen.size);
  console.log("Frische", JSON.stringify(meta.frische));
  console.log("Bestaende", JSON.stringify(meta.bestaende));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
