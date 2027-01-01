/* Vorsorge · ETF-Welt: Ersatzlisten fuer ETFs, deren Anbieter keine Positionsliste abrufen laesst (Owner-Auftrag 01.01.2027).
   Drei Wege, alle ohne Abruf beim Anbieter und immer mit Hinweistext (htext) auf der Seite:
     teil   Ausschnitt: Die FTSE-Regionalindizes sind Teilmengen des FTSE All-World. Aus der vollen Liste des iShares FTSE All-World
            werden die Laender der Region genommen und auf 100 % gerechnet.
     ucits  anderer physischer ETF auf denselben oder einen fast gleichen Index.
     mix    Fonds im Fonds (Vanguard LifeStrategy): die Bausteine mit ihren veroeffentlichten Anteilen, jeder Baustein ueber einen anderen
            ETF auf denselben oder einen fast gleichen Index.
     top    die groessten Positionen des Fonds selbst, einzeln auf einer oeffentlichen Fondsseite nachgeschlagen und woechentlich geprueft
            (recherche/etf-toplisten.json, WOCHENPRUEFUNG.md). Unvollstaendig, daher ohne Quant-Wert, Laender und Branchen.
     us     US-Schwesterfonds desselben Hauses oder auf denselben Index: SEC Form N-PORT (gemeinfrei), liegt als
            vorsorge/data/holdings/<Serie>.json im Repo. Quartalsweise und mit Verzug, daher ohne Quant-Wert und Bewertung.
   Nur eindeutige Paare. Weicht die Strategie ab (z. B. WisdomTree Artificial Intelligence: anderer Index als der US-Fonds WTAI), gilt `top` oder es bleibt die Luecke. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const AW = "IE000OL3XN92"; // iShares FTSE All World, volle Liste mit Laendern
const EUROZONE = ["Deutschland", "Frankreich", "Niederlande", "Spanien", "Italien", "Belgien", "Finnland", "Irland", "Österreich", "Portugal", "Griechenland"];
const EUROPA_EX_UK = [...EUROZONE, "Schweiz", "Schweden", "Dänemark", "Norwegen", "Polen"];
export const REGIONEN = {
  japan: ["FTSE Japan", ["Japan"]],
  europa: ["FTSE Developed Europe", [...EUROPA_EX_UK, "Vereinigtes Königreich"]],
  europaExUk: ["FTSE Developed Europe ex UK", EUROPA_EX_UK],
  eurozone: ["FTSE Developed Eurozone", EUROZONE],
  nordamerika: ["FTSE North America", ["Vereinigte Staaten", "Kanada"]],
  asienExJapan: ["FTSE Developed Asia Pacific ex Japan", ["Australien", "Hongkong", "Korea", "Neuseeland", "Singapur"]],
};
const teil = (r) => ({ art: "teil", key: r }), ucits = (q, gleich = true) => ({ art: "ucits", key: q, gleich }), us = (s, gleich = false) => ({ art: "us", key: s, gleich });

const mix = (k) => ({ art: "mix", key: k }), top = (k) => ({ art: "top", key: k });
/* LifeStrategy: Anteile in Prozent laut Fondsseite, Stand 2026 (30.06. bzw. 30.09.). Der Aktienteil (All-World, Developed World, Nordamerika,
   S&P 500, Regionen, Schwellenlaender) ergibt zusammen die Weltgewichte und steht deshalb als ein Baustein. Rest auf 100 %: Kasse, anteilig verteilt. */
