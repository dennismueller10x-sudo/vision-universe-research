/* Kleinere Haeuser, die ihre volle Positionsliste offen zum Herunterladen anbieten (31.12.2026):
   Robeco, ARK Invest Europe (mit Rize), KraneShares und Avantis. Nur Positionen; Kosten und Risikoklasse kommen weiter
   aus dem Basisinformationsblatt. Keine Abfrage hinter Login, Zielgruppen-Dialog oder Bot-Schutz. */
import { helpers } from "./issuers.mjs";
import { xlsxRows } from "./xlsx.mjs";

const { num, isoDate } = helpers;
const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
const pos = (name, isin, gewicht, x = {}) => ({ name, isin: ISIN_RE.test(isin || "") ? isin : null, ticker: null, gewicht, land: null, sektor: null, klasse: null, ...x });
const nur = (stand, positionen) => ({ fakten: {}, holdings: { stand, positionen: positionen.filter((p) => p.name && p.gewicht != null) }, kidUrl: null, nav: null });
const tmj = (s) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ""); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

/** Robeco: "Detailed Net Asset Valuation" je Fonds; Gewicht als Anteil (0,0035 = 0,35 %). */
export function robecoBestand(rows) {
  const hi = rows.findIndex((r) => r.includes("Security ISIN")), H = rows[hi] || [], at = (n) => H.indexOf(n);
  const stand = isoDate((rows.flat().find((c) => /^As Of Date:/i.test(c || "")) || "").replace(/^As Of Date:\s*/i, ""));
  const z = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[at("Security Description")] && num(r[at("Weight In Percentage")]));
  return { stand, positionen: z.map((r) => { const k = r[at("Asset Classification")] || "";
    return pos(r[at("Security Description")], r[at("Security ISIN")], num(r[at("Weight In Percentage")]) * 100, { klasse: /^CASH|^CURRENC|RECEIV|PAYAB/i.test(k) ? "Cash" : k || null }); }) };
}
const ROB = "https://www.robeco.com";
const robeco = {
  id: "robeco",
  async index(http) {
    const html = await http.req(`${ROB}/en-int/products/funds?vehicle=etf`, { as: "text" });
    return new Map([...html.matchAll(/isin-([a-z]{2}[a-z0-9]{9}\d)\/([a-z0-9()%-]*ucits-etf[a-z0-9()%-]*)/g)].map((m) => [m[1].toUpperCase(), { id: m[1], slug: m[2] }]));
  },
  dateien: new Map(), // eine Datei je Fonds, viele Anteilsklassen
  async fund(http, isin, meta) {
    const html = await http.req(`${ROB}/en-int/products/funds/isin-${isin.toLowerCase()}/${meta?.slug || "etf"}`, { as: "text" });
    const datei = (html.match(/Detailed_Net_Asset_Valuation_[A-Z0-9_]+\.xlsx/i) || [])[0];
    if (!datei || !html.toUpperCase().includes(isin)) return nur(null, []);
    if (!this.dateien.has(datei)) this.dateien.set(datei, robecoBestand(xlsxRows(await http.req(`${ROB}/files/doce/${datei}`, { as: "buffer" }))));
    const b = this.dateien.get(datei);
    return nur(b.stand, b.positionen);
  },
};

