/* Vorsorge · Emittenten-Adapter fuer UCITS-ETFs (Eigentuemerentscheidung 18.12.2026,
   docs/ETF_DATA_RIGHTS.md Punkt 5).

   Jeder Adapter liefert:
     index()        -> Map ISIN -> Kennung beim Emittenten (eine Anfrage fuer alle Fonds)
     fund(isin, id) -> { fakten, holdings, kidUrl, nav }
       fakten   : ter, sri, laufendeKosten, transaktionskosten, auflage, replikation,
                  ertragsverwendung, fondsvolumen, waehrung, name (fehlende Felder = null)
       holdings : { stand, positionen: [{ name, isin, ticker, gewicht (Prozent), klasse, land, sektor }] }
       nav      : { art: "gesamtrendite" | "bereinigt" | "nav", reihe: [[datum, wert]], waehrung? } oder null
                  ("nav" = reiner Anteilswert: bei ausschuettenden Fonds ohne Ausschuettungen)
     nav(http, isin, meta) -> nur die NAV-Reihe (eine Anfrage je Fonds; taeglicher Lauf scripts/vorsorge/etf-nav-tag.mjs)
     index() traegt bei iShares, SPDR, HSBC, Global X und Janus Henderson zusaetzlich stichtag (und navWert, navWaehrung):
       Stand aller Fonds in einem Sammelabruf
     navPunkt(http, isin, meta) -> { stichtag, navWert, navWaehrung }: nur der letzte Anteilswert (Goldman Sachs)
   Abruf schonend: ein Client je Lauf mit Abstand zwischen Anfragen. Invesco blockt
   automatische Abrufe (HTTP 406) und ist bewusst nicht angebunden; die Zugangsabfrage
   von Xtrackers fuer KID-Dokumente wird nicht umgangen. */
import { xlsxRows } from "./xlsx.mjs";

const UA = "VisionUniverseResearch/1.0 (+https://research.visionuniverse.de)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const raw = String(v);
  if (/^\s*-?\d+(\.\d+)?(e[-+]?\d+)?\s*$/i.test(raw)) return Number(raw);
  const m = raw.match(/-?\d[\d.,]*/);
  if (!m) return null;
  let s = m[0].replace(/[.,]+$/, "");
  s = /,\d{1,6}$/.test(s) && !/\.\d{1,6}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  let n = Number(s);
  if (!Number.isFinite(n)) return null;
  if (/\bMrd\b|\bbn\b|billion/i.test(raw)) n *= 1e9; else if (/\bMio\b|\bM\b|million/i.test(raw)) n *= 1e6;
  return n;
};
const isoDate = (v) => {
  const s = String(v ?? "").trim();
  let m;
  if ((m = s.match(/^(\d{4})-?(\d{2})-?(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4})/))) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    const [day, month] = b > 12 ? [b, a] : [a, b]; // MM.DD.YYYY (VanEck) erkennen
    return `${m[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }
  if ((m = s.match(/^(\d{1,2})[\s-]([A-Za-z]{3})[a-z]*[\s-](\d{4})/))) {
    const mon = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[2].toLowerCase()) / 3 + 1;
    if (mon >= 1) return `${m[3]}-${String(mon).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
};
export const helpers = { num, isoDate };

