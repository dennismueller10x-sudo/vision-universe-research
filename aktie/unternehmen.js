/* =========================================================================
   Aktienanalyse · Berichte bei der SEC (/aktie/#/<T>/analyse, Kapitel „Berichte und Quellen“).
   Owner 17.12.2026: Company Intelligence ist abgeschaltet (keine Meldungen, Termine und Profile mehr). Das Kapitel zeigt
   nur noch, was die Seite ohnehin aus den SEC-Daten hat: den letzten Jahres- und Quartalsbericht und den Link auf alle
   Meldungen bei der SEC (EDGAR). Keine neue Datenquelle. Quelle der Berichte (Erzeuger products/aktie/producer/build-geldfluss.py,
   quant/data/product/geldfluss): bevorzugt latestFilings der Scherbe (letzter 10-K/20-F/40-F und letzter 10-Q aus der
   Einreichungsliste, auch ohne Geldfluss-Zeile), sonst src der Geldfluss-Zeitraeume. Ein 6-K ist kein Quartalsbericht.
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

  /* Jahresbericht: 10-K, 20-F, 40-F (auch berichtigt, „/A“); Quartalsbericht: nur 10-Q (ein 6-K zählt nicht). */
  function kindOf(form) { return /^(10-K|20-F|40-F)(\/A)?$/.test(form) ? "annual" : /^10-Q(\/A)?$/.test(form) ? "quarter" : null; }
  function okDay(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")); }

  /**
   * Letzter Jahresbericht und letzter Quartalsbericht. Bevorzugt latestFilings ({cik, annual?, quarter?}, VUGeldfluss.filings),
   * sonst die src-Angaben der Geldfluss-Zeile (VUGeldfluss.load). Höchstens zwei Einträge {kind, form, filed, url}, neuester
   * zuerst; ohne brauchbare Angabe eine leere Liste (nichts geraten).
   */
  function reports(row, latest) {
    var best = {};
    function take(cik, form, accn, filed) {
      var kind = kindOf(String(form || "")), url = filingUrl(cik, accn);
      if (!kind || !url || !okDay(filed)) return;
      if (!best[kind] || filed > best[kind].filed) best[kind] = { kind: kind, form: String(form), filed: filed, url: url };
    }
    if (latest && cik10(latest.cik)) ["annual", "quarter"].forEach(function (k) { var f = latest[k]; if (f) take(latest.cik, f.form, f.accn, f.filed); });
    if (!best.annual && !best.quarter && row && cik10(row.cik)) ((row.periods) || []).forEach(function (p) {
      var s = p && p.src;
      if (Array.isArray(s) && s.length >= 3) take(row.cik, s[2], s[0], s[1]);
    });
    return [best.annual, best.quarter].filter(Boolean).sort(function (a, b) { return a.filed < b.filed ? 1 : a.filed > b.filed ? -1 : 0; });
  }

  return { edgarUrl: edgarUrl, filingUrl: filingUrl, reports: reports, day: day };
});
