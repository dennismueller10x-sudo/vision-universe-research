/* =========================================================================
   VISION UNIVERSE CORE — europe-fundamentals.js

   EUROPAEISCHE GESCHAEFTSZAHLEN IN EURO (Owner 20.12.2026: „Die gesamte
   Infrastruktur steht ja schon. Man muss das ja jetzt einfach nur in die
   Hülle reingeben.“)

   Eingang ist die committete Anzeige-Projektion je Titel
   (discover/data/europe/fundamentals/<securityId>.json, Schema
   vu-europe-fundamentals-1, normalisiert ueber
   discover/engines/fiscal-fundamentals.js und fundamental-projection.js,
   Mapping fiscal-fundamentals-1.1.0). Keine Rohdaten des Anbieters, kein
   Anbieterabruf. Drei Verbraucher lesen dieselbe Rechnung:
   Fundamental (/fundamental/#/SAP.DE), der Haupt-Screener
   (products/screener/producer/build-europe.mjs) und Reports
   (products/reports/producer/build-data.mjs).

   1. BETRAEGE IN EURO (toEur)
      Berichtet ein Unternehmen nicht in Euro (Qiagen USD, AstraZeneca USD,
      Novo/DSV DKK, Shell GBP …), werden die Betraege ueber den zentralen
      FX-Layer (quant/engines/fx, EZB-Referenzkurse) umgerechnet – mit der
      Regel der Kennzahlklasse (quant/engines/fx/currency-class.js):
        Umsatz, Gewinn, Cashflow, Gewinn je Aktie  Durchschnittskurs des
                                                  Berichtszeitraums
        Bilanzwerte (Kasse, Schulden, Eigenkapital) Kurs am Stichtag
      Verhaeltnisse (Margen, Wachstum, Renditen) bleiben, wie berichtet.
      Fehlt ein Kurs (z. B. GEL), steht der Betrag nicht da (null) und der
      Grund FX_UNAVAILABLE – kein geratener Euro-Betrag.

   2. BEWERTUNG IN EURO (valuation)
      Die Projektion haelt die Bewertung zurueck, wenn Berichts- und
      Notierungswaehrung verschieden sind (REPORTING_CURRENCY_MISMATCH,
      77 Titel am 20.12.2026: Qiagen, argenx, AB InBev, Shell-Aktien in GBX
      gegen GBP-Berichte …). Hier wird sie allgemein in Euro gerechnet:
      Kurs in Euro (Schlusskurs des Tages, mit dem EZB-Kurs dieses Tages)
      gegen die in Euro umgerechneten Berichtswerte. Dieselben Formeln wie
      der US-Screener (products/screener/producer/build-universe.mjs) und die
      Discover-Bewertung (fundamental-projection.js#valuationOf):
        Boersenwert   Kurs x Aktien (gepruefte Aktienzahl der Projektion,
                      sonst juengste verwaesserte Jahreszahl, hoechstens
                      400 Tage vor dem letzten Geschaeftsjahresende)
        KGV           Kurs / Gewinn je Aktie (TTM, sonst Geschaeftsjahr);
                      nur bei Gewinn
        KUV           Boersenwert / Umsatz (TTM, sonst Geschaeftsjahr)
        FCF-Rendite   Free Cashflow (TTM, sonst GJ) / Boersenwert
        Dividenden-   gezahlte Dividende (zwoelf Monate, sonst GJ) /
        rendite       (Kurs x Aktien) wie discover/engines/unternehmen.js;
                      auch dessen Regel dividendePeriodeVeraltet: ist nach
                      dem Geschaeftsjahr schon die naechste Saison vorbei,
                      steht keine Rendite da (DIVIDEND_PERIOD_STALE) und der
                      alte Wert nur mit Zeitraum in dividendYieldStale
        KBV, EV, EV/Umsatz, EV/EBITDA, Kurs/FCF wie build-universe.mjs.

   UMD: Browser (globalThis.VUCore.EuropeFundamentals), Node (require).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.EuropeFundamentals = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var VERSION = "europe-fundamentals-eur-1.0.0";
  var SCHEMA = "vu-europe-fundamentals-1";
  var STALE_SHARE_DAYS = 400;
  var MAX_MARKET_CAP = 7e12;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function clone(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }
  function addDays(date, n) {
    var t = Date.parse(String(date).slice(0, 10) + "T00:00:00Z");
    return isNaN(t) ? null : new Date(t + n * 864e5).toISOString().slice(0, 10);
  }
  /** Beginn eines Zeitraums von einem Jahr, der an `end` endet (Ende minus ein Jahr plus ein Tag). */
  function yearStart(end) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(end || ""));
    if (!m) return null;
    var prev = (Number(m[1]) - 1) + "-" + m[2] + "-" + (m[2] === "02" && m[3] === "29" ? "28" : m[3]);
    return addDays(prev, 1);
  }
  function unitCurrency(u) { var m = /^([A-Z]{3})(\/|$)/.exec(String(u || "")); return m ? m[1] : null; }

  /** Berichtswaehrung der Projektion (Fiscal: fetch.currency, sonst Einheit des Umsatzes). */
  function reportingCurrency(p) {
    var f = p && p.fundamentals, u = (f && f.units) || {};
    return (p && p.fetch && /^[A-Z]{3}$/.test(p.fetch.currency || "") ? p.fetch.currency : null) ||
      unitCurrency(u.revenue) || unitCurrency(u.net_income) || unitCurrency(u.total_assets) || null;
  }

  /* Kennzahlklassen: Bestandsgroessen am Stichtag, alles andere mit Waehrungseinheit als Zeitraumgroesse.
     Gleiche Einteilung wie quant/engines/fx/currency-class.js (dort nicht gefuehrte Bestandsgroessen ergaenzt). */
  var STOCK = { cash_and_equivalents: 1, short_term_investments: 1, receivables: 1, inventory: 1, current_assets: 1, current_liabilities: 1,
    goodwill: 1, intangible_assets: 1, total_assets: 1, total_liabilities: 1, stockholders_equity: 1, retained_earnings: 1,
    long_term_debt: 1, total_debt: 1, net_debt: 1, cash: 1, debt: 1, deposits: 1, loans_and_leases_net: 1 };
  /* Pfade der Projektion (journey.tracks) auf Kennzahlen. */
  var TRACK_METRIC = { revenue: "revenue", net_income: "net_income", free_cash_flow: "free_cash_flow", operating_cash_flow: "operating_cash_flow",
    eps_diluted: "eps_diluted", cash: "cash_and_equivalents", debt: "long_term_debt" };

  /**
   * Umrechner ueber einen FX-Layer (quant/engines/fx/currency-contract.js#createLayer, Browser: VUFx.layer).
   * Rueckgabe conv(value, currency, kind, when) -> Zahl in Euro oder null.
   *   kind "flow"  when = {start, end}  Durchschnittskurs (INCOME_STATEMENT)
   *   kind "stock" when = Datum         Kurs am Stichtag (BALANCE_SHEET)
   *   kind "price" when = Datum         Kurs des Handelstags (MARKET_PRICE)
   */
  function converter(layer) {
    var CTX = { flow: "INCOME_STATEMENT", stock: "BALANCE_SHEET", price: "MARKET_PRICE" };
    return function (value, currency, kind, when) {
      if (!isNum(value)) return null;
      if (currency === "EUR") return value;
      if (!layer || !currency) return null;
      var at = kind === "flow" ? { periodStart: when && when.start, periodEnd: when && when.end } : when;
      var m = layer.money(value, currency, at, CTX[kind] || "BALANCE_SHEET", { displayCurrency: "EUR" });
      return m && m.available && m.display && m.display.currency === "EUR" && isNum(m.display.value) ? m.display.value : null;
    };
  }

  function kindOf(metric) { return STOCK[metric] ? "stock" : "flow"; }

  /** Einen Wert {v, end} einer Kennzahl umrechnen; start = Beginn des Zeitraums (Zeitraumgroessen). */
  function convRow(row, metric, rc, conv, start, stat) {
    if (!row || !isNum(row.v)) return row;
    var kind = kindOf(metric), out = Object.assign({}, row);
    var v = conv(row.v, rc, kind, kind === "flow" ? { start: start || yearStart(row.end), end: row.end } : row.end);
    if (stat) { stat.n++; if (v === null) stat.missing++; }
    out.v = v;
    out.reported = { v: row.v, currency: rc };
    return out;
  }

  /**
   * Die Projektion mit allen Betraegen in Euro. Rueckgabe {projection, reportingCurrency, converted, missing}.
   * Berichtet das Unternehmen in Euro, kommt die Projektion unveraendert zurueck (converted false).
   */
  function toEur(p, conv) {
    var rc = reportingCurrency(p);
    if (!p || !p.fundamentals || p.fundamentals.available === false) return { projection: p, reportingCurrency: rc, converted: false, missing: 0 };
    if (rc === "EUR") return { projection: p, reportingCurrency: rc, converted: false, missing: 0 };
    var q = clone(p), f = q.fundamentals, stat = { n: 0, missing: 0 };
    var units = f.units || {};
    var isMoney = function (m) { return !!unitCurrency(units[m]); };
    var tracks = (f.journey && f.journey.tracks) || {};
    Object.keys(TRACK_METRIC).forEach(function (k) {
      var m = TRACK_METRIC[k], t = tracks[k];
      if (!Array.isArray(t) || !isMoney(m)) return;
      tracks[k] = t.map(function (r, i) { return convRow(r, m, rc, conv, i > 0 && t[i - 1] && t[i - 1].end ? addDays(t[i - 1].end, 1) : null, stat); });
    });
    var latest = f.latest || {};
    ["annual", "ttm"].forEach(function (part) {
      var o = latest[part] || {};
      Object.keys(o).forEach(function (m) {
        if (!isMoney(m) && !unitCurrency(o[m] && o[m].unit)) return;
        o[m] = convRow(o[m], m, rc, conv, null, stat);
        if (o[m] && o[m].unit) o[m].unit = String(o[m].unit).replace(/^[A-Z]{3}/, "EUR");
      });
    });
    (((f.compare || {}).rows) || []).forEach(function (r) {
      if (!r || r.kind !== "money" || !unitCurrency(r.unit)) return;
      ["then", "now"].forEach(function (k) {
        var x = r[k];
        if (x && isNum(x.value)) { var row = convRow({ v: x.value, end: x.end }, r.metric, rc, conv, null, stat); x.value = row.v; }
      });
      if (r.change && r.then && r.now && isNum(r.then.value) && isNum(r.now.value)) r.change.abs = r.now.value - r.then.value;
      r.unit = "EUR";
    });
    var nu = {};
    Object.keys(units).forEach(function (m) { nu[m] = String(units[m]).replace(/^[A-Z]{3}(?=\/|$)/, "EUR"); });
    f.units = nu;
    if (f.journey) f.journey.units = Object.assign({}, f.journey.units || {}, { currency: "EUR" });
    f.reportingCurrency = rc;
    f.fxNote = "Beträge aus " + rc + " in Euro umgerechnet (EZB-Referenzkurse: Durchschnitt des Berichtszeitraums, Bilanzwerte zum Stichtag).";
    return { projection: q, reportingCurrency: rc, converted: true, missing: stat.missing, values: stat.n };
  }

  function last(rows) { return Array.isArray(rows) && rows.length ? rows[rows.length - 1] : null; }
  function annualOf(f, m) { var a = f && f.latest && f.latest.annual && f.latest.annual[m]; return a && isNum(a.v) ? a : null; }
  function ttmOf(f, m) { var a = f && f.latest && f.latest.ttm && f.latest.ttm[m]; return a && isNum(a.v) ? a : null; }
  /* Wert gemeldet, aber ohne Wechselkurs nicht in Euro (toEur: v null, reported gesetzt). */
  function fxGap(f, m) {
    var l = (f && f.latest) || {}, a = (l.ttm || {})[m] || (l.annual || {})[m];
    return !!(a && a.v === null && a.reported);
  }

  /* Aktienzahl: die gepruefte Zahl der Projektion (fundamental-projection.js#shareBasis, auch Split-Pruefung), sonst die
     juengste verwaesserte Jahreszahl, nicht aelter als 400 Tage vor dem letzten Geschaeftsjahresende. */
  function shareBasis(p) {
    var f = p.fundamentals, v = f.valuation || {}, mc = v.marketCap;
    if (mc && isNum(mc.shares) && mc.shares > 0) return { v: mc.shares, end: mc.sharesEnd || null, basis: "PROJECTION" };
    var cands = [annualOf(f, "shares_outstanding"), annualOf(f, "diluted_weighted_average_shares"), last(f.journey && f.journey.tracks && f.journey.tracks.shares)]
      .filter(function (r) { return r && isNum(r.v) && r.v > 0 && r.end; })
      .sort(function (a, b) { return String(b.end).localeCompare(String(a.end)); });
    if (!cands.length) return null;
    var fyEnd = (annualOf(f, "revenue") || {}).end;
    if (fyEnd && (Date.parse(fyEnd) - Date.parse(cands[0].end)) / 864e5 > STALE_SHARE_DAYS) return null;
    return { v: cands[0].v, end: cands[0].end, basis: "REPORTED" };
  }
  /* Aktienzahl der Dividendenrendite wie discover/engines/unternehmen.js: ausstehende Aktien, sonst verwaessert (letztes GJ). */
  function dividendShares(f) {
    var a = annualOf(f, "shares_outstanding") || annualOf(f, "diluted_weighted_average_shares") || last(f.journey && f.journey.tracks && f.journey.tracks.shares);
    return a && isNum(a.v) && a.v > 0 ? a.v : null;
  }

  /* Eine Regel fuer die veraltete Ausschuettung: discover/engines/unternehmen.js#dividendePeriodeVeraltet (im Browser vorher geladen,
     fundamental/app.js#EU_SCRIPTS). Ohne die Regel gilt der Jahreswert als veraltet: lieber keine Rendite als eine alte. */
  function dividendStale(fyEnd, priceDate) {
    var U = root && root.VUDiscover && root.VUDiscover.Unternehmen;
    if (!U && typeof module === "object" && module.exports && typeof require === "function") U = require("../discover/engines/unternehmen.js");
    return U && U.dividendePeriodeVeraltet ? U.dividendePeriodeVeraltet(fyEnd, priceDate) : true;
  }

  /**
   * Bewertung in Euro.
   *   p      Projektion (Originalwaehrung)
   *   eur    Ergebnis von toEur(p, conv).projection (Betraege in Euro)
   *   quote  {price, date} Schlusskurs in Euro und sein Datum
   * Rueckgabe { available, price, date, marketCap, shares, pe, ps, fcfYield, dividendYield, pb, ev, evSales, evEbitda, pFcf,
   *             eps, reasons: {feld: Grund}, reportingCurrency }
   */
  function valuation(p, eur, quote) {
    var out = { version: VERSION, available: false, price: null, date: null, reasons: {}, reportingCurrency: reportingCurrency(p) };
    var why = function (k, r, m) { out[k] = null; out.reasons[k] = m && fxGap(f, m) ? "FX_UNAVAILABLE" : r; };
    var f = eur && eur.fundamentals;
    if (!f || f.available === false) { out.reason = "NO_FUNDAMENTALS"; return out; }
    if (!quote || !isNum(quote.price) || quote.price <= 0) { out.reason = "NO_PRICE"; return out; }
    out.price = quote.price; out.date = quote.date || null;
    var g = p.geschaeftszahlen || {}, ttmBasis = g.basis === "TTM";
    var sh = shareBasis(p);
    var mcap = sh ? quote.price * sh.v : null;
    if (mcap !== null && mcap > MAX_MARKET_CAP) { mcap = null; out.reasons.marketCap = "IMPLAUSIBLE_SHARE_BASIS"; }
    out.shares = sh ? sh.v : null; out.sharesBasis = sh ? sh.basis : null;
    out.marketCap = mcap;
    if (mcap === null && !out.reasons.marketCap) out.reasons.marketCap = f.valuation && f.valuation.marketCapReason === "IMPLAUSIBLE_SHARE_BASIS" ? "IMPLAUSIBLE_SHARE_BASIS" : "NO_CURRENT_SHARE_COUNT";
    /* Gewinn je Aktie: TTM, sonst Geschaeftsjahr (wie unternehmen.js); in Euro mit dem Durchschnittskurs des Zeitraums. */
    var epsRow = ttmOf(f, "eps_diluted") || annualOf(f, "eps_diluted");
    var eps = epsRow ? epsRow.v : null;
    out.eps = eps; out.epsBasis = ttmOf(f, "eps_diluted") ? "TTM" : epsRow ? "FY" : null;
    if (!epsRow && fxGap(f, "eps_diluted")) why("pe", "FX_UNAVAILABLE");
    else if (!isNum(eps)) why("pe", g.kgvStatus && g.kgvStatus !== "CALCULATED" && g.kgvStatus !== "REPORTING_CURRENCY_MISMATCH" ? g.kgvStatus : "SOURCE_MISSING");
    else if (eps <= 0) why("pe", "LOSS");
    else out.pe = quote.price / eps;
    var rev = ttmBasis ? ttmOf(f, "revenue") || annualOf(f, "revenue") : annualOf(f, "revenue") || ttmOf(f, "revenue");
    if (mcap !== null && rev && isNum(rev.v) && rev.v > 0) out.ps = mcap / rev.v; else why("ps", mcap === null ? out.reasons.marketCap : "SOURCE_MISSING", "revenue");
    var fcf = ttmOf(f, "free_cash_flow") || annualOf(f, "free_cash_flow");
    if (mcap !== null && fcf && isNum(fcf.v)) out.fcfYield = fcf.v / mcap; else why("fcfYield", mcap === null ? out.reasons.marketCap : "SOURCE_MISSING", "free_cash_flow");
    if (mcap !== null && fcf && isNum(fcf.v) && fcf.v > 0) out.pFcf = mcap / fcf.v; else why("pFcf", mcap === null ? out.reasons.marketCap : fcf && fcf.v <= 0 ? "NEG_FCF" : "SOURCE_MISSING", "free_cash_flow");
    var divTtm = ttmOf(f, "dividends_paid"), div = divTtm || annualOf(f, "dividends_paid"), dsh = dividendShares(f);
    if (div && isNum(div.v) && dsh) {
      var dy = Math.abs(div.v) / (quote.price * dsh), stale = divTtm ? false : dividendStale(div.end, quote.date);
      out.dividendPeriod = divTtm ? { art: "TTM", bis: div.end || null } : { art: "GJ", fy: div.fy || null, bis: div.end || null };
      if (stale) { out.dividendYieldStale = dy; why("dividendYield", "DIVIDEND_PERIOD_STALE"); }
      else out.dividendYield = dy;
    }
    else why("dividendYield", "NO_DIVIDEND", "dividends_paid");
    var eq = annualOf(f, "stockholders_equity");
    if (mcap !== null && eq && eq.v > 0) out.pb = mcap / eq.v; else why("pb", mcap === null ? out.reasons.marketCap : eq && eq.v < 0 ? "NEG_EQUITY" : "SOURCE_MISSING", "stockholders_equity");
    var debt = annualOf(f, "total_debt"), cash = annualOf(f, "cash_and_equivalents");
    out.ev = mcap !== null && debt && cash ? mcap + debt.v - cash.v : null;
    if (out.ev === null) out.reasons.ev = mcap === null ? out.reasons.marketCap : fxGap(f, "total_debt") || fxGap(f, "cash_and_equivalents") ? "FX_UNAVAILABLE" : !debt ? "NO_DEBT_REPORTED" : "SOURCE_MISSING";
    var revEv = ttmOf(f, "revenue") || annualOf(f, "revenue"), ebitda = ttmOf(f, "ebitda") || annualOf(f, "ebitda");
    if (out.ev !== null && revEv && revEv.v > 0) out.evSales = out.ev / revEv.v; else why("evSales", out.reasons.ev || "SOURCE_MISSING");
    if (out.ev !== null && ebitda && ebitda.v > 0) out.evEbitda = out.ev / ebitda.v; else why("evEbitda", out.reasons.ev || (ebitda && ebitda.v <= 0 ? "NEG_EBITDA" : "SOURCE_MISSING"));
    /* Zurueckgehaltene Aktienzahl (core/europe-plausibility.js) ist nicht „keine Dividende“. */
    if (div && !dsh && out.reasons.marketCap === "IMPLAUSIBLE_SHARE_BASIS") out.reasons.dividendYield = "IMPLAUSIBLE_SHARE_BASIS";
    out.available = isNum(out.marketCap) || isNum(out.pe);
    return out;
  }

  /* Europa-Aktie in der Form der Discover-Aktiendatei (fundamental/engine/catalog.js#fromDiscover liest sie), dazu die Zeile mit den Werten,
     die das US-Universum je Aktie traegt (KBV, EV, EV/Umsatz, EV/EBITDA, Kurs/FCF). Leser: fundamental/app.js und das Fundamental-Fenster der
     Aktienseite (aktie/fenster.js). v = valuation(p, eur, quote), eur = toEur(p, conv).projection. */
  function discoverRaw(p, eur, v, quote, ticker) {
    var f = Object.assign({}, eur.fundamentals), num = function (x) { return isNum(x) ? { value: x, basis: v.epsBasis || "TTM" } : null; };
    f.valuation = { available: !!v.available, context: (p.fundamentals.valuation || {}).context || null, price: quote ? quote.price : null, pe: num(v.pe), ps: num(v.ps), fcfYield: num(v.fcfYield),
      marketCap: isNum(v.marketCap) ? { value: v.marketCap, shares: v.shares } : null, peReason: v.reasons.pe || null };
    var gz = Object.assign({}, p.geschaeftszahlen || {}, { dividendenRendite: isNum(v.dividendYield) ? v.dividendYield : null, dividendenRenditeStatus: isNum(v.dividendYield) ? "CALCULATED" : (v.reasons.dividendYield || "NO_DIVIDEND") });
    var debt = f.latest && f.latest.annual && f.latest.annual.total_debt;
    return { raw: { symbol: ticker, companyName: p.name, fundamentals: f, geschaeftszahlen: gz, metrics: p.metrics || {}, asOf: quote ? quote.date : null, price: quote ? { value: quote.price } : null },
      urow: { pb: v.pb, ev: v.ev, evSales: v.evSales, evEbitda: v.evEbitda, pFcf: v.pFcf, peg: null, mcap: v.marketCap, totalDebt: debt ? debt.v : null, nv: [] } };
  }

  return Object.freeze({ VERSION: VERSION, discoverRaw: discoverRaw, SCHEMA: SCHEMA, reportingCurrency: reportingCurrency, converter: converter, toEur: toEur,
    valuation: valuation, shareBasis: shareBasis, yearStart: yearStart });
});
