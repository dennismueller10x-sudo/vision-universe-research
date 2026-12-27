/* Vorsorge · Anteilswerte von Anbietern mit Zielgruppen-Abfrage: L&G und First Trust.

   Owner-Freigabe 27.12.2026 (docs/ETF_DATA_RIGHTS.md Punkt 5): Kurse mit der Angabe "Deutschland, Privatanleger", nie
   "professionell", kein Login, kein Captcha, nach der ersten Sperre (403/429) Schluss. Beide Seiten laufen auf derselben
   Technik und bieten die Preishistorie jeder Anteilsklasse als CSV-Download an (Datum, Anteilswert, Waehrung). Es sind reine
   Anteilswerte ohne Ausschuettungen; die Waehrung steht in der Datei. Die Verzeichnisse nutzt auch
   bestaende-zielgruppe.mjs (Positionslisten). UBS und Deka: siehe dort bzw. issuers.mjs. */

/** Anbieter mit Zielgruppen-Abfrage: HTTP-Client ohne Wiederholung bei 429, Abbruch nach der ersten Sperre. */
export const ZIELGRUPPE = new Set(["lg", "firsttrust", "deka"]);
const zahl = (x) => { const v = x == null || x === "" ? NaN : Number(String(x).replace(/,/g, "")); return Number.isFinite(v) ? v : null; };
const tag = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x || "") ? x : null);

/** Preishistorie "Date,NAV,Currency" -> { art, waehrung, reihe } oder null (leer, Fehlertext, wechselnde Waehrung). */
export function preisCsv(text) {
  const z = String(text || "").trim().split(/\r?\n/), k = (z[0] || "").split(",");
  if (k[0] !== "Date" || !/NAV/.test(k[1] || "") || k[2] !== "Currency") return null;
  const p = z.slice(1).map((l) => l.split(",")).filter((c) => tag(c[0]) && zahl(c[1]) > 0), cur = new Set(p.map((c) => c[2]));
  return p.length && cur.size === 1 && /^[A-Z]{3}$/.test([...cur][0]) ? { art: "nav", waehrung: [...cur][0], reihe: p.map((c) => [c[0], zahl(c[1])]).sort((a, b) => (a[0] < b[0] ? -1 : 1)) } : null;
}

/* ------------------------------------------------------------------ L&G */
export const LG = "https://fundcentres.landg.com";
/** Fondsliste, Zielgruppe 150 = "Germany Private Investor (German)": ein Abruf fuer alle Klassen, mit letztem Anteilswert. */
export const LG_LISTE = `${LG}/srp/api/fund-centre/48?audience=150&language=3`;
/** -> Map ISIN -> { id (Anteilsklasse), pfad, navWert, stichtag, navWaehrung, auflage } */
export function lgVerzeichnis(j) {
  const codes = (l) => (l || []).map((x) => x?.code_name || x), felder = codes(j?.metadata?.share_class_fields), out = new Map();
  for (const f of j?.funds || []) for (const s of f.share_classes || []) {
    const x = Object.fromEntries(felder.map((k, i) => [k, s.data?.[i]]));
    if (x.shareclassISIN) out.set(x.shareclassISIN, { id: s.id, pfad: x.shareclassPageURL, navWert: zahl(x.midPrice), stichtag: tag(x.midPrice__date), navWaehrung: /^[A-Z]{3}$/.test(x.shareclassCurrency || "") ? x.shareclassCurrency : null, auflage: tag(x.launchDate),
      name: klassenName(f.data?.[0], x.shortName), ertragsverwendung: ertrag(x.shortName), ter: zahl(x.ter), waehrung: x.shareclassCurrency || null });
  }
  return out;
}
/** "L&G Cyber Security UCITS ETF" + "USD Thes." -> voller Name der Anteilsklasse (ohne ihn stuende das Boersenkuerzel in der App). */
const klassenName = (fonds, klasse) => (fonds ? [fonds, klasse].filter(Boolean).join(" - ").replace(/\s+/g, " ").trim() : null);
const ertrag = (klasse) => (/\b(Thes|Acc)/i.test(klasse || "") ? "Thesaurierend" : /\b(Auss|Dis)/i.test(klasse || "") ? "Ausschüttend" : null);
const ohneBestand = { stand: null, positionen: [] }; // Bestaende kommen aus bestaende-zielgruppe.mjs
async function nurNav(adapter, http, isin, meta) {
  let nav = null;
  if (meta?.id && meta.id !== isin) { try { nav = await adapter.nav(http, isin, meta); } catch (e) { if (/HTTP_(403|429)/.test(e.message)) throw e; } }
  return { fakten: { name: meta?.name || null, ter: meta?.ter ?? null, ertragsverwendung: meta?.ertragsverwendung || null, waehrung: meta?.waehrung || nav?.waehrung || meta?.navWaehrung || null }, holdings: ohneBestand, kidUrl: null, nav };
}
export const lg = {
  id: "lg",
  async index(http) { return lgVerzeichnis(await http.req(LG_LISTE)); },
  async nav(http, isin, meta) {
    const n = preisCsv(await http.req(`${LG}/srp/api/price-history/${meta.id}?pricetype_id=84`, { as: "text" }));
    // Vor der Auflage der Klasse stehen vereinzelte Werte (IE00B3CNHJ55: Juni 2008, danach drei Monate nichts).
    const reihe = n?.reihe.filter(([d]) => !meta.auflage || d >= meta.auflage);
    return reihe?.length ? { ...n, reihe } : null;
  },
  fund(http, isin, meta) { return nurNav(this, http, isin, meta); },
};

/* ------------------------------------------------------------------ First Trust */
export const FT = "https://www.ftglobalportfolios.com";
export const FT_LISTE = `${FT}/de/retail/Products/`;
/** Produktseite fuer deutsche Privatanleger -> Map ISIN -> { id (Boersennotiz), fundId, navWaehrung } */
export function ftVerzeichnis(html) {
  const raw = /<script id="srpdata-products"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] || "{}", out = new Map();
  for (const f of JSON.parse(raw.replace(/,\s*([}\]])/g, "$1")).funds || []) for (const s of f.shareclasses || []) {
    // Der Anteilswert wird je Notiz und Waehrung ausgegeben; genommen wird die in der Waehrung der Klasse.
    const l = (s.listings || []).find((x) => x.currency === s.currency) || (s.listings || [])[0];
    if (s.isin) out.set(s.isin, { id: l?.id ?? null, fundId: f.id, navWaehrung: l?.currency || null,
      name: klassenName(s.fundName || f.displayName, s.shortName), ertragsverwendung: ertrag(s.type || s.shortName), waehrung: s.currency || null });
  }
  return out;
}
export const firsttrust = {
  id: "firsttrust",
  async index(http) { return ftVerzeichnis(await http.req(FT_LISTE, { as: "text" })); },
  async nav(http, isin, meta) { return meta.id ? preisCsv(await http.req(`${FT}/srp/api/listing-price-history/${meta.id}?currency=${meta.navWaehrung}&pricetype_id=114`, { as: "text" })) : null; },
  fund(http, isin, meta) { return nurNav(this, http, isin, meta); },
};
