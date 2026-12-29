/* =========================================================================
   VISION UNIVERSE — fx/bootstrap.js   (Currency Layer, Aktivierung)

   DER EINE ORT, AN DEM EINE SEITE DEN CURRENCY CONTRACT BEKOMMT.

   Bis hierher war der Layer vollstaendig und unbenutzt: die Module lagen
   auf den Seiten, aber niemand hat eine Engine gebaut, weil im Browser
   keine Kurse lagen. Diese Datei schliesst genau diese Luecke - und sie
   ist bewusst die EINZIGE Stelle, die es tut. Ein zweiter Bootstrap in
   einem zweiten Produkt waere ein zweiter Wahrheitsstand.

   WELCHE KURSE IM BROWSER LIEGEN DUERFEN - UND WELCHE NICHT

   Nur die der EZB. Sie veroeffentlicht ihre Referenzkurse als
   oeffentliche Statistik und gestattet die Wiedergabe unter Nennung der
   Quelle; die Nennung erfolgt (`attribution`). Anbieterreihen bleiben
   im Arbeitsverzeichnis - ihre Weitergabe waere Klasse E aus O-11, und
   die braucht das Produkt nicht.

   Das passt genau auf die Rollenverteilung aus O-14: historische
   Tagesabfragen fuehrt ohnehin die EZB. Was dem Browser damit fehlt,
   ist der AKTUELLE Kurs - und den liefert der Kern als fertigen
   EUR-Wert am Tick mit, nicht als Kurs.

   GELADEN WIRD, WAS GEBRAUCHT WIRD

   Das Universum fuehrt gut zwanzig Berichtswaehrungen. Alle zu laden
   hiesse, jeder Seite drei Megabyte Kurse aufzuladen, von denen sie
   eine Reihe benutzt. Der Bootstrap laedt deshalb zuerst nur EUR/USD -
   die Waehrung von 10.790 der 11.202 Titel - und jede weitere erst,
   wenn eine Flaeche sie anfragt.

   WAS PASSIERT, BEVOR DIE KURSE DA SIND

   Nichts Falsches. Der Vertrag steht sofort, sein Store ist nur leer;
   eine Umrechnung meldet dann `conversionUnavailable` und die Flaeche
   zeigt die Originalwaehrung. Eine halbe Sekunde ehrliche
   Originalwaehrung ist besser als ein geratener Euro-Betrag.
   ========================================================================= */
