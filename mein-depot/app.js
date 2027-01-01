/* Vision Universe · /mein-depot/app.js – Oberfläche. Rechnen: core.js. Daten: data/data.json (eine Datei für alle).
   Grundsätze: kein Konto, kein Senden. Der Screenshot bleibt im Arbeitsspeicher, Beträge werden nie gespeichert. */
(function () {
  'use strict';
  var C = window.VUMeinDepot, KEY = 'vu-mein-depot-v1', el = document.getElementById('de'), live = document.getElementById('de-live');
  var cat = null, pos = [], draft = null, worker = null, hinweis = '', demo = false, logos = {};
  var DEMO = [['E:IE00B4L5Y983', 40], ['F:DE0008476524', 20], ['A:NVDA', 14], ['A:SAP.DE', 10], ['A:AAPL', 9], ['A:ALV.DE', 7]];
  var I = {
    back: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    lock: '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="3"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
    x: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    find: '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg>',
    air: '<svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true" style="fill:currentColor;stroke:none"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg>'
  };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v, n) { return v.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n }); }
  function pct(v, n) { return num(v, n == null ? 1 : n) + '\u00a0%'; }
  function sgn(v, n) { var r = Number(v.toFixed(n == null ? 1 : n)); return (r > 0 ? '+' : r < 0 ? '−' : '') + pct(Math.abs(r), n); }
  function eur(v) { return num(Math.round(v / 100) * 100, 0) + ' €'; }
  function datum(d) { return d ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : 'unbekannt'; }
  function nm(o) { return C.kurzname(o.name); }
  function pill(v) { return v === null ? '<span class="de-pill" title="kein Tageskurs">–</span>' : '<span class="de-pill ' + (v >= 0.05 ? 'de-pill--up' : v <= -0.05 ? 'de-pill--dn' : '') + '">' + sgn(v) + '</span>'; }
  function logo(o) {
    /* Nur aus dem gemeinsamen Paket: ein Abruf je Logo würde verraten, welche Aktien jemand hat. */
    if (o.typ === 'A' && logos[o.kurz]) return '<img class="de-logo" alt="" src="data:image/png;base64,' + logos[o.kurz] + '">';
    return '<span class="de-logo de-logo--t" aria-hidden="true">' + (o.typ === 'E' ? 'ETF' : o.typ === 'F' ? 'FONDS' : esc(o.kurz.replace(/\..*/, '').slice(0, 5))) + '</span>';
  }
  function load() { try { return C.unpack(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } }
  function save() { try { if (pos.length) localStorage.setItem(KEY, C.pack(pos)); else localStorage.removeItem(KEY); } catch (e) { /* ohne Speicher gilt das Depot bis zum Schließen */ } }
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  function say(t) { live.textContent = ''; setTimeout(function () { live.textContent = t; }, 30); }
  function rest(list) { return Math.round((100 - list.reduce(function (s, p) { return s + p.w; }, 0)) * 10) / 10; }
  function paint(html) { el.innerHTML = html; }

  /* ---------- Start ---------- */
  function start() {
    paint('<div class="de-stack"><div class="de-gap"><h1>Was steckt wirklich in deinem Depot?</h1><p class="de-mu">Ein Screenshot aus deiner Banking-App reicht. Du siehst, was dein Depot heute bewegt, was sich doppelt und was es dich kostet.</p></div>' +
      '<div class="de-gap"><button class="de-btn" data-go="#/screenshot">Screenshot nehmen</button><button class="de-btn de-btn--soft" data-go="#/auswahl">Werte selbst antippen</button><button class="de-link" data-act="demo">Erst ein Beispiel ansehen</button></div>' +
      '<section class="de-soft de-gap"><h2>Dein Depot bleibt bei dir</h2><p>Der Screenshot wird auf deinem Gerät gelesen und nicht hochgeladen. Das geht sogar im Flugmodus.</p><p>Gespeichert wird nur auf deinem Gerät: welche Werte du hast und wie viel Prozent sie ausmachen. Keine Beträge, kein Konto, kein Login bei deiner Bank.</p></section></div>');
  }

  /* ---------- Screenshot ---------- */
  function engine() {
    if (worker) return worker;
    if (typeof WebAssembly !== 'object') return Promise.reject(Error('WASM'));
    worker = new Promise(function (ok, no) {
      var s = document.createElement('script'); s.src = '/mein-depot/ocr/tesseract.min.js'; s.onload = ok; s.onerror = no; document.head.appendChild(s);
    }).then(function () {
      var base = location.origin + '/mein-depot/ocr';
      return window.Tesseract.createWorker('deu', 1, { workerPath: base + '/worker.min.js', corePath: base + '/tesseract-core-simd-lstm.wasm.js', langPath: base, workerBlobURL: false, cacheMethod: 'none', gzip: true });
    }).then(function (w) { return w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }).then(function () { return w; }); });
    worker.catch(function () { worker = null; });
    return worker;
  }
  function shot() {
    paint('<button class="de-back" data-go="#/" aria-label="Zurück">' + I.back + '</button><div class="de-stack"><h1>Nimm einen Screenshot deiner Depotliste</h1>' +
      '<section class="de-lime de-air">' + I.air + '<div><b id="de-air-h">Wird vorbereitet …</b><p id="de-air-t">Einen Moment, die Texterkennung wird geladen.</p></div></section>' +
      '<div class="de-gap"><div class="de-drop"><button class="de-btn de-btn--ink" id="de-pick" tabindex="-1" disabled aria-hidden="true">Screenshot auswählen</button><input type="file" id="de-file" accept="image/*" multiple disabled aria-label="Screenshot auswählen"></div>' +
      '<p class="de-mu" id="de-msg" role="status">Am besten die Liste mit Namen und Beträgen. Mehrere Bilder gehen auch.</p></div><button class="de-link" data-go="#/auswahl">Lieber selbst antippen</button></div>');
    engine().then(function () {
      var f = document.getElementById('de-file'); if (!f) return;
      f.disabled = false; document.getElementById('de-pick').disabled = false;
      document.getElementById('de-air-h').textContent = 'Mach gern den Flugmodus an.';
      document.getElementById('de-air-t').textContent = 'Es funktioniert trotzdem. Dein Screenshot wird auf dem Gerät gelesen und nirgends hochgeladen.';
      f.addEventListener('change', function () { read(Array.prototype.slice.call(f.files, 0, 6)); });
    }, function () {
      var h = document.getElementById('de-air-h'); if (!h) return;
      h.textContent = 'Das klappt auf diesem Gerät gerade nicht.'; document.getElementById('de-air-t').textContent = 'Tippe deine Werte einfach selbst an. Das dauert eine Minute.';
    });
  }
  /* Kleine Bilder vergrößern, dunkle Ansicht umkehren: beides verbessert die Erkennung deutlich. */
  function prepare(file) {
    return createImageBitmap(file).then(function (b) {
      var k = Math.max(1, Math.min(3, 1600 / b.width)); if (b.width * b.height * k * k > 12e6) k = Math.sqrt(12e6 / (b.width * b.height));
      var c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
      var x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(b, 0, 0, c.width, c.height); if (b.close) b.close();
      var d = x.getImageData(0, 0, c.width, c.height), p = d.data, s = 0, i, g;
      for (i = 0; i < p.length; i += 4) { g = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; p[i] = g; s += g; }
      var inv = s / (p.length / 4) < 110;
      for (i = 0; i < p.length; i += 4) { g = inv ? 255 - p[i] : p[i]; p[i] = p[i + 1] = p[i + 2] = g; p[i + 3] = 255; }
      x.putImageData(d, 0, 0); return c;
    });
  }
  function read(files) {
    if (!files.length) return;
    var msg = document.getElementById('de-msg'), f = document.getElementById('de-file'), p = document.getElementById('de-pick'), txt = [];
    f.disabled = p.disabled = true; msg.textContent = 'Wird gelesen …';
    engine().then(function (w) {
      return files.reduce(function (q, file) { return q.then(function () { return prepare(file); }).then(function (c) { return w.recognize(c).then(function (r) { c.width = c.height = 0; txt.push(r.data.text); }); }); }, Promise.resolve());
    }).then(function () {
      var r = C.parse(cat, txt.join('\n')); txt = null;
      if (!r.rows.length) throw Error('LEER');
      draft = r.rows; hinweis = r.mitAnteil ? '' : 'Die Beträge waren nicht bei allen Werten lesbar. Bitte trag die Anteile selbst ein.';
      if (r.fremd.length) hinweis += (hinweis ? ' ' : '') + 'Nicht dabei, weil wir es noch nicht kennen: ' + r.fremd.slice(0, 5).join(', ') + '. Die Prozente gelten ohne diese Werte.';
      go('#/pruefen');
    }).catch(function () { if (document.getElementById('de-msg') !== msg) return; f.disabled = p.disabled = false; f.value = ''; msg.textContent = 'Darauf haben wir keine Werte erkannt. Nimm einen Screenshot, auf dem die Namen gut lesbar sind, oder tippe sie selbst an.'; });
  }

  /* ---------- Prüfen und Auswählen ---------- */
  function editor(neu) {
    if (!draft) draft = pos.map(function (p) { return { id: p.id, w: p.w, sicher: 1 }; });
    var n = draft.length;
    paint('<button class="de-back" data-go="' + (pos.length ? '#/' : neu ? '#/screenshot' : '#/') + '" aria-label="Zurück">' + I.back + '</button><div class="de-stack"><h1>' + (neu ? (n === 1 ? '1 Wert erkannt. Stimmt das so?' : n + ' Werte erkannt. Stimmt das so?') : 'Was hast du im Depot?') + '</h1>' +
      (hinweis ? '<p class="de-soft">' + esc(hinweis) + '</p>' : '') +
      '<div class="de-gap"><div class="de-find">' + I.find + '<input id="de-q" type="search" autocomplete="off" spellcheck="false" placeholder="Aktie, ETF oder Fonds hinzufügen" aria-label="Aktie, ETF oder Fonds suchen"></div><div id="de-hits"></div></div>' +
      '<div id="de-list"></div><div class="de-gap"><button class="de-btn de-btn--ink" data-act="take" id="de-take"></button><p class="de-mu" style="text-align:center" id="de-sum" role="status"></p></div></div>');
    list(); document.getElementById('de-q').addEventListener('input', hits);
  }
  function list() {
    document.getElementById('de-list').innerHTML = draft.map(function (p, i) {
      var o = cat.byId[p.id]; if (!o) return '';
      return '<div class="de-row">' + logo(o) + '<div class="de-row__t"><b>' + esc(nm(o)) + '</b><span>' + (p.sicher < 0.7 ? 'Bitte prüfen · ' : '') + esc(o.kurz) + '</span></div><label class="de-num"><span class="de-sr">Anteil von ' + esc(nm(o)) + ' in Prozent</span><input inputmode="decimal" data-w="' + i + '" value="' + num(p.w, p.w % 1 ? 1 : 0) + '"><span aria-hidden="true">%</span></label><button class="de-x-btn" data-del="' + i + '" aria-label="' + esc(nm(o)) + ' entfernen">' + I.x + '</button></div>';
    }).join('');
    sum();
  }
  function sum() {
    var r = rest(draft), b = document.getElementById('de-take'), ok = draft.some(function (p) { return p.w > 0; });
    b.disabled = !ok; b.textContent = draft.length === 1 ? '1 Wert übernehmen' : draft.length + ' Werte übernehmen';
    document.getElementById('de-sum').textContent = !draft.length ? 'Such oben deinen ersten Wert.' : Math.abs(r) < 0.6 ? 'Zusammen 100 %' : 'Zusammen ' + pct(100 - r, 0) + '. Wir rechnen es auf 100 % um.';
  }
  function hits() {
    var q = document.getElementById('de-q').value, h = C.search(cat, q, 8), box = document.getElementById('de-hits');
    box.innerHTML = h.map(function (o) { return '<button class="de-row" data-add="' + esc(o.id) + '">' + logo(o) + '<span class="de-row__t"><b>' + esc(nm(o)) + '</b><span>' + esc([{ A: 'Aktie', E: 'ETF', F: 'Fonds' }[o.typ], o.kurz, o.au === 'acc' ? 'thesaurierend' : o.au ? 'ausschüttend' : ''].filter(Boolean).join(' · ')) + '</span></span></button>'; }).join('') || (q.length > 1 ? '<p class="de-mu">Nichts gefunden. Probier die ISIN.</p>' : '');
  }

  /* ---------- Dashboard ---------- */
  function grund(r) {
    var o = r.o, t = [];
    if (o.typ !== 'A') return 'Macht ' + pct(r.w * 100, 0) + ' deines Depots aus.';
    if (o.seit >= 15) t.push((r.chg > 0 ? 'Stärkster Tag' : 'Schwächster Tag') + ' seit ' + (o.seit >= 250 ? 'einem Jahr' : o.seit >= 42 ? Math.round(o.seit / 21) + ' Monaten' : Math.round(o.seit / 5) + ' Wochen') + '.');
    if (o.m1 != null) t.push('In einem Monat ' + sgn(o.m1) + '.');
    if (o.hoch != null) t.push(o.hoch > -2 ? 'Nah am höchsten Schlusskurs des Jahres.' : pct(-o.hoch, 0) + ' unter dem Jahreshoch.');
    return t.slice(0, 2).join(' ');
  }
  function home() {
    var a = C.analyse(cat, pos), heute = a.stand === new Date().toLocaleDateString('sv-SE'), h = '';
    if (!a.rows.length) return start();
    h += '<div class="de-stack"><div class="de-head"><h1>' + (demo ? 'Beispiel-Depot' : 'Mein Depot') + '</h1><button class="de-small" data-go="' + (demo ? '#/neu' : '#/auswahl') + '">' + (demo ? 'Eigenes anlegen' : 'Ändern') + '</button></div>';
    var s = a.hoch && a.runter ? (a.tag >= 0 ? nm(a.hoch.o) + ' zieht dein Depot nach oben. ' + nm(a.runter.o) + ' bremst.' : nm(a.runter.o) + ' zieht dein Depot nach unten. ' + nm(a.hoch.o) + ' hält dagegen.') : a.hoch ? nm(a.hoch.o) + ' trägt am meisten bei.' : a.runter ? nm(a.runter.o) + ' drückt am stärksten.' : '';
    h += '<section class="de-lime"><div style="font-weight:700">' + (heute ? 'Heute' : 'Letzter Handelstag, ' + datum(a.stand)) + '</div><div class="de-day">' + (a.tag === null ? '–' : sgn(a.tag)) + '</div><p class="de-say">' + esc(s || 'Für diese Werte liegt kein Tageskurs vor.') + '</p>' + (a.tag !== null && a.tagAbdeckung < 0.995 ? '<p style="margin-top:8px;font-size:13.5px">Gerechnet mit ' + pct(a.tagAbdeckung * 100, 0) + ' deines Depots. Für den Rest haben wir keinen Tageskurs.</p>' : '') + '<div class="de-safe">' + I.lock + '<span>' + (demo ? 'Ein Beispiel, nichts gespeichert' : 'Nur auf diesem Gerät gespeichert') + '</span></div></section>';
    var st = [a.hoch, a.runter].filter(Boolean);
    if (st.length) h += '<section class="de-gap"><h2>Das steckt dahinter</h2>' + st.map(function (r) { return '<div class="de-story">' + logo(r.o) + '<div><div class="de-story__h"><span>' + esc(nm(r.o)) + '</span>' + pill(r.chg) + '</div><p>' + grund(r) + '</p></div></div>'; }).join('') + '</section>';
    /* Durchsicht */
    var top = a.firmen.slice(0, 5), v = a.versteckt, hasFund = a.rows.some(function (r) { return r.o.typ !== 'A'; });
    if (v && top.indexOf(v) < 0) top = a.firmen.slice(0, 4).concat(v);
    if (hasFund && top.length) {
      var mx = top[0].w, off = a.ohneDurchsicht;
      h += '<section class="de-soft de-gap"><div><h2>' + (v && v.versteckt >= 0.002 ? 'Du hast mehr ' + esc(C.kurzname(v.name)) + ', als du denkst' : 'Das sind deine größten Firmen') + '</h2><p class="de-mu" style="margin-top:6px">So viel von deinem Depot steckt in einer Firma, wenn man in deine ETFs und Fonds hineinschaut.</p></div>' + top.map(function (f) {
        return '<div class="de-x"><div class="de-x__h"><span>' + esc(C.kurzname(f.name)) + '</span><span>' + pct(f.w * 100) + '</span></div><div class="de-x__b">' + (f.direkt ? '<i style="width:' + (f.direkt / mx * 96).toFixed(1) + '%"></i>' : '') + (f.versteckt ? '<i class="v" style="width:' + Math.max(1, f.versteckt / mx * 96).toFixed(1) + '%"></i>' : '') + '</div><p>' + (f.direkt && f.versteckt ? pct(f.direkt * 100) + ' direkt, ' + pct(f.versteckt * 100) + ' über deine Fonds' : f.direkt ? 'Direkt als Aktie' : 'Nur über deine Fonds') + '</p></div>';
      }).join('') + '<p class="de-foot">Gezählt werden die größten Positionen jedes ETFs und Fonds.' + (off > 0.005 ? ' In ' + pct(off * 100, 0) + ' deines Depots können wir nicht hineinschauen.' : '') + (a.ersatz ? ' Bei einzelnen ETFs nutzen wir die Liste eines sehr ähnlichen ETFs.' : '') + '</p></section>';
    }
    /* Kosten */
    var t = a.teuerster;
    if (t && a.kosten > 0) {
      var wo = t.r.o, auf = t.anteil > t.r.w + 0.1 && a.rows.length > 1;
      h += '<section class="de-ink"><h2 style="font-size:24px">' + (auf ? 'Ein ' + (wo.typ === 'F' ? 'Fonds' : 'ETF') + ' macht ' + pct(t.anteil * 100, 0) + ' deiner Kosten aus' : 'Dein Depot kostet ' + pct(a.kosten, 2) + ' im Jahr') + '</h2><p style="margin-top:8px">' + (auf ? esc(nm(wo)) + '. Dein ganzes Depot kostet ' + pct(a.kosten, 2) + ' im Jahr.' : 'Das sind ' + num(a.kosten * 100, 0) + ' € im Jahr je 10.000 €.') + (a.kostenAbdeckung < 0.995 ? ' Für ' + pct((1 - a.kostenAbdeckung) * 100, 0) + ' des Depots kennen wir die Kosten nicht.' : '') + '</p>' +
        (auf ? '<div class="de-cost"><span>Depot</span><div><i style="width:' + (t.r.w * 100).toFixed(1) + '%"></i></div><b>' + pct(t.r.w * 100, 0) + '</b><span>Kosten</span><div><i style="width:' + (t.anteil * 100).toFixed(1) + '%"></i></div><b>' + pct(t.anteil * 100, 0) + '</b></div>' : '') +
        (wo.typ === 'F' ? '<button class="de-btn" style="margin-top:18px" data-go="#/fonds/' + wo.isin + '">Fonds prüfen</button>' : '') + '</section>';
    }
    h += '<section><h2>' + (a.rows.length === 1 ? 'Dein Wert' : 'Deine ' + a.rows.length + ' Werte') + '</h2><div style="margin-top:6px">' + a.rows.map(function (r) {
      var in1 = logo(r.o) + '<span class="de-row__t"><b>' + esc(nm(r.o)) + '</b><span>' + pct(r.w * 100, r.w < 0.1 ? 1 : 0) + ' vom Depot</span></span>' + pill(r.chg);
      return r.o.typ === 'F' ? '<button class="de-row" data-go="#/fonds/' + r.o.isin + '">' + in1 + '</button>' : '<a class="de-row" href="' + esc(r.o.href) + '">' + in1 + '</a>';
    }).join('') + '</div></section>';
    h += '<p class="de-foot">Bewegung in der jeweiligen Handelswährung, aus Schlusskursen. Wechselkurse sind nicht eingerechnet. Kosten sind die laufenden Kosten laut Anbieter. Das ist eine Auswertung deiner Angaben und keine Empfehlung, etwas zu kaufen oder zu verkaufen.</p>';
    h += demo ? '' : '<button class="de-btn de-btn--soft" data-act="wipe">Alles löschen</button>';
    paint(h + '</div>');
  }

  /* ---------- Fonds-Check ---------- */
  var VGL = { 'Aktien Welt': ['msci-world', 'MSCI World'], 'Aktien Deutschland': ['dax', 'DAX'], 'Aktien Europa': ['stoxx-europe-600', 'STOXX Europe 600'] }, F = { rate: 200, jahre: 25, auf: true, mantel: 0 };
  function fonds(isin) {
    var o = cat.byId['F:' + isin]; if (!o) return go('#/');
    var f = o.fonds, art = VGL[f.art], etf = art ? cat.list.filter(function (x) { return x.typ === 'E' && x.index === art[0] && x.kosten != null && !x.ersatz; }).sort(function (a, b) { return b.groesse - a.groesse || a.jahr - b.jahr; })[0] : null;
    var ag = f.ausgabeaufschlagMax || 0, tk = f.transaktionskosten, z = function (v, n) { return v == null ? 'keine Angabe' : pct(v, n); };
    paint('<button class="de-back" data-act="back" aria-label="Zurück">' + I.back + '</button><div class="de-stack"><div><p class="de-mu" style="font-weight:700">' + esc(f.name) + '</p><h1 style="margin-top:6px">So viel gehen die Kosten ins Geld</h1></div>' +
      '<section class="de-ink"><div class="de-big" id="f-d"></div><p style="margin-top:8px;font-size:16px" id="f-t"></p><div class="de-bar"><span><span>Dieser Fonds</span><span id="f-a"></span></span><i id="f-aw"></i></div><div class="de-bar de-bar--l"><span><span>' + (etf ? 'ETF auf den ' + art[1] : 'Ohne Kosten') + '</span><span id="f-b"></span></span><i></i></div></section>' +
      '<section class="de-gap"><label class="de-range"><span>Du sparst im Monat<output id="f-r"></output></span><input type="range" data-f="rate" min="25" max="1000" step="25" value="' + F.rate + '"></label><label class="de-range"><span>So lange<output id="f-j"></output></span><input type="range" data-f="jahre" min="5" max="40" value="' + F.jahre + '"></label>' +
      (ag ? '<label style="display:flex;align-items:center;gap:10px;min-height:44px;font-weight:700"><input type="checkbox" data-f="auf"' + (F.auf ? ' checked' : '') + ' style="width:22px;height:22px;accent-color:var(--vu-ink)">Gebühr beim Kauf mitrechnen (' + num(ag, ag % 1 ? 2 : 0) + '\u00a0%' + ')</label>' : '') + '</section>' +
      '<section class="de-soft de-gap"><div><h2>Steckt er in einer Versicherung?</h2><p class="de-mu" style="margin-top:6px">Dann kommen die Kosten des Vertrags dazu. Sie stehen in deiner Police als „Effektivkosten“ oder „Kosten der Versicherung“.</p></div><label class="de-range"><span>Kosten des Vertrags im Jahr<output id="f-m"></output></span><input type="range" data-f="mantel" min="0" max="2.5" step="0.1" value="' + F.mantel + '"></label></section>' +
      '<section><h2>' + (etf ? 'Der Vergleich' : 'Die Eckdaten') + '</h2><table class="de-table" style="margin-top:4px"><thead><tr><th scope="col"><span class="de-sr">Merkmal</span></th><th scope="col">Fonds</th>' + (etf ? '<th scope="col">ETF</th>' : '') + '</tr></thead><tbody>' +
      [['Kosten im Jahr', z(f.laufendeKosten, 2), etf && z(etf.kosten, 2)], ['Kosten fürs Handeln im Fonds', z(tk, 2), etf && 'keine Angabe'], ['Gebühr beim Kauf', f.ausgabeaufschlagMax == null ? 'keine Angabe' : ag ? 'bis ' + pct(ag, 2) : 'keine', etf && 'keine, nur Ordergebühr'], ['Extra bei gutem Lauf', f.erfolgsgebuehr ? pct(f.erfolgsgebuehr, 2) + ' zuletzt' : f.erfolgsgebuehr === 0 ? 'keine' : 'keine Angabe', etf && 'keine'], ['Größter Wert', f.top10 && f.top10[0] ? esc(f.top10[0][0]) : 'keine Angabe', etf && (etf.h.length ? esc(C.kurzname(etf.h[0] >= 0 ? cat.aktien[etf.h[0]][1] : cat.namen[-1 - etf.h[0]])) : 'keine Angabe')]].map(function (r) { return '<tr><th scope="row">' + r[0] + '</th><td>' + r[1] + '</td>' + (etf ? '<td>' + r[2] + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></section>' +
      '<p class="de-foot">So rechnen wir: ' + (etf ? 'Beide wachsen vor Kosten um 6 % im Jahr.' : 'Der Fonds wächst vor Kosten um 6 % im Jahr.') + ' Steuern, Erfolgsgebühren und die Kosten fürs Handeln im Fonds sind nicht enthalten. In Wirklichkeit kann ein Fonds besser oder schlechter laufen. ' + (etf ? 'Verglichen wird mit dem größten ETF auf den ' + art[1] + ' in unserer Liste: ' + esc(etf.name) + '.' : 'Dieser Fonds mischt Anlagen oder folgt einem eigenen Thema. Ein einzelner ETF wäre kein fairer Vergleich.') + ' Keine Empfehlung.</p>' +
      '<p class="de-foot">Stand der Kosten: ' + datum(f.kostenStand) + (f.kostenQuelle ? ', <a href="' + esc(f.kostenQuelle) + '" target="_blank" rel="noopener noreferrer">Quelle</a>' : '') + '</p></div>');
    function calc() {
      var a = C.sparplan(F.rate, F.jahre, 6, (f.laufendeKosten || 0) + F.mantel, F.auf ? ag : 0), b = C.sparplan(F.rate, F.jahre, 6, etf ? etf.kosten : 0, 0);
      var s = function (id, t) { document.getElementById(id).textContent = t; };
      s('f-a', eur(a)); s('f-b', eur(b)); s('f-d', eur(Math.round(b / 100) * 100 - Math.round(a / 100) * 100)); s('f-t', (etf ? 'weniger als mit dem ETF' : 'weniger als ganz ohne Kosten') + ', nach ' + F.jahre + ' Jahren'); s('f-r', F.rate + ' €'); s('f-j', F.jahre + ' Jahre'); s('f-m', pct(F.mantel));
      document.getElementById('f-aw').style.width = (a / b * 100).toFixed(1) + '%';
    }
    el.querySelectorAll('[data-f]').forEach(function (i) { i.addEventListener('input', function () { F[i.dataset.f] = i.type === 'checkbox' ? i.checked : Number(i.value); calc(); }); });
    calc();
  }

  /* ---------- Ablauf ---------- */
  function render(ev) {
    var h = location.hash || '#/';
    if (h === '#/neu') { demo = false; pos = load(); return go('#/'); }
    if (h === '#/screenshot') shot(); else if (h === '#/auswahl') { hinweis = ''; editor(false); } else if (h === '#/pruefen' && draft) editor(true);
    else if (h.indexOf('#/fonds/') === 0) fonds(h.slice(8)); else { draft = null; home(); }
    if (ev) { window.scrollTo(0, 0); el.focus({ preventScroll: true }); }
  }
  el.addEventListener('click', function (e) {
    var b = e.target.closest('[data-go],[data-act],[data-del],[data-add]'); if (!b) return;
    if (b.dataset.go) return go(b.dataset.go);
    if (b.dataset.del) { draft.splice(Number(b.dataset.del), 1); list(); return say('Entfernt'); }
    if (b.dataset.add) {
      var id = b.dataset.add, ex = draft.filter(function (p) { return p.id === id; })[0], r = rest(draft);
      if (!ex) draft.push({ id: id, w: r > 0 ? r : 10, sicher: 1 });
      document.getElementById('de-q').value = ''; document.getElementById('de-hits').innerHTML = ''; list(); document.getElementById('de-q').focus(); return say(ex ? 'Ist schon in der Liste' : 'Hinzugefügt');
    }
    if (b.dataset.act === 'demo') { demo = true; pos = DEMO.filter(function (x) { return cat.byId[x[0]]; }).map(function (x) { return { id: x[0], w: x[1] }; }); window.scrollTo(0, 0); return home(); }
    if (b.dataset.act === 'take') { pos = draft.filter(function (p) { return p.w > 0; }).map(function (p) { return { id: p.id, w: p.w }; }); demo = false; draft = null; save(); return go('#/'); }
    if (b.dataset.act === 'back') return history.length > 1 ? history.back() : go('#/');
    if (b.dataset.act === 'wipe') {
      if (b.dataset.sure) { pos = []; draft = null; save(); window.scrollTo(0, 0); render(); return say('Alles gelöscht'); }
      b.dataset.sure = '1'; b.textContent = 'Wirklich löschen? Noch einmal tippen'; 
    }
  });
  el.addEventListener('input', function (e) {
    if (!e.target.dataset.w) return;
    var v = Number(String(e.target.value).replace(',', '.')); draft[Number(e.target.dataset.w)].w = isFinite(v) && v > 0 ? Math.min(100, v) : 0; sum();
  });
  window.addEventListener('hashchange', render);
  fetch('/mein-depot/data/data.json', { credentials: 'same-origin' }).then(function (r) { if (!r.ok) throw Error(r.status); return r.json(); }).then(function (d) { cat = C.catalog(d); pos = load(); return fetch('/mein-depot/data/logos.json', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : {}; }, function () { return {}; }); }).then(function (l) { logos = l || {}; render(); }).catch(function () { paint('<p class="de-load" role="alert">Die Daten sind gerade nicht erreichbar. Bitte lade die Seite gleich noch einmal.</p>'); });
})();