/** sperreSofort: 429 wird nicht wiederholt (taegliche Laeufe hoeren bei der ersten Sperre auf). */
export function makeHttp({ spacingMs = 700, timeoutMs = 60000, log = () => {}, sperreSofort = false } = {}) {
  let last = 0, count = 0;
  async function req(url, { method = "GET", headers = {}, body, as = "json", ua = UA, retries = 2 } = {}) {
    for (let attempt = 0; ; attempt++) {
      const wait = last + spacingMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now(); count++;
      try {
        const r = await fetch(url, { method, headers: { "user-agent": ua, accept: "*/*", ...headers }, body, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
        if (!r.ok) {
          if (attempt < retries && ((r.status === 429 && !sperreSofort) || r.status >= 500)) { await sleep(3000 * (attempt + 1)); continue; }
          throw Error("HTTP_" + r.status);
        }
        if (as === "buffer") return Buffer.from(await r.arrayBuffer());
        const text = await r.text();
        return as === "text" ? text : JSON.parse(text);
      } catch (e) {
        if (attempt < retries && !/HTTP_4/.test(e.message)) { await sleep(3000 * (attempt + 1)); continue; }
        log(`${method} ${url.replace(/[?#].*$/, "")} -> ${e.message}`);
        throw e;
      }
    }
  }
  return { req, get count() { return count; } };
}

const pctRows = (rows) => rows.filter((p) => p.gewicht != null);
const scaleToPercent = (rows) => {
  const sum = rows.reduce((s, p) => s + (p.gewicht || 0), 0);
  return sum > 0 && sum < 1.5 ? rows.map((p) => ({ ...p, gewicht: p.gewicht * 100 })) : rows;
};

/* ------------------------------------------------------------------ iShares */
const ISH_API = "https://www.ishares.com/varnish-api/uk-retail01-product-data/product-data/api/v2/get-product-data?appSubType=ISHARES&appType=PRODUCT_PAGE&locale=de_DE&targetSite=de-ishares-v2&userType=individual&excludeContent=true";
const ishComponent = (http, id, component) => http.req(`${ISH_API}&portfolioId=${id}&component=${component}`);
const dp = (json, comp, container) => json?.componentsByNameMap?.[comp]?.containersByNameMap?.[container]?.dataPointsByNameMap || {};
const ishares = {
  id: "ishares",
  async index(http) {
    const j = await http.req("https://www.ishares.com/varnish-api/blk-product-screener-server/api/v1/product-screener/product-data?country=de&language=de&siteName=de-ishares-v2&userType=individual");
    const out = new Map();
    for (const [pid, f] of Object.entries(j || {})) if (f?.isin) out.set(f.isin, { id: f.portfolioId || pid, name: f.fundName, ticker: f.localExchangeTicker, stichtag: isoDate(f.navAmountAsOf?.r), navWert: num(f.navAmount?.r), navWaehrung: f.seriesBaseCurrencyCode || null });
    return out;
  },
  async nav(http, isin, meta) {
    const nav = ishNavSeries(dp(await ishComponent(http, meta.id, "performance"), "performance", "chart"));
    // Anteilswert zum Ende der Reihe: damit setzt der Tageslauf thesaurierende Klassen aus dem Sammelabruf fort.
    // Die Reihe steht in der Waehrung der Anteilsklasse ("EUR Hedged" eines Dollarfonds: Euro), nicht in der des Fonds.
    if (nav && meta.navWaehrung) nav.waehrung = meta.navWaehrung;
    if (nav && meta.stichtag && meta.navWert > 0 && nav.reihe.at(-1)[0] === meta.stichtag) nav.roh = [meta.stichtag, meta.navWert];
    return nav;
  },
  async fund(http, isin, meta) {
    const kf = dp(await ishComponent(http, meta.id, "keyFundFacts"), "keyFundFacts", "default");
    const v = (k) => kf[k]?.value ?? null;
    const fakten = {
      name: meta.name || null, ter: num(v("emeaMgt")), auflage: isoDate(v("inceptionDate")), replikation: v("productStructure") || v("fundMethodologyTypeCode"),
      ertragsverwendung: v("useOfProfitsCode"), fondsvolumen: num(v("totalNetAssetsFundLevel")), waehrung: v("baseCurrencyCode"), index: v("indexSeriesName"),
    };
    const h = dp(await ishComponent(http, meta.id, "holdings.all"), "holdings", "all");
    const col = (k) => h[k]?.value || [];
    const names = col("issueName");
    const holdings = {
      stand: isoDate(h.asOfDate?.value),
      positionen: pctRows(names.map((n, i) => ({ name: n, isin: col("isin")[i] || null, ticker: col("ticker")[i] || null, gewicht: num(col("holdingPercent")[i]), klasse: col("assetClass")[i] || null, land: col("countryOfRisk")[i] || null, sektor: col("sectorName")[i] || null }))),
    };
    let kidUrl = null;
    try {
      const docs = dp(await ishComponent(http, meta.id, "fundHeader"), "fundHeader", "documents").documents?.value || [];
      const kid = docs.find((d) => d.material === "EUPRIIP" && d.language === "de") || docs.find((d) => /priip/i.test(d.url || ""));
      if (kid?.url) kidUrl = "https://www.ishares.com/gls-download/literature/kiid/" + String(kid.url).split("/").pop();
    } catch { /* KID optional */ }
    let nav = null;
    try { nav = await this.nav(http, isin, meta); } catch { /* NAV optional */ }
    return { fakten, holdings, kidUrl, nav };
  },
};
/** iShares-Chartdaten: navData mit Datumsreihe (dateList/navDates) zusammenfuehren, falls vorhanden. */
export function ishNavSeries(p) {
  const pick = (k) => {
    const d = p[k] || {};
    const v = d.value || [], dates = d.asOfDate;
    if (!Array.isArray(dates) || dates.length !== v.length || !v.length) return null;
    return dates.map((x, i) => [isoDate(x), num(v[i])]).filter(([x, y]) => x && y != null);
  };
  const tr = pick("performanceData");
  if (tr?.length) return { art: "gesamtrendite", reihe: tr };
  const nav = pick("navData");
  return nav?.length ? { art: "nav", reihe: nav } : null;
}

/* ----------------------------------------------------------------- Vanguard */
const VG_URL = "https://www.de.vanguard/gpx/graphql";
const vgQuery = (http, query, variables) => http.req(VG_URL, { method: "POST", headers: { "content-type": "application/json", "x-consumer-id": "de7", "apollographql-client-name": "gpx" }, body: JSON.stringify({ query, variables }) });
const vanguard = {
  id: "vanguard",
  /** Neue Fonds fehlen in der Fondsliste der Website; die API loest ISINs direkt auf. */
  async probe(http, isin) { return this.resolve(http, isin); },
  async resolve(http, isin) {
    const j = await vgQuery(http, `query($i:[String!]){funds(isins:$i){portId profile{fundFullName}}}`, { i: [isin] });
    const f = j?.data?.funds?.[0];
    return f?.portId ? { id: f.portId, name: f.profile?.fundFullName || null } : null;
  },
  async index(http) {
    const html = await http.req("https://www.de.vanguard/professionell/anlageprodukte/etf", { as: "text", retries: 0 }).catch(async () => {
      const r = await fetch("https://www.de.vanguard/professionell/anlageprodukte/etf", { headers: { "user-agent": UA } }); return r.text();
    });
    const ids = [...new Set([...html.matchAll(/portIds(?:&quot;|\\?")\s*:\s*(?:&quot;|\\?")([\d,]+)/g)].flatMap((m) => m[1].split(",")))];
    const out = new Map();
    for (let i = 0; i < ids.length; i += 60) {
      const j = await vgQuery(http, `query($ids:[String!]){funds(portIds:$ids){portId profile{fundFullName polarisPdtTypeIndicator identifiers(altIds:["ISIN"]){altIdValue}}}}`, { ids: ids.slice(i, i + 60) });
      for (const f of j?.data?.funds || []) {
        const isin = f.profile?.identifiers?.[0]?.altIdValue;
        if (isin && /ETF/i.test(f.profile?.polarisPdtTypeIndicator || "ETF")) out.set(isin, { id: f.portId, name: f.profile.fundFullName });
      }
    }
    return out;
  },
  async fund(http, isin, meta) {
    const ids = { ids: [String(meta.id)] };
    const safe = (q) => vgQuery(http, q, ids).catch(() => ({}));
    const pr = (await safe(`query($ids:[String!]){funds(portIds:$ids){profile{fundFullName distributionStrategy etfReplicationMethodology fundInceptionDate fundCurrency
      feesAndExpenses(getLatest:true){feesAndExpensesType{expenseType(codes:["ADJEXPRTPC","TRDEXPRTPC"]){code value}}}}}}`))?.data?.funds?.[0]?.profile || {};
    const fees = [].concat(pr.feesAndExpenses?.feesAndExpensesType || []).flatMap((t) => t.expenseType || []);
    const fee = (c) => num(fees.find((e) => e.code === c)?.value);
    const hist = (await safe(`query($ids:[String!]){polarisAnalyticsHistory(portIds:$ids){monthly{valuation{fund(getLatest:true){items{TNA{fundAssetAmount effectiveDate currency}}}}
      analytics{fund(getLatest:true){items{codes{SUMRISKIND{analyticValue}}}}}}}}`))?.data?.polarisAnalyticsHistory?.[0]?.monthly || {};
    const tnaList = hist.valuation?.fund?.items?.[0]?.TNA || [];
    const tna = tnaList.find((t) => t.currency === pr.fundCurrency) || tnaList[0];
    const sri = num(hist.analytics?.fund?.items?.[0]?.codes?.SUMRISKIND?.analyticValue);
    const fakten = { name: pr.fundFullName || meta.name || null, ter: fee("ADJEXPRTPC"), laufendeKosten: fee("ADJEXPRTPC"), transaktionskosten: fee("TRDEXPRTPC"), sri,
      auflage: isoDate(pr.fundInceptionDate), replikation: pr.etfReplicationMethodology || null, ertragsverwendung: pr.distributionStrategy || null, fondsvolumen: tna ? num(tna.fundAssetAmount) : null, waehrung: pr.fundCurrency || null };
    const positionen = []; let key = null, stand = null;
    for (let page = 0; page < 10; page++) {
      const h = await vgQuery(http, `query($ids:[String!],$k:String){borHoldings(portIds:$ids){holdings(limit:1500,lastItemKey:$k){items{issuerName securityLongDescription ticker isin marketValuePercentage securityType effectiveDate bloombergIsoCountry} totalHoldings lastItemKey}}}`, { ids: [String(meta.id)], k: key });
      const block = (h?.data?.borHoldings || [])[0]?.holdings || {};
      for (const it of block.items || []) {
        stand ||= isoDate(it.effectiveDate);
        positionen.push({ name: it.securityLongDescription || it.issuerName, isin: it.isin || null, ticker: it.ticker || null, gewicht: num(it.marketValuePercentage), klasse: it.securityType || null, land: it.bloombergIsoCountry || null, sektor: null });
      }
      key = block.lastItemKey || null;
      if (!key) break;
    }
    let nav = null;
    try {
      const items = (await vgQuery(http, `query H($portIds:[String!]!){funds(portIds:$portIds){pricingDetails{navPrices(limit:-1){items{price currencyCode asOfDate}}}}}`, { portIds: [String(meta.id)] }))?.data?.funds?.[0]?.pricingDetails?.navPrices?.items || [];
      if (items.length) nav = { art: "nav", reihe: items.map((it) => [isoDate(it.asOfDate), num(it.price)]) };
    } catch { /* NAV optional */ }
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: `https://fund-docs.vanguard.com/${isin.toLowerCase()}_priipskid_de.pdf`, nav };
  },
};

/* ---------------------------------------------------------------- Xtrackers */
const XT = "https://etf.deutsche-am.com/api/pdp/de-de/etf/";
/** Bestandsliste aus der Antwort /holdings. Dach-ETFs (z. B. IE00B3Y8D011) schicken davor eine Tabelle "Top Bestandteile" mit Links als Namen
    und der ISIN in Spalte 1: gelesen wird nur die Tabelle mit der ISIN als Zeilenkopf und dem Gewicht in Spalte 1. */
export function xtrackersBestand(h) {
  const kopf = (t, key) => String((t.columns || []).find((c) => c.key === key)?.value || "");
  const tab = h?.tables || [], t = tab.find((x) => /^ISIN$/i.test(kopf(x, "header")) && /gewicht/i.test(kopf(x, "column_1"))) || tab.find((x) => !(x.columns || []).length) || {};
  const cell = (c) => { const v = c && typeof c === "object" ? c.sortValue ?? c.value : c; return v && typeof v === "object" ? null : v; };
  const positionen = (t.values || []).map((r) => ({ name: cell(r.column_0), isin: /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(cell(r.header) || "") ? cell(r.header) : null, ticker: null, gewicht: num(cell(r.column_1)), land: cell(r.column_3) || null, sektor: cell(r.column_4) || null, klasse: cell(r.column_5) || null })).map((p) => ({ ...p, name: /\p{L}/u.test(p.name || "") ? p.name : p.isin })).filter((p) => p.name);
  return { positionen, stand: isoDate((String(t.disclaimers?.[0]?.text || "").match(/(\d{1,2}\.\d{1,2}\.\d{4})/) || [])[1]) };
}
const xtrackers = {
  id: "xtrackers",
  /** Gehoert die ISIN zu DWS/Xtrackers? Fremde ISINs liefern eine fast leere Antwort. */
  async probe(http, isin) {
    const t = await http.req(XT + isin + "/pdpMetaTagsTealium", { as: "text", retries: 0 });
    return t.length > 5000;
  },
  async index() { return new Map(); }, // Fondsliste liegt hinter der Zugangsabfrage; Zuordnung ueber den Xetra-Namen
  async nav(http, isin) {
    const c = await http.req(XT + isin + "/performancechart");
    const reihe = (c?.values || []).map((v) => [new Date(v[0]).toISOString().slice(0, 10), num(v?.[1]?.[0]?.[0])]);
    const cur = (String(c?.seriesConfiguration?.[0]?.identifier || "").match(/\(([A-Z]{3})\)/) || [])[1];
    return reihe.length ? { art: "nav", reihe, waehrung: cur || null } : null;
  },
  async fund(http, isin) {
    const meta = await http.req(XT + isin + "/pdpMetaTagsTealium").catch(() => null);
    const items = [];
    (function walk(o) { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") { if ("key" in o && "value" in o) items.push(o); Object.values(o).forEach(walk); } })(meta?.pdpResult?.pageSections || meta);
    const kv = (re) => { const it = items.find((i) => re.test(String(i.key))); return it ? (typeof it.value === "object" ? it.value?.value ?? JSON.stringify(it.value) : it.value) : null; };
    const fakten = { name: kv(/^(Fondsname|Name)$/i), ter: num(kv(/Pauschalgeb/i)), sri: num(kv(/Risiko-Indikator/i)), laufendeKosten: num(kv(/^Gesamte laufende Kosten/i) ?? kv(/laufende Kosten/i)), transaktionskosten: num(kv(/davon Transaktionskosten/i)),
      auflage: isoDate(kv(/Auflegungstermin der Anteilsklasse/i)), replikation: kv(/Produktmethode/i), ertragsverwendung: kv(/Ertragsverwendung/i), fondsvolumen: num(kv(/Gesamtes Fondsverm/i)), waehrung: kv(/Fondsw.hrung|W.hrung/i) };
    const { stand, positionen } = xtrackersBestand(await http.req(XT + isin + "/holdings"));
    let nav = null;
    try { nav = await this.nav(http, isin); if (nav?.waehrung && !fakten.waehrung) fakten.waehrung = nav.waehrung; } catch { /* NAV optional */ }
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: null, nav };
  },
};

/* ------------------------------------------------------------------- Amundi */
const AM_CTX = { countryCode: "DEU", languageCode: "de", userProfileName: "RETAIL" };
const AM_CHARS = ["ISIN", "SHARE_MARKETING_NAME", "TER", "DISTRIBUTION_POLICY", "FUND_REPLICATION_METHODOLOGY", "LAUNCH_DATE", "FUND_AUM", "SRI", "CURRENCY", "POSITION_AS_OF_DATE", "COMPOSITION_OF_COST"];
const pct100 = (v) => (v == null ? null : Math.round(v * 1e6) / 1e4); // Amundi liefert Kosten als Anteil
const amundiPost = (http, body) => http.req("https://www.amundietf.de/mapi/ProductAPI/getProductsData", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const amundiNav = (adj, off) => {
  const toSeries = (arr) => arr.map((x) => [new Date(x.date).toISOString().slice(0, 10), num(x.data)]);
  return adj.length ? { art: "bereinigt", reihe: toSeries(adj) } : off.length ? { art: "nav", reihe: toSeries(off) } : null;
};
const amundi = {
  id: "amundi",
  /** Sammelabruf: NAV-Reihen vieler Fonds in einer Anfrage, ab einem Datum. -> Map ISIN -> nav */
  async navSammel(http, isins, von) {
    const range = { startDate: von + "T00:00:00.000Z", endDate: "2050-01-01T00:00:00.000Z" };
    const j = await amundiPost(http, { context: AM_CTX, productIds: isins, productType: "PRODUCT", characteristics: ["ISIN"],
      historics: [{ indicator: "countervalorisedAdjustedNAV", ...range }, { indicator: "officialNav", ...range }] });
    const out = new Map();
    for (const p of j?.products || []) {
      const hist = (name) => (p.historics || []).find((h) => h.indicator === name)?.historicalData || [];
      const nav = amundiNav(hist("countervalorisedAdjustedNAV"), hist("officialNav"));
      if (nav) out.set(p.characteristics?.ISIN || p.productId, nav);
    }
    return out;
  },
  async index(http) {
    const j = await amundiPost(http, { context: AM_CTX, productType: "PRODUCT", characteristics: ["ISIN", "SHARE_MARKETING_NAME"] });
    const out = new Map();
    for (const p of j?.products || []) { const isin = p.characteristics?.ISIN || p.productId; if (isin) out.set(isin, { id: isin, name: p.characteristics?.SHARE_MARKETING_NAME || null }); }
    return out;
  },
  async fund(http, isin) {
    const range = { startDate: "1000-01-01T00:00:00.000Z", endDate: "2050-01-01T00:00:00.000Z" };
    const j = await amundiPost(http, { context: AM_CTX, productIds: [isin], productType: "PRODUCT", characteristics: AM_CHARS,
      historics: [{ indicator: "countervalorisedAdjustedNAV", ...range }, { indicator: "officialNav", ...range }], composition: { compositionFields: ["date", "isin", "bbg", "name", "weight", "type", "sector", "countryOfRisk", "currency", "quantity"] } });
    const p = j?.products?.[0] || {}, c = p.characteristics || {};
    const cost = c.COMPOSITION_OF_COST || {};
    const fakten = { name: c.SHARE_MARKETING_NAME || null, ter: num(c.TER), sri: num(c.SRI), laufendeKosten: pct100(num(cost?.ogcCosts?.eaOgc)), transaktionskosten: pct100(num(cost?.transactionCost?.eaTrx)),
      auflage: isoDate(c.LAUNCH_DATE), replikation: c.FUND_REPLICATION_METHODOLOGY || null, ertragsverwendung: c.DISTRIBUTION_POLICY || null, fondsvolumen: num(c.FUND_AUM), waehrung: c.CURRENCY || null };
    const rows = (p.composition?.compositionData || []).map((r) => r.compositionCharacteristics || r);
    const positionen = scaleToPercent(rows.map((r) => ({ name: r.name, isin: r.isin || null, ticker: r.bbg || null, gewicht: num(r.weight), klasse: r.type || null, land: r.countryOfRisk || null, sektor: r.sector || null })));
    const hist = (name) => (p.historics || []).find((h) => h.indicator === name || h.name === name)?.historicalData || [];
    const nav = amundiNav(hist("countervalorisedAdjustedNAV"), hist("officialNav"));
    return { fakten, holdings: { stand: isoDate(rows[0]?.date || c.POSITION_AS_OF_DATE), positionen: pctRows(positionen) }, kidUrl: `https://www.amundietf.de/pdfDocuments/kid-priips/${isin}/DEU/DEU`, nav };
  },
};

/* --------------------------------------------------------------- SPDR/SSGA */
/** Stand der Bestandsdatei: "Holdings As Of:" steht in einer Zelle, das Datum in der naechsten (bis 30.12.2026 nicht gelesen). */
export function spdrStand(rows) {
  const z = rows.find((r) => r.some((c) => /Holdings As Of/i.test(c || ""))) || [], i = z.findIndex((c) => /Holdings As Of/i.test(c || ""));
  return i < 0 ? null : isoDate(String(z[i]).replace(/.*As Of:?\s*/i, "")) || isoDate(z[i + 1]);
}
/** Bestandsdatei in drei Aufbauten: Aktien/Anleihen ("Percent of Fund"), CLO-ETFs (Identifier = ISIN, "Weight") und der
    Rohstoff-ETF (Identifier = CUSIP, Swap-Zeilen "TRS"). Die beiden letzten wurden bis 31.12.2026 nicht gelesen. */
export function spdrBestand(rows) {
  const hi = rows.findIndex((r) => (r.includes("ISIN") && r.some((c) => /Percent of Fund/i.test(c))) || (r.includes("Identifier") && r.includes("Weight")));
  const H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c)), z = (r, i) => (i >= 0 && r[i] && r[i] !== "-" ? r[i] : null);
  const iI = at(/^(ISIN|Identifier)$/), iN = at(/Security Name|^Name$/i), iW = at(/Percent of Fund|^Weight$/i), iC = at(/Country/i), iS = at(/Sector/i);
  return hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[iN] && num(r[iW]) != null).map((r) => ({ name: r[iN], isin: H[iI] === "ISIN" || /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(r[iI] || "") ? r[iI] || null : null, ticker: null, gewicht: num(r[iW]), land: z(r, iC), sektor: z(r, iS), klasse: null }));
}
const spdr = {
  id: "spdr",
  async index(http) {
    const j = await http.req("https://www.ssga.com/bin/v1/ssmp/fund/fundfinder?country=de&language=en_gb&role=institutional&product=etfs&ui=fund-finder");
    const out = new Map();
    for (const f of j?.data?.funds?.etfs?.datas || []) {
      const docs = JSON.stringify(f.documentPdf || []);
      const isin = (docs.match(/isin=([A-Z]{2}[A-Z0-9]{9}\d)/) || docs.match(/\b(IE[A-Z0-9]{9}\d|LU\d{10})\b/) || [])[1];
      const kid = (docs.match(/"path":"([^"]*kids\?[^"]*)"/) || [])[1] || null;
      const aum = aumWert(f.aum);
      // Dateikennung aus dem Link der Bestandsdatei (z. B. stz-fp), nicht aus dem Boersenkuerzel (SPYZ GY gibt 404).
      const fileId = (docs.match(/holdings-daily-emea-en-([a-z0-9-]+)\.xlsx/) || docs.match(/navhist-emea-en-([a-z0-9-]+)\.xlsx/) || [])[1];
      if (isin) out.set(isin, { id: fileId || String(f.fundTicker || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").trim().replace(/\s+/g, "-"), name: f.fundName, ter: f.ter?.[1] ?? null, auflage: f.inceptionDate?.[1] || null, kid, volumen: aum?.wert ?? null, volWaehrung: aum?.waehrung || null, stichtag: isoDate(f.asOfDate?.[1]) });
    }
    return out;
  },
  async nav(http, isin, meta) {
    const nr = xlsxRows(await http.req(`https://www.ssga.com/library-content/products/fund-data/etfs/emea/navhist-emea-en-${meta.id}.xlsx`, { as: "buffer" }));
    const reihe = nr.map((r) => [isoDate(r[0]), num(r[1])]).filter(([d, v]) => d && v != null && /^\d{4}-/.test(d));
    return reihe.length ? { art: "nav", reihe, waehrung: (nr.find((r) => /NAV Currency/i.test(r[0] || "")) || [])[1] || null } : null;
  },
  async fund(http, isin, meta) {
    // Manche Fonds (z. B. Swap-ETFs) haben keine taegliche Bestandsliste: dann nur Kennzahlen und NAV.
    let rows = [];
    try { rows = xlsxRows(await http.req(`https://www.ssga.com/library-content/products/fund-data/etfs/emea/holdings-daily-emea-en-${meta.id}.xlsx`, { as: "buffer" })); } catch { /* ohne Bestaende */ }
    const stand = spdrStand(rows);
    const positionen = spdrBestand(rows);
    const kidUrl = meta.kid ? new URL(meta.kid, "https://www.ssga.com").href : `https://www.ssga.com/library-content/kids?isin=${isin}&documentType=kid&country=de&language=de&ticker=${meta.id}`;
    const kidDe = kidUrl.replace(/language=[a-z]{2}/, "language=de");
    let nav = null;
    try { nav = await this.nav(http, isin, meta); } catch { /* NAV optional */ }
    return { fakten: { name: meta.name, ter: num(meta.ter), auflage: isoDate(meta.auflage), waehrung: meta.volWaehrung || nav?.waehrung || null, fondsvolumen: meta.volumen }, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: kidDe, nav };
  },
};

/** Fondsvolumen in Kurzschreibweise ("$6,26 M", "€1.234,5 Mio", "£2.1bn") -> { wert absolut, waehrung }. */
export function aumWert(x) {
  const t = String(x || "").trim();
  const m = t.replace(/^JPY\s*¥/, "JPY").match(/^([$€£]|USD|EUR|GBP|CHF|JPY)?\s*([\d.,]+)\s*(K|M|Mio|Mn|B|Bn|Mrd)?\b/i);
  if (!m) return null;
  let z = m[2];
  if (/,\d{1,2}$/.test(z)) z = z.replace(/\./g, "").replace(",", "."); else z = z.replace(/,/g, "");
  const n = Number(z);
  if (!Number.isFinite(n) || n <= 0) return null;
  const f = { k: 1e3, m: 1e6, mio: 1e6, mn: 1e6, b: 1e9, bn: 1e9, mrd: 1e9 }[String(m[3] || "").toLowerCase()] || 1;
  const w = { "$": "USD", "€": "EUR", "£": "GBP" }[m[1]] || (m[1] ? m[1].toUpperCase() : null);
  return { wert: n * f, waehrung: w };
}

/* ------------------------------------------------------------------- VanEck */
const VE_COOKIE = "ve-country=current%3Dde%26previous%3D; ve-country-de=iso%3Dde%26investortype%3Dretail%26language%3Dde%26disclaimer%3Dtrue%26foreigntax%3Dfalse%26foreigntaxdisclaimer%3Dfalse";
const VE_FILTER = { InvType: "etf", AssetClass: ["di", "gl", "haa", "ree", "re", "ste", "th", "cob", "emmb", "eugb", "mu", "dia", "crb"], Funds: ["haamf", "emmbi"], ShareClass: [], TableType: "ov", SortCol: "ticker", isasc: true, FilterFunds: [""], CurrentPageId: "166588", CountryIso: "de", LanguageIso: "de", InvestorType: "" };
const vaneck = {
  id: "vaneck",
  async index(http) {
    const j = await http.req("https://www.vaneck.com/Main/FundListingUcits/GetFundData/", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded; charset=UTF-8", "x-requested-with": "XMLHttpRequest", cookie: VE_COOKIE }, body: "filterJson=" + encodeURIComponent(JSON.stringify(VE_FILTER)) });
    const out = new Map();
    for (const f of j?.Result?.FundSet || []) {
      const row = Object.fromEntries((f.RowData || []).map((r) => [String(r.Header).toLowerCase(), r.Value ?? r.DisplayValue]));
      if (f.ISIN) out.set(f.ISIN, { id: f.FundID, name: f.FundName, ter: row.ter ?? null, auflage: f.InceptionDate, ertrag: f.IncomeTreatment, volumen: row.totalnetassets ?? null });
    }
    return out;
  },
  async nav(http, isin, meta) {
    const end = new Date(), mm = String(end.getUTCMonth() + 1).padStart(2, "0"), dd = String(end.getUTCDate()).padStart(2, "0");
    const c = await http.req(`https://www.vaneck.com/Main/HypotheticalChartBlock/GetChartSeriesData/?ticker=${encodeURIComponent(meta.id)}&blockId=196274&startDate=01%2F01%2F2000&endDate=${mm}%2F${dd}%2F${end.getUTCFullYear()}`);
    const etf = (Array.isArray(c) ? c : []).find((x) => !/Index/i.test(x.name || "")) || null;
    const reihe = (etf?.data || []).map((x) => { const [y, m, d, v] = String(x).split(","); return [`${y}-${String(Number(m) + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, num(v)]; });
    return reihe.length ? { art: "gesamtrendite", reihe, waehrung: "USD" } : null;
  },
  async fund(http, isin, meta) {
    const j = await http.req(`https://www.vaneck.com/Main/HoldingsBlock/GetContent/?blockid=194732&pageid=233164&ticker=${encodeURIComponent(meta.id)}`);
    const d = j?.data || j?.Data || {};
    const positionen = (d.Holdings || []).map((h) => ({ name: h.HoldingName, isin: h.ISIN || null, ticker: h.Label || null, gewicht: num(h.Weight), land: h.Country || null, sektor: h.Sector || null, klasse: null }));
    let nav = null;
    try { nav = await this.nav(http, isin, meta); } catch { /* Reihe optional */ }
    // Dateiname des KID ist nicht ueberall der Fondsname: Varianten pruefen, sonst kein (toter) Link.
    const dash = (x) => x.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const base = String(meta.name || "");
    const kandidaten = [...new Set([dash(base), dash(base.replace(/\b(S&P|J\.P\. Morgan|Morningstar)\s+/g, "")), dash(base.replace(/\s+and\s+/gi, " & "))])];
    let kidUrl = null;
    for (const k of kandidaten) {
      const u = `https://www.vaneck.com/globalassets/home/ucits/documents/kids/KID_${k}_de-DE.pdf`;
      try { await http.req(u, { method: "HEAD", as: "text", retries: 0 }); kidUrl = u; break; } catch { /* naechste Variante */ }
    }
    return { fakten: { name: meta.name, ter: num(meta.ter), auflage: isoDate(meta.auflage), ertragsverwendung: meta.ertrag || null, fondsvolumen: num(meta.volumen) },
      holdings: { stand: isoDate(d.AsOfDate), positionen: pctRows(positionen) }, kidUrl, nav };
  },
};

/* ------------------------------------------------------------------- HANetf */
/** Produktliste: eine Tabellenzeile je Anteilsklasse. Seit dem Umbau stehen zwischen Name und Kuerzel Zusaetze ("New", "Active"). */
export function hanVerzeichnis(html) {
  const out = new Map();
  for (const row of String(html).split(/<tr\b/).slice(1)) {
    const links = [...row.matchAll(/hanetf\.com\/fund\/([^/"]+)\/?"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2].trim()]);
    const i = links.findIndex((l) => /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(l[1])), kz = i > 0 ? links[i - 1][1] : null;
    if (i < 2 || !/^[A-Z0-9.]+$/.test(kz) || out.has(links[i][1])) continue;
    const ter = (row.match(/<td>(\d+(?:\.\d+)?)%<\/td>/) || [])[1];
    out.set(links[i][1], { id: kz, name: links[0][1].replace(/&#8211;/g, "-").replace(/&amp;|&#038;/g, "&").trim(), slug: links[0][0], ter: ter ? Number(ter) : null });
  }
  return out;
}
const hanetf = {
  id: "hanetf",
  sperre: null,
  /** Eigener User-Agent; nach der ersten Sperre (Captcha, 403, 429) fragt der Lauf HANetf nicht weiter an. */
  async hol(http, url, as) {
    if (this.sperre) throw Error(this.sperre);
    try {
      const r = await http.req(url, { as });
      if (/sgcaptcha/.test(as === "text" ? r : r.subarray(0, 400).toString("latin1"))) throw Error("HANETF_CAPTCHA");
      return r;
    } catch (e) { if (/CAPTCHA|HTTP_4(03|29)/.test(e.message)) this.sperre = e.message; throw e; }
  },
  async index(http) {
    const out = hanVerzeichnis(await this.hol(http, "https://hanetf.com/product-list/", "text"));
    return out;
  },
  async nav(http, isin, meta) {
    const nb = await this.hol(http, `https://hanetf.com/wp-content/assets/upload/NAV_history-${meta.id}-${isin}-all-all.xlsx`, "buffer");
    const nr = xlsxRows(nb);
    const hi = nr.findIndex((r) => /^Date$/i.test(r[0] || "") && r.some((c) => /^NAV$/i.test(c)));
    const iN = (nr[hi] || []).findIndex((c) => /^NAV$/i.test(c));
    const excel = (v) => (/^\d{5}(\.\d+)?$/.test(String(v)) ? new Date(Date.UTC(1899, 11, 30) + Number(v) * 864e5).toISOString().slice(0, 10) : isoDate(v));
    const reihe = hi < 0 ? [] : nr.slice(hi + 1).map((r) => [excel(r[0]), num(r[iN])]).filter(([d, v]) => d && v != null);
    return reihe.length ? { art: "nav", reihe } : null;
  },
  async fund(http, isin, meta) {
    if (!meta?.slug) throw Error("HANETF_NICHT_IM_VERZEICHNIS");
    const buf = await this.hol(http, `https://hanetf.com/wp-content/assets/upload/Holdings-${meta.id}-${isin}-all-all.xlsx`, "buffer");
    const rows = xlsxRows(buf);
    const asOf = (rows.flat().find((c) => /As Of/i.test(c)) || "").replace(/.*As Of:\s*/i, "");
    const hi = rows.findIndex((r) => r.some((c) => /^Weight/i.test(c)) && r.some((c) => /Security Description/i.test(c)));
    const H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c));
    const iN = at(/Security Description/i), iW = at(/^Weight/i), iI = at(/^ISIN$/i), iC = at(/Exposure Country/i);
    const positionen = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[iN]).map((r) => ({ name: r[iN], isin: r[iI] || null, ticker: null, gewicht: num(r[iW]), land: r[iC] || null, sektor: null, klasse: null }));
    let nav = null;
    try { nav = await this.nav(http, isin, meta); } catch { /* NAV optional */ }
    return { fakten: { name: meta.name || null, ter: meta.ter ?? null }, nav, holdings: { stand: isoDate(asOf), positionen: pctRows(scaleToPercent(positionen)) }, kidUrl: `https://hanetf.com/wp-content/assets/upload/kid-${meta.id}-${isin}-de-DE.pdf` };
  },
};

/* -------------------------------------------------------------- J.P. Morgan */
const JPM = "https://am.jpmorgan.com/FundsMarketingHandler/";
const JPM_Q = "country=de&role=per&language=de&userLoggedIn=false";
const jpmorgan = {
  id: "jpmorgan",
  async index(http) {
    const list = await http.req(JPM + "autocomplete?" + JPM_Q);
    const out = new Map();
    for (const f of Array.isArray(list) ? list : []) if (/etf/i.test(f.fundType || "") && f.cusip) out.set(f.cusip, { id: f.cusip, name: f.shareclassName || f.name });
    return out;
  },
  async nav(http, isin) {
    const h = await http.req(JPM + `historicalData?cusip=${isin}&${JPM_Q}`);
    const reihe = (h?.historicalNAVList || []).map((x) => [isoDate(x.date), num(x.navPrice)]);
    return reihe.length ? { art: "nav", reihe } : null;
  },
  async fund(http, isin, meta) {
    const pd = await http.req(JPM + `product-data?cusip=${isin}&${JPM_Q}`);
    const fd = pd?.fundData || {}, sc = fd.shareClass || {};
    const fakten = { name: meta?.name || sc.shareClassName || null, ter: num(sc.fees?.totalExpenseRatio), laufendeKosten: num(sc.fees?.ongoingCharge), auflage: isoDate(sc.shareClassInceptionDate),
      replikation: fd.replicationMethodTypeName || null, ertragsverwendung: sc.distributingCode || null, fondsvolumen: num(fd.aum?.value), waehrung: sc.currencyCode || null };
    const rows = fd.dailyHoldingsAll?.data || [];
    const positionen = rows.map((h) => ({ name: h.securityDescription, isin: h.securityIsin || null, ticker: h.securityTicker || null, gewicht: num(h.marketValuePercent), land: h.country || null, sektor: h.sector || null, klasse: h.assetClass || null }));
    const stand = isoDate(fd.dailyHoldingsAll?.effectiveDate || rows[0]?.navDate);
    let nav = null;
    try { nav = await this.nav(http, isin); } catch { /* NAV optional */ }
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: `https://wl.fundsquare.net/serv/down-doc/request?cdClient=jpmorgan&isin=${isin}&docTypeCode=KIDD&docLang=DE&docCountry=DE`, nav };
  },
};

/* ------------------------------------------------------------ BNP Paribas */
const BNP = "https://api.bnpparibas-am.com";
const bnpGet = (http, path, as = "json") => http.req(BNP + path, { as, headers: { origin: "https://www.bnpparibas-am.com", referer: "https://www.bnpparibas-am.com/" } });
/** Bestandsliste der Reihe "BNP Paribas Easy II" (Dokument DOC_FUND_INVENTORY_ETF, englische Spalten, Datum je Zeile). */
export function bnpInventar(rows) {
  const hi = rows.findIndex((r) => r.includes("ISIN") && r.some((c) => /^Weight/i.test(c || ""))), H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c || ""));
  const iI = at(/^ISIN$/), iN = at(/Security Name/i), iK = at(/Asset Type/i), iW = at(/^Weight/i), iD = at(/Nav Date/i);
  const z = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[iN] && num(r[iW]) != null);
  return { stand: isoDate(z[0]?.[iD]), positionen: z.map((r) => ({ name: r[iN], isin: /^[A-Z]{2}[A-Z0-9]{10}$/.test(r[iI] || "") ? r[iI] : null, ticker: null, gewicht: num(r[iW]), land: null, sektor: null, klasse: r[iK] || null })) };
}
const bnp = {
  id: "bnp",
  async index(http) {
    const j = await bnpGet(http, "/push/sharesearchv2/PV_DE-FSE/GER");
    const out = new Map();
    for (const s of j?.shares || []) if (s.isin_code && /UCITS ETF/i.test(s.legal_name || "")) out.set(s.isin_code, { id: s.share_id, name: s.legal_name });
    return out;
  },
  /** Sammelabruf: NAV-Reihen mehrerer Klassen derselben Waehrung (Parameter product_gids mehrfach). -> Map ISIN -> nav */
  async navSammel(http, isins, von, cur) {
    const n = await bnpGet(http, `/push-raw/navs/fast?currency=${cur}&${isins.map((i) => "product_gids=" + i).join("&")}&granularity=day`);
    const out = new Map();
    for (const isin of isins) {
      const reihe = (n?.[isin] || []).filter((x) => /NAV/.test(x.type || "NAV")).map((x) => [isoDate(x.date), num(x.value)]);
      if (reihe.length) out.set(isin, { art: "nav", reihe, waehrung: cur });
    }
    return out;
  },
  async fund(http, isin, meta) {
    const f = await bnpGet(http, `/push/fundsheet/PV_DE-FSE/GER/DEU/${isin.toLowerCase()}`);
    const ft = f?.fees?.fees_timed || {}, v = (k) => (ft[k] && typeof ft[k] === "object" ? ft[k].value : ft[k]);
    const docs = f?.publications?.GER?.documents || [];
    const doc = (t) => docs.find((d) => d.doc_type === t)?.url || null;
    const fakten = { name: meta?.name || f?.legal_name || null, ter: num(v("real_ongoing_charges")), laufendeKosten: num(v("real_ongoing_charges")), transaktionskosten: num(v("transaction_costs")),
      auflage: isoDate(f?.portfolio?.launch_date || f?.portfolio?.creation_date), ertragsverwendung: f?.footer?.dividend_policy === "C" ? "thesaurierend" : f?.footer?.dividend_policy === "D" ? "ausschüttend" : null,
      fondsvolumen: num(f?.overview?.key_numbers?.aum?.value), waehrung: f?.fees?.compartment_currency || f?.portfolio?.base_currency_code || null };
    let positionen = [], stand = null;
    const inv = doc("DOC_ACCOUNTING_INVENTORY");
    if (inv) {
      const rows = xlsxRows(await http.req(inv, { as: "buffer" }));
      const hi = rows.findIndex((r) => r.some((c) => /^Gewicht/i.test(c)) && r.some((c) => /^ISIN$/i.test(c)));
      const H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c));
      const iN = at(/Name/i), iI = at(/^ISIN$/i), iW = at(/^Gewicht/i), iK = at(/Anlageklasse/i);
      const rep = rows.slice(0, Math.max(hi, 0)).flat().find((c) => /Physisch|Synthetisch|Swap/i.test(c));
      if (rep) fakten.replikation = rep;
      const per = rows.find((r) => r.some((c) => /Daten per/i.test(c)));
      const raw = per ? per[per.findIndex((c) => /Daten per/i.test(c)) + 1] : null;
      stand = /^\d{5}$/.test(String(raw)) ? new Date(Date.UTC(1899, 11, 30) + Number(raw) * 864e5).toISOString().slice(0, 10) : isoDate(raw);
      positionen = hi < 0 ? [] : scaleToPercent(rows.slice(hi + 1).filter((r) => r[iN]).map((r) => ({ name: r[iN], isin: r[iI] || null, ticker: null, gewicht: num(r[iW]), land: null, sektor: null, klasse: r[iK] || null })));
    }
    const easy2 = !positionen.length && (f?.publications?.ENG?.documents || []).find((d) => d.doc_type === "DOC_FUND_INVENTORY_ETF")?.url;
    if (easy2) { try { ({ stand, positionen } = bnpInventar(xlsxRows(await http.req(easy2, { as: "buffer" })))); } catch { /* Bestand optional */ } }
    let nav = null;
    // Die Schnittstelle kennt nur die Waehrung der Klasse; die des Teilfonds liefert bei "UCITS ETF EUR" eines Dollarfonds nichts.
    for (const cur of new Set([bnpWaehrung(fakten.name), fakten.waehrung, "EUR"].filter(Boolean))) {
      try { nav = (await this.navSammel(http, [isin], null, cur)).get(isin) || null; } catch { /* NAV optional */ }
      if (nav) break;
    }
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: doc("DOC_KID_PRIIPS"), nav };
  },
};

/** Waehrung der Anteilsklasse laut Name: "... [UCITS ETF H EUR, C]", "... (H) Accumulation EUR". */
export function bnpWaehrung(name) {
  const s = String(name || ""), k = (s.match(/\[([^\]]+)\]\s*$/) || [])[1] ?? (s.match(/\bETF\b(.*)$/) || [])[1] ?? "";
  return (k.match(/\b(EUR|USD|GBP|CHF|JPY|SEK|NOK)\b/g) || []).at(-1) || null;
}

