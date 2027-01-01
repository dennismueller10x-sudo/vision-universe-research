/* =========================================================================
   VISION UNIVERSE - /news/ (Owner 25.12.2026)
   Nur eigene Texte: die Insights-Artikel (/insights/artikel.json, Erzeuger
   products/insights/build.mjs) und die auf www veroeffentlichte Ausgabe des
   Marktbriefings (/willkommen/config/marktbriefing.json, dieselbe wie auf
   Home). Keine Meldungen fremder Anbieter. Karten und Chips kommen aus
   insights/insights.css und assets/vu-ui.css.
   ========================================================================= */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root.document) api.start(root);
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var LIMIT = 24, BRIEFING_BASE = 'https://www.visionuniverse.de/marktbriefing/';
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function tag(iso) { return iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' + iso.slice(0, 4); }
  var ISO = /^\d{4}-\d{2}-\d{2}$/;

  /** Eigene Artikel, neueste zuerst; nur Eintraege mit eigener Adresse, Titel und Datum. */
  function articles(doc) {
    return ((doc && Array.isArray(doc.artikel)) ? doc.artikel : []).filter(function (a) {
      return a && /^\/insights\/[a-z0-9-]+\/$/.test(a.href || '') && a.titel && ISO.test(a.datum || '');
    }).sort(function (a, b) { return a.datum < b.datum ? 1 : a.datum > b.datum ? -1 : 0; });
  }
  /** Rubriken, die es in den Artikeln gibt, haeufigste zuerst. */
  function rubrics(list) {
    var n = {};
    list.forEach(function (a) { if (a.rubrik) n[a.rubrik] = (n[a.rubrik] || 0) + 1; });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a] || (a < b ? -1 : 1); });
  }
  function card(a) {
    var bild = /^\/insights\//.test(a.bildMittel || '') ? a.bildMittel : /^\/insights\//.test(a.bild || '') ? a.bild : '';
    return '<a class="in-karte" href="' + esc(a.href) + '"><span class="in-karte-bild">' + (bild ? '<img src="' + esc(bild) + '" alt="" loading="lazy" width="800" height="450">' : '') + '</span>' +
      '<span class="in-karte-text"><span class="in-zeit">' + (a.rubrik ? esc(a.rubrik) + ' · ' : '') + '<time datetime="' + a.datum + '">' + tag(a.datum) + '</time></span><b>' + esc(a.titel) + '</b>' +
      (a.teaser ? '<span class="in-karte-teaser">' + esc(a.teaser) + '</span>' : '') + '</span></a>';
  }
  /** Marktbriefing: nur eine veroeffentlichte Ausgabe mit Datum und Adresse auf www. */
  function briefing(b) {
    if (!b || !ISO.test(b.session || '') || !b.title || String(b.url || '').indexOf(BRIEFING_BASE) !== 0) return '';
    return '<a class="in-report vu-night" href="' + esc(b.url) + '"><span class="in-report-kopf"><span class="in-pill">Marktbriefing</span><time datetime="' + b.session + '">Börsentag ' + tag(b.session) + '</time></span><b>' + esc(b.title) + '</b><em>Ausgabe lesen</em></a>';
  }
  function grid(list, rubrik) {
    var hit = list.filter(function (a) { return !rubrik || a.rubrik === rubrik; });
    return hit.length ? '<div class="in-raster">' + hit.slice(0, LIMIT).map(card).join('') + '</div>' : '<p class="in-lead">In dieser Rubrik gibt es noch keinen Artikel.</p>';
  }
  function page(list, brief, failed) {
    var kopf = '<header class="in-hub"><span class="in-kicker">News</span><h1>Was die Börse bewegt.</h1><p class="in-lead">Eigene Artikel von Vision Universe, recherchiert und mit unseren Daten eingeordnet. Dazu das Marktbriefing.</p></header>';
    if (failed || !list.length) {
      return kopf + brief + '<p class="in-lead" role="status">' + (failed ? 'Die Artikel ließen sich gerade nicht laden. Bitte lade die Seite neu.' : 'Es gibt noch keine Artikel.') + '</p><p class="in-links"><a class="vu-btn vu-btn--sm" href="/insights/">Alle Artikel</a></p>';
    }
    var r = rubrics(list);
    return kopf + brief +
      (r.length > 1 ? '<div class="vu-chips" role="group" aria-label="Rubrik">' + [''].concat(r).map(function (x) { return '<button class="vu-chip" type="button" aria-pressed="' + (x === '') + '" data-rubrik="' + esc(x) + '">' + esc(x || 'Alle') + '</button>'; }).join('') + '</div>' : '') +
      '<section id="news-liste" aria-live="polite">' + grid(list, '') + '</section>' +
      '<p class="in-links"><a class="vu-btn vu-btn--sm" href="/insights/">Alle Artikel</a></p><p class="in-klein">Keine Anlageberatung. Jeder Artikel nennt seine Quellen.</p>';
  }
  function start(win) {
    var app = win.document.querySelector('#app');
    function json(p) { return win.fetch(p, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
    return Promise.all([json('/insights/artikel.json').catch(function () { return null; }), json('/willkommen/config/marktbriefing.json').catch(function () { return null; })]).then(function (d) {
      var list = articles(d[0]);
      app.innerHTML = page(list, briefing(d[1]), !d[0]);
      var chips = app.querySelector('.vu-chips'), liste = app.querySelector('#news-liste');
      if (chips) chips.addEventListener('click', function (e) {
        var b = e.target.closest('[data-rubrik]'); if (!b) return;
        [].forEach.call(chips.children, function (c) { c.setAttribute('aria-pressed', String(c === b)); });
        liste.innerHTML = grid(list, b.getAttribute('data-rubrik'));
      });
    });
  }
  return { articles: articles, rubrics: rubrics, briefing: briefing, grid: grid, page: page, start: start };
});