const WELTANLEIHEN = "IE00B3F81409", TREASURY = "IE00BF2GFH28", EUROSTAAT = "IE00B3S5XW04", USDCORP = "IE0003LGI4Z6", EURCORP = "IE00B3T9LM79", GILT = "IE00B3W74078";
export const MIX = {
  lifestrategy20: { aktien: 20, teile: [[AW, 20.4], [WELTANLEIHEN, 19.1], [TREASURY, 19.2], [EUROSTAAT, 16.5], [USDCORP, 15.9], [EURCORP, 5.9], [GILT, 3.1]] },
  lifestrategy40: { aktien: 40, teile: [[AW, 40.2], [WELTANLEIHEN, 19.2], [TREASURY, 15.2], [EUROSTAAT, 10.1], [USDCORP, 9.8], [EURCORP, 3.6], [GILT, 1.9]] },
  lifestrategy60: { aktien: 60, teile: [[AW, 60.2], [WELTANLEIHEN, 19.2], [TREASURY, 7.7], [EUROSTAAT, 5], [USDCORP, 5], [EURCORP, 1.9], [GILT, 1]] },
  lifestrategy80: { aktien: 80, teile: [[AW, 80.6], [WELTANLEIHEN, 19.3]] },
};
/* Klassen, deren Stammdatenname den Fonds nicht nennt ("VANGUARD FUNDS PLC ..."); Zuordnung ueber die Boersenkurzbezeichnung. */
const ISIN = {
  IE00B95PGT31: teil("japan"), IE00BKX55Q28: ucits("IE00B00FV128"), IE00BH04GW44: { ...ucits("IE00B3W74078"), klasse: "Anleihen" }, IE00BGYWFL94: { ...ucits("IE0003LGI4Z6", false), klasse: "Anleihen" },
  IE00BG47KB92: ucits("IE00B3F81409", false), IE00BZ163M45: ucits("IE00BF2GFH28", false), IE000S0PSP47: ucits("IE00BF2GFH28", false),
  IE0009A5ADV9: ucits("IE000YKHGYN2"), IE000G1H7OC0: ucits("IE000YKHGYN2"),
};
const V = "^VANGUARD ", W = "^WISDOMTREE ", F = "^FIDELITY ";
const NAMEN = [
  [V + "FTSE ALL-WORLD HIGH DIVIDEND YIELD", top("vhyl")], [F + "GLOBAL QUALITY INCOME", top("fgqi")], [F + "US QUALITY INCOME", top("fusd")],
  [W + "ARTIFICIAL INTELLIGENCE UCITS", top("wtai")], [W + "GLOBAL QUALITY DIVIDEND GROWTH", top("ggra")],
  [V + "FTSE JAPAN\\b", teil("japan")], [V + "FTSE DEVELOPED EUROPE EX[ -]U\\.?K", teil("europaExUk")], [V + "FTSE DEVELOPED EUROPE UCITS", teil("europa")],
  [V + "FTSE (DEVELOPED )?EUROZONE UCITS", teil("eurozone")], [V + "FTSE NORTH AMERICA UCITS", teil("nordamerika")], [V + "FTSE DEVELOPED ASIA PACIFIC EX JAPAN", teil("asienExJapan")],
  [V + "FTSE 250\\b", ucits("IE00B00FV128")], [V + "FTSE GLOBAL ALL-CAP", us("VT", true)],
  [V + "RUSSELL 1000 (US )?GROWTH", ucits("IE0005E8B9S4")], [V + "RUSSELL 1000 (US )?VALUE", ucits("IE0002EKOXU6")],
  [V + "RUSSELL 2000 US SMALL", ucits("IE00BJ38QD84")], [V + "RUSSELL MID-CAP", us("IWR", true)],
  [V + "LIFESTRATEGY 20%", mix("lifestrategy20")], [V + "LIFESTRATEGY 40%", mix("lifestrategy40")], [V + "LIFESTRATEGY 60%", mix("lifestrategy60")], [V + "LIFESTRATEGY 80%", mix("lifestrategy80")],
  [V + "ESG GLOBAL ALL CAP", us("ESGV+VSGX")], [V + "ESG NORTH AMERICA ALL CAP", us("ESGV")], [V + "USD EMERGING MARKETS GOVERNMENT", us("VWOB")],
  [V + "USD TREASURY BOND", ucits("IE00BF2GFH28", false)],
  [V + "US TREASURY 0-1", ucits("IE00BGR7L912", false)], [V + "US TREASURY 1-3", ucits("IE00BF2FNG46", false)],
  [V + "US TREASURY 3-7", ucits("IE00BF2FNQ44", false)], [V + "US TREASURY 7-10", ucits("IE00BF2FN646", false)],
  [V + "U\\.?K\\.? GILT", ucits("IE00B3W74078")], [V + "GLOBAL AGGREGATE BOND", ucits("IE00B3F81409", false)],
  [V + "EUR CORPORATE BOND", ucits("IE00B3T9LM79")], [V + "USD CORPORATE BOND", ucits("IE0003LGI4Z6", false)],
  [V + "EUR EUROZONE GOVERNMENT 1-3", ucits("IE00B6YX5F63")], [V + "EUR EUROZONE GOVERNMENT (BOND|BD)", ucits("IE00B3S5XW04")],
  [W + "EUROPE DEFEN[CS]E", us("WDEF")], [W + "ASIA DEFEN[CS]E", us("WDAF")], [W + "GLOBAL DEFEN[CS]E", us("WDGF")],
  [W + "INDIA EARNINGS", us("EPI")], [W + "US EFFICIENT CORE", us("NTSX")], [W + "US HIGH DIVIDEND", us("DHS")],
  [W + "US QUALITY DIVIDEND GROWTH", us("DGRW")], [W + "US QUALITY GROWTH", us("QGRW")], [W + "US VALUE", us("WTV")],
  [W + "EMERGING MARKETS HIGH DIVIDEND", us("DEM")], [W + "EMERGING MARKETS SMALLCAP DIVIDEND", us("DGS")], [W + "EMERGING MARKETS EX-STATE-OWNED", us("XSOE")],
  [W + "EUROPE SMALLCAP DIVIDEND", us("DFE")], [W + "EUROPE EQUITY", us("HEDJ")], [W + "JAPAN EQUITY", us("DXJ")],
  [W + "GLOBAL EX-USA QUALITY DIVIDEND", us("DNL")], [W + "GLOBAL HIGH DIVIDEND", us("DEW")], [W + "CLOUD COMPUTING", us("WCLD")],
  [W + "CYBERSECURITY", us("WCBR")], [W + "BIOREVOLUTION", us("WDNA")], [W + "QUANTUM COMPUTING", us("WQTM")],
  [W + "PHYSICAL AI", us("WDRN")], [W + "NEW ECONOMY REAL ESTATE", us("WTRE")], [W + "TRUE EMERGING MARKETS", us("XC")],
  [F + "US FUNDAMENTAL LARGE CAP CORE", us("FFLC")], [F + "US FUNDAMENTAL LARGE CAP GROWTH", us("FFLG")], [F + "US FUNDAMENTAL SMALL-MID CAP", us("FFSM")],
  [F + "US EQUITY DYNAMIC BUFFER", us("FBUF")], [F + "US EQUITY ENHANCED YIELD", us("FYEE")],
  ["^ARK INNOVATION", us("ARKK")], ["^ARK GENOMIC REVOLUTION", us("ARKG")], ["^ARK SPACE", us("ARKX")],
  ["^PIMCO (ADVANTAGE )?US SHORT-TERM HIGH YIELD", us("HYS")], ["^PICTET AI ENHANCED US EQUITY", us("PQUS")],
  ["^PLUS KOREA DEFEN[CS]E INDUSTRY", us("KDEF")], ["^PLUS KOREA MANUFACTURING CORE", us("KMCA")],
  ["^DIMENSIONAL US CORE EQUITY MARKET", us("DFAU")], ["^GLOBAL X RENEWABLE ENERGY PRODUCERS", us("RNRG")], ["^YIELDMAX SEMICONDUCTOR", us("CHPY")],
].map(([re, e]) => [new RegExp(re, "i"), e]);

