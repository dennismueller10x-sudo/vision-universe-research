/* =========================================================================
   VISION UNIVERSE DISCOVER — fundamental-projection.js

   Die Bausteine, die aus einem Lesemodell der Fundamentals-Engine
   (discover/engines/fundamentals.js#fromBundle) die ausgelieferten Felder
   eines Titels machen: Aktienbasis und Bewertung (valuation), Karten-Hook,
   Bewertung im Vergleich zum Median eines Universums und der
   Fundamentals-Block der Aktienseite. Bis 19.12.2026 standen sie in
   scripts/discover/build-discover-data.mjs; herausgeloest, damit die
   europaeischen Geschaeftszahlen (scripts/firecrawl/europe-fundamentals.mjs)
   dieselbe Logik nutzen statt einer Kopie. Fuer US-Titel unveraendert.
   ========================================================================= */
(function (global) {
  "use strict";
  const isNode = (typeof module !== "undefined" && module.exports);
  const Fundamentals = isNode ? require("./fundamentals.js") : global.VUDiscover.Fundamentals;
  const Unternehmen = isNode ? require("./unternehmen.js") : global.VUDiscover.Unternehmen;
  const Contract = isNode ? require("./contract.js") : global.VUDiscover.Contract;
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const VERSION = "fundamental-projection-1.1.0";

/* AKTIENBASIS DER BEWERTUNG

   Marktkapitalisierung, KUV und FCF-Rendite verbinden den US-Kurs mit einer
   SEC-Aktienzahl, das KGV den Kurs mit einem Gewinn je Aktie. Beides ist nur
   richtig, wenn Aktienzahl und Waehrung zu dem Papier passen, das an der
   US-Boerse gehandelt wird. Gemessen am 29.09.2026 war das nicht immer so:

     Chewy        100 Aktien (SEC-Reihe "ausstehend" endet vor dem Boersengang
                  2019) -> 1 827 $ Marktkapitalisierung
     Hinge Health ausstehende Aktien 0 -> keine Marktkapitalisierung, obwohl die
                  verwaesserte Aktienzahl (54,6 Mio., 2025) vorliegt
     TSMC         25,9 Mrd. Stammaktien in Taiwan x ADR-Kurs (1 ADR = 5 Aktien),
                  Zahlen in TWD -> 11,7 Bio. $ und ein KGV aus TWD-Gewinnen
     LATAM        ADR = 2 000 Aktien -> 30 Bio. $, KGV 21 175
     Tempus AI    verwaesserte Aktienzahl in Tausend gemeldet -> 15 Mio. $

   Deshalb: (1) die AKTUELLSTE belegte Aktienzahl, nicht blind die erste
   Reihe; veraltete Reihen (mehr als 400 Tage vor dem letzten Geschaeftsjahr)
   gelten nicht. (2) Zurueckhalten statt falsch zeigen, wenn die Aktienbasis
   nicht zum Papier passt - mit Grund in marketCapReason:
     NON_USD_REPORTING        Berichtswaehrung nicht USD
     FOREIGN_FILER            keine Quartalszahlen (typisch 20-F) und US-Tages-
                              umsatz unter 0,1 % der rechnerischen Kapitalisierung
     IMPLAUSIBLE_SHARE_BASIS  Tagesumsatz unter 0,002 % oder ueber 100 % der
                              Kapitalisierung, oder mehr als 7 Bio. $
   Das ADR-Verhaeltnis selbst liegt in keiner Quelle dieses Repositorys vor;
   es wird nicht geraten. */
const SHARE_BASIS = { staleDays: 400, minTurnover: 2e-5, foreignMinTurnover: 1e-3, maxTurnover: 1, maxMarketCap: 7e12 };
/* (3) Splits (Owner 24.11.2026, CrowdStrike): Die Jahreszahl stammt oft von VOR einem Split, der Kurs ist von danach
   (CRWD: 250,6 Mio. Aktien zum 31.01.2026, Split 4:1 am 02.07.2026 -> Boersenwert 52 statt 209 Mrd. $). Deshalb zaehlt
   auch die ausstehende Aktienzahl aus dem juengsten Quartalsbericht, und nur EINDEUTIGE Splits (glattes Verhaeltnis
   wie 2:1, 25:1 oder 1:10) nach dem Stichtag der Aktienzahl werden eingerechnet. Faktoren des Anbieters fuer
   Abspaltungen (HON 0,9535, FDX 1,241, CMCSA 1,067) aendern die Aktienzahl nicht und bleiben aussen vor. */
function glatterSplit(f) {
  if (!isNum(f) || f <= 0 || f === 1) return false;
  const r = f >= 1 ? f : 1 / f;
  return r >= 1.99 && Math.abs(r - Math.round(r)) < 0.002;
}
function splitsNach(splits, stichtag) {
  let faktor = 1;
  for (const [tag, f] of Array.isArray(splits) ? splits : []) if (String(tag) > String(stichtag) && glatterSplit(f)) faktor *= f;
  return faktor;
}
/* Liegt nach dem Stichtag der Jahreszahl ein eindeutiger Split, gilt die ausstehende Aktienzahl aus einem Quartalsbericht
   NACH dem Split - aber nur, wenn sie das Split-Verhaeltnis bestaetigt (+-15 %). Sonst bleibt alles wie bisher: Faktoren
   ohne Folgebericht (EMBJ, Split im November) oder Aenderungen des ADR-Verhaeltnisses (AZN) werden nicht geraten.
   Gemessen 24.11.2026 (Vorher/Nachher im PR): CRWD 52 -> 214 Mrd. $, APH 95 -> 191, BKNG 4,6 -> 108, CVNA 15 -> 76. */
function splitBestaetigt(model, gemeldet, splits) {
  const relevant = (Array.isArray(splits) ? splits : []).filter(([tag, f]) => String(tag) > String(gemeldet.end) && glatterSplit(f));
  if (!relevant.length) return null;
  const letzter = relevant.map(([tag]) => String(tag)).sort().pop();
  const faktor = relevant.reduce((x, [, f]) => x * f, 1);
  const quartale = (model.quarterly && model.quarterly.shares_outstanding) || [];
  const q = quartale.filter((r) => r && isNum(r.v) && r.v > 0 && r.end && String(r.end) >= letzter).pop();
  if (!q) return null;
  const erwartet = gemeldet.v * faktor;
  if (Math.abs(q.v / erwartet - 1) > 0.15) return null;
  return Object.assign({}, q, { splitFaktor: faktor, splitTag: letzter });
}
/* Schutz gegen Teilzahlen (Audit 09.12.2026): Bei mehreren Aktienklassen nennt das 10-Q-Deckblatt oft nur die
   boersennotierte Klasse (Mobileye: 252 Mio. Klasse A von 813 Mio.). Liegt die Quartalszahl unter 60 % der juengsten
   verwaesserten Jahreszahl (umgerechnet um eindeutige Splits dazwischen), zaehlt sie nicht. Kapitalerhoehungen nach
   oben bleiben erlaubt. */
const SHARE_PARTIAL_FLOOR = 0.6;
function quartalsAktien(model, splits) {
  const rows = model.quarterly && model.quarterly.shares_outstanding;
  const q = rows && rows.length ? rows[rows.length - 1] : null;
  if (!q || !isNum(q.v) || q.v <= 0 || !q.end) return null;
  const dil = model.annual.diluted_weighted_average_shares;
  const ref = dil && dil.length ? dil[dil.length - 1] : null;
  if (ref && isNum(ref.v) && ref.v > 0 && ref.end) {
    const faktor = (Array.isArray(splits) ? splits : [])
      .filter(([tag, f]) => String(tag) > String(ref.end) && String(tag) <= String(q.end) && glatterSplit(f))
      .reduce((x, [, f]) => x * f, 1);
    if (q.v < SHARE_PARTIAL_FLOOR * ref.v * faktor) return null;
  }
  return q;
}
function currentShares(model, splits) {
  const pick = (rows) => (rows && rows.length ? rows[rows.length - 1] : null);
  /* Audit 09.12.2026: auch die ausstehende Aktienzahl aus dem juengsten Quartalsbericht (Deckblatt 10-Q) zaehlt; bei
     gleichem Stichtag gewinnt sie (Reihenfolge, stabile Sortierung). Vorher nur die Jahreszahl: 36 von 56 geprueften
     Titeln hatten einen veralteten Boersenwert (HBAN nach der Veritex-Uebernahme 1,57 statt 2,02 Mrd. Aktien). */
  const cands = [quartalsAktien(model, splits), pick(model.annual.shares_outstanding), pick(model.annual.diluted_weighted_average_shares)]
    .filter((r) => r && isNum(r.v) && r.v > 0 && r.end);
  if (!cands.length) return null;
  cands.sort((a, b) => String(b.end).localeCompare(String(a.end)));
  const best = cands[0];
  const years = model.years || [];
  const fyEnd = (model.annual.revenue && model.annual.revenue.length ? model.annual.revenue[model.annual.revenue.length - 1].end : null)
             || (years.length ? String(years[years.length - 1]) + "-12-31" : null);
  if (fyEnd && (Date.parse(fyEnd) - Date.parse(best.end)) / 864e5 > SHARE_BASIS.staleDays) return null;
  return best;
}
/* opts (Europa, 19.12.2026): priceCurrency - Waehrung des Kurses (Standard USD); ein Bericht in anderer Waehrung wird
   zurueckgehalten (USD: NON_USD_REPORTING wie bisher, sonst REPORTING_CURRENCY_MISMATCH). foreignCheck - die
   Auslandsemittenten-Regel (FOREIGN_FILER, ADR-Verhaeltnis unbekannt) gilt nur fuer US-Zweitnotierungen; fuer eine
   Heimatnotierung (Xetra-Kurs zu Konzernzahlen) ist sie aus (false). */
function shareBasis(model, preis, avgDollarVolume, splits, opts) {
  const o = opts || {};
  const priceCurrency = o.priceCurrency || "USD";
  const currency = model.units && (model.units.revenue || model.units.net_income || model.units.stockholders_equity || model.units.total_assets) || null;
  /* Heimatnotierung (foreignCheck false, Europa 20.12.2026): die gemeldeten Aktien SIND die gehandelten Aktien, der
     Boersenwert (Kurs x Aktien) braucht die Berichtswaehrung nicht. AstraZeneca und HSBC berichten in USD und notieren
     in London: Boersenwert in GBP, Kennzahlen gegen Gewinn und Umsatz nur mit einem belegten Wechselkurs (valuationOf).
     Eine US-Zweitnotierung (ADR, Verhaeltnis unbekannt) bleibt zurueckgehalten wie bisher. */
  const fremd = !!(currency && currency !== priceCurrency);
  if (fremd && o.foreignCheck !== false) return { ok: false, reason: ({ USD: "NON_USD_REPORTING" })[priceCurrency] || "REPORTING_CURRENCY_MISMATCH", currency };
  const gemeldet = currentShares(model, splits);
  if (!gemeldet) return { ok: false, reason: "NO_CURRENT_SHARE_COUNT" };
  const aktien = splitBestaetigt(model, gemeldet, splits) || gemeldet;
  const mcap = preis * aktien.v;
  const turnover = isNum(avgDollarVolume) && mcap > 0 ? avgDollarVolume / mcap : null;
  const foreign = o.foreignCheck !== false && !(model.coverage && model.coverage.ttmThrough);
  if (foreign && (turnover === null || turnover < SHARE_BASIS.foreignMinTurnover)) return { ok: false, reason: "FOREIGN_FILER", aktien };
  if (mcap > SHARE_BASIS.maxMarketCap || (turnover !== null && (turnover < SHARE_BASIS.minTurnover || turnover > SHARE_BASIS.maxTurnover)))
    return { ok: false, reason: "IMPLAUSIBLE_SHARE_BASIS", aktien };
  return { ok: true, aktien, currency: fremd ? priceCurrency : (currency || priceCurrency), reportingCurrency: fremd ? currency : null };
}

const FX_MIN_PE = 3;
function valuationOf(model, g, preis, avgDollarVolume, splits, opts) {
  const out = { available: false, basis: g.basis || null };
  if (!isNum(preis) || preis <= 0) { out.reason = "NO_PRICE"; return out; }
  const M = 1e6;
  const basis = shareBasis(model, preis, avgDollarVolume, splits, opts);
  if (!basis.ok) {
    out.marketCapReason = basis.reason;
    out.peReason = basis.reason === "NO_CURRENT_SHARE_COUNT" ? g.kgvStatus : basis.reason;
    if (basis.reason === "NO_CURRENT_SHARE_COUNT" && g.kgvStatus === "CALCULATED" && isNum(g.kgv)) { delete out.peReason; out.pe = { value: g.kgv, basis: g.basis, eps: g.gewinnJeAktie, period: g.zeitraum, calculation: "Kurs / Gewinn je Aktie (" + g.basis + ")" }; }
    out.available = !!out.pe;
    out.price = preis;
    return out;
  }
  const aktien = basis.aktien;
  out.marketCap = { value: preis * aktien.v, shares: aktien.v, sharesFy: aktien.fy, sharesEnd: aktien.end };
  /* Waehrung des Boersenwerts = Waehrung des Kurses (nur wenn der Aufrufer sie nennt; US-Dateien bleiben byte-gleich). */
  if (opts && opts.priceCurrency) out.marketCap.currency = basis.currency;
  if (aktien.splitFaktor) { out.marketCap.splitFaktor = aktien.splitFaktor; out.marketCap.splitTag = aktien.splitTag; }
  /* Berichtswaehrung ungleich Kurswaehrung (Heimatnotierung): Gewinn, Umsatz und Cashflow werden mit EINEM belegten Kurs
     des Bewertungstags in die Kurswaehrung umgerechnet (opts.fx: { rate, from, to, date, source }). Ohne ihn: nur der
     Boersenwert, die Kennzahlen bleiben mit Grund zurueckgehalten - nie Pfund gegen Dollar geteilt. */
  let k = 1;
  if (basis.reportingCurrency) {
    const fx = opts && opts.fx;
    if (fx && isNum(fx.rate) && fx.rate > 0 && fx.from === basis.reportingCurrency && fx.to === basis.currency) {
      k = fx.rate;
      out.fx = { from: fx.from, to: fx.to, rate: fx.rate, date: fx.date || null, source: fx.source || null };
    } else {
      out.marketCapOnly = true;
      out.peReason = out.psReason = "REPORTING_CURRENCY_MISMATCH";
      out.available = true;
      out.price = preis;
      return out;
    }
  }
  const fxNote = k !== 1 ? ", " + basis.reportingCurrency + " in " + basis.currency + " zum Kurs vom " + (out.fx.date || "Bewertungstag") : "";
  if (isNum(g.umsatzTTM) && g.umsatzTTM > 0) out.ps = { value: (preis * aktien.v) / (g.umsatzTTM * M * k), basis: g.basis, period: g.zeitraum, calculation: "Kurs x Aktien / Umsatz (" + g.basis + fxNote + ")" };
  const fcf = (model.ttm.free_cash_flow && isNum(model.ttm.free_cash_flow.v)) ? { v: model.ttm.free_cash_flow.v, basis: "TTM", through: model.ttm.free_cash_flow.through }
            : (model.annual.free_cash_flow && model.annual.free_cash_flow.length) ? Object.assign({ basis: "FY" }, model.annual.free_cash_flow[model.annual.free_cash_flow.length - 1]) : null;
  if (fcf) out.fcfYield = { value: fcf.v * k / (preis * aktien.v), basis: fcf.basis, through: fcf.through || null, fy: fcf.fy || null, calculation: "Free Cashflow (" + fcf.basis + fxNote + ") / (Kurs x Aktien)" };
  /* Mit Wechselkurs, oder wenn der Kompaktblock nur wegen der Notierungseinheit zurueckhielt (GBX gegen GBP, Reindex
     einer Datei von vor dem 20.12.2026): KGV aus dem Gewinn je Aktie. */
  if (k !== 1 || (g.kgvStatus === "REPORTING_CURRENCY_MISMATCH" && !basis.reportingCurrency && opts && opts.priceCurrency)) {
    const eps = isNum(g.gewinnJeAktie) ? g.gewinnJeAktie * k : null;
    if (isNum(eps) && eps > 0) out.pe = { value: preis / eps, basis: g.basis, eps, period: g.zeitraum, calculation: "Kurs / Gewinn je Aktie (" + g.basis + fxNote + ")" };
    else out.peReason = "SOURCE_MISSING";
    /* Aktienbasis eines Berichts in Fremdwaehrung pruefen (BP, 20.12.2026): Fiscal fuehrt Aktienzahl und Gewinn je Aktie
       mancher 20-F-Filer je ADS (1 ADS = 6 Aktien), der Kurs ist der je Aktie - Boersenwert ein Sechstel, KGV 2. Ein KGV
       unter FX_MIN_PE ist bei einer Heimatnotierung ein Zeichen fuer diese Verwechslung: zurueckhalten statt falsch zeigen. */
    if (basis.reportingCurrency && out.pe && out.pe.value < FX_MIN_PE) {
      return { available: false, basis: g.basis || null, marketCapReason: "IMPLAUSIBLE_SHARE_BASIS", peReason: "IMPLAUSIBLE_SHARE_BASIS", price: preis };
    }
  } else if (g.kgvStatus === "CALCULATED" && isNum(g.kgv)) out.pe = { value: g.kgv, basis: g.basis, eps: g.gewinnJeAktie, period: g.zeitraum, calculation: "Kurs / Gewinn je Aktie (" + g.basis + ")" };
  else out.peReason = g.kgvStatus;
  out.available = !!(out.pe || out.ps || out.fcfYield || (opts && opts.priceCurrency && out.marketCap));
  out.price = preis;
  return out;
}

/* Der Einstieg in die Geschichte: EIN belegter Satz, EINE Zahl. */
function fundamentalHook(model, sig) {
  const story = Fundamentals.story(model);
  const bevorzugt = ["revenue_doubled", "profit_faster", "turned_profitable", "margin_up", "shares_down", "revenue_up", "fcf_up"];
  for (const id of bevorzugt) {
    const s = (story.statements || []).find((x) => x.id === id);
    if (s) return { id: s.id, text: s.text, metric: s.evidence.metric, from: s.evidence.periodStart.fy, to: s.evidence.periodEnd.fy,
                    valueStart: s.evidence.valueStart, valueEnd: s.evidence.valueEnd, source: s.evidence.source, asOf: s.evidence.asOf };
  }
  if (sig.revenueGrowth3y && isNum(sig.revenueGrowth3y.value)) {
    const g = sig.revenueGrowth3y;
    return { id: "revenue_cagr_3y", text: "Umsatz " + (g.value >= 0 ? "+" : "") + Math.round(g.value * 100) + " % pro Jahr über drei Jahre",
             metric: "revenue", from: g.evidence.periodStart.fy, to: g.evidence.periodEnd.fy, valueStart: g.evidence.valueStart, valueEnd: g.evidence.valueEnd,
             source: g.evidence.source, asOf: g.evidence.asOf };
  }
  return null;
}


/* Bewertung im Vergleich: der Median eines Universums als Massstab. Die US-Seiten vergleichen mit dem US-Universum
   ("der breite Markt"), die europaeischen mit dem Median der europaeischen Titel mit Geschaeftszahlen
   (wording EUROPE). */
const WORDING = {
  US: { hoch: "Deutlich höher bewertet als der breite Markt", niedrig: "Günstiger bewertet als der breite Markt", mittel: "Im Bereich des breiten Markts" },
  EUROPE: { hoch: "Deutlich höher bewertet als der europäische Markt", niedrig: "Günstiger bewertet als der europäische Markt", mittel: "Im Bereich des europäischen Markts" }
};
const CONTEXT_RULE = "deutlich höher: KGV > 1,5 × Median; günstiger: KGV < 0,67 × Median; sonst im Bereich des Markts";
function valuationContext(pesIn, pssIn) {
  const pes = pesIn.filter((x) => isNum(x) && x > 0 && x < 500).sort((a, b) => a - b);
  const pss = pssIn.filter((x) => isNum(x) && x > 0 && x < 500).sort((a, b) => a - b);
  const median = (arr) => arr.length ? arr[Math.floor(arr.length / 2)] : null;
  return { peMedian: median(pes), psMedian: median(pss), peCount: pes.length, psCount: pss.length, rule: CONTEXT_RULE };
}
function applyRelative(b, context, wording) {
  if (!b || !b.available) return b;
  const w = WORDING[wording || "US"];
  const pm = context && context.peMedian;
  if (b.pe && isNum(pm) && pm > 0) {
    const x = b.pe.value / pm;
    b.relative = { peVsMedian: x, peMedian: pm, universeCount: context.peCount,
                   label: b.pe.value <= 0 ? "Kein Gewinn" : x > 1.5 ? w.hoch : x < 0.67 ? w.niedrig : w.mittel,
                   stufe: b.pe.value <= 0 ? "negativ" : x > 1.5 ? "hoch" : x < 0.67 ? "niedrig" : "mittel" };
  } else if (b.peReason) {
    b.relative = { label: null, stufe: null, reason: b.peReason };
  }
  return b;
}

/* Kennzahlen, Signale, Bewertung und Hook eines Titels - die Reihenfolge von build-discover-data.mjs#attachFundamentals.
   o: sector, price, priceStatus, finanz, avgDollarVolume, splits, priceCurrency, foreignCheck, quelle.
   Rueckgabe roh (ungerundet); der Aufrufer rundet mit Contract.shippedNumber. */
function project(model, o) {
  o = o || {};
  const fopts = { sector: o.sector || null };
  const stale = Fundamentals.staleness(model);
  if (stale.stale) {
    return { stale, omitted: { all: { reason: stale.reason, detail: "Jüngstes Geschäftsjahr " + stale.fiscalYear + " (Ende " + stale.end + "), " + stale.ageYears + " Jahre alt" } } };
  }
  const sig = Fundamentals.signals(model, fopts);
  const v = (x) => (x && isNum(x.value)) ? x.value : null;
  const revRows = model.annual.revenue || [];
  const m = {};
  m.f_revenue = revRows.length ? revRows[revRows.length - 1].v : null;
  m.f_revenueGrowth3y = v(sig.revenueGrowth3y);
  m.f_revenueGrowth10y = v(sig.revenueGrowth10y);
  m.f_netMargin = v(sig.netMargin);
  m.f_fcfMargin = v(sig.fcfMargin);
  m.f_earningsAcceleration = v(sig.earningsAcceleration);
  m.f_marginExpansion3y = v(sig.marginExpansion3y);
  const latest = Fundamentals.latest(model, fopts);
  m.f_roe = latest.derived && isNum(latest.derived.roe) ? latest.derived.roe : null;
  const uo = { preis: o.price, preisStatus: o.priceStatus, veraltet: stale, finanz: !!o.finanz };
  if (o.priceCurrency) uo.preisWaehrung = o.priceCurrency;
  if (o.priceDate) uo.preisDatum = o.priceDate;
  if (o.quelle) uo.quelle = o.quelle;
  const g = Unternehmen.ausConsumerBundle(model, uo);
  m.f_revenueGrowthTTM = isNum(g.umsatzWachstum) ? g.umsatzWachstum : null;
  /* Bewertung: Kurs x Aktien gegen Umsatz/FCF, Kurs gegen Gewinn je Aktie.
     Basis (TTM oder FY) steht dran; nichts wird gemischt. */
  const preis = o.price;
  const bewertung = valuationOf(model, g, preis, isNum(o.avgDollarVolume) ? o.avgDollarVolume : null, o.splits || [],
    { priceCurrency: o.priceCurrency, foreignCheck: o.foreignCheck, fx: o.fx || null });
  m.f_pe = bewertung.pe ? bewertung.pe.value : null;
  m.f_ps = bewertung.ps ? bewertung.ps.value : null;
  m.f_fcfYield = bewertung.fcfYield ? bewertung.fcfYield.value : null;
  return { stale: null, sig, omitted: sig.omitted && Object.keys(sig.omitted).length ? sig.omitted : null, metrics: m,
           valuation: bewertung, kompakt: g,
           signals: { compounder: !!(sig.compounder && sig.compounder.value === true), turnaround: !!(sig.turnaround && sig.turnaround.value === true),
                      netCash: !!(sig.netCash && sig.netCash.value === true) } };
}

/* Der Fundamentals-Block der Aktienseite (ohne den Fall "kein Modell"). */
function detail(model, o) {
  const compare = Fundamentals.compare(model);
  const journey = Fundamentals.journey(model);
  const story = Fundamentals.story(model);
  const health = Fundamentals.health(model);
  const latest = Fundamentals.latest(model);
  const pvf = o.priceRange ? Fundamentals.priceVsFundamentals(model, o.priceRange.start, o.priceRange.end) : { available: false };
  return {
    available: true, version: Fundamentals.VERSION, source: model.source, asOf: model.asOf, cik: model.cik,
    capabilities: o.capabilities,
    fiscalYears: model.years, latestFiscalYear: model.years[model.years.length - 1] || null,
    ttmThrough: (model.coverage && model.coverage.ttmThrough) || null,
    units: model.units,
    compare, journey, story, health, latest,
    valuation: Object.assign({ context: o.context || null }, o.valuation || { available: false }),
    priceVsFundamentals: pvf
  };
}

  const api = { VERSION, SHARE_BASIS, glatterSplit, splitsNach, splitBestaetigt, quartalsAktien, currentShares, shareBasis, valuationOf,
                fundamentalHook, WORDING, valuationContext, applyRelative, project, detail };
  if (isNode) module.exports = api;
  else {
    global.VUDiscover = global.VUDiscover || {};
    global.VUDiscover.FundamentalProjection = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
