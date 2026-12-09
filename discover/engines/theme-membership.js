/* Themenzugehörigkeit nach Regel (Owner 06.12.2026): ein Feld je Aktie, das Discover, Screener und alle weiteren
   Bereiche lesen. Zwei Stufen:
     kern      – Geschäft hängt wesentlich am Thema: redaktionelle Liste (themes.json#tickers) ODER Branchencode
                 (theme-rules.json#kernSic, vierstelliger SIC des Emittenten) ODER mindestens zwei Texttreffer in der
                 Geschäftsbeschreibung aus dem SEC-Jahresbericht bei passender Branche (affinSic; fehlt die
                 Eingrenzung, genügen die Treffer).
     erweitert – deutlicher, aber nicht tragender Bezug: mindestens ein Texttreffer (erweitertAb), ohne die Kern-Bedingung.
   „ausschluss“ nimmt einzelne Aktien von Hand aus (Fehlgriffe der Regel), „ohneSic“ ganze Branchen (außer Listentiteln). Die Zuordnung ist keine Kennzahl und keine
   Aussage über die Aktie. Reine Funktion ohne Datei- oder Netzzugriff. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUThemeMembership = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var VERSION = "theme-membership-1.0.0";
  function patterns(list) {
    return (list || []).map(function (x) { return new RegExp(x, /\\b[A-Z]/.test(x) ? "g" : "gi"); });
  }
  function count(res, text) {
    var n = 0, i, m;
    if (!text) return 0;
    for (i = 0; i < res.length; i++) { m = text.match(res[i]); if (m) n += m.length; }
    return n;
  }
  function startsWithAny(sic, prefixes) {
    if (!prefixes || !prefixes.length) return true; /* ohne Brancheneingrenzung genügen die Texttreffer */
    if (!sic) return false;
    for (var i = 0; i < prefixes.length; i++) if (sic.indexOf(prefixes[i]) === 0) return true;
    return false;
  }
  /** input: { themes:[{id,tickers}], rules:{themes:{<id>:{kernSic,affinSic,begriffe,ausschluss}}}, tickers:[…],
               sic:{T:"3674"}, text:{T:"Geschäftsbeschreibung"} }
      → { version, byTicker:{T:[{id,tier,grund}]}, byTheme:{id:{kern:[…],erweitert:[…]}} } */
  function classify(input) {
    var rules = (input.rules && input.rules.themes) || {}, sic = input.sic || {}, text = input.text || {};
    var tickers = (input.tickers || []).slice().sort(), byTicker = {}, byTheme = {};
    (input.themes || []).forEach(function (th) {
      var r = rules[th.id] || {}, seed = {}, out = {}, kernSic = {}, res = patterns(r.begriffe), kern = [], erw = [];
      (th.tickers || []).forEach(function (t) { seed[t] = true; });
      (r.ausschluss || []).forEach(function (t) { out[t] = true; });
      (r.kernSic || []).forEach(function (s) { kernSic[s] = true; });
      tickers.forEach(function (t) {
        if (out[t]) return;
        var s = sic[t] || null;
        if (s && r.ohneSic && r.ohneSic.length && startsWithAny(s, r.ohneSic) && !seed[t]) return;
        var hits = res.length ? count(res, text[t]) : 0, tier = null, grund = null;
        if (seed[t]) { tier = "kern"; grund = "liste"; }
        else if (s && kernSic[s]) { tier = "kern"; grund = "sic:" + s; }
        else if (hits >= 2 && startsWithAny(s, r.affinSic)) { tier = "kern"; grund = "text:" + hits; }
        else if (hits >= (r.erweitertAb || 1)) { tier = "erweitert"; grund = "text:" + hits; }
        if (!tier) return;
        (byTicker[t] || (byTicker[t] = [])).push({ id: th.id, tier: tier, grund: grund });
        (tier === "kern" ? kern : erw).push(t);
      });
      byTheme[th.id] = { kern: kern, erweitert: erw };
    });
    return { version: VERSION, byTicker: byTicker, byTheme: byTheme };
  }
  return { VERSION: VERSION, classify: classify };
});