export function ersatzFuer(isin, name) {
  if (ISIN[isin]) return ISIN[isin];
  const n = String(name || "").replace(/[®™]/g, "").replace(/\bU\.S\.\s*/g, "US ").replace(/\s+/g, " ").trim();
  return (NAMEN.find(([re]) => re.test(n)) || [])[1] || null;
}

const tag = (s) => (s ? s.split("-").reverse().join(".") : "–");
export function ersatzText(e, quelle) {
  if (e.art === "teil") return `Der Anbieter stellt keine frei abrufbare Liste bereit. Gezeigt ist der Ausschnitt ${REGIONEN[e.key][0]} aus der vollen Liste des iShares FTSE All-World (${AW}), auf 100 % gerechnet. Die Gewichte können leicht abweichen`;
  if (e.art === "ucits") return `Der Anbieter stellt keine frei abrufbare Liste bereit. Gezeigt sind die Bestände eines anderen ETF auf ${e.gleich ? "denselben" : "einen fast gleichen"} Index (${e.key}). ${e.gleich ? "Die Gewichte können leicht abweichen" : "Einzelne Positionen und Gewichte können abweichen"}`;
  if (e.art === "mix") return `Der Anbieter stellt keine frei abrufbare Liste bereit. Der Fonds besteht aus mehreren ETFs: rund ${MIX[e.key].aktien} % Aktien weltweit und ${100 - MIX[e.key].aktien} % Anleihen. Gezeigt ist der Inhalt dieser Bausteine, nachgebildet mit anderen ETFs auf gleiche oder fast gleiche Indizes (${MIX[e.key].teile.map(([i]) => i).join(", ")}). Einzelne Papiere und Gewichte können abweichen`;
  if (e.art === "top") return `Der Anbieter stellt keine frei abrufbare Liste bereit. Gezeigt sind die ${quelle.positionen.length} größten Positionen laut ${new URL(quelle.quelle).hostname.replace(/^www\./, "")}, Stand ${tag(quelle.stand)}`;
  if (e.key === "ESGV+VSGX") return `Der Anbieter stellt keine frei abrufbare Liste bereit. Gezeigt sind die Bestände der beiden US-Fonds Vanguard ESG U.S. Stock (ESGV) und Vanguard ESG International Stock (VSGX), nach Marktgröße gemischt (${Math.round(quelle.usAnteil)} % USA), laut Meldung an die US-Börsenaufsicht SEC, Stand ${tag(quelle.stand)}. Gewichte und einzelne Titel können abweichen`;
  return `Der Anbieter stellt keine frei abrufbare Liste bereit. Gezeigt sind die Bestände des US-Fonds ${quelle.fondsname} (${e.key}) ${e.gleich ? "auf denselben Index" : "mit ähnlicher Ausrichtung"} laut Meldung an die US-Börsenaufsicht SEC, Stand ${tag(quelle.stand)}. Der europäische ETF kann davon abweichen`;
}