/* ------------------------------------------------------------------- Deka */
const DEKA = "https://www.deka-etf.de";
const deka = {
  id: "deka",
  async index(http) {
    const html = await http.req(DEKA + "/etfs", { as: "text" });
    const out = new Map();
    for (const m of html.matchAll(/href="\/etfs\/([^"/?#]+)"[\s\S]{0,1500}?\b(DE000[A-Z0-9]{6}\d|LU\d{10}|IE[A-Z0-9]{9}\d)\b/g)) if (!out.has(m[2])) out.set(m[2], { id: m[1] });
    return out;
  },
  /** Anteilspreis und Stand der Fondsseite (derselbe Abruf wie im Vollauf). Die Reihe liegt hinter dem Dialog "Anlegertyp". */
  async navPunkt(http, isin, meta) { return dekaPreis(await http.req(DEKA + "/etfs/" + (meta?.id || isin), { as: "text" })); },
  async fund(http, isin, meta) {
    const slug = meta?.id && meta.id !== isin ? meta.id : null;
    const page = await http.req(DEKA + "/etfs/" + (slug || isin), { as: "text" });
    const text = page.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
    const after = (re, n = 80) => { const m = text.match(re); return m ? text.slice(m.index + m[0].length, m.index + m[0].length + n).trim() : null; };
    const fakten = { name: (page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1]?.replace(/<[^>]+>/g, "").trim() || null,
      ter: num((text.match(/Betriebskosten\s+(\d+,\d+)\s?%/) || [])[1]), laufendeKosten: num((text.match(/Betriebskosten\s+(\d+,\d+)\s?%/) || [])[1]),
      transaktionskosten: num((text.match(/Transaktionskosten\s+(\d+,\d+)\s?%/) || [])[1]), auflage: isoDate(after(/Zeitpunkt der Auflage/, 14)),
      replikation: (text.match(/(Physische|Synthetische) Replikation/) || [])[0] || null, ertragsverwendung: after(/Ertragsverwendung/, 14)?.split(" ")[0] || null,
      fondsvolumen: num(after(/Fondsvolumen \(EUR\)/, 24)), waehrung: after(/Fondswährung/, 4)?.slice(0, 3) || null };
    const realSlug = slug || (page.match(/\/etfs\/([^"/?#]+)\/composition_data/) || [])[1];
    let positionen = [], stand = null;
    if (realSlug) {
      const frag = await http.req(`${DEKA}/etfs/${realSlug}/composition_data`, { as: "text" });
      stand = (frag.match(/composition_download\?date=(\d{4}-\d{2}-\d{2})/) || frag.match(/value="(\d{4}-\d{2}-\d{2})"/) || [])[1] || null;
      if (stand) {
        const rows = xlsxRows(await http.req(`${DEKA}/etfs/${realSlug}/composition_download?date=${stand}`, { as: "buffer" }));
        const hi = rows.findIndex((r) => r.some((c) => /^Gewichtung/i.test(c)));
        const H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c));
        const iN = at(/Holding Name|Name/i), iI = at(/^ISIN$/i), iW = at(/^Gewichtung/i), iL = at(/^Land$/i), iB = at(/Branche/i);
        positionen = hi < 0 ? [] : scaleToPercent(rows.slice(hi + 1).filter((r) => r[iN]).map((r) => ({ name: r[iN], isin: r[iI] || null, ticker: null, gewicht: num(r[iW]), land: r[iL] || null, sektor: r[iB] || null, klasse: null })));
      }
    }
    const kid = (page.match(/href="([^"]*\/documents\/bib_\d+_\d{8}_de\.pdf)"/) || [])[1];
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: kid ? new URL(kid, DEKA).href : null, nav: null };
  },
};

/** Kennzahlen der Deka-Fondsseite: "Anteilspreis (EUR) 229,65", Stand aus der Datumsauswahl. */
export function dekaPreis(html) {
  const m = /Anteilspreis \(([A-Z]{3})\)<\/th>\s*<td[^>]*>\s*([\d.]+,\d+)/.exec(html), d = /<input[^>]*id="composite_date"[^>]*>/.exec(html)?.[0];
  const st = /\bvalue="(\d{4}-\d{2}-\d{2})"/.exec(d || "")?.[1];
  return m && st ? { stichtag: st, navWert: Number(m[2].replace(/\./g, "").replace(",", ".")), navWaehrung: m[1] } : null;
}

/* -------------------------------------------------------- Franklin Templeton */
const FRK = "https://www.franklintempleton.de/api/pds/price-and-performance?op=";
const FRK_V = { countrycode: "DE", languagecode: "de_DE" };
const frkQ = (http, op, query, variables) => http.req(FRK + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ operationName: op, variables: { ...FRK_V, ...variables }, query }) });
const franklin = {
  id: "franklin",
  async index(http) {
    const j = await frkQ(http, "IntlIndentifiers", `query IntlIndentifiers($countrycode:String!,$languagecode:String!,$productType:String!){PPSS(countrycode:$countrycode,languagecode:$languagecode,productType:$productType){fundid fundname shareclass{identifiers{fundid shclcode isin ticker wkn}}}}`, { productType: "etf" });
    const out = new Map();
    for (const f of j?.data?.PPSS || []) for (const sc of f.shareclass || []) { const id = sc.identifiers || {}; if (id.isin) out.set(id.isin, { id: id.fundid, sc: id.shclcode, name: f.fundname }); }
    return out;
  },
  async nav(http, isin, meta) {
    const pr = (await frkQ(http, "PricesHistory", `query PricesHistory($fundid:String!,$shareclasscode:String!,$countrycode:String!,$languagecode:String!){PricesHistory(fundid:$fundid,shareclasscode:$shareclasscode,countrycode:$countrycode,languagecode:$languagecode){prices{asofdatestd navstd currcode}}}`, { fundid: String(meta.id), shareclasscode: meta.sc || "SINGLCLASS" }))?.data?.PricesHistory?.prices || [];
    return pr.length ? { art: "nav", reihe: pr.map((x) => [x.asofdatestd, num(x.navstd)]), waehrung: pr[0].currcode || null } : null;
  },
  async fund(http, isin, meta) {
    const v = { fundid: String(meta.id), shareclasscode: meta.sc || "SINGLCLASS" };
    const sum = (await frkQ(http, "FundOverviewSummary", `query FundOverviewSummary($fundid:String!,$shareclasscode:String!,$countrycode:String!,$languagecode:String!){Summary(fundid:$fundid,shareclasscode:$shareclasscode,countrycode:$countrycode,languagecode:$languagecode){elemnamestd elemvaluestd asofdate}}`, v))?.data?.Summary || [];
    const e = (k) => sum.find((x) => x.elemnamestd === k)?.elemvaluestd ?? null;
    const fakten = { name: meta.name, ter: num(e("EXPRATIOWITHWVR")), auflage: isoDate(e("FUND_INC_DT_LOCAL")), replikation: e("etf_replication_method") || null,
      ertragsverwendung: e("SHARECLASS_DISTRIBUTION_CODE"), fondsvolumen: num(e("TOTAL_NET_ASSETS")), waehrung: e("FUNDBASECURRENCY") };
    const h = (await frkQ(http, "Holdings", `query Holdings($fundid:String!,$countrycode:String!,$languagecode:String!){Portfolio(fundid:$fundid,countrycode:$countrycode,languagecode:$languagecode){portfolio{dailyholdings{asofdate secticker isinsecnbr secname pctofnetassets mktcurr assetclasscatg}}}}`, { fundid: v.fundid }))?.data?.Portfolio?.portfolio?.dailyholdings || [];
    const positionen = h.map((x) => ({ name: x.secname, isin: /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(x.isinsecnbr || "") ? x.isinsecnbr : null, ticker: x.secticker || null, gewicht: num(x.pctofnetassets), land: null, sektor: null, klasse: x.assetclasscatg || null }));
    let nav = null;
    try { nav = await this.nav(http, isin, meta); } catch { /* NAV optional */ }
    let kidUrl = null;
    try {
      const lit = await http.req(`https://www.franklintempleton.de/api/literature/v1/documents?channel=de-de&cache=true&frkOneTISNumber=${v.fundid}&shareClass=${v.shareclasscode}&fundUmbrella=FTICAV&audience=investor`);
      kidUrl = (lit?.document || []).find((d) => /Key Information Document/i.test(d.dctermsType || ""))?.downloadUrl || null;
    } catch { /* KID optional */ }
    return { fakten, holdings: { stand: isoDate(h[0]?.asofdate), positionen: pctRows(positionen) }, kidUrl, nav };
  },
};

