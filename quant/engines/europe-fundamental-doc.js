/* =========================================================================
   Quant Europa: Geschaeftszahlen aus Fiscal.ai als Consumer-Dokument mit
   angenommenem Veroeffentlichungsdatum.

   Owner 21.12.2026 (Quant Score fuer Europa): „Das verändert aber keine
   anderen Quant Scores für beispielsweise us Aktien." Deshalb aendert
   diese Datei nichts an der US-Rechnung. Sie baut aus der committeten
   Anzeige-Projektion eines europaeischen Titels
   (discover/data/europe/fundamentals/<securityId>.json, Erzeuger
   scripts/firecrawl/europe-fundamentals.mjs) ein Dokument im Schema der
   SEC-Konsumschicht (vu-consumer-fundamentals-1.0.0). Darauf rechnet
   unveraendert quant/engines/fundamental-inputs.js#compute - dieselben
   Formeln, Fenster, Paarungs- und Zeitpunktregeln wie fuer US-Aktien.

   ANNAHME ZUM VEROEFFENTLICHUNGSDATUM
   Fiscal.ai liefert kein Veroeffentlichungsdatum (das Feld "filed" der
   Projektion ist das Datum der juengsten Quelle, die den Wert beruehrt hat,
   also oft ein spaeterer Bericht mit Vorjahreszahlen). Eine Zahl gilt hier
   als bekannt:
     - Quartal, Halbjahr und TTM aus Quartalen: Periodenende + 60 Tage
     - Geschaeftsjahr: Periodenende + 120 Tage
   Dieses Datum steht im Dokument als "filed"; compute() nimmt nur Werte
   mit filed <= Stichtag. Der Satz fuer Seite und Methodik steht in
   ASSUMPTION_TEXT.

   WAS AUS DER PROJEKTION KOMMT (und was nicht)
   - Jahresreihen: Umsatz, Nettogewinn, freier und operativer Zahlungsfluss,
     Gewinn je Aktie, Kasse, Gesamtschulden, Aktienzahl (journey.tracks);
     das operative Ergebnis je Jahr aus der operativen Marge mal Umsatz
     desselben Jahres (die Projektion fuehrt die Marge, auf sechs Stellen
     gerundet; die Rechnung braucht nur die Marge). Das juengste
     Geschaeftsjahr vollstaendig aus latest.annual.
   - TTM und juengster Quartalsstichtag aus latest.ttm. Die Nettoverschuldung
     des Stichtags wie in scripts/quant/sec/consumer.py: Gesamtschulden minus
     Kasse, nur bei gleichem Stichtag.
   - NICHT enthalten und deshalb fehlend wie in den USA, wenn eine Quelle
     fehlt: Quartalsreihen (Umsatzwachstum TTM gegen Vorjahres-TTM), das
     operative Ergebnis der letzten zwoelf Monate (die Fiscal-Abbildung
     fuehrt es nicht als Quartalswert), Vorsteuerergebnis, Steuern,
     Eigenkapital und Bilanzsumme frueherer Jahre und eine ausstehende
     Aktienzahl (die Projektion kennt nur die verwaesserte
     Durchschnittszahl; ohne ausstehende Zahl kein Boersenwert,
     market-cap-1.0.0, Grund NO_PIT_SHARE_COUNT).
   - TTM-Fenster aelter als 400 Tage gegen den Stichtag fallen weg
     (consumer.py TTM_MAX_AGE_DAYS).

   NACHTRAG 21.12.2026 (europe-fundamental-doc-1.1.0, Steuerung nach Owner-Auftrag
   „Quant Score Europa mit den vorhandenen Daten“):
   - Jahreswerte tragen in der Projektion ein Datum "filed" (Veroeffentlichung
     laut Fiscal.ai). Es gilt, wenn es mindestens 14 Tage nach dem
     Geschaeftsjahresende liegt; sonst (fehlend oder unplausibel frueh) bleibt
     es bei Geschaeftsjahresende + 120 Tage. Ein spaeteres "filed" (juengerer
     Bericht mit Vorjahreszahlen) macht einen Wert nur spaeter bekannt, nie
     frueher.
   - toFiscalYearDoc: dasselbe Dokument mit dem juengsten bekannten
     Geschaeftsjahr an Stelle der letzten zwoelf Monate. Darauf rechnet
     wieder unveraendert compute(); der Erzeuger nimmt daraus nur Rohwerte,
     die auf TTM-Basis fehlen (operatives Ergebnis TTM fuehrt die Projektion
     nicht), und kennzeichnet sie „Geschäftsjahr statt letzte zwölf Monate“.
   - sharesAt: verwaesserte durchschnittliche Aktienzahl des juengsten
     bekannten Geschaeftsjahres; daraus der Boersenwert (Kurs x Aktien).

   NACHTRAG 23.12.2026 (europe-fundamental-doc-1.2.0, Owner: fehlende Geschaeftszahlen
   aus den amtlichen ESEF-Jahresberichten):
   - supplementWithEsef: Jahreswerte aus discover/data/europe-esef/quant-inputs.json
     (Erzeuger scripts/official-filings/esef-quant-inputs.mjs) ergaenzen das Dokument nur
     dort, wo fuer dieselbe Kennzahl und dasselbe Geschaeftsjahresende nichts steht
     (Fiscal.ai hat Vorrang). Ohne Fiscal-Projektion traegt ESEF das Dokument allein.
     Nur bei gleicher Berichtswaehrung und nur, wenn das juengste ESEF-Geschaeftsjahr
     mindestens so jung ist wie der juengste Jahreswert des Dokuments. Bekannt ab: Veroeffentlichung des Berichts, sonst
     Geschaeftsjahresende des Berichts + 120 Tage (gleiche Regel wie oben). Jede Zeile
     traegt ihre Herkunft in der Spalte "accn" ("ESEF:<Hash>"); die Liste der ergaenzten
     Werte geht an den Erzeuger (Herkunft je Wert im Quant-Stand).
   - ESEF liefert nur Geschaeftsjahre, keine Quartale: gerechnet wird damit nur, was die
     Rechnung ohnehin aus Jahreswerten nimmt (Bilanz, Jahresreihen) und ueber
     toFiscalYearDoc (Geschaeftsjahr statt letzte zwoelf Monate).

   BRANCHENVORLAGEN
   Ohne SIC traegt die Vorlage von Fiscal.ai (fetch.reportingTemplate) die
   Zuordnung: "Financials" und "Capital Markets" -> Bilanzbank-Vorlage
   (US: SIC 6020-6220, Banken, Kreditinstitute, Wertpapierhaendler),
   "Insurance" -> Versicherer-Vorlage, "Real Estate" -> REIT-Vorlage.
   "Standard" und "Utilities" rechnen generisch.
   ========================================================================= */
