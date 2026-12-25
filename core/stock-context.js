/* =========================================================================
   VISION UNIVERSE CORE — stock-context.js

   EIN AKTIENKONTEXT FUER ALLE PRODUKTWELTEN (VU3, Stufe 2.1).

   Der Aktien-Navigator verbindet die Detailseiten von Discover, Quant,
   Technik, Elliott, Supertrader und Fundamental. Dafuer
   braucht er drei Dinge, die bisher jedes Produkt selbst wusste:

     1. Identitaet   Welches Wertpapier ist gemeint? Region + securityId
                     ist der Listing-Schluessel. SAP (US, iss_cik_0001000184)
                     und SAP.DE (EUROPE, ref_SAP_DE_XETR) sind zwei
                     Listings; MRK (Merck & Co) und MRK.DE (Merck KGaA)
                     sind zwei Unternehmen. Ein gleiches Kuerzel macht
                     nie ein gleiches Wertpapier.
     2. Adressen     Die Routen der Produkte, so wie ihre Router sie lesen
                     (discover/app.js, discover/ui/europe.js,
                     quant/app/app.js#parse, elliott/engine/home-model.js
                     #parseHash, supertrader/stock/<SYM>/).
     3. Verfuegbarkeit  Nur aus einem Nachweis (Verfuegbarkeits-Manifest
                     aus dem Release-Bau). Ohne Nachweis: "unknown",
                     neutral dargestellt, nie als vorhanden behauptet.

   US-Kontexte bilden ihre securityId ueber core/identity.js
   (securityIdForTicker, ADR-001). Europaeische securityIds
   (ref_<SYM>_<SUFFIX>_<MIC>) kommen aus dem Europa-Katalog bzw. dem
   Suchindex und werden hier nie aus dem Kuerzel gebildet.

   UMD: Browser (globalThis.VUCore.StockContext, braucht vorher
   /core/identity.js), Node (require), Worker.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var identity = typeof module === "object" && module.exports ? require("./identity.js") : root.VUCore && root.VUCore.Identity;
  var api = factory(identity);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.StockContext = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (Identity) {
  "use strict";

  if (!Identity || typeof Identity.securityIdForTicker !== "function") throw new Error("VUCore.Identity fehlt (core/identity.js vor stock-context.js laden)");

  var VERSION = "core-stock-context-1.6.0";  /* 1.4.0: Technical/Technik/Elliott Europa; 1.5.0: Fundamental und Quant Europa; 1.6.0: Europa-Aktienseite /aktie/ */
  var REGIONS = Object.freeze(["US", "EUROPE"]);
  /* Reihenfolge der Kacheln im Navigator. */
  var PRODUCTS = Object.freeze(["discover", "quant", "technical", "technik", "elliott", "supertrader", "fundamental", "hedgefonds"]);
  var STATES = Object.freeze(["available", "unavailable", "unknown", "planned"]);

  /* US-Kuerzel so, wie Quant, Elliott, Supertrader und Discover sie fuehren (BRK-B, BF-A).
     Quant und Elliott lesen hoechstens 12 Zeichen (quant/app/app.js#parse). */
  var US_TICKER = /^[A-Z0-9][A-Z0-9-]{0,11}$/;
  /* Europa-Kuerzel aus dem Katalog: SAP.DE, MAERSK-B.CO. */
  var EU_TICKER = /^[A-Z0-9][A-Z0-9-]{0,15}\.[A-Z]{1,3}$/;
  /* ref_<SYM>_<SUFFIX>_<MIC>, MIC nach ISO 10383 (vier Zeichen). */
  var EU_SECURITY_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;

  /* Welche Produkte eine Region adressieren koennen. Europa (Owner-Freigabe 20.12.2026):
     Discover, Technical (Chart Studio rechnet im Browser aus der Europa-Kurshistorie,
     technical/engine/europe.js), Technik/Elliott (Chartbild aus v3/europe/<securityId>,
     scripts/technical/lib/ti-europe.mjs), Fundamental (Geschaeftszahlen aus Fiscal.ai) und
     Quant (Aktienseite der Quant-App /quant/#/aktie/<securityId>, Werte aus quant/data/product/europe-quant-v1.json;
     seit 21.12.2026 in die bestehende Ansicht integriert, die fruehere Seite /quant/europa/ ist entfernt).
     Supertrader (nur Schattenlauf) und Hedgefonds (13F) fuehren keine .DE/.PA-Listings. */
  var ROUTABLE = Object.freeze({
    US: Object.freeze(["discover", "quant", "technical", "technik", "elliott", "supertrader", "fundamental", "hedgefonds"]),
    EUROPE: Object.freeze(["discover", "quant", "technical", "technik", "elliott", "fundamental"])
  });

  function str(x) { return x == null ? "" : String(x).trim(); }
  function opt(x) { var s = str(x); return s ? s : null; }

  function fail(code, detail) {
    var e = new Error(code + (detail ? ": " + detail : ""));
    e.code = code;
    return e;
  }

  function freezeCtx(c) { return Object.freeze(c); }

  /** US-Listing aus dem Kuerzel. extra: {name, companyId, instrumentId}. */
  function fromUs(ticker, extra) {
    /* Genau die Schreibweise der Daten (BRK-B). Kein Punkt: SAP.DE oder VOD.L sind europaeische Listings und
       werden nie still zu einem US-Kuerzel umgedeutet; BRK.B fuehrt in Quant ins Leere (der Router sucht BRK.B). */
    var t = str(ticker).toUpperCase();
    if (!US_TICKER.test(t)) throw fail("INVALID_US_TICKER", t);
    var x = extra || {};
    /* Unternehmen nur ueber den Emittenten (iss_cik_<CIK>). Der Suchindex traegt fuer Listings ohne CIK die
       instrumentId als companyId - das belegt kein Unternehmen, also companyId null. */
    var companyId = opt(x.companyId);
    if (companyId && !Identity.isIssuerId(companyId)) companyId = null;
    var instrumentId = opt(x.instrumentId);
    if (instrumentId && !Identity.isInstrumentId(instrumentId)) throw fail("INVALID_INSTRUMENT_ID", instrumentId);
    return freezeCtx({
      version: VERSION, region: "US", ticker: t, displaySymbol: t,
      securityId: Identity.securityIdForTicker(t), companyId: companyId, instrumentId: instrumentId,
      mic: opt(x.mic), isin: opt(x.isin), name: opt(x.name)
    });
  }

  /** Europaeisches Listing aus Katalog- oder Suchdaten: {securityId, ticker, mic?, companyId?, isin?, name?}. */
  function fromEurope(rec) {
    var r = rec || {};
    var securityId = str(r.securityId);
    if (!EU_SECURITY_ID.test(securityId) || !Identity.isSecurityId(securityId)) throw fail("INVALID_EU_SECURITY_ID", securityId);
    var mic = securityId.slice(securityId.lastIndexOf("_") + 1);
    if (r.mic != null && str(r.mic) !== mic) throw fail("MIC_MISMATCH", securityId + " / " + str(r.mic));
    var ticker = opt(r.ticker || r.displaySymbol);
    if (ticker) {
      ticker = ticker.toUpperCase();
      if (!EU_TICKER.test(ticker)) throw fail("INVALID_EU_TICKER", ticker);
      /* Die securityId traegt Kuerzel und Boerse: ref_SAP_DE_XETR <-> SAP.DE an XETR. */
      if (Identity.securityIdForTicker(ticker) + "_" + mic !== securityId) throw fail("TICKER_SECURITY_MISMATCH", ticker + " / " + securityId);
    }
    var instrumentId = opt(r.instrumentId);
    if (instrumentId && !Identity.isInstrumentId(instrumentId)) throw fail("INVALID_INSTRUMENT_ID", instrumentId);
    return freezeCtx({
      version: VERSION, region: "EUROPE", ticker: ticker, displaySymbol: ticker || securityId,
      securityId: securityId, companyId: opt(r.companyId), instrumentId: instrumentId,
      mic: mic, isin: opt(r.isin), name: opt(r.name)
    });
  }

  /** Eintrag aus discover/data/search/GLOBAL.json (region, ticker, securityId, companyId, n, isin, mic, listingId). */
  function fromSearchEntry(e) {
    if (!e || typeof e !== "object") throw fail("INVALID_ENTRY");
    var base = { name: e.n || e.name, companyId: e.companyId, isin: e.isin };
    if (e.region === "EUROPE") {
      return fromEurope({ securityId: e.securityId, ticker: e.ticker || e.displaySymbol, mic: e.mic, companyId: base.companyId, isin: base.isin, name: base.name, instrumentId: e.i });
    }
    if (e.region === "US") {
      var ctx = fromUs(e.ticker || e.s, { name: base.name, companyId: base.companyId, isin: base.isin, instrumentId: e.i });
      if (e.securityId && e.securityId !== ctx.securityId) throw fail("TICKER_SECURITY_MISMATCH", ctx.ticker + " / " + e.securityId);
      return ctx;
    }
    throw fail("UNKNOWN_REGION", str(e.region));
  }

  /** Eindeutiger Listing-Schluessel. */
  function key(ctx) { return ctx.region + ":" + ctx.securityId; }
  function sameListing(a, b) { return !!a && !!b && key(a) === key(b); }
  /** Gleiches Unternehmen nur bei belegter, gleicher companyId - nie ueber das Kuerzel. */
  function sameCompany(a, b) { return !!a && !!b && !!a.companyId && a.companyId === b.companyId; }

  function enc(s) { return encodeURIComponent(s); }

  /** Adresse der Detailseite in einem Produkt, oder null, wenn das Produkt diese Region nicht adressiert
      (Fundamental: nur US, SEC-Meldungen). */
  function href(ctx, product) {
    if (PRODUCTS.indexOf(product) < 0) throw fail("UNKNOWN_PRODUCT", str(product));
    /* Auch ein von Hand gebautes Objekt erzeugt keine fremde Adresse (z. B. /supertrader/stock/../). */
    var ok = ctx && (ctx.region === "US" ? US_TICKER.test(ctx.ticker || "") : ctx.region === "EUROPE" && EU_SECURITY_ID.test(ctx.securityId || ""));
    if (!ok) throw fail("INVALID_CONTEXT");
    if ((ROUTABLE[ctx.region] || []).indexOf(product) < 0) return null;
    if (ctx.region === "EUROPE") {
      var id = enc(ctx.securityId);
      /* technical/engine/model.js#parseRoute: #/chart/EUROPE/<securityId>. */
      if (product === "technical") return "/technical/#/chart/EUROPE/" + id;
      /* elliott/engine/home-model.js#parseHash: #/EUROPE/<securityId>, Profi-Ansicht mit ?ansicht=profi. */
      if (product === "technik") return "/elliott/#/EUROPE/" + id;
      if (product === "elliott") return "/elliott/#/EUROPE/" + id + "?ansicht=profi";
      /* Fundamental Europa: Adresse ueber die securityId des Listings (fundamental/engine/model.js#parseRoute:
         #/ref_SAP_DE_XETR; das Kuerzel allein #/SAP.DE nennt die Boerse nicht). */
      if (product === "fundamental") return "/fundamental/#/" + id;
      /* Quant-App (quant/app/app.js#parse, Ansicht aktieEu): #/aktie/<securityId>, dieselbe Ansicht wie für US-Aktien. */
      if (product === "quant") return "/quant/#/aktie/" + id;
      return "/discover/#/s/EUROPE/" + id;
    }
    var t = enc(ctx.ticker);
    switch (product) {
      case "discover": return "/discover/#/s/US_REAL/" + t;
      case "quant": return "/quant/#/aktie/" + t;
      /* Technical: Chart Studio (technical/engine/model.js#parseRoute: #/chart/<T>). */
      case "technical": return "/technical/#/chart/" + t;
      /* Technik ist das Chartbild unter /elliott/#/<T> (quant/app/app.js#canonicalElliott),
         Elliott die Profi-Ansicht desselben Bildes. */
      case "technik": return "/elliott/#/" + t;
      case "elliott": return "/elliott/#/" + t + "?ansicht=profi";
      case "supertrader": return "/supertrader/stock/" + t + "/";
      /* fundamental/engine/model.js#parseRoute: #/<T> */
      case "fundamental": return "/fundamental/#/" + t;
      /* hedgefonds/app.js#routeStockId: ein Kuerzel wird auf die CUSIP-Seite weitergeleitet. */
      case "hedgefonds": return "/hedgefonds/#/aktie/" + t;
    }
    return null;
  }

  /** Aktienseite eines Listings - das Ziel, wenn ein anderes Produkt "diese Aktie" oeffnet (ETF-Bestand, Suche, Kopf):
      die Aktienzentrale /aktie/#/<T>. Europa (Phase 2, Owner 21.12.2026: „so integriert wie US-Aktien“): /aktie/#/<Kuerzel>
      (SAP.DE, aktie/europa.js), ohne belegtes Kuerzel /aktie/#/<securityId>; die Discover-Seite /discover/#/s/EUROPE/<id>
      bleibt fuer Lesezeichen erreichbar (href(ctx, "discover")). */
  function page(ctx) {
    var ok = ctx && (ctx.region === "US" ? US_TICKER.test(ctx.ticker || "") : ctx.region === "EUROPE" && EU_SECURITY_ID.test(ctx.securityId || ""));
    if (!ok) throw fail("INVALID_CONTEXT");
    if (ctx.region === "US") return "/aktie/#/" + enc(ctx.ticker);
    return "/aktie/#/" + (ctx.ticker && EU_TICKER.test(ctx.ticker) ? enc(ctx.ticker) : enc(ctx.securityId));
  }

  var FUNDAMENTAL_VIEWS = ["methodik", "ranglisten", "branchen", "suche", "entdecken"];
  function dec(s) { try { return decodeURIComponent(s); } catch (e) { return null; } }

  /** Adresse (Pfad + Hash, ohne Host) -> {product, ctx} oder null. Liest dieselben Formen wie die Router,
      auch die Altadressen #/aktie/<T>/technik und /quant/#/elliott/<T>. */
  function parse(url) {
    var u = str(url).replace(/^https?:\/\/[^/]+/i, "");
    var hashAt = u.indexOf("#"), path = hashAt >= 0 ? u.slice(0, hashAt) : u, hash = hashAt >= 0 ? u.slice(hashAt + 1) : "";
    path = path.replace(/\?.*$/, "").replace(/\/index\.html$/, "/");
    var q = hash.indexOf("?"), hpath = q >= 0 ? hash.slice(0, q) : hash, hquery = new URLSearchParams(q >= 0 ? hash.slice(q + 1) : "");
    var rawParts = hpath.split("/").filter(Boolean), parts = rawParts.map(dec);
    if (parts.indexOf(null) >= 0) return null;
    /* Quant leitet Altadressen mit allen Parametern weiter; elliott=1 und ansicht=profi oeffnen die Profi-Ansicht. */
    var pro = hquery.get("elliott") === "1" || hquery.get("ansicht") === "profi";
    function us(product, t) { try { return { product: product, ctx: fromUs(t) }; } catch (e) { return null; } }
    if (path === "/discover/" && parts[0] === "s" && parts[2] && parts.length === 3) {
      if (parts[1] === "US_REAL") return us("discover", parts[2]);
      if (parts[1] === "EUROPE") { try { return { product: "discover", ctx: fromEurope({ securityId: parts[2] }) }; } catch (e) { return null; } }
      return null;
    }
    if (path === "/quant/" && parts[0] === "aktie" && parts[1] && parts.length === 2 && EU_SECURITY_ID.test(parts[1])) {
      try { return { product: "quant", ctx: fromEurope({ securityId: parts[1] }) }; } catch (e) { return null; }
    }
    if (path === "/quant/" && parts[0] === "aktie" && parts[1]) {
      /* Wie quant/app/app.js#parse: technik/chartbild sind Altadressen des Chartbilds, alles andere die Aktienseite. */
      if (parts[2] === "technik" || parts[2] === "chartbild") return us(pro ? "elliott" : "technik", parts[1]);
      return us("quant", parts[1]);
    }
    /* Fruehere Adresse /quant/europa/#/<securityId> (Seite entfernt 21.12.2026) bleibt lesbar; #/ ist keine Aktie. */
    if (path === "/quant/europa/" && parts.length === 1 && EU_SECURITY_ID.test(parts[0])) {
      try { return { product: "quant", ctx: fromEurope({ securityId: parts[0] }) }; } catch (e) { return null; }
    }
    if (path === "/quant/" && parts[0] === "elliott" && parts[1] && parts.length === 2) return us(pro ? "elliott" : "technik", parts[1]);
    /* elliott/engine/home-model.js#parseHash: #/EUROPE/<securityId> (keine Dekodierung). */
    if (path === "/elliott/" && rawParts.length === 2 && rawParts[0] === "EUROPE" && /^\/?EUROPE\/ref_[A-Z0-9_]+_[A-Z0-9]{4}$/.test(hpath)) {
      try { return { product: pro ? "elliott" : "technik", ctx: fromEurope({ securityId: rawParts[1] }) }; } catch (e) { return null; }
    }
    /* elliott/engine/home-model.js#parseHash: genau ein fuehrender Schraegstrich, keine Dekodierung. */
    if (path === "/elliott/" && /^\/?[A-Za-z0-9.-]{1,12}\/*$/.test(hpath) && rawParts.length === 1) return us(pro ? "elliott" : "technik", rawParts[0]);
    /* technical/engine/model.js#parseRoute: #/chart/EUROPE/<securityId>[/signale]. */
    if (path === "/technical/" && parts[0] === "chart" && parts[1] === "EUROPE" && parts[2] && (parts.length === 3 || (parts.length === 4 && parts[3] === "signale"))) {
      try { return { product: "technical", ctx: fromEurope({ securityId: parts[2] }) }; } catch (e) { return null; }
    }
    /* technical/engine/model.js#parseRoute: #/chart/<T> und #/chart/<T>/signale. */
    if (path === "/technical/" && parts[0] === "chart" && parts[1] && (parts.length === 2 || (parts.length === 3 && parts[2] === "signale"))) return us("technical", parts[1].toUpperCase());
    /* fundamental/engine/model.js#parseRoute: #/<T> (dekodiert, Grossschreibung); #/methodik ist keine Aktie. */
    /* Ansichten der Fundamental-Welt (Redesign 2027: Ranglisten, Branchen, Suche) sind keine Aktien. */
    if (path === "/fundamental/" && parts.length === 1 && FUNDAMENTAL_VIEWS.indexOf(parts[0].toLowerCase()) < 0) {
      /* Europa: #/ref_SAP_DE_XETR (securityId); #/SAP.DE nennt die Boerse nicht und bleibt ohne Kontext. */
      if (EU_SECURITY_ID.test(parts[0])) { try { return { product: "fundamental", ctx: fromEurope({ securityId: parts[0] }) }; } catch (e) { return null; } }
      if (EU_TICKER.test(parts[0].toUpperCase())) return null;
      return us("fundamental", parts[0].toUpperCase());
    }
    /* Hedgefonds: nur die Kuerzel-Adresse; eine CUSIP (#/aktie/69608A108) traegt kein Kuerzel, dort zeichnet die Seite selbst. */
    if (path === "/hedgefonds/" && parts[0] === "aktie" && parts[1] && parts.length === 2 && !/^[0-9A-Z]{8}[0-9]$/.test(parts[1])) return us("hedgefonds", parts[1]);
    var st = /^\/supertrader\/stock\/([^/]+)\/$/.exec(path);
    if (st && !hash) { var s = dec(st[1]); return s ? us("supertrader", s) : null; }
    return null;
  }

  /* Verfuegbarkeits-Manifest (Release-Bau, Stufe 2.1 Teil 2):
       { schema: "vu-stock-availability-1", modules: { <product>: { <region>: [<Schluessel>, ...] } } }
     Schluessel: US = Kuerzel (BRK-B), EUROPE = securityId. Ein Modul oder eine Region, die im Manifest fehlt,
     ist "unknown" - nicht "unavailable". "unknown" behaelt die Adresse; der Navigator zeigt sie als unbestaetigt.
     Das Manifest gilt als unveraenderlich (die Listen werden einmal zu Sets gecacht). */
  var SCHEMA = "vu-stock-availability-1";
  var setCache = typeof WeakMap === "function" ? new WeakMap() : null;

  function listHas(list, k) {
    if (!list) return null;
    /* Map: nur ein ausdrueckliches true belegt; Set: Mitgliedschaft. */
    if (typeof list.get === "function" && typeof list.has === "function" && !(list instanceof Set)) return list.get(k) === true;
    if (typeof list.has === "function") return list.has(k);
    if (!Array.isArray(list)) return null;
    if (!setCache) return list.indexOf(k) >= 0;
    var s = setCache.get(list);
    if (!s) { s = new Set(list); setCache.set(list, s); }
    return s.has(k);
  }

  function lookupKey(ctx) { return ctx.region === "US" ? ctx.ticker : ctx.securityId; }

  /** Zustand eines Moduls fuer einen Kontext: {product, state, href, reason}. */
  function moduleState(ctx, product, manifest) {
    var h = href(ctx, product);
    if (!h) return Object.freeze({ product: product, state: "unavailable", href: null, reason: "REGION_NOT_COVERED" });
    var mod = manifest && manifest.schema === SCHEMA && manifest.modules ? manifest.modules[product] : null;
    var has = mod ? listHas(mod[ctx.region], lookupKey(ctx)) : null;
    if (has === true) return Object.freeze({ product: product, state: "available", href: h, reason: null });
    if (has === false) return Object.freeze({ product: product, state: "unavailable", href: null, reason: "NO_DATA" });
    return Object.freeze({ product: product, state: "unknown", href: h, reason: manifest ? "NOT_IN_MANIFEST" : "NO_MANIFEST" });
  }

  /** Ausschnitt des Manifests, der diesen Kontext fuehrt: core/data/stock-availability/<Schluessel>.json.
      Ueber die securityId ohne "ref_" (BRK-B -> BR, SAP.DE/ref_SAP_DE_XETR -> SA), also auch fuer Europa-Kontexte,
      die nur aus der Adresse stammen. */
  function availabilityShard(ctx) { return Identity.shardKey(ctx.securityId.slice(4)); }
  var AVAILABILITY_DIR = "/core/data/stock-availability/";
  function availabilityUrl(ctx) { return AVAILABILITY_DIR + availabilityShard(ctx) + ".json"; }

  /** Alle Navigator-Kacheln in fester Reihenfolge. */
  function availability(ctx, manifest) {
    return PRODUCTS.map(function (p) { return moduleState(ctx, p, manifest); });
  }

  return Object.freeze({
    VERSION: VERSION, SCHEMA: SCHEMA, REGIONS: REGIONS, PRODUCTS: PRODUCTS, STATES: STATES, ROUTABLE: ROUTABLE,
    fromUs: fromUs, fromEurope: fromEurope, fromSearchEntry: fromSearchEntry,
    key: key, sameListing: sameListing, sameCompany: sameCompany,
    href: href, page: page, parse: parse, moduleState: moduleState, availability: availability,
    availabilityShard: availabilityShard, availabilityUrl: availabilityUrl
  });
});