/* ------------------------------------------------------------------ Ossiam */
const OSS = "https://api.ossiam.net";
const ossiam = {
  id: "ossiam",
  async index(http) {
    const j = await http.req(OSS + "/front.fund/findByIDAndLanguageAndCountry/germany/Retail%20client/EN");
    const out = new Map();
    for (const f of Array.isArray(j) ? j : []) for (const sc of f.shareClassList || []) if (sc.isin) out.set(sc.isin, { id: sc.id, name: f.legalName, fondsWaehrung: f.currency || null });
    return out;
  },
  async nav(http, isin, meta) {
    const h = await http.req(`${OSS}/front.shareClass/performanceHistory/${meta.id}`);
    return Array.isArray(h) && h.length ? { art: "nav", waehrung: ossWaehrung(meta.name), reihe: h.map((x) => [parisDate(x.date), num(x.value)]) } : null;
  },
  async fund(http, isin, meta) {
    const sc = meta.id;
    const d = await http.req(`${OSS}/front.shareClass/${sc}/germany/EN`);
    const stat = await http.req(`${OSS}/front.shareClass/latestStatistics/${sc}`).catch(() => ({}));
    const fakten = { name: d.legalName || meta.name, ter: pct100(num(d.ter)), sri: num(d.riskLevel), auflage: d.startDate ? parisDate(d.startDate) : null, replikation: d.isPhysical === true ? "Physisch" : d.isPhysical === false ? "Synthetisch (Swap)" : null,
      ertragsverwendung: d.isDistributing ? "ausschüttend" : "thesaurierend", fondsvolumen: num(stat?.aumComposite ?? stat?.aum), waehrung: meta.fondsWaehrung || d.currency || null }; // Volumen in Fondswaehrung
    let positionen = [], stand = null;
    try {
      const dates = await http.req(`${OSS}/front.shareClass/latestCompositionDate/${sc}/${sc}/${Date.now()}`);
      const ms = Array.isArray(dates) ? Math.max(...dates) : Number(dates);
      if (Number.isFinite(ms)) {
        stand = parisDate(ms);
        const rows = xlsxRows(await http.req(`${OSS}/front.shareClass/componentsFile/${sc}/${sc}/${ms}`, { as: "buffer" }));
        const hi = rows.findIndex((r) => r.some((c) => /^EntityName$/i.test(c)));
        const H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c));
        const iN = at(/EntityName/i), iI = at(/ISINCode/i), iW = at(/weight_in_percentage\(non/i), iK = at(/AssetClassName/i);
        positionen = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[iN]).map((r) => ({ name: r[iN], isin: r[iI] || null, ticker: null, gewicht: num(r[iW]), land: null, sektor: null, klasse: r[iK] || null }));
      }
    } catch { /* Bestand optional */ }
    let nav = null;
    try { nav = await this.nav(http, isin, { ...meta, name: fakten.name }); } catch { /* NAV optional */ }
    let kidUrl = null;
    try {
      const files = await http.req(`${OSS}/front.file/${sc}/germany/Retail%20client/EN`);
      const kid = (Array.isArray(files) ? files : []).find((f) => /KID/i.test(f.category || "") && /_Germany_DE/i.test(f.name || ""));
      if (kid) kidUrl = `${OSS}/front.file/${encodeURIComponent(kid.name)}/EN`;
    } catch { /* KID optional */ }
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl, nav };
  },
};
/** Waehrung der Anteilsklasse am Namensende: "... UCITS ETF - 1A (EUR)", "... 1C USD". Der Fonds selbst kann in Dollar rechnen. */
export const ossWaehrung = (name) => (/\b(EUR|USD|JPY|GBP|CHF)\)?\s*$/.exec(String(name || "")) || [])[1] || null;
/** Ossiam liefert Mitternacht Paris als Epoch-ms. */
function parisDate(ms) { return new Date(Number(ms) + 3 * 3600e3).toISOString().slice(0, 10); }

