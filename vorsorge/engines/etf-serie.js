/* =========================================================================
   VISION UNIVERSE VORSORGE — etf-serie.js   (vorsorge-etf-serie-1.0.0)

   Waechter der ETF-Welt fuer Kursreihen aus /vorsorge/data/ucits/. Der Erzeuger
   prueft seit 25.12.2026 selbst (Feld serie.c = "EUR"); aeltere Datenstaende
   enthalten rueckwaerts laufende, gebrochene oder nicht in Euro gerechnete
   Reihen. Gezeigt wird deshalb nur, was zur ausgewiesenen Wertentwicklung passt:

     pruefe(serie, perf, waehrung) -> { serie, fw }
       serie  Reihe in Euro (Rueckgang, Sparplan, Vergleich, Mix duerfen rechnen)
       fw     Reihe in Fondswaehrung: nur der Verlauf, nie mit Euro-Betrag

   Lieber keine Reihe als eine falsche.
   ========================================================================= */
(function (global) {
  "use strict";
  var DAY = 864e5, YEARS = { "1J": 1, "3J": 3, "5J": 5, "10J": 10 };
  var TOL = 0.04, MAX_SPRUNG = 2, MAX_FX = 1.6;
  function num(v) { return typeof v === "number" && isFinite(v); }
  function tag(s) { return Date.parse(String(s || "") + "T00:00:00Z"); }

  /** Zeitachse vorwaerts, Werte positiv, kein Wochensprung ueber Faktor 2. */
  function heil(s) {
    if (!s || !Array.isArray(s.w) || s.w.length < 2 || !(tag(s.von) < tag(s.bis))) return false;
    for (var i = 0; i < s.w.length; i++) {
      if (!num(s.w[i]) || s.w[i] <= 0) return false;
      if (i) { var r = s.w[i] / s.w[i - 1]; if (r > MAX_SPRUNG || r < 1 / MAX_SPRUNG) return false; }
    }
    return true;
  }
  /** Abstand der Reihe zur ausgewiesenen Rendite als Faktor (1 = gleich); null, wenn der Zeitraum fehlt.
      Wochenwerte: verglichen wird mit dem Bereich von einer Woche um den Stichtag. */
  function abstand(s, jahre, prozent) {
    var t1 = tag(s.bis), t0 = tag(s.von), step = (t1 - t0) / (s.w.length - 1), d = new Date(t1);
    d.setUTCFullYear(d.getUTCFullYear() - jahre);
    var x = (d.getTime() - t0) / step; if (x < -0.5) return null;
    var a = Math.max(0, Math.floor(x) - 1), b = Math.min(s.w.length - 1, Math.ceil(x) + 1), end = s.w[s.w.length - 1], best = null;
    for (var i = a; i <= b; i++) { var f = end / s.w[i] / (1 + prozent / 100); if (best === null || Math.abs(Math.log(f)) < Math.abs(Math.log(best))) best = f; }
    return best;
  }
  function pruefe(s, perf, waehrung) {
    var leer = { serie: null, fw: null };
    if (!heil(s)) return leer;
    if (s.c === "EUR") return { serie: s, fw: null };
    if (s.c) return { serie: null, fw: s };
    var n = 0, passt = true, nah = true;
    Object.keys(YEARS).forEach(function (k) {
      var p = perf && perf[k]; p = p && typeof p === "object" ? p.prozent : p;
      if (!num(p)) return;
      var f = abstand(s, YEARS[k], p); if (f === null) return;
      n++;
      if (Math.abs(f - 1) > TOL) passt = false;
      if (f > MAX_FX || f < 1 / MAX_FX) nah = false;
    });
    var fremd = !!waehrung && waehrung !== "EUR";
    if (n && passt) return { serie: s, fw: null };
    if (fremd && nah) return { serie: null, fw: s };
    if (!n && waehrung === "EUR") return { serie: s, fw: null };
    return leer;
  }
  /** Kleine Verlaufslinie (Werte ueber rund ein Jahr): nur, wenn ihr Endwert zur ausgewiesenen 1-Jahres-Rendite passt. */
  function mini(werte, p1) {
    if (!Array.isArray(werte) || werte.length < 3) return null;
    for (var i = 0; i < werte.length; i++) if (!num(werte[i]) || werte[i] <= 0 || (i && (werte[i] / werte[i - 1] > MAX_SPRUNG || werte[i] / werte[i - 1] < 1 / MAX_SPRUNG))) return null;
    if (!num(p1)) return werte.length < 25 ? werte : null;
    return Math.abs(werte[werte.length - 1] / werte[0] / (1 + p1 / 100) - 1) <= 0.06 ? werte : null;
  }
  /** Letzte n Wochenwerte, oder null, wenn die Reihe den Zeitraum nicht abdeckt (sonst stuenden sechs Wochen unter „1 Jahr“). */
  function zeitraum(s, n) { return s && s.w && s.w.length >= n * 0.9 ? s.w.slice(-n) : null; }
  var api = { VERSION: "vorsorge-etf-serie-1.0.0", heil: heil, abstand: abstand, pruefe: pruefe, mini: mini, zeitraum: zeitraum };
  global.VUEtfSerie = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