(function (global) {
  "use strict";

  var VUFx = global.VUFx = global.VUFx || {};
  var VERSION = "fx-bootstrap-1.0.0";

  var DEFAULT_BASE = "/quant/data/market/fx/ecb/";
  /* Die Waehrung, die fast jede Seite braucht. Sie wird sofort geholt,
     damit der Umschalter nicht erst nach dem ersten Klick etwas tut. */
  var EAGER = ["USD"];
  /* Vorgabe der Anzeigewaehrung auf jeder Seite ohne eigene Wahl. Muss gleich
     core/chart-standard.js#DEFAULT_DISPLAY sein (13.11.2026: Dollar), sonst nennt
     der Umschalter eine andere Waehrung als die Charts zeigen. Test:
     quant/tests/fx-page-default.test.mjs. */
  var PAGE_DEFAULT = "USD";

  var state = {
    booted: false,
    basePath: DEFAULT_BASE,
    store: null,
    engine: null,
    layer: null,
    index: null,
    indexPromise: null,
    loading: Object.create(null),   /* code -> Promise */
    partial: Object.create(null),   /* code -> Datei der ganzen Reihe, solange nur die kurze geladen ist (boot({recent:true})) */
    completing: Object.create(null),
    loaded: Object.create(null),    /* code -> true|false */
    attributions: Object.create(null)
  };

  function log(msg, err) {
    /* Eine fehlende Kursreihe ist kein Grund, die Seite zu stoeren. Sie
       ist ein Grund, in der Originalwaehrung zu bleiben - und das sagt
       der Vertrag den Flaechen ohnehin. */
    if (global.console && console.debug) console.debug("[vu-fx] " + msg, err || "");
  }

  function json(url) {
    /* Mit Shell: dieselbe Wiederholung wie alle Quant-/Discover-Abrufe (QuantShell.loadJSON: 5xx und Netzfehler bis zu dreimal). */
    if (global.QuantShell && global.QuantShell.loadJSON) return global.QuantShell.loadJSON(url);
    return fetch(url, { credentials: "same-origin" }).then(function (res) {
      if (!res.ok) throw new Error(url + " -> HTTP " + res.status);
      return res.json();
    });
  }

  function loadIndex() {
    if (state.indexPromise) return state.indexPromise;
    state.indexPromise = json(state.basePath + "index.json")
      .then(function (ix) { state.index = ix; return ix; })
      .catch(function (err) {
        log("kein Kursverzeichnis", err);
        state.index = { pairs: [] };
        return state.index;
      });
    return state.indexPromise;
  }

  /**
   * Stellt sicher, dass Kurse fuer eine Waehrung im Store liegen.
   *
   * Die Antwort ist absichtlich ein Wahrheitswert und keine Ausnahme:
   * "fuer diese Waehrung gibt es keine Kurse" ist ein normaler Zustand
   * des Produkts (fuenf Titel im Universum), kein Fehler.
   */
  /* Eine bereits mitgelieferte Reihe (options.preload, z. B. das FX-Paket der
     Quant-Aktienseite, scripts/vu2/build-release.mjs) wird genauso uebernommen
     wie eine geholte - derselbe Weg in den Store, kein zweiter. */
  function ingestDoc(d) {
    if (!d || !d.base || !d.quote || !Array.isArray(d.points) || !d.points.length) return false;
    state.store.ingest(d.base, d.quote, d.points,
      VUFx.Providers.ingestMeta(d.source || "ecb", { frequency: d.frequency || "DAILY" }));
    if (d.attribution) state.attributions[d.attribution] = true;
    if (d.base === "EUR") state.loaded[String(d.quote).toUpperCase()] = true;
    return true;
  }

  /* recent (nur boot({recent:true}), Discover-Startseite, Ladezeit 11.12.2026): zuerst die kurze Reihe der letzten gut zwei Jahre
     (<pair>.recent.json, scripts/market/lib/fx-recent.mjs); die ganze laedt completeHistory nach. Ohne recent, oder wenn das
     Verzeichnis keine kurze Reihe nennt, wie bisher die ganze Reihe. Wer die ganze braucht, waehrend nur die kurze da ist, wartet auf sie. */
  function ensureCurrency(code, opts) {
    var c = (code || "").toUpperCase(), recent = !!(opts && opts.recent);
    if (!c || c === "EUR") return Promise.resolve(true);
    if (state.partial[c] && !recent) return completeHistory(c);
    if (state.loaded[c] !== undefined) return Promise.resolve(state.loaded[c]);
    if (state.loading[c]) return recent ? state.loading[c] : state.loading[c].then(function () { return state.partial[c] ? completeHistory(c) : state.loaded[c]; });

    state.loading[c] = loadIndex().then(function (ix) {
      var entry = (ix.pairs || []).find(function (p) {
        return p.base === "EUR" && p.quote === c;
      });
      if (!entry) { state.loaded[c] = false; return false; }
      var kurz = recent && entry.recent && entry.recent.file ? entry.recent.file : null;
      return json(state.basePath + (kurz || entry.file)).catch(function (err) {
        if (!kurz) throw err;
        kurz = null;   /* kurze Reihe fehlt: die ganze, wie bisher */
        return json(state.basePath + entry.file);
      }).then(function (d) {
        if (!ingestDoc(d)) { state.loaded[c] = false; return false; }
        state.loaded[c] = true;
        if (kurz) state.partial[c] = entry.file;
        return true;
      });
    }).catch(function (err) {
      log("Kurse fuer " + c + " nicht ladbar", err);
      state.loaded[c] = false;
      return false;
    });
    return state.loading[c];
  }

  /** Die ganze Reihe zu einer nur kurz geladenen Waehrung nachladen; sie ersetzt die kurze (dieselbe Quelle im Store).
      Danach meldet die Seite vu-fx-ready mit history: true; wer beim Zeichnen keine Umrechnung bekam, zeichnet neu. */
  function completeHistory(code) {
    var c = (code || "").toUpperCase(), file = state.partial[c];
    if (!file) return Promise.resolve(!!state.loaded[c]);
    if (state.completing[c]) return state.completing[c];
    state.completing[c] = json(state.basePath + file).then(function (d) {
      if (ingestDoc(d)) delete state.partial[c];
      delete state.completing[c];
      emit("vu-fx-ready", { layer: state.layer, displayCurrency: state.layer ? state.layer.preference.get() : null, history: true, currency: c });
      return true;
    }).catch(function (err) {
      log("ganze Reihe fuer " + c + " nicht ladbar", err);
      delete state.completing[c];
      return true;   /* die kurze bleibt; Tage davor bleiben ohne Umrechnung, wie ohne Kurs */
    });
    return state.completing[c];
  }

  /* Ganze Reihen erst, wenn die Seite steht: nach dem load-Ereignis und im Leerlauf (spaetestens 5 s danach). */
  function afterLoad(fn) {
    var idle = function () { if (typeof global.requestIdleCallback === "function") global.requestIdleCallback(fn, { timeout: 5000 }); else global.setTimeout(fn, 1500); };
    if (!global.document || global.document.readyState === "complete" || typeof global.addEventListener !== "function") global.setTimeout(idle, 0);
    else global.addEventListener("load", idle, { once: true });
  }

  /**
   * Traegt den aktuellen Kurs als Zustand ein (O-9).
   *
   * Den liefert nicht diese Datei, sondern wer ihn hat - etwa ein
   * Intraday-Snapshot. Der Bootstrap nimmt ihn entgegen, damit es auch
   * dafuer nur einen Weg gibt.
   */
  function setCurrentRate(base, quote, rateState) {
    if (!state.store) return { accepted: false, reason: "notBooted" };
    return state.store.ingestCurrent(base, quote, rateState);
  }

  function emit(name, detail) {
    if (!global.document || typeof global.CustomEvent !== "function") return;
    try {
      global.document.dispatchEvent(new CustomEvent(name, { detail: detail }));
    } catch (err) { log("Ereignis " + name + " nicht zustellbar", err); }
  }

  /**
   * Baut den Vertrag. Mehrfach aufgerufen gibt er denselben zurueck -
   * ein zweiter Layer waere ein zweiter Anzeigezustand, und der
   * Umschalter wuerde nur die Haelfte der Seite bewegen.
   */
  function boot(options) {
    options = options || {};
    if (state.booted) {
      /* Wer ohne recent bootet (Charts ueber Jahre, core/chart-standard.js#ensureDisplay), nachdem eine Seite mit der kurzen
         Startreihe gebootet hat (Discover, boot({recent:true}), Ladezeit 11.12.2026), wartet auf die ganzen Reihen. */
      if (!options.recent && state.ready) return state.ready.then(function () {
        return Promise.all(Object.keys(state.partial).map(function (c) { return completeHistory(c).catch(function () { return null; }); }));
      }).then(function () { return state.layer; }, function () { return state.layer; });
      return Promise.resolve(state.layer);
    }

    if (!VUFx.Rates || !VUFx.Contract || !VUFx.Providers) {
      log("Currency Core nicht vollstaendig geladen - die Seite bleibt in der Originalwaehrung");
      return Promise.resolve(null);
    }
    state.booted = true;
    if (options.basePath) state.basePath = options.basePath;

    /* Die Lizenzlage kommt aus der Konfiguration, nicht aus dem Code.
       Im Browser gibt es kein Dateisystem, also wird sie geholt - aus
       derselben Datei, die auch der Kern liest. Zwei Fassungen
       derselben Aussage laufen frueher oder spaeter auseinander.

       Gelingt das nicht, bleibt der strengste Standard stehen: gerechnet
       wird weiter, die Werte tragen dann aber publicDisplayAllowed
       false. Das ist die sichere Richtung. */
    var lizenz = options.license
      ? Promise.resolve(options.license)
      : json(options.licensePath || "/quant/config/fx-license.json").catch(function (err) {
          log("Lizenzkonfiguration nicht ladbar", err);
          return null;
        });

    state.store = VUFx.Rates.createStore();
    state.layer = VUFx.Contract.createLayer({
      store: state.store,
      storage: options.storage !== undefined ? options.storage : global.localStorage,
      defaultCurrency: options.defaultCurrency || PAGE_DEFAULT
    });
    VUFx.layer = state.layer;
    VUFx.store = state.store;

    /* Ein Wechsel der Anzeigewaehrung ist ein Ereignis der SEITE, nicht
       eines Moduls. Wer zuhoert, zeichnet neu - und niemand muss dafuer
       den Vertrag kennen. */
    state.layer.onDisplayCurrencyChange(function (change) {
      emit("vu-currency-change", change);
    });

    var vorgeladen = lizenz.then(function (cfg) {
      if (cfg) {
        try { VUFx.Providers.configure(cfg); }
        catch (err) { log("Lizenzkonfiguration nicht lesbar", err); }
      }
      (options.preload || []).forEach(function (d) {
        try { ingestDoc(d); } catch (err) { log("mitgelieferte Reihe nicht lesbar", err); }
      });
      return Promise.all((options.eager || EAGER).map(function (c) { return ensureCurrency(c, { recent: !!options.recent }); }));
    });
    var fertig = vorgeladen.then(function (ok) {
      emit("vu-fx-ready", {
        layer: state.layer,
        displayCurrency: state.layer.preference.get(),
        loaded: ok.filter(Boolean).length
      });
      if (Object.keys(state.partial).length) afterLoad(function () { Object.keys(state.partial).forEach(completeHistory); });
      return state.layer;
    });
    if (options.recent) state.ready = fertig;
    return fertig;
  }

  /**
   * Eine Boersenreihe in der Anzeigewaehrung ihrer Region, mit allem, was
   * dafuer geladen sein muss (Europa in Euro, 20.12.2026). Holt die ganze
   * EZB-Reihe der Notierungswaehrung (lange Zeitraeume reichen ueber die
   * kurze Startreihe hinaus) und rechnet dann ueber den Vertrag
   * (layer.regionSeries). Ohne Layer oder Kurse: available false - die
   * Flaeche bleibt in der Originalwaehrung.
   */
  function regionSeries(points, quote, region, opts) {
    var Registry = VUFx.Registry, unit = Registry && Registry.quoteUnit(quote);
    var ready = state.booted ? (state.ready || Promise.resolve(state.layer)) : boot({});
    return Promise.resolve(ready).then(function () {
      if (!state.layer) return { available: false, reason: "fxLayerUnavailable" };
      var to = state.layer.displayCurrencyForRegion(region);
      var need = unit && unit.currency !== to ? [unit.currency, to].filter(function (c) { return c !== "EUR"; }) : [];
      return Promise.all(need.map(function (c) { return ensureCurrency(c); })).then(function () {
        return state.layer.regionSeries(points, quote, region, opts);
      });
    }).catch(function (err) { log("Umrechnung der Reihe nicht moeglich", err); return { available: false, reason: "fxLayerUnavailable" }; });
  }

  /** Die Quellennennungen der tatsaechlich geladenen Reihen. */
  function attributions() { return Object.keys(state.attributions).sort(); }

  /** Ist fuer diese Waehrung ueberhaupt etwas geladen? */
  function hasCurrency(code) {
    var c = (code || "").toUpperCase();
    return c === "EUR" ? true : state.loaded[c] === true;
  }

  VUFx.Bootstrap = {
    VERSION: VERSION,
    boot: boot,
    ensureCurrency: ensureCurrency,
    regionSeries: regionSeries,
    hasCurrency: hasCurrency,
    setCurrentRate: setCurrentRate,
    attributions: attributions,
    basePath: function () { return state.basePath; }
  };

  if (typeof module !== "undefined" && module.exports) module.exports = VUFx.Bootstrap;
})(typeof window !== "undefined" ? window : globalThis);