/** ARK Invest Europe: Blatt "Data from TT/MM/JJJJ" mit Name, ISIN, Weight ("9.23%"), Currency. */
export function arkBestand(rows) {
  const hi = rows.findIndex((r) => r.includes("ISIN") && r.includes("Weight")), H = rows[hi] || [], at = (n) => H.indexOf(n);
  const z = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[at("Name")] && r[at("Weight")]);
  return { stand: tmj(rows.flat().find((c) => /^Data from/i.test(c || ""))), positionen: z.map((r) => pos(r[at("Name")], r[at("ISIN")], num(String(r[at("Weight")]).replace("%", "")) * (/%/.test(r[at("Weight")]) ? 1 : 100))) };
}
const ARK = "https://europe.ark-funds.com";
const ark = {
  id: "ark",
  async index(http) {
    const liste = await http.req(`${ARK}/funds/`, { as: "text" }), out = new Map();
    for (const pfad of new Set([...liste.matchAll(/href="(\/funds\/(?:active|index)-etfs\/[a-z0-9-]+\/)"/g)].map((m) => m[1]))) {
      try {
        const html = await http.req(ARK + pfad, { as: "text" });
        const isin = (html.match(/\bIE[A-Z0-9]{9}\d\b/) || [])[0], datei = (html.match(/\/funds\/[a-z0-9/-]*full-fund-holdings-download\//) || [])[0];
        if (isin && datei) out.set(isin, { id: datei });
      } catch { /* einzelne Seite fehlt */ }
    }
    return out;
  },
  async fund(http, isin, meta) {
    if (!meta?.id) return nur(null, []);
    const b = arkBestand(xlsxRows(await http.req(ARK + meta.id, { as: "buffer" })));
    return nur(b.stand, b.positionen);
  },
};

export function csvZeilen(text) {
  return String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map((z) => [...z.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] ?? m[2] ?? "").replace(/""/g, '"').trim()));
}
/** KraneShares: CSV mit "As of JJJJ-MM-TT"; Identifier ist die ISIN. */
export function kraneBestand(text) {
  const rows = csvZeilen(text), hi = rows.findIndex((r) => r.includes("Company Name")), H = rows[hi] || [], at = (n) => H.indexOf(n);
  const stand = (text.match(/As of (\d{4}-\d{2}-\d{2})/) || [])[1] || null;
  const z = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[at("Company Name")] && num(r[at("% of Net Assets")]) != null);
  return { stand, positionen: z.map((r) => pos(r[at("Company Name")], r[at("Identifier")], num(r[at("% of Net Assets")]), { klasse: /cash/i.test(r[at("Type")] || "") ? "Cash" : r[at("Type")] || null })) };
}
const KRANE = "https://kraneshares.eu";
const kraneshares = {
  id: "kraneshares",
  async index(http) {
    const out = new Map();
    for (const t of ["kwebln", "kstrln", "koidln"]) {
      try {
        const html = await http.req(`${KRANE}/etf/${t}/`, { as: "text" });
        const z = {}; for (const m of html.matchAll(/\bIE[A-Z0-9]{9}\d\b/g)) z[m[0]] = (z[m[0]] || 0) + 1;
        const datei = (html.match(new RegExp(`/csv/[0-9_]+_${t}_holdings\\.csv`)) || [])[0];
        if (datei) for (const isin of Object.keys(z).sort((a, b) => z[b] - z[a]).slice(0, 1)) out.set(isin, { id: datei });
      } catch { /* einzelne Seite fehlt */ }
    }
    return out;
  },
  async fund(http, isin, meta) {
    if (!meta?.id) return nur(null, []);
    const b = kraneBestand(await http.req(KRANE + meta.id, { as: "text" }));
    return nur(b.stand, b.positionen);
  },
};

/** Avantis: die Seite "Total Holdings" traegt alle Positionen mit Tagesdatum im Seitentext. */
export function avantisBestand(html) {
  const stand = isoDate(((html.match(/etfHoldingsAsOfDate:"([^"]*)"/) || [])[1] || "").replace(/\//g, "-"));
  const teil = html.slice(Math.max(0, html.indexOf("etfHoldings:["))), positionen = [];
  for (const m of teil.matchAll(/\{name:"((?:[^"\\]|\\.)*)",ticker:"[^"]*",securityType:"([^"]*)",cusip:"[^"]*",isin:"([^"]*)"[^{}]*?weight:"(-?[\d.,]+)%"/g))
    positionen.push(pos(JSON.parse(`"${m[1]}"`).replace(/\s+(FOREIGN )?COMMON STOCK\b.*$/i, ""), m[3], num(m[4]), { klasse: /cash|currency/i.test(m[2]) ? "Cash" : m[2] || null }));
  return { stand, positionen };
}
const AVANTIS = { IE0003R87OG3: "295032351307042", IE000K975W13: "20910451307042", IE000RJECXS5: "840303451307042" };
const avantis = {
  id: "avantis",
  async index() { return new Map(Object.entries(AVANTIS).map(([i, id]) => [i, { id }])); },
  async fund(http, isin, meta) {
    if (!meta?.id) return nur(null, []);
    const b = avantisBestand(await http.req(`https://www.avantisinvestors.com/ucitsetf/en-de/total-holdings/${meta.id}/?type=ucitsetf`, { as: "text" }));
    return nur(b.stand, b.positionen);
  },
};

export const KLEIN_ADAPTERS = { robeco, ark, kraneshares, avantis };