/* ---------------------------------------------------------------- Global X */
const GX = "https://globalxetfs.eu";
const rscObjects = (html, key) => {
  const t = html.replace(/\\"/g, '"');
  const out = [];
  for (const m of t.matchAll(new RegExp(`\\{[^{}]*"${key}"[^{}]*\\}`, "g"))) { try { out.push(JSON.parse(m[0])); } catch { /* unvollstaendig */ } }
  return out;
};
const globalx = {
  id: "globalx",
  async index(http) {
    const html = await http.req(GX + "/explore", { as: "text" });
    const out = new Map();
    for (const o of rscObjects(html, "PRIMARY_ISIN")) if (o.PRIMARY_ISIN && !o.isCrypto) out.set(o.PRIMARY_ISIN, { id: String(o.PRIMARY_TICKER || "").toLowerCase(), name: o.ETF_NAME, ter: o.ONGOING_CHARGES, auflage: o.INCEPTION_DATE, volumen: o.NET_ASSETS,
      navWert: num(o.NAV), stichtag: isoDate(o.AS_OF_DATE), navWaehrung: (String(o.CLASSNAME || "").match(/^(EUR|USD|GBP|CHF|JPY)\b/) || [])[1] || null });
    return out;
  },
  async fund(http, isin, meta) {
    const csv = await http.req(`${GX}/api/funds/${meta.id}/topholdingscsv`, { as: "text" });
    const lines = csv.split(/\r?\n/).filter((l) => l.trim());
    const split = (l) => { const o = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { o.push(cur); cur = ""; } else cur += ch; } o.push(cur); return o.map((x) => x.trim()); };
    const H = split(lines[0] || ""), at = (re) => H.findIndex((c) => re.test(c));
    const iD = at(/AS_OF_DATE/), iN = at(/^NAME$/), iW = at(/NET_ASSETS/), iT = at(/TICKER/), iI = at(/^ISIN$/), iC = at(/COUNTRY/);
    const rows = lines.slice(1).map(split).filter((r) => r.length >= H.length && r[iN] && num(r[iW]) != null);
    const positionen = rows.map((r) => ({ name: r[iN], isin: r[iI] || null, ticker: r[iT] || null, gewicht: num(r[iW]), land: r[iC] || null, sektor: null, klasse: null }));
    let kidUrl = null, replikation = null;
    try {
      const page = await http.req(`${GX}/funds/${meta.id}`, { as: "text" });
      const t = page.replace(/\\"/g, '"');
      const kid = [...t.matchAll(/"docType":"PRIIPs_KID[^"]*"[\s\S]{0,600}?"url":"([^"]+)"[\s\S]{0,400}?"countries":\[([^\]]*)\]/g)].find((m) => /"isoCode":"DE"/.test(m[2]));
      kidUrl = kid ? kid[1] : null;
      replikation = (page.replace(/<[^>]+>/g, " ").match(/Replication\s*-\s*([A-Za-z ]{3,30})/) || [])[1]?.trim() || null;
    } catch { /* optional */ }
    return { fakten: { name: meta.name, ter: num(meta.ter), auflage: isoDate(meta.auflage), fondsvolumen: num(meta.volumen), replikation, ertragsverwendung: /Dist/i.test(meta.name || "") ? "ausschüttend" : /Acc/i.test(meta.name || "") ? "thesaurierend" : null },
      holdings: { stand: isoDate(rows[0]?.[iD]), positionen: pctRows(positionen) }, kidUrl, nav: null };
  },
};

/* ------------------------------------------------------------------ Invesco */
const INV = "https://dng-api.invesco.com/cache/v1/accounts/de_DE/shareclasses/";
const excelDate = (v) => { const n = Number(v); return Number.isFinite(n) && n > 20000 && n < 80000 ? new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10) : null; };
const invesco = {
  id: "invesco",
  async index() { return new Map(); }, // Zuordnung ueber Name; die API loest jede ISIN direkt auf
  async probe(http, isin) { try { const j = await http.req(`${INV}${isin}?idType=isin`, { headers: { accept: "application/json" }, retries: 0 }); return j?.aliases?.isin === isin ? { id: isin } : null; } catch { return null; } },
  /** meta: voller Name der Anteilsklasse (Spaltenkopf der Datei) und Waehrung. */
  async nav(http, isin, meta) {
    const rows = xlsxRows(await http.req(`${INV}${isin}/performance?idType=isin`, { as: "buffer" }));
    const s = invSpalte(rows, meta?.name);
    if (!s) return null;
    const { kopf, col } = s, adj = rows[kopf][col + 1] === "Adjusted NAV" ? col + 1 : -1; // ausschuettende Klassen: wiederangelegte Ausschuettungen
    const reihe = rows.slice(kopf + 1).map((r) => [excelDate(r[0]), num(r[adj >= 0 ? adj : col])]).filter(([dt, v]) => dt && v != null);
    return reihe.length ? { art: adj >= 0 ? "gesamtrendite" : "nav", reihe, waehrung: meta?.waehrung || null } : null;
  },
  async fund(http, isin) {
    const H = { headers: { accept: "application/json" } };
    const d = await http.req(`${INV}${isin}?idType=isin`, H);
    const ks = await http.req(`${INV}${isin}/keyStats?idType=isin`, H).catch(() => ({}));
    const k = (n) => (ks.keyStats || []).find((x) => x.name === n)?.value ?? null;
    const fakten = { name: d.shareClassFullName || null, ter: num(d.shareclassCharges?.fundManagementCharge), auflage: d.shareClassInceptionDate || null,
      replikation: d.replicationMethod || null, ertragsverwendung: d.distributionFrequency || null, fondsvolumen: num(k("assetsUnderManagement")), waehrung: ks.currency || d.account?.currency || null };
    let positionen = [], stand = null;
    try {
      const h = await http.req(`${INV}${isin}/holdings/fund?idType=isin`, H);
      stand = h.effectiveDate || null;
      positionen = (h.holdings || []).map((x) => ({ name: x.name, isin: x.isin || null, ticker: null, gewicht: num(x.weight), land: null, sektor: null, klasse: null }));
    } catch { /* ohne Bestaende */ }
    let nav = null;
    try { nav = await this.nav(http, isin, { name: d.shareClassFullName, waehrung: d.shareClassCurrency }); } catch { /* ohne NAV */ }
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: `https://www.invesco.com/content/dam/invesco/emea/de/product-documents/etf/share-class/kid/${isin}_kid_de.pdf`, nav };
  },
};

