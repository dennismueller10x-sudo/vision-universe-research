/**
 * Firmenlogos - das Erkennungszeichen neben dem Namen.
 *
 * Quelle ist discover/logos/ (gebaut von scripts/discover/build-company-
 * logos.mjs): zuerst Wikimedia Commons mit freier Lizenz, sonst das Icon
 * der offiziellen Website des Unternehmens. Ein Logo steht nur
 * neben seiner eigenen Aktie und identifiziert sie - es ist keine Aussage,
 * keine Empfehlung und keine Verbindung zum Unternehmen.
 *
 * Wo kein Logo vorliegt, steht der Anfangsbuchstabe des Namens in einer
 * neutralen Flaeche. Erfunden oder nachgezeichnet wird kein Logo.
 *
 * Die Liste laedt einmal im Hintergrund. Was vorher gezeichnet wird, traegt
 * zunaechst den Buchstaben und bekommt sein Logo nach, sobald sie da ist.
 */
(function (global) {
  "use strict";

  var BASE = "/discover/logos/";
  var files = null, dunkel = {}, breit = {}, credits = null, creditsLaden = null, shards = {}, warten = [];

  function laden() {
    if (!global.fetch) { files = {}; return; }
    /* Gleiche Liste wie assets/vu-ui.js (ein Abruf, geteilt ueber __vuLogoIndex); Release-Fassung mit Titelliste t, Quelle mit files. */
    var pending = global.__vuLogoIndex || (global.__vuLogoIndex = global.fetch(BASE + "index.json", { cache: "default", priority: "low" })
      .then(function (r) { return r.ok ? r.json() : { files: {} }; }).catch(function () { return { files: {} }; })
      .then(function (m) {
        if (m && m.t != null) { var f = {}, x = m.x || {}; String(m.t).split(",").forEach(function (s) { if (s) f[s] = x[s] || "files/" + s + ".png"; }); return { files: f, dark: m.d || [] }; }
        return m;
      }));
    pending.then(function (data) {
        files = (data && data.files) || {};
        ((data && data.dark) || []).forEach(function (s) { dunkel[s] = true; });
        if (data && data.wide) breit = data.wide;
        var offen = warten; warten = [];
        offen.forEach(function (fn) { fn(); });
      });
  }

  /* Seitenverhaeltnisse der breiten Fassungen: nur die Aktienseite braucht sie (wide.min.json im Release); die Quelle hat sie in index.json (wide). */
  var breitLaden = null;
  function breitFuer() {
    if (breitLaden) return breitLaden;
    return (breitLaden = !global.fetch ? Promise.resolve() : global.fetch(BASE + "wide.min.json", { cache: "default" })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      .then(function (d) {
        if (d && d.w) { breit = d.w; return; }
        return global.fetch(BASE + "index.json", { cache: "default" }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
          .then(function (i) { breit = (i && i.wide) || {}; });
      }));
  }

  function initial(name, symbol) {
    var s = String(name || symbol || "").replace(/^the\s+/i, "").trim();
    var m = /[A-Za-z0-9ÄÖÜäöü]/.exec(s);
    return m ? m[0].toUpperCase() : "·";
  }

  function fuellen(node, symbol, sofort, weit) {
    var pfad = files && files[symbol];
    if (!pfad) return;
    /* Breiter Schriftzug: gleich hohe, aber breitere Kachel, damit NVIDIA
       optisch so gross wirkt wie das Apple-Symbol. Die Breite waechst
       gedaempft mit dem Seitenverhaeltnis (hoechstens das Dreifache). */
    var r = weit && breit[symbol];
    if (r) {
      pfad = "files/wide/" + symbol + ".png";
      node.style.setProperty("--logo-w", String(Math.min(3, Math.max(1, Math.pow(r, 0.6))).toFixed(2)));
    }
    /* Das Bild haengt sofort im Knoten (sonst stellt der Browser ein
       "lazy" Bild ausserhalb des Dokuments womoeglich nie zu) und wird erst
       sichtbar, wenn es geladen ist - bis dahin bleibt der Buchstabe. */
    var img = global.document.createElement("img");
    img.alt = ""; img.width = 56; img.height = 56;
    /* Ein ausgeblendetes Logo (onlyLogo) laedt der Browser "lazy" nie. */
    img.loading = sofort ? "eager" : "lazy";
    img.decoding = "async";
    img.addEventListener("load", function () {
      Array.prototype.slice.call(node.childNodes).forEach(function (c) { if (c !== img) node.removeChild(c); });
      node.classList.add("dx-logo--img");
      if (r) node.classList.add("dx-logo--wide");
      /* Weisse Wortmarke fuer dunkle Seitenkoepfe: dunkle Flaeche statt weisser. */
      if (dunkel[symbol]) node.classList.add("dx-logo--dark");
    });
    img.addEventListener("error", function () { if (img.parentNode) img.parentNode.removeChild(img); });
    img.src = BASE + pfad;
    node.appendChild(img);
  }

  /**
   * @param {string} symbol
   * @param {object} opts {name, size: "sm"|"md"|"lg", onlyLogo: kein Buchstabe,
   *                       wide: breite Fassung fuer Schriftzuege (Aktienseite)}
   * @returns {HTMLElement}
   */
  function mark(symbol, opts) {
    opts = opts || {};
    var node = global.document.createElement("span");
    node.className = "dx-logo dx-logo--" + (opts.size || "md") + (opts.onlyLogo ? " dx-logo--only" : "");
    node.setAttribute("aria-hidden", "true");
    node.setAttribute("data-logo", symbol || "");
    if (!opts.onlyLogo) node.textContent = initial(opts.name, symbol);
    var los = function () { fuellen(node, symbol, opts.onlyLogo, opts.wide); };
    var bereit = function () { if (opts.wide && !Object.keys(breit).length) breitFuer().then(los); else los(); };
    if (files) bereit(); else warten.push(bereit);
    return node;
  }

  /** Urheber und Lizenz fuer die Aktienseite - laedt erst, wenn sie gebraucht werden. */
  function credit(symbol) {
    /* Europa-Titel ohne Logo haben keinen Schlüssel: kein Abruf (vorher 404 auf credits/_.json). */
    if (!symbol) return Promise.resolve(null);
    var Id = global.VUCore && global.VUCore.Identity, key = Id && Id.shardKey ? Id.shardKey(symbol) : null;
    function gesamt() {
      if (!creditsLaden) {
        creditsLaden = global.fetch
          ? global.fetch(BASE + "credits.json", { cache: "default" })
            .then(function (r) { return r.ok ? r.json() : { credits: {} }; })
            .catch(function () { return { credits: {} }; })
            .then(function (d) { credits = (d && d.credits) || {}; return credits; })
          : Promise.resolve({});
      }
      return creditsLaden.then(function (c) { return c[symbol] || null; });
    }
    /* Release-Ausschnitt credits/<shardKey>.json (nur wenige KB statt 1,8 MB); fehlt er (lokal, aelterer Stand), die volle Datei. */
    if (!global.fetch || !key || creditsLaden) return gesamt();
    return (shards[key] || (shards[key] = global.fetch(BASE + "credits/" + key + ".json", { cache: "default" })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })))
      .then(function (d) { return d && d.credits ? (d.credits[symbol] || null) : gesamt(); });
  }

  /** Zeile "Logo: Urheber · Lizenz · Wikimedia Commons" bzw. "Logo: Website des
      Unternehmens" - leer, solange nichts vorliegt. */
  function creditLine(symbol) {
    var doc = global.document;
    var p = doc.createElement("p");
    p.className = "dx-logo-credit";
    p.hidden = true;
    credit(symbol).then(function (c) {
      if (!c) return;
      function link(text, href) {
        var a = doc.createElement("a");
        a.textContent = text;
        if (href) { a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; }
        return a;
      }
      p.appendChild(doc.createTextNode("Logo: "));
      if (c.source === "SEC_FILING") {
        p.appendChild(link("Pflichtmeldung des Unternehmens" + (c.form ? " (" + c.form + ")" : ""), c.page));
        p.appendChild(doc.createTextNode(" · Marke des jeweiligen Inhabers, nur zur Identifizierung"));
        p.hidden = false;
        return;
      }
      if (c.source === "WEBSITE") {
        p.appendChild(link("Website des Unternehmens" + (c.host ? " (" + c.host + ")" : ""), c.page));
        p.appendChild(doc.createTextNode(" · Marke des jeweiligen Inhabers, nur zur Identifizierung"));
        p.hidden = false;
        return;
      }
      if (c.author) p.appendChild(doc.createTextNode(c.author + " · "));
      p.appendChild(c.licenseUrl ? link(c.licenseName, c.licenseUrl) : doc.createTextNode(c.licenseName));
      p.appendChild(doc.createTextNode(" · "));
      p.appendChild(link("Wikimedia Commons", c.page));
      p.appendChild(doc.createTextNode(" · Marke des jeweiligen Inhabers, nur zur Identifizierung"));
      p.hidden = false;
    });
    return p;
  }

  /** Pfad des quadratischen Logos (oder null), sobald die Liste da ist - fuer Koepfe, die vor der Liste gezeichnet werden. */
  function src(symbol) {
    return new Promise(function (ok) {
      var los = function () { ok(symbol && files && files[symbol] ? BASE + files[symbol] : null); };
      if (files) los(); else warten.push(los);
    });
  }

  var D = (global.VUDiscover = global.VUDiscover || {});
  D.Logos = { mark: mark, credit: credit, creditLine: creditLine, initial: initial, src: src };
  if (global.document) laden();
})(typeof window !== "undefined" ? window : globalThis);