/** Laender der Region aus einer vollen Liste, Gewichte auf 100 % gerechnet; zu duenn -> null. */
export function ausschnitt(liste, region) {
  const r = REGIONEN[region], laender = new Set(r?.[1] || []), pos = (liste?.positionen || []).filter((p) => laender.has(p.land) && p.gewicht > 0 && p.klasse === "Aktien");
  const sum = pos.reduce((s, p) => s + p.gewicht, 0);
  if (pos.length < 20 || !(sum > 0)) return null;
  return { stand: liste.stand, positionen: pos.map((p) => ({ ...p, gewicht: (p.gewicht / sum) * 100 })).sort((a, b) => b.gewicht - a.gewicht) };
}

/** Fonds im Fonds: Bausteine nach Anteil gemischt; fehlt ein Baustein, gibt es keine Liste (keine halbe Mischung). */
export function mische(key, best) {
  const teile = MIX[key]?.teile || [], ges = teile.reduce((s, [, w]) => s + w, 0), je = new Map(); let stand = null, anzahl = 0;
  if (!teile.length) return null;
  for (const [isin, w] of teile) {
    const b = best[isin], klasse = isin === AW ? "Aktien" : "Anleihen", pos = (b?.positionen || []).filter((p) => p.gewicht > 0 && !/MONEY|CASH|LIQU/i.test(p.klasse || "")), sum = pos.reduce((s, p) => s + p.gewicht, 0);
    if (pos.length < 20 || !(sum > 90)) return null;
    if (b.stand && (!stand || b.stand < stand)) stand = b.stand;
    for (const p of pos) {
      const g = (p.gewicht / sum) * (w / ges) * 100, k = p.isin || "#" + anzahl, da = je.get(k);
      if (da) da.gewicht += g; else { je.set(k, { ...p, gewicht: g, klasse: p.klasse || klasse }); anzahl++; }
    }
  }
  return { stand, positionen: [...je.values()].sort((a, b) => b.gewicht - a.gewicht) };
}
/** Zwei US-Fonds (USA, Welt ohne USA) nach Marktgroesse: Ein Titel wiegt im Welt-Fonds (VT) soviel wie im Teilfonds mal dessen Anteil;
    der Median dieses Verhaeltnisses ist der Anteil. Geprueft am 31.05.2026: NVIDIA 5,3 % berechnet, 5,2 % veroeffentlicht. */
export function mischeUs(usa, rest, welt) {
  if (!usa || !rest || !welt) return null;
  const w = new Map(welt.positionen.filter((p) => p.isin).map((p) => [p.isin, p.gewicht]));
  const anteil = (l) => { const r = l.positionen.filter((p) => w.has(p.isin)).map((p) => w.get(p.isin) / p.gewicht).sort((a, b) => a - b); return r.length >= 10 ? r[r.length >> 1] : null; };
  const a = anteil(usa), b = anteil(rest); if (!a || !b) return null;
  const u = a / (a + b), la = {};
  for (const [l, k] of [[usa, u], [rest, 1 - u]]) for (const [n, v] of l.la || []) la[n] = (la[n] || 0) + v * k;
  return { stand: usa.stand < rest.stand ? usa.stand : rest.stand, usAnteil: u * 100, anzahl: usa.anzahl + rest.anzahl, la: Object.entries(la).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([n, v]) => [n, Math.round(v * 100) / 100]),
    positionen: [[usa, u], [rest, 1 - u]].flatMap(([l, k]) => l.positionen.map((p) => ({ ...p, gewicht: p.gewicht * k }))).sort((x, y) => y.gewicht - x.gewicht) };
}