/** NAV-Spalte einer Klasse. Zwei Aufbauten: mehrere Klassen (Klassennamen ueber der Kopfzeile) oder eine Klasse (Name nur als
    Titel, die Kopfzeile beginnt mit "Date"). Die Schnittstelle schreibt "S&amp;P", die Datei "S&P". */
export function invSpalte(rows, name) {
  const norm = (x) => String(x || "").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/[®™]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  const kopf = rows.slice(0, 8).findIndex((r) => r[0] === "Date"), n = norm(name);
  if (kopf < 1 || !n) return null;
  const oben = rows[kopf - 1].findIndex((c, i) => i > 0 && norm(c) === n && rows[kopf][i] === "NAV");
  if (oben > 0) return { kopf, col: oben };
  const navs = rows[kopf].flatMap((c, i) => (c === "NAV" ? [i] : []));
  return navs.length === 1 && rows.slice(0, kopf).some((r) => norm(r[0]) === n) ? { kopf, col: navs[0] } : null;
}

/* ------------------------------------------------------------ Goldman Sachs */
const GSAM = "https://am.gs.com/services/funds";
const GS_REQ = { country: "de", language: "de", audience: "advisors" };
const goldman = {
  id: "goldman",
  async index(http) {
    const j = await http.req(GSAM, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ operationName: "getFundShareClasses",
      variables: { fundRequest: { ...GS_REQ, limit: 500, offset: 0, sortBy: "FN", sortOrder: "ASC", filterParam: { searchText: "", funds: ["ETF"] } } },
      query: "query getFundShareClasses($fundRequest:FundRequest){fundShareClasses(fundRequest:$fundRequest){funds{fundName pvNumber shareClassId ticker shareClassInceptionDate baseCurrency distributionFrequency}}}" }) });
    const out = new Map();
    for (const f of j?.data?.fundShareClasses?.funds || []) if (f.shareClassId) out.set(f.shareClassId, { id: f.pvNumber, name: f.fundName, auflage: f.shareClassInceptionDate, waehrung: f.baseCurrency, ertrag: f.distributionFrequency });
    return out;
  },
  /** Letzter Anteilswert (taeglich); eine taegliche Reihe veroeffentlicht Goldman Sachs nicht. */
  async navPunkt(http, isin, meta) {
    const q = "query getFundsDetail($fundDetailRequest:FundDetailRequest){fundsDetail(fundDetailRequest:$fundDetailRequest){quickStats{label value currency asAtDate}}}";
    const j = await http.req(GSAM, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ operationName: "getFundsDetail", variables: { fundDetailRequest: { ...GS_REQ, audience: "individual", pvNumber: meta.id, shareClassId: isin } }, query: q }) });
    const x = (j?.data?.fundsDetail?.quickStats || []).find((k) => k.label === "netAssetValue");
    return x ? { stichtag: isoDate(x.asAtDate), navWert: num(x.value), navWaehrung: x.currency || null } : null;
  },
  async fund(http, isin, meta) {
    const q = "query getFundsDetail($fundDetailRequest:FundDetailRequest){fundsDetail(fundDetailRequest:$fundDetailRequest){fundName replicationMethod riskIndicator scBaseCurrency shareClassInceptionDate feesAndExpenses{label value} quickStats{label value currency suffix} allHoldings{asAtDate holdings{holding isin ticker portfolio}} performanceSeries{data{series{dataset{x y}}}}}}";
    const j = await http.req(GSAM, { method: "POST", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ operationName: "getFundsDetail", variables: { fundDetailRequest: { ...GS_REQ, pvNumber: meta.id, shareClassId: isin } }, query: q }) });
    const d = j?.data?.fundsDetail;
    if (!d) throw Error("GOLDMAN_KEINE_DATEN");
    const fee = (l) => num((d.feesAndExpenses || []).find((x) => x.label === l)?.value);
    const aum = (d.quickStats || []).find((x) => x.label === "totalFundAssetsDaily");
    const vol = aum ? num(aum.value) * (aum.suffix === "MM" ? 1e6 : aum.suffix === "B" ? 1e9 : 1) : null;
    const fakten = { name: d.fundName || meta.name, ter: fee("netExpensesRatio"), sri: num(d.riskIndicator), auflage: d.shareClassInceptionDate || meta.auflage, replikation: d.replicationMethod || null,
      ertragsverwendung: meta.ertrag || null, fondsvolumen: vol, waehrung: aum?.currency || d.scBaseCurrency || null };
    const positionen = (d.allHoldings?.holdings || []).map((x) => ({ name: x.holding, isin: x.isin || null, ticker: x.ticker || null, gewicht: num(x.portfolio), land: null, sektor: null, klasse: null }));
    // Monatliche Wertentwicklungsreihe (Wachstum, Ausschuettungen wiederangelegt); kurze Zeitraeume entfallen bei Monatswerten.
    const ds = d.performanceSeries?.data?.series?.[0]?.dataset || [];
    const nav = ds.length ? { art: "gesamtrendite", reihe: ds.map((p) => [new Date(p.x).toISOString().slice(0, 10), num(p.y)]), waehrung: meta.waehrung || d.scBaseCurrency || null } : null;
    return { fakten, holdings: { stand: d.allHoldings?.asAtDate || null, positionen: pctRows(positionen) }, kidUrl: null, nav };
  },
};