(function (global) {
  "use strict";
  var isNode = typeof module !== "undefined" && module.exports;

  var VERSION = "europe-fundamental-doc-1.2.0";
  var SCHEMA = "vu-consumer-fundamentals-1.0.0";
  var LAG = Object.freeze({ QUARTER_DAYS: 60, ANNUAL_DAYS: 120 });
  var TTM_MAX_AGE_DAYS = 400;
  var ASSUMPTION_TEXT = "Annahme: Geschäftszahlen gelten 60 Tage nach Quartalsende bzw. 120 Tage nach Geschäftsjahresende als veröffentlicht; nennt der Datenanbieter für ein Geschäftsjahr ein Veröffentlichungsdatum, gilt dieses. Fehlt ein Wert der letzten zwölf Monate, rechnet Quant mit dem letzten veröffentlichten Geschäftsjahr (Geschäftsjahr statt letzte zwölf Monate).";
  var TEMPLATE_BY_REPORTING = Object.freeze({
    "Financials": "BALANCE_SHEET_FINANCIAL",
    "Capital Markets": "BALANCE_SHEET_FINANCIAL",
    "Insurance": "INSURANCE_CARRIER",
    "Real Estate": "REAL_ESTATE_TRUST"
  });
  /* journey.tracks -> Kennzahl der Konsumschicht */
  var TRACKS = { revenue: "revenue", net_income: "net_income", free_cash_flow: "free_cash_flow",
    operating_cash_flow: "operating_cash_flow", eps_diluted: "eps_diluted", cash: "cash_and_equivalents",
    debt: "total_debt", shares: "diluted_weighted_average_shares" };

  function finite(v) { return typeof v === "number" && Number.isFinite(v); }
  function isDate(d) { return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d); }
  function plusDays(date, days) { return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10); }
  function knownQuarter(end) { return plusDays(end, LAG.QUARTER_DAYS); }
  function knownAnnual(end) { return plusDays(end, LAG.ANNUAL_DAYS); }
  var FILED_MIN_DAYS = 14;
  /* Bekannt ab: Veroeffentlichungsdatum laut Fiscal.ai, wenn plausibel (>= Ende + 14 Tage), sonst Ende + 120 Tage. */
  function knownAnnualFrom(end, filed) { return isDate(filed) && filed >= plusDays(end, FILED_MIN_DAYS) ? filed : knownAnnual(end); }

  /* Quartal aus "FY2026Q3". */
  function parseThrough(through) {
    var m = /^FY(\d{4})Q([1-4])$/.exec(String(through || ""));
    return m ? { fy: Number(m[1]), fp: "Q" + m[2] } : null;
  }

  function templateFor(reportingTemplate) { return TEMPLATE_BY_REPORTING[reportingTemplate] || null; }

  /**
   * file: eine Projektion vu-europe-fundamentals-1. cutoff: YYYY-MM-DD (nur fuer das TTM-Alter).
   * Rueckgabe: Dokument vu-consumer-fundamentals-1.0.0 oder null (keine Geschaeftszahlen).
   */
  function toConsumerDoc(file, cutoff) {
    var f = file && file.fundamentals;
    if (!f || f.available !== true) return null;
    var latest = f.latest && f.latest.available !== false ? f.latest : null;
    var tracks = (f.journey && f.journey.tracks) || {};
    var annual = {}, quarterly = {}, ttm = {};

    function putAnnual(metric, fy, end, v, derived, filed) {
      if (!finite(v) || !isDate(end)) return;
      var rows = annual[metric] || (annual[metric] = []), known = knownAnnualFrom(end, filed);
      for (var i = 0; i < rows.length; i++) if (rows[i][2] === end) { rows[i] = [fy, "FY", end, v, known, null, derived ? 1 : 0]; return; }
      rows.push([fy, "FY", end, v, known, null, derived ? 1 : 0]);
    }

    Object.keys(TRACKS).forEach(function (track) {
      (Array.isArray(tracks[track]) ? tracks[track] : []).forEach(function (p) { if (p) putAnnual(TRACKS[track], p.fy, p.end, p.v, false, p.filed); });
    });
    /* Operatives Ergebnis je Jahr = operative Marge x Umsatz desselben Geschaeftsjahres. */
    var revenueByFy = {};
    (Array.isArray(tracks.revenue) ? tracks.revenue : []).forEach(function (p) { if (p && finite(p.v)) revenueByFy[p.fy] = p; });
    var opMargins = tracks.margins && Array.isArray(tracks.margins.operating) ? tracks.margins.operating : [];
    opMargins.forEach(function (p) {
      var r = p && revenueByFy[p.fy];
      if (r && r.end === p.end && finite(p.v)) putAnnual("operating_income", p.fy, p.end, p.v * r.v, true, r.filed);
    });
    /* Juengstes Geschaeftsjahr vollstaendig (ueberschreibt dieselbe Periode aus den Reihen). */
    if (latest && latest.annual) {
      Object.keys(latest.annual).forEach(function (metric) {
        var e = latest.annual[metric];
        if (e) putAnnual(metric, latest.fiscalYear, e.end, e.v, false, e.filed);
      });
    }
    Object.keys(annual).forEach(function (m) { annual[m].sort(function (a, b) { return a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0; }); });

    /* TTM und juengster Quartalsstichtag. */
    if (latest && latest.ttm) {
      var q = parseThrough(latest.ttmThrough);
      var ends = [];
      Object.keys(latest.ttm).forEach(function (metric) {
        var e = latest.ttm[metric];
        if (!e || !finite(e.v) || !isDate(e.end)) return;
        if (isDate(cutoff) && (Date.parse(cutoff) - Date.parse(e.end)) / 86400000 > TTM_MAX_AGE_DAYS) return;
        if (e.kind === "INSTANT") {
          ttm[metric] = { fp: q ? q.fp : "LATEST", end: e.end, v: e.v, filed: knownQuarter(e.end), kind: "INSTANT", unit: e.unit || null };
          (quarterly[metric] || (quarterly[metric] = [])).push([q ? q.fy : null, q ? q.fp : "LATEST", e.end, e.v, knownQuarter(e.end), null, 0]);
        } else {
          ttm[metric] = { fp: "TTM", end: e.end, v: e.v, filed: knownQuarter(e.end), through: e.through || latest.ttmThrough || null, kind: "TTM", unit: e.unit || null };
          if (e.derived) ttm[metric].derived = true;
        }
        ends.push(e.end);
      });
      /* Nettoverschuldung nur aus Bestaenden desselben Stichtags (consumer.py, Befund c). */
      var debt = ttm.total_debt, cash = ttm.cash_and_equivalents;
      if (debt && cash && debt.end === cash.end) {
        ttm.net_debt = { fp: "LATEST", end: debt.end, v: debt.v - cash.v, filed: knownQuarter(debt.end), kind: "INSTANT", derived: true,
          inputs: ["total_debt", "cash_and_equivalents"], unit: debt.unit };
      }
    }

    return {
      schema: SCHEMA,
      version: VERSION,
      securityIds: file.securityId ? [file.securityId] : [],
      tickers: file.ticker ? [file.ticker] : [],
      name: file.name || null,
      source: { provider: "FISCAL_AI", projection: (file.source && file.source.projection) || null, mapping: (file.source && file.source.mapping) || null },
      availability: "assumed: quarter/TTM end + " + LAG.QUARTER_DAYS + " days, fiscal year end + " + LAG.ANNUAL_DAYS + " days",
      reportingTemplate: (file.fetch && file.fetch.reportingTemplate) || null,
      currency: (file.fetch && file.fetch.currency) || null,
      units: f.units || {},
      columns: ["fy", "fp", "end", "v", "filed", "accn", "derived"],
      annual: annual, quarterly: quarterly, ttm: ttm
    };
  }

  function knownRows(doc, metric, cutoff) {
    var rows = doc && doc.annual && doc.annual[metric];
    return Array.isArray(rows) ? rows.filter(function (r) { return finite(r[3]) && isDate(r[4]) && (!isDate(cutoff) || r[4] <= cutoff); }) : [];
  }

  /**
   * Dasselbe Dokument mit dem juengsten zum Stichtag bekannten Geschaeftsjahr als Rechenfenster
   * (an Stelle von TTM). Alle Werte stammen aus DIESEM Geschaeftsjahr (gleicher Stichtag); keine Quartale.
   * Rueckgabe: Dokument (Feld fiscalYearEnd) oder null.
   */
  function toFiscalYearDoc(doc, cutoff) {
    if (!doc || !doc.annual) return null;
    var refEnd = null;
    ["revenue", "operating_income", "net_income"].forEach(function (m) {
      knownRows(doc, m, cutoff).forEach(function (r) { if (!refEnd || r[2] > refEnd) refEnd = r[2]; });
    });
    if (!refEnd) return null;
    var ttm = {};
    Object.keys(doc.annual).forEach(function (m) {
      var row = knownRows(doc, m, cutoff).filter(function (r) { return r[2] === refEnd; })[0];
      if (row) ttm[m] = { fp: "FY", end: refEnd, v: row[3], filed: row[4], kind: "FY", derived: row[6] === 1 };
    });
    if (ttm.total_debt && ttm.cash_and_equivalents) {
      var filed = ttm.total_debt.filed > ttm.cash_and_equivalents.filed ? ttm.total_debt.filed : ttm.cash_and_equivalents.filed;
      ttm.net_debt = { fp: "FY", end: refEnd, v: ttm.total_debt.v - ttm.cash_and_equivalents.v, filed: filed, kind: "FY", derived: true };
    }
    var out = {};
    Object.keys(doc).forEach(function (k) { out[k] = doc[k]; });
    out.quarterly = {};
    out.ttm = ttm;
    out.fiscalYearEnd = refEnd;
    return out;
  }

  /* Verwaesserte durchschnittliche Aktienzahl des juengsten bekannten Geschaeftsjahres (US: ausstehende Aktien zum Stichtag). */
  function sharesAt(doc, cutoff) {
    var rows = knownRows(doc, "diluted_weighted_average_shares", cutoff).filter(function (r) { return r[3] > 0; });
    if (!rows.length) return null;
    var r = rows.sort(function (a, b) { return a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0; })[rows.length - 1];
    return { value: r[3], fy: r[0], end: r[2], knownFrom: r[4], basis: "DILUTED_WEIGHTED_AVERAGE_FY" };
  }

  /* Kennzahlen, die ESEF ergaenzen darf (Konsumschicht-Namen, nur Jahreswerte). */
  var ESEF_METRICS = ["revenue", "net_income", "operating_income", "pretax_income", "income_tax_expense", "gross_profit",
    "operating_cash_flow", "capital_expenditures", "free_cash_flow", "dividends_paid", "eps_diluted", "total_assets",
    "stockholders_equity", "cash_and_equivalents", "total_debt"];

  /**
   * doc: Dokument aus toConsumerDoc oder null (keine Fiscal-Projektion). entry: ein Titel aus quant-inputs.json.
   * Rueckgabe {doc, added: [{metric, end, knownFrom, sha256, concept}], reason}. Das Eingangsdokument bleibt unveraendert.
   */
  function supplementWithEsef(doc, entry) {
    var none = function (reason) { return { doc: doc, added: [], reason: reason }; };
    if (!entry || !Array.isArray(entry.years) || !entry.years.length) return none("NO_ESEF_YEARS");
    if (!/^[A-Z]{3}$/.test(String(entry.currency || ""))) return none("NO_ESEF_CURRENCY");
    if (doc && doc.currency && doc.currency !== entry.currency) return none("REPORTING_CURRENCY_MISMATCH");
    /* Nur ein aktueller ESEF-Stand: sein juengstes Geschaeftsjahr reicht mindestens bis zum juengsten Jahreswert des
       Dokuments. Sonst stuenden alte Jahre neben neuen (z. B. eine Wachstumsrate, die zwei Jahre frueher endet). */
    var esefLatest = entry.years.map(function (y) { return y && y.end; }).filter(isDate).sort().pop();
    var docLatest = null;
    if (doc && doc.annual) ["revenue", "net_income", "operating_income"].forEach(function (m) {
      (doc.annual[m] || []).forEach(function (r) { if (isDate(r[2]) && (!docLatest || r[2] > docLatest)) docLatest = r[2]; });
    });
    if (docLatest && (!esefLatest || esefLatest < docLatest)) return none("ESEF_NOT_CURRENT");
    var out = {};
    if (doc) Object.keys(doc).forEach(function (k) { out[k] = doc[k]; });
    else {
      out = { schema: SCHEMA, version: VERSION, securityIds: [entry.securityId], tickers: entry.ticker ? [entry.ticker] : [], name: entry.name || null,
        source: { provider: "ESEF", projection: null, mapping: null },
        availability: "ESEF: Veroeffentlichung des Berichts, sonst Geschaeftsjahresende + " + LAG.ANNUAL_DAYS + " Tage",
        reportingTemplate: null, currency: entry.currency, units: {},
        columns: ["fy", "fp", "end", "v", "filed", "accn", "derived"], annual: {}, quarterly: {}, ttm: {} };
    }
    var annual = {};
    Object.keys(out.annual || {}).forEach(function (m) { annual[m] = out.annual[m].slice(); });
    var added = [];
    entry.years.forEach(function (y) {
      if (!y || !isDate(y.end) || !y.metrics) return;
      ESEF_METRICS.forEach(function (m) {
        var v = y.metrics[m];
        if (!finite(v)) return;
        var rows = annual[m] || [];
        if (rows.some(function (r) { return r[2] === y.end; })) return;
        var src = (y.sources || []).filter(function (s) { return s && Array.isArray(s.metrics) && s.metrics.indexOf(m) >= 0; })[0];
        if (!src || !isDate(src.knownFrom)) return;
        var concept = y.concepts && y.concepts[m] || null;
        rows.push([Number(y.end.slice(0, 4)), "FY", y.end, v, src.knownFrom, "ESEF:" + String(src.sha256 || "").slice(0, 12), /^derived:/.test(String(concept)) ? 1 : 0]);
        rows.sort(function (a, b) { return a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0; });
        annual[m] = rows;
        added.push({ metric: m, end: y.end, knownFrom: src.knownFrom, sha256: src.sha256, concept: concept });
      });
    });
    if (!added.length) return none("NOTHING_MISSING");
    out.annual = annual;
    out.esef = { added: added.length };
    return { doc: out, added: added, reason: null };
  }

  var api = { VERSION: VERSION, ESEF_METRICS: ESEF_METRICS, supplementWithEsef: supplementWithEsef, SCHEMA: SCHEMA, LAG: LAG, TTM_MAX_AGE_DAYS: TTM_MAX_AGE_DAYS, ASSUMPTION_TEXT: ASSUMPTION_TEXT,
    TEMPLATE_BY_REPORTING: TEMPLATE_BY_REPORTING, templateFor: templateFor, knownQuarter: knownQuarter, knownAnnual: knownAnnual, knownAnnualFrom: knownAnnualFrom,
    toFiscalYearDoc: toFiscalYearDoc, sharesAt: sharesAt, FILED_MIN_DAYS: FILED_MIN_DAYS,
    toConsumerDoc: toConsumerDoc };
  if (isNode) module.exports = api;
  else global.VUEuropeFundamentalDoc = api;
})(typeof window !== "undefined" ? window : globalThis);
