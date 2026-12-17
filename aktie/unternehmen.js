/* =========================================================================
   Aktienanalyse · Berichte bei der SEC (/aktie/#/<T>/analyse, Kapitel „Berichte und Quellen“).
   Owner 17.12.2026: Company Intelligence ist abgeschaltet (keine Meldungen, Termine und Profile mehr). Das Kapitel zeigt
   nur noch, was die Seite ohnehin aus den SEC-Daten hat: den letzten Jahres- und Quartalsbericht aus den Geldfluss-Zeilen
   (quant/data/product/geldfluss, je Zeitraum src = [Accession, Einreichung, Formular]; Erzeuger
   products/aktie/producer/build-geldfluss.py) und den Link auf alle Meldungen bei der SEC (EDGAR). Keine neue Datenquelle.
   UMD: globalThis.VUUnternehmen und module.exports (Tests: products/aktie/tests/unternehmen.test.mjs).
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUUnternehmen = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function cik10(cik) { return /^\d{1,10}$/.test(String(cik == null ? "" : cik)) ? ("0000000000" + cik).slice(-10) : null; }
  /** Alle Meldungen eines Unternehmens bei der SEC (EDGAR-Übersicht). */
  function edgarUrl(cik) { var c = cik10(cik); return c ? "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=" + c + "&type=&dateb=&owner=include&count=40" : null; }
  /** Ordner eines Berichts bei der SEC (wie aktie/geldfluss.js). */
  function filingUrl(cik, accn) {
    var c = cik10(cik), a = String(accn == null ? "" : accn);
    return c && /^\d{10}-?\d{2}-?\d{6}$/.test(a) ? "https://www.sec.gov/Archives/edgar/data/" + (+c) + "/" + a.replace(/-/g, "") + "/" : null;
  }
  function day(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? m[3] + "." + m[2] + "." + m[1] : ""; }

  /**
   * Letzter Jahresbericht (10-K) und letzter Quartalsbericht (10-Q) aus einer Geldfluss-Zeile (VUGeldfluss.load).
   * Liefert höchstens zwei Einträge {kind, form, filed, url}, neuester zuerst; ohne Zeile oder ohne CIK eine leere Liste.
   */
  function reports(row) {
    var cik = row && row.cik, best = {};
    if (!cik10(cik)) return [];
    ((row && row.periods) || []).forEach(function (p) {
      var s = p && p.src;
      if (!Array.isArray(s) || s.length < 3) return;
      var form = String(s[2] || ""), kind = /^10-K/.test(form) ? "annual" : /^10-Q/.test(form) ? "quarter" : null, url = filingUrl(cik, s[0]);
      if (!kind || !url || !/^\d{4}-\d{2}-\d{2}$/.test(String(s[1] || ""))) return;
      if (!best[kind] || s[1] > best[kind].filed) best[kind] = { kind: kind, form: form, filed: s[1], url: url };
    });
    return [best.annual, best.quarter].filter(Boolean).sort(function (a, b) { return a.filed < b.filed ? 1 : a.filed > b.filed ? -1 : 0; });
  }

  return { edgarUrl: edgarUrl, filingUrl: filingUrl, reports: reports, day: day };
});
