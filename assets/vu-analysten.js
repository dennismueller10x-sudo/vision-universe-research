/* =========================================================================
   VISION UNIVERSE — assets/vu-analysten.js     Analysten-Ratings (Benzinga) für Angemeldete

   Laden: Konto-API GET /v1/analysts/<Ticker> (workers/vu-account/src/analysts.mjs; Sitzung im HttpOnly-Cookie).
   Ohne Anmeldung gibt es keine Daten, nur „Anmelden, um Ratings zu sehen“ (Benzinga Schedule C-1.1.0: Ratings nur im
   eingeloggten Produkt). Nichts davon liegt als Datei auf der Seite oder im Repository; der KI-Assistent liest es nicht.

   Wortwahl (docs/legal/WORTWAHL.md Z. 21/44): Einstufungen und Kursziele sind Werte Dritter und tragen
   „Angabe Dritter“, Quelle und Datum; keine Empfehlung.

   Schalter LIVE: an seit 28.12.2026 (Owner-Freigabe; Einmalbefuellung 12 Monate, 3.583 von 5.317 US-Titeln mit Rating).
   Benzinga-Meldungen gibt es nur für US-Börsen (scripts/firecrawl/benzinga-ratings-sync.mjs#toRow: andere Plätze werden
   verworfen, Punkte im Kürzel werden zu Bindestrichen, BRK.B -> BRK-B wie auf der Aktienseite). Europäische Titel (ALV.DE,
   ref_…) fragen deshalb nicht beim Worker an: angemeldet „empty“ mit eu: true, abgemeldet „signed-out“.
   ========================================================================= */
(function (root) {
  "use strict";
  var LIVE = true;
  var SESSION = "vu-account-session-v1"; /* wie konto/account-api.js#SESSION_HINT, kein Geheimnis */
  var TICKER = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;
  var cache = {}, ready = null;

  function search() { return (root.location && root.location.search) || ""; }
  function active() { return LIVE || /[?&]analysten=an\b/.test(search()); }
  function session() { try { return root.localStorage.getItem(SESSION) === "1"; } catch (e) { return false; } }
  function script(src) {
    var doc = root.document;
    return new Promise(function (done) {
      var s = doc.createElement("script"); s.src = src; s.async = true;
      s.onload = function () { done(true); }; s.onerror = function () { done(false); };
      doc.head.appendChild(s);
    });
  }
  function account() {
    if (ready) return ready;
    return ready = (root.VU_ACCOUNT_CONFIG ? Promise.resolve() : script("/konto/config.js")).then(function () {
      var c = root.VU_ACCOUNT_CONFIG;
      if (!c || !c.endpoint) return null;
      return (root.VUAccount ? Promise.resolve() : script("/konto/account-api.js")).then(function () { return root.VUAccount || null; });
    });
  }
  /** Zustand je Ticker: {status: loading|off|signed-out|ok|empty|error, data}. */
  function key(ticker, opt) { return (opt && opt.eu ? "EU:" : "") + String(ticker || "").toUpperCase(); }
  function load(ticker, opt) {
    var t = String(ticker || "").toUpperCase(), eu = !!(opt && opt.eu), k = key(t, opt);
    if (eu) {
      if (!t) return Promise.resolve({ status: "off" });
      if (cache[k]) return cache[k].promise;
      var e = cache[k] = { state: { status: "loading" } };
      e.promise = account().then(function (A) { return !A ? { status: "off" } : session() ? { status: "empty", eu: true } : { status: "signed-out" }; },
        function () { return { status: "error" }; }).then(function (st) { e.state = st; return st; });
      return e.promise;
    }
    if (!TICKER.test(t)) return Promise.resolve({ status: "off" });
    if (cache[t]) return cache[t].promise;
    var entry = cache[t] = { state: { status: "loading" } };
    entry.promise = account().then(function (A) {
      if (!A) return { status: "off" };
      if (!session()) return { status: "signed-out" };
      return A.get("/v1/analysts/" + encodeURIComponent(t)).then(function (r) {
        if (r.status === 401) return { status: "signed-out" };
        if (!r.ok || !r.data) return { status: "error" };
        return { status: r.data.ratings ? "ok" : "empty", data: r.data };
      });
    }, function () { return { status: "error" }; }).then(function (st) { entry.state = st; return st; });
    return entry.promise;
  }
  function peek(ticker, opt) { var e = cache[key(ticker, opt)]; return e ? e.state : null; }
  function signInHref() {
    var loc = root.location, next = loc ? loc.pathname + loc.search + loc.hash : "/";
    return "/konto/anmelden/?next=" + encodeURIComponent(next);
  }
  var WORD = { buy: "Kaufen", hold: "Halten", sell: "Verkaufen" };
  function word(b) { return WORD[b] || "–"; }

  root.VUAnalysten = { active: active, load: load, peek: peek, signInHref: signInHref, word: word, SIGN_IN_TEXT: "Anmelden, um Ratings zu sehen" };
})(typeof window !== "undefined" ? window : globalThis);