/* ---------------------------------------------------------------------- UBS */
// Produktseiten von UBS liegen hinter einer Anlegerabfrage. Oeffentlich sind die Pflichtdateien EMT (Kosten) und EPT (PRIIPs: SRI, KID-Link).
const pipeCsv = (text) => { const L = text.split(/\r?\n/).filter(Boolean); const h = L[0].split("|"); return L.slice(1).map((l) => { const r = l.split("|"); return (k) => r[h.findIndex((c) => c.startsWith(k))]; }); };
const ubs = {
  id: "ubs",
  async index(http) {
    const emt = pipeCsv(await http.req("https://www.ubs.com/2/e/priip/EMT/EMT_UBSAME_v_4.2.csv", { as: "text" }));
    const ept = pipeCsv(await http.req("https://www.ubs.com/2/e/priip/EPT/EPT_UBSAME_V2.1_de.csv", { as: "text" }));
    const sri = new Map(ept.map((g) => [g("00030"), { sri: num(g("01090_SRI")) }]));
    const out = new Map();
    for (const g of emt) {
      const isin = g("00010"), name = g("00030") || "";
      if (!/ETF/i.test(name) || !isin) continue;
      const f = (k) => { const v = num(g(k)); return v == null ? null : Math.round(v * 1e6) / 1e4; };
      out.set(isin, { id: isin, name, waehrung: g("00040"), ertrag: g("00047") === "Y" ? "ausschüttend" : g("00047") === "N" ? "thesaurierend" : null,
        laufend: f("07100"), verwaltung: f("07110"), trx: f("07130"), sri: sri.get(isin)?.sri ?? null });
    }
    return out;
  },
  async fund(http, isin, meta) {
    return { fakten: { name: meta.name, ter: meta.laufend, laufendeKosten: meta.laufend, transaktionskosten: meta.trx, sri: meta.sri, waehrung: meta.waehrung, ertragsverwendung: meta.ertrag },
      holdings: { stand: null, positionen: [] }, kidUrl: `https://api.publifund.com/publifund-document/hyperlink/kideu/${isin}/de_DE`, nav: null };
  },
};