const regionName = new Intl.DisplayNames(["de"], { type: "region" });
const land = (c) => { if (!/^[A-Z]{2}$/.test(c || "")) return null; try { const n = regionName.of(c); return n === c ? null : n; } catch { return null; } };
const KLASSE = { EQUITY: "Aktien", BOND: "Anleihen", CASH: "Liquidität", FUND: "Fonds" };
/** Sicherheiten aus der Wertpapierleihe und Geldmarktfonds stehen in N-PORT mit in der Liste, gehoeren aber nicht zur Anlage. */
const SICHERHEIT = /REPURCHASE|\bREPO\b|CASH FUNDS?|MONEY MARKET|\bMM-|DREY(FUS)? (INST|TRSY)|SECURITIES LENDING|LIQUIDITY FUND|GOVERNMENT (OBLIG|PORTFOLIO)|CASH (M|COLLATERAL)/i;
/** Datei vorsorge/data/holdings/<Serie>.json -> Sammlerformat. Die Datei nennt die 100 groessten Positionen und die Gesamtzahl. */
export function nportListe(d, normLand = (x) => x) {
  if (!d?.holdings?.length || !(d.positions > 0)) return null;
  const I = Object.fromEntries(d.rowFields.map((k, i) => [k, i]));
  const ohne = d.holdings.filter((r) => SICHERHEIT.test(r[I.name] || "")).length;
  const positionen = d.holdings.filter((r) => r[I.weight] > 0 && !SICHERHEIT.test(r[I.name] || "")).map((r) => ({
    name: r[I.name], isin: r[I.isin] || null, ticker: r[I.vuTicker] || null, gewicht: r[I.weight] * 100, land: normLand(land(r[I.country])), sektor: null, klasse: KLASSE[r[I.assetType]] || null,
  }));
  const la = {}; let summe = 0;
  for (const x of d.exposures?.countries || []) if (x.weight > 0) { const n = normLand(land(x.key)) || "Ohne Angabe"; la[n] = (la[n] || 0) + x.weight * 100; summe += x.weight * 100; }
  return positionen.length ? { stand: d.asOf, fondsname: d.seriesName, anzahl: Math.max(d.positions - ohne, positionen.length), positionen, la: summe > 50 ? Object.entries(la).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => [k, Math.round(Math.min(100, v) * 100) / 100]) : null } : null;
}
/** Symbol -> Datei, nur fuer die hier benutzten US-Fonds. */
export function ladeNport(dir, normLand) {
  const out = {}; if (!existsSync(dir)) return out;
  const will = new Set(NAMEN.map(([, e]) => e).concat(Object.values(ISIN)).filter((e) => e.art === "us").flatMap((e) => e.key.split("+")).concat("VT"));
  for (const f of readdirSync(dir)) {
    if (!/^S\d+\.json$/.test(f)) continue;
    const roh = readFileSync(join(dir, f), "utf8"), kopf = /"listings":\[(.*?)\]/.exec(roh.slice(0, 4000))?.[1] || "";
    const s = [...kopf.matchAll(/"symbol":"([^"]+)"/g)].map((m) => m[1]).find((x) => will.has(x));
    if (s) { const l = nportListe(JSON.parse(roh), normLand); if (l) out[s] = l; }
  }
  const esg = mischeUs(out.ESGV, out.VSGX, out.VT); if (esg) out["ESGV+VSGX"] = esg;
  return out;
}
/** Nachgeschlagene groesste Positionen (recherche/etf-toplisten.json) -> Sammlerformat; zu alt oder unplausibel -> keine Liste. */
export const TOP_TAGE = 75;
export function ladeToplisten(datei, stichtag, normLand = (x) => x) {
  const out = {}; if (!existsSync(datei)) return out;
  for (const [k, f] of Object.entries(JSON.parse(readFileSync(datei, "utf8")).fonds || {})) {
    const positionen = (f.positionen || []).map(([name, ticker, gewicht, c]) => ({ name, isin: null, ticker, gewicht, land: normLand(land(c)), sektor: null, klasse: "Aktien" }));
    const summe = positionen.reduce((s, p) => s + p.gewicht, 0), tage = (Date.parse(stichtag) - Date.parse(f.stand)) / 864e5;
    if (positionen.length < 10 || !(summe > 0 && summe <= 100) || !(f.anzahl >= positionen.length) || !(tage <= TOP_TAGE)) continue;
    out[k] = { stand: f.stand, anzahl: f.anzahl, quelle: f.quelle, positionen: positionen.sort((a, b) => b.gewicht - a.gewicht), la: [], nurTop: true };
  }
  return out;
}
/** Hoechstalter einer N-PORT-Liste in Tagen: quartalsweise, bis 60 Tage Verzug, ein ausgelassenes Quartal Reserve. */
export const NPORT_TAGE = 300;
