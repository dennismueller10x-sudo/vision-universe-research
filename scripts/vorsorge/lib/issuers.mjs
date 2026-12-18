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
   Abruf schonend: ein Client je Lauf mit Abstand zwischen Anfragen. Invesco blockt
   automatische Abrufe (HTTP 406) und ist bewusst nicht angebunden; die Zugangsabfrage
   von Xtrackers fuer KID-Dokumente wird nicht umgangen. */
import { xlsxRows } from "./xlsx.mjs";

const UA = "Mozilla/5.0 (compatible; vision-universe-research/1.0; +https://research.visionuniverse.de)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const num = (v) => {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const raw = String(v);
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

export function makeHttp({ spacingMs = 700, timeoutMs = 60000, log = () => {} } = {}) {
  let last = 0, count = 0;
  async function req(url, { method = "GET", headers = {}, body, as = "json", ua = UA, retries = 2 } = {}) {
    for (let attempt = 0; ; attempt++) {
      const wait = last + spacingMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now(); count++;
      try {
        const r = await fetch(url, { method, headers: { "user-agent": ua, accept: "*/*", ...headers }, body, redirect: "follow", signal: AbortSignal.timeout(timeoutMs) });
        if (!r.ok) {
          if (attempt < retries && (r.status === 429 || r.status >= 500)) { await sleep(3000 * (attempt + 1)); continue; }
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
    for (const [pid, f] of Object.entries(j || {})) if (f?.isin) out.set(f.isin, { id: f.portfolioId || pid, name: f.fundName, ticker: f.localExchangeTicker });
    return out;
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
    try {
      const p = dp(await ishComponent(http, meta.id, "performance"), "performance", "chart");
      nav = ishNavSeries(p);
    } catch { /* NAV optional */ }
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
const xtrackers = {
  id: "xtrackers",
  /** Gehoert die ISIN zu DWS/Xtrackers? Fremde ISINs liefern eine fast leere Antwort. */
  async probe(http, isin) {
    const t = await http.req(XT + isin + "/pdpMetaTagsTealium", { as: "text", retries: 0 });
    return t.length > 5000;
  },
  async index() { return new Map(); }, // Fondsliste liegt hinter der Zugangsabfrage; Zuordnung ueber den Xetra-Namen
  async fund(http, isin) {
    const meta = await http.req(XT + isin + "/pdpMetaTagsTealium").catch(() => null);
    const items = [];
    (function walk(o) { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === "object") { if ("key" in o && "value" in o) items.push(o); Object.values(o).forEach(walk); } })(meta?.pdpResult?.pageSections || meta);
    const kv = (re) => { const it = items.find((i) => re.test(String(i.key))); return it ? (typeof it.value === "object" ? it.value?.value ?? JSON.stringify(it.value) : it.value) : null; };
    const fakten = { name: kv(/^(Fondsname|Name)$/i), ter: num(kv(/Pauschalgeb/i)), sri: num(kv(/Risiko-Indikator/i)), laufendeKosten: num(kv(/^Gesamte laufende Kosten/i) ?? kv(/laufende Kosten/i)), transaktionskosten: num(kv(/davon Transaktionskosten/i)),
      auflage: isoDate(kv(/Auflegungstermin der Anteilsklasse/i)), replikation: kv(/Produktmethode/i), ertragsverwendung: kv(/Ertragsverwendung/i), fondsvolumen: num(kv(/Gesamtes Fondsverm/i)), waehrung: kv(/Fondsw.hrung|W.hrung/i) };
    const h = await http.req(XT + isin + "/holdings");
    const t = h?.tables?.[0] || {};
    const cell = (c) => (c && typeof c === "object" ? c.sortValue ?? c.value : c);
    const positionen = (t.values || []).map((r) => ({ name: cell(r.column_0), isin: cell(r.header) || null, ticker: null, gewicht: num(cell(r.column_1)), land: cell(r.column_3) || null, sektor: cell(r.column_4) || null, klasse: cell(r.column_5) || null }));
    const stand = isoDate((String(t.disclaimers?.[0]?.text || "").match(/(\d{1,2}\.\d{1,2}\.\d{4})/) || [])[1]);
    let nav = null;
    try {
      const c = await http.req(XT + isin + "/performancechart");
      const reihe = (c?.values || []).map((v) => [new Date(v[0]).toISOString().slice(0, 10), num(v?.[1]?.[0]?.[0])]);
      const cur = (String(c?.seriesConfiguration?.[0]?.identifier || "").match(/\(([A-Z]{3})\)/) || [])[1];
      if (cur && !fakten.waehrung) fakten.waehrung = cur;
      if (reihe.length) nav = { art: "nav", reihe, waehrung: cur || null };
    } catch { /* NAV optional */ }
    return { fakten, holdings: { stand, positionen: pctRows(positionen) }, kidUrl: null, nav };
  },
};

/* ------------------------------------------------------------------- Amundi */
const AM_CTX = { countryCode: "DEU", languageCode: "de", userProfileName: "RETAIL" };
const AM_CHARS = ["ISIN", "SHARE_MARKETING_NAME", "TER", "DISTRIBUTION_POLICY", "FUND_REPLICATION_METHODOLOGY", "LAUNCH_DATE", "FUND_AUM", "SRI", "CURRENCY", "POSITION_AS_OF_DATE", "COMPOSITION_OF_COST"];
const pct100 = (v) => (v == null ? null : Math.round(v * 1e6) / 1e4); // Amundi liefert Kosten als Anteil
const amundiPost = (http, body) => http.req("https://www.amundietf.de/mapi/ProductAPI/getProductsData", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const amundi = {
  id: "amundi",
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
    const adj = hist("countervalorisedAdjustedNAV"), off = hist("officialNav");
    const toSeries = (arr) => arr.map((x) => [new Date(x.date).toISOString().slice(0, 10), num(x.data)]);
    const nav = adj.length ? { art: "bereinigt", reihe: toSeries(adj) } : off.length ? { art: "nav", reihe: toSeries(off) } : null;
    return { fakten, holdings: { stand: isoDate(rows[0]?.date || c.POSITION_AS_OF_DATE), positionen: pctRows(positionen) }, kidUrl: `https://www.amundietf.de/pdfDocuments/kid-priips/${isin}/DEU/DEU`, nav };
  },
};

/* --------------------------------------------------------------- SPDR/SSGA */
const spdr = {
  id: "spdr",
  async index(http) {
    const j = await http.req("https://www.ssga.com/bin/v1/ssmp/fund/fundfinder?country=de&language=en_gb&role=institutional&product=etfs&ui=fund-finder");
    const out = new Map();
    for (const f of j?.data?.funds?.etfs?.datas || []) {
      const docs = JSON.stringify(f.documentPdf || []);
      const isin = (docs.match(/isin=([A-Z]{2}[A-Z0-9]{9}\d)/) || docs.match(/\b(IE[A-Z0-9]{9}\d|LU\d{10})\b/) || [])[1];
      const kid = (docs.match(/"path":"([^"]*kids\?[^"]*)"/) || [])[1] || null;
      if (isin) out.set(isin, { id: String(f.fundTicker || "").toLowerCase().replace(/\s+/g, "-"), name: f.fundName, ter: f.ter?.[1] ?? null, auflage: f.inceptionDate?.[1] || null, kid });
    }
    return out;
  },
  async fund(http, isin, meta) {
    const buf = await http.req(`https://www.ssga.com/library-content/products/fund-data/etfs/emea/holdings-daily-emea-en-${meta.id}.xlsx`, { as: "buffer" });
    const rows = xlsxRows(buf);
    const asOf = rows.flat().find((c) => /Holdings As Of/i.test(c)) || "";
    const hi = rows.findIndex((r) => r.includes("ISIN") && r.some((c) => /Percent of Fund/i.test(c)));
    const H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c));
    const iI = at(/^ISIN$/), iN = at(/Security Name/i), iW = at(/Percent of Fund/i), iC = at(/Country/i), iS = at(/Sector/i);
    const positionen = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[iN]).map((r) => ({ name: r[iN], isin: r[iI] || null, ticker: null, gewicht: num(r[iW]), land: r[iC] || null, sektor: r[iS] || null, klasse: null }));
    const kidUrl = meta.kid ? new URL(meta.kid, "https://www.ssga.com").href : `https://www.ssga.com/library-content/kids?isin=${isin}&documentType=kid&country=de&language=de&ticker=${meta.id}`;
    const kidDe = kidUrl.replace(/language=[a-z]{2}/, "language=de");
    let nav = null, navCur = null;
    try {
      const nr = xlsxRows(await http.req(`https://www.ssga.com/library-content/products/fund-data/etfs/emea/navhist-emea-en-${meta.id}.xlsx`, { as: "buffer" }));
      navCur = (nr.find((r) => /NAV Currency/i.test(r[0] || "")) || [])[1] || null;
      const reihe = nr.map((r) => [isoDate(r[0]), num(r[1])]).filter(([d, v]) => d && v != null && /^\d{4}-/.test(d));
      if (reihe.length) nav = { art: "nav", reihe, waehrung: navCur };
    } catch { /* NAV optional */ }
    return { fakten: { name: meta.name, ter: num(meta.ter), auflage: isoDate(meta.auflage), waehrung: navCur }, holdings: { stand: isoDate(asOf.replace(/.*As Of:\s*/i, "")), positionen: pctRows(positionen) }, kidUrl: kidDe, nav };
  },
};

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
  async fund(http, isin, meta) {
    const j = await http.req(`https://www.vaneck.com/Main/HoldingsBlock/GetContent/?blockid=194732&pageid=233164&ticker=${encodeURIComponent(meta.id)}`);
    const d = j?.data || j?.Data || {};
    const positionen = (d.Holdings || []).map((h) => ({ name: h.HoldingName, isin: h.ISIN || null, ticker: h.Label || null, gewicht: num(h.Weight), land: h.Country || null, sektor: h.Sector || null, klasse: null }));
    let nav = null;
    try {
      const end = new Date(), mm = String(end.getUTCMonth() + 1).padStart(2, "0"), dd = String(end.getUTCDate()).padStart(2, "0");
      const c = await http.req(`https://www.vaneck.com/Main/HypotheticalChartBlock/GetChartSeriesData/?ticker=${encodeURIComponent(meta.id)}&blockId=196274&startDate=01%2F01%2F2000&endDate=${mm}%2F${dd}%2F${end.getUTCFullYear()}`);
      const etf = (Array.isArray(c) ? c : []).find((x) => !/Index/i.test(x.name || "")) || null;
      const reihe = (etf?.data || []).map((x) => { const [y, m, d, v] = String(x).split(","); return [`${y}-${String(Number(m) + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, num(v)]; });
      if (reihe.length) nav = { art: "gesamtrendite", reihe, waehrung: "USD" };
    } catch { /* Reihe optional */ }
    const kidName = String(meta.name || "").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return { fakten: { name: meta.name, ter: num(meta.ter), auflage: isoDate(meta.auflage), ertragsverwendung: meta.ertrag || null, fondsvolumen: num(meta.volumen) },
      holdings: { stand: isoDate(d.AsOfDate), positionen: pctRows(positionen) }, kidUrl: `https://www.vaneck.com/globalassets/home/ucits/documents/kids/KID_${kidName}_de-DE.pdf`, nav };
  },
};

/* ------------------------------------------------------------------- HANetf */
const HAN_UA = "Mozilla/5.0";
const hanetf = {
  id: "hanetf",
  async index(http) {
    const out = new Map();
    for (let attempt = 0; attempt < 3 && !out.size; attempt++) {
      const html = await http.req("https://hanetf.com/product-list/", { as: "text", ua: HAN_UA });
      for (const row of html.split(/<tr\b/).slice(1)) {
        const m = row.match(/hanetf\.com\/fund\/([^/"]+)\/">([^<]+)<\/a><\/td><td><a [^>]*>([A-Z0-9.]+)<\/a><\/td><td><a [^>]*>([A-Z]{2}[A-Z0-9]{9}\d)<\/a>/);
        if (!m || out.has(m[4])) continue;
        const ter = (row.match(/<td>(\d+(?:\.\d+)?)%<\/td>/) || [])[1];
        out.set(m[4], { id: m[3], name: m[2].replace(/&#8211;/g, "-").trim(), slug: m[1], ter: ter ? Number(ter) : null });
      }
    }
    return out;
  },
  async fund(http, isin, meta) {
    if (!meta?.slug) throw Error("HANETF_NICHT_IM_VERZEICHNIS");
    const buf = await http.req(`https://hanetf.com/wp-content/assets/upload/Holdings-${meta.id}-${isin}-all-all.xlsx`, { as: "buffer", ua: HAN_UA });
    if (/sgcaptcha/.test(buf.subarray(0, 400).toString("latin1"))) throw Error("HANETF_CAPTCHA"); // Bot-Schutz: nicht umgehen
    const rows = xlsxRows(buf);
    const asOf = (rows.flat().find((c) => /As Of/i.test(c)) || "").replace(/.*As Of:\s*/i, "");
    const hi = rows.findIndex((r) => r.some((c) => /^Weight/i.test(c)) && r.some((c) => /Security Description/i.test(c)));
    const H = rows[hi] || [], at = (re) => H.findIndex((c) => re.test(c));
    const iN = at(/Security Description/i), iW = at(/^Weight/i), iI = at(/^ISIN$/i), iC = at(/Exposure Country/i);
    const positionen = hi < 0 ? [] : rows.slice(hi + 1).filter((r) => r[iN]).map((r) => ({ name: r[iN], isin: r[iI] || null, ticker: null, gewicht: num(r[iW]), land: r[iC] || null, sektor: null, klasse: null }));
    let nav = null;
    try {
      const nb = await http.req(`https://hanetf.com/wp-content/assets/upload/NAV_history-${meta.id}-${isin}-all-all.xlsx`, { as: "buffer", ua: HAN_UA });
      if (!/sgcaptcha/.test(nb.subarray(0, 400).toString("latin1"))) {
        const nr = xlsxRows(nb);
        const hi = nr.findIndex((r) => /^Date$/i.test(r[0] || "") && r.some((c) => /^NAV$/i.test(c)));
        const iN = (nr[hi] || []).findIndex((c) => /^NAV$/i.test(c));
        const excel = (v) => (/^\d{5}(\.\d+)?$/.test(String(v)) ? new Date(Date.UTC(1899, 11, 30) + Number(v) * 864e5).toISOString().slice(0, 10) : isoDate(v));
        const reihe = hi < 0 ? [] : nr.slice(hi + 1).map((r) => [excel(r[0]), num(r[iN])]).filter(([d, v]) => d && v != null);
        if (reihe.length) nav = { art: "nav", reihe };
      }
    } catch { /* NAV optional */ }
    return { fakten: { name: meta.name || null, ter: meta.ter ?? null }, nav, holdings: { stand: isoDate(asOf), positionen: pctRows(scaleToPercent(positionen)) }, kidUrl: `https://hanetf.com/wp-content/assets/upload/kid-${meta.id}-${isin}-de-DE.pdf` };
  },
};

export const ADAPTERS = { ishares, vanguard, xtrackers, amundi, spdr, vaneck, hanetf };
/** Xetra-Namensregel (issuerOf) -> Adapter-Kennung. */
export const BRAND_TO_ADAPTER = { ISHARES: "ishares", VANGUARD: "vanguard", XTRACKERS: "xtrackers", AMUNDI: "amundi", SPDR: "spdr", VANECK: "vaneck", HANETF: "hanetf" };
/** Zusatzregeln fuer Xetra-Kurznamen, die issuerOf nicht erkennt (z. B. neue Vanguard-Gesellschaften,
    Scalable-Fonds von Xtrackers). Reihenfolge: erste passende Regel. */
export function adapterForName(name) {
  const n = String(name || "").toUpperCase();
  if (/^X[-(]/.test(n) || /^SC[ .].*\bXT\b/.test(n)) return "xtrackers";
  if (/^V(FP|A)[-.]/.test(n)) return "vanguard";
  return null;
}

/** Text eines PRIIPs-KID (pdftotext) -> SRI und Kosten in Prozent. */
export function parseKidText(text) {
  const t = String(text || "").replace(/\s+/g, " ");
  const sri = t.match(/Risikoklasse\s+(\d)\b/) || t.match(/wobei dies eine[mr]?\s+(\d)\s+entspricht/) || t.match(/Klasse\s+(\d)\s+(?:von|auf einer Skala von)\s+7/);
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