/* ------------------------------------------- Fidelity, WisdomTree (nur KID) */
// Websites hinter Bot-Schutz; das gesetzlich oeffentliche Basisinformationsblatt liefert Kosten und SRI.
const kidOnly = (id, url) => ({ id, async index() { return new Map(); }, async fund(http, isin) { return { fakten: {}, holdings: { stand: null, positionen: [] }, kidUrl: url(isin), nav: null }; } });
const fidelity = kidOnly("fidelity", (i) => `https://www.fidelityinternational.com/FILPS/Documents/de/current/ret.de.xx.${i}.pdf`);
const wisdomtree = kidOnly("wisdomtree", (i) => `https://dataspanapi.wisdomtree.com/pdr/documents/PRIIP_KID/UCITS/DE/DE-DE/${i}`);

export const ADAPTERS = { ishares, vanguard, xtrackers, amundi, spdr, vaneck, hanetf, jpmorgan, bnp, deka, franklin, ossiam, globalx, invesco, goldman, ubs, fidelity, wisdomtree };
/** Xetra-Namensregel (issuerOf) -> Adapter-Kennung. */
export const BRAND_TO_ADAPTER = { ISHARES: "ishares", VANGUARD: "vanguard", XTRACKERS: "xtrackers", AMUNDI: "amundi", SPDR: "spdr", VANECK: "vaneck", HANETF: "hanetf", JPMORGAN: "jpmorgan", BNP: "bnp", DEKA: "deka", FRANKLIN: "franklin", "GLOBAL X": "globalx", INVESCO: "invesco", UBS: "ubs", FIDELITY: "fidelity", WISDOMTREE: "wisdomtree", HSBC: "hsbc" };
/** Zusatzregeln fuer Xetra-Kurznamen, die issuerOf nicht erkennt (z. B. neue Vanguard-Gesellschaften,
    Scalable-Fonds von Xtrackers). Reihenfolge: erste passende Regel. */
export function adapterForName(name) {
  const n = String(name || "").toUpperCase();
  if (/^FIRST TRUST/.test(n)) return "firsttrust";
  if (/^(L&(AMP;)?G|LEGAL & GENERAL)\b/.test(n)) return "lg";
  if (/^X[-(]/.test(n) || /^SC[ .].*\bXT\b/.test(n)) return "xtrackers";
  if (/^V(FP|A)[-.]/.test(n)) return "vanguard";
  if (/^(MUL|MUF)[-. ]/.test(n)) return "amundi";
  if (/^(ISIV|IS[23])[-. ]/.test(n)) return "ishares";
  if (/^(ST|STST)[-. ]/.test(n)) return "spdr";
  if (/^OSS/.test(n)) return "ossiam";
  if (/^(HSBC|HSBCE)/.test(n)) return "hsbc";
  if (/^JH[-. ]/.test(n)) return "janus";
  if (/^(IM2|IMII|IM3|IM)[-. ]|^(IM2|IM3|INVESCO)/.test(n)) return "invesco";
  if (/^(GS|GSAENH)[-. ]/.test(n)) return "goldman";
  if (/^(WT|WTI|WISDOMTR)[-. ]/.test(n)) return "wisdomtree";
  if (/^(FT|FTGF)[-. ]/.test(n) && !/FIRST/.test(n)) return "franklin";
  if (/^ROBECO\b/.test(n)) return "robeco";
  return null;
}

/** Text eines PRIIPs-KID (pdftotext) -> SRI und Kosten in Prozent. */
export function parseKidText(text) {
  const t = String(text || "").replace(/\s+/g, " ");
  const sri = t.match(/Risikoklasse\s+(\d)\b/) || t.match(/wobei dies eine[mr]?\s+(\d)\s+entspricht/) || t.match(/Klasse\s+(\d)\s+(?:von|auf einer Skala von)\s+7/) || t.match(/Skala von 1 bis 7 (?:mit|als|in)\s+(?:Risikoklasse\s+)?(\d)\b/) || t.match(/mit einer\s+(\d)\s+bewertet/);
  const pct = (re) => { const m = t.match(re); return m ? Number(m[1].replace(",", ".")) : null; };
  const trx = /Transaktionskosten\s+Wir berechnen keine/i.test(t) ? 0 : pct(/Transaktionskosten\s+(\d+[.,]\d+)\s?%/) ?? pct(/Transaktionskosten[^%]{0,220}?(\d+[.,]\d+)\s?% des Wert/);
  return {
    sri: sri ? Number(sri[1]) : null,
    laufendeKosten: pct(/Verwaltungsgeb[üu]hren\s+und[^%]{0,120}?(\d+[.,]\d+)\s?%/) ?? pct(/[Ll]aufende Kosten[^%]{0,80}?(\d+[.,]\d+)\s?%/),
    transaktionskosten: trx,
    haltedauerJahre: pct(/[Ee]mpfohlene Haltedauer:?\s*(\d+(?:[.,]\d+)?)\s*Jahr/),
  };
}

/** KID laden und mit pdftotext (poppler-utils) lesen. Gibt null zurueck, wenn kein PDF kommt. */
export async function kidFacts(http, url) {
  const { spawnSync } = await import("node:child_process");
  const buf = await http.req(url, { as: "buffer" });
  if (buf.subarray(0, 5).toString("latin1") !== "%PDF-") return { fehler: "KEIN_PDF" };
  const r = spawnSync("pdftotext", ["-layout", "-", "-"], { input: buf, maxBuffer: 20 * 1024 * 1024 });
  if (r.error || r.status !== 0) return { fehler: "PDFTOTEXT_" + (r.error?.code || r.status) };
  const text = r.stdout.toString("utf8");
  return { ...parseKidText(text), stand: (text.replace(/\s+/g, " ").match(/(?:Stand|Datum der Erstellung|erstellt am|Gültig ab)[^0-9]{0,30}(\d{1,2}\.\s?(?:\d{1,2}\.|[A-Za-zä]+\s)\s?\d{4})/) || [])[1] || null };
}
