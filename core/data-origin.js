/* =========================================================================
   VISION UNIVERSE CORE — data-origin.js

   EINE STELLE FUER DIE HERKUNFT GROSSER DATENBAEUME (Owner 30.11.2026).

   Grosse Datenbaeume (core/registry/data-origin.json) koennen statt aus dem
   Pages-Paket aus einem Objektspeicher kommen. Kein Leser kennt die Adresse:
   er laedt weiter "/discover/data/stocks/US_REAL/NVDA.json". Dieser Umleiter
   schreibt die Adresse um, wenn - und nur wenn - der Release einen Zeiger
   veroeffentlicht hat (window.__VU_DATA_ORIGIN__, vom Bau in die Seite
   gesetzt: scripts/vu2/data-origin.mjs#injectHtml).

   Schalter aus (Standard): der Bau setzt nichts in die Seite, diese Datei
   wird von keiner Seite geladen, und install() ohne Zeiger aendert nichts.

   Rueckfall: scheitert die Anfrage an den Objektspeicher (Netz, CORS, 4xx,
   5xx), geht dieselbe Anfrage unveraendert an den heutigen Pfad.

   Service Worker: Anfragen an eine fremde Herkunft fasst sw.js nicht an; es
   gilt der Cache-Control des Objektspeichers (max-age=600, wie GitHub Pages).

   UMD: globalThis.VUCore.DataOrigin
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.DataOrigin = api;
  if (root.__VU_DATA_ORIGIN__) api.install(root, root.__VU_DATA_ORIGIN__);
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var CONTRACT = "vu-data-origin-1";

  /* Ein Zeiger wirkt nur, wenn er vollstaendig ist. Alles andere ist "aus". */
  function active(config) {
    return !!(config && config.enabled === true && config.schema === CONTRACT &&
      typeof config.base === "string" && /^(https:\/\/[^\/?#]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)(\/[^?#]*)?$/.test(config.base) && !/\/$/.test(config.base) &&
      Array.isArray(config.prefixes) && config.prefixes.length &&
      config.prefixes.every(function (p) { return typeof p === "string" && /^[a-z0-9][A-Za-z0-9._\/-]*\/$/.test(p) && p.indexOf("..") < 0; }));
  }

  /* Neue Adresse fuer `input` (Zeichenkette oder URL) oder null, wenn die Anfrage bleibt, wie sie ist.
     Umgeschrieben wird nur: gleiche Herkunft wie die Seite, Pfad unter einem der Baeume. Die Abfrage (?v=...) bleibt. */
  function resolve(input, config, pageUrl) {
    if (!active(config)) return null;
    var url, page;
    try { page = new URL(String(pageUrl)); url = new URL(String(input), page); } catch (e) { return null; }
    if (url.origin !== page.origin) return null;
    var path = url.pathname.slice(1);
    if (path.indexOf("..") >= 0 || path.indexOf("//") >= 0) return null;
    for (var i = 0; i < config.prefixes.length; i++) {
      if (path.indexOf(config.prefixes[i]) === 0) return config.base + url.pathname + url.search;
    }
    return null;
  }

  function isGet(input, init) {
    var method = (init && init.method) || (input && typeof input === "object" && input.method) || "GET";
    return String(method).toUpperCase() === "GET";
  }
  /* Anfragen mit Anmeldung gehen nie an eine fremde Herkunft. */
  function withCredentials(input, init) {
    return (init && init.credentials === "include") || (input && typeof input === "object" && input.credentials === "include");
  }

  /* Legt den Umleiter um fetch und um <link rel="preload">. Gibt true zurueck, wenn er wirkt. */
  function install(root, config) {
    if (!root || !active(config) || typeof root.fetch !== "function" || root.__vuDataOriginInstalled) return false;
    var original = root.fetch;
    function pageUrl() { return (root.document && root.document.baseURI) || (root.location && root.location.href) || ""; }
    function target(input) {
      var raw = typeof input === "string" ? input : (input && typeof input.href === "string") ? input.href : (input && typeof input.url === "string") ? input.url : null;
      return raw === null ? null : resolve(raw, config, pageUrl());
    }
    root.fetch = function (input, init) {
      var self = root, mapped = null;
      try { if (isGet(input, init) && !withCredentials(input, init)) mapped = target(input); } catch (e) { mapped = null; }
      if (!mapped) return original.call(self, input, init);
      var fallback = function () { return original.call(self, input, init); };
      var options = init;
      if (typeof input === "object" && input && typeof input.url === "string" && !init) options = {cache: input.cache, signal: input.signal};
      return original.call(self, mapped, options).then(function (response) { return response && response.ok ? response : fallback(); }, function (error) {
        if (error && error.name === "AbortError") throw error;
        return fallback();
      });
    };
    /* Vorabladen per Skript (link.href = "/quant/data/..."): dieselbe Umschreibung, sonst zeigte der Vorgriff auf den alten Pfad. */
    try {
      var proto = root.HTMLLinkElement && root.HTMLLinkElement.prototype, d = proto && Object.getOwnPropertyDescriptor(proto, "href");
      if (d && d.set && d.configurable) Object.defineProperty(proto, "href", {configurable: true, enumerable: d.enumerable, get: d.get,
        set: function (value) { var m = null; try { if (this.rel === "preload" || this.rel === "prefetch") m = resolve(value, config, pageUrl()); } catch (e) { m = null; } d.set.call(this, m || value); }});
    } catch (e) { /* ohne Vorgriff laedt die Seite trotzdem */ }
    root.__vuDataOriginInstalled = true;
    return true;
  }

  return {CONTRACT: CONTRACT, active: active, resolve: resolve, install: install};
});
