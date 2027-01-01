/* Titelseiten der Bereiche: zeichnet die Seite zur Adresse /willkommen/bereich/#/<id> aus bereiche.js.
   Eine Kachel antippen macht sie breit und zeigt Satz und Knopf; ein zweiter Tipp auf dieselbe Kachel öffnet sie.
   Zahlen von heute lädt die Seite erst, wenn der Abschnitt in die Nähe kommt; fehlen sie oder sind sie älter als sechs Tage, entfällt er. */
(function (global) {
  'use strict';
  var doc = document, B = global.VUBereiche.BEREICHE, BILD = '/assets/bereich/', FILM = '/assets/stories/', MAX_TAGE = 6;
  var main = doc.getElementById('be-main'), jetzt = null, wahl = 0, waechter = null;
  var PFEIL = '<svg class="be-pf" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
    CHEV = '<svg class="be-ch" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  /* Namen, die schon sagen, was passiert, bekommen kein „öffnen“ dahinter. */
  var TUN = /(bauen|suchen|stellen|swipen|finden|vergleichen|lernen|geht’s)$/i;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ruhig() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function idAus(hash) { return (hash || '').replace(/^#\/?/, '').split(/[/?]/)[0]; }
  /* Helle und dunkle Aufnahme; die ausgeblendete lädt der Browser dank lazy nicht. */
  function bild(id, n) {
    var img = function (cls, end) { return '<img class="' + cls + '" src="' + BILD + id + '-' + n + end + '.webp" width="540" height="1168" alt="" loading="lazy" decoding="async">'; };
    return '<span class="be-ip">' + img('be-h', '-hell') + img('be-d', '') + '</span>';
  }
  function werte(z) { return z.map(function (x) { return '<div><b>' + esc(x[0]) + '</b><small>' + esc(x[1]) + '</small></div>'; }).join(''); }

  function zeige(n, rollen) {
    var w = B[jetzt].wege[n], kacheln = main.querySelectorAll('.be-weg');
    wahl = n;
    kacheln.forEach(function (k, i) { k.setAttribute('aria-pressed', String(i === n)); });
    main.querySelector('.be-info').innerHTML = '<p>' + esc(w[2]) + '</p><a class="be-btn be-btn--l be-tap" href="' + esc(w[3]) + '">' + esc(w[0]) + (TUN.test(w[0]) ? '' : ' öffnen') + '</a>';
    if (rollen) main.querySelector('.be-wege').scrollTo({ left: n * (158 + 10), behavior: ruhig() ? 'auto' : 'smooth' });
  }

  function zahlen(z) {
    var titel = main.querySelector('#be-zahlen-t'), box = main.querySelector('.be-zahlen'), id = jetzt;
    function setze(r) { if (jetzt !== id || !r) return; titel.textContent = r.titel; box.innerHTML = werte(r.werte); titel.hidden = box.hidden = false; }
    if (!z) return;
    if (z.werte) { setze(z); return; }
    function lade() {
      global.fetch(z.url).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return /\.gz$/.test(z.url) ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).json() : r.json();
      }).then(function (d) {
        var r = z.lesen(d);
        if (r && Date.now() - Date.parse(r.stand) <= MAX_TAGE * 864e5) setze(r);
      }).catch(function () { /* ohne Zahlen entfällt der Abschnitt */ });
    }
    if (!('IntersectionObserver' in global)) { lade(); return; }
    waechter = new IntersectionObserver(function (e) { if (e.some(function (x) { return x.isIntersecting; })) { waechter.disconnect(); lade(); } }, { rootMargin: '700px' });
    waechter.observe(main.querySelector('.be-gruen'));
  }

  /* Alles Markup entsteht aus den festen Texten in bereiche.js. */
  function zeichne(id) {
    var a = B[id]; jetzt = id;
    if (waechter) waechter.disconnect();
    doc.title = a.name + ' · Vision Universe®';
    main.innerHTML = '<section class="be-stage" aria-label="' + esc(a.name) + '"><div class="be-stage-in"><div class="be-dev" aria-hidden="true">' + a.buehne.map(function (n) { return bild(id, n); }).join('') + '</div><div>' +
      (a.etikett ? '<span class="be-tag">' + esc(a.etikett) + '</span>' : '') + '<h1>' + esc(a.titel) + '</h1><p class="be-lead">' + esc(a.text) + '</p>' +
      '<div class="be-act"><button class="be-btn be-btn--l be-tap" type="button" ' + (a.video ? 'data-film>' + PFEIL : 'data-zu="be-erklaert">') + 'Kurz erklärt</button><button class="be-btn be-tap" type="button" data-zu="be-los">Loslegen</button></div></div></div></section>' +
      '<div class="be-in"><h2 id="be-los">Was möchtest du machen?</h2><div class="be-wege">' + a.wege.map(function (w, i) {
        return '<button class="be-weg' + (w[4] ? ' be-weg--2' : '') + '" type="button" data-weg="' + i + '" aria-label="' + esc(w[0]) + '"><b>' + esc(w[4] || w[0]) + '</b>' + bild(id, w[1]) + '</button>';
      }).join('') + '</div><div class="be-info" aria-live="polite"></div>' +
      '<h2 id="be-erklaert">' + esc(a.name) + ', einfach erklärt</h2>' +
      (a.video ? '<button class="be-karte be-video be-tap" type="button" data-film><span><img src="' + FILM + a.video[2] + '.jpg" width="720" height="1280" alt="" loading="lazy" decoding="async"><i>' + PFEIL + '</i></span><span><b>' + esc(a.video[0]) + '</b><small>Video, ' + a.video[1] + ' Sekunden</small></span></button>' : '') +
      '<div class="be-karte be-fragen">' + a.fragen.map(function (f) { return '<details name="be-fragen"><summary>' + esc(f[0]) + '</summary><p>' + esc(f[1]) + '</p></details>'; }).join('') + '</div>' +
      '<h2 id="be-zahlen-t" hidden></h2><div class="be-zahlen" hidden></div>' +
      '<div class="be-gruen"><b>' + esc(a.gruen[0]) + '</b><p>' + esc(a.gruen[1]) + '</p><a class="be-btn be-btn--k be-tap" href="' + esc(a.gruen[2]) + '">Los geht’s</a></div>' +
      (a.mehr.length ? '<h2>Mehr in ' + esc(a.name) + '</h2><nav class="be-mehr" aria-label="Mehr in ' + esc(a.name) + '">' + a.mehr.map(function (m) { return '<a class="be-tap" href="' + esc(m[1]) + '">' + esc(m[0]) + CHEV + '</a>'; }).join('') + '</nav>' : '') + '</div>';
    zeige(0, false); zahlen(a.zahlen);
  }

  /* Video im Vollbild; Schließen, Escape und die Zurück-Taste schließen es, ohne die Seite zu verlassen. */
  var film = null, vorher = null;
  function filmAuf() {
    var v = B[jetzt].video;
    if (!film) {
      film = doc.createElement('div'); film.className = 'be-film'; film.hidden = true; film.setAttribute('role', 'dialog'); film.setAttribute('aria-modal', 'true');
      film.innerHTML = '<button type="button">Schließen</button><video controls playsinline></video>';
      doc.body.appendChild(film);
      film.querySelector('button').onclick = filmZu;
      film.querySelector('video').onended = filmZu;
      film.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { filmZu(); return; }
        if (e.key !== 'Tab') return;
        var k = film.querySelector('button'), c = film.querySelector('video'); e.preventDefault(); (doc.activeElement === k ? c : k).focus();
      });
    }
    vorher = doc.activeElement;
    var c = film.querySelector('video');
    film.setAttribute('aria-label', 'Erklärvideo ' + B[jetzt].name);
    c.poster = FILM + v[2] + '.jpg'; c.src = FILM + v[2] + '.mp4';
    film.hidden = false; doc.documentElement.classList.add('be-film-offen');
    global.history.pushState({ beFilm: 1 }, '');
    film.querySelector('button').focus();
    var p = c.play(); if (p && p.catch) p.catch(function () { /* Tippen auf Abspielen genügt */ });
  }
  function filmWeg() {
    if (!film || film.hidden) return;
    var c = film.querySelector('video'); c.pause(); c.removeAttribute('src'); c.load();
    film.hidden = true; doc.documentElement.classList.remove('be-film-offen');
    if (vorher && vorher.isConnected) vorher.focus({ preventScroll: true });
  }
  function filmZu() { if (film.hidden) return; filmWeg(); if (global.history.state && global.history.state.beFilm) global.history.back(); }
  global.addEventListener('popstate', filmWeg);

  main.addEventListener('click', function (e) {
    var t = e.target.closest('[data-weg],[data-film],[data-zu]');
    if (!t) return;
    if (t.dataset.zu) doc.getElementById(t.dataset.zu).scrollIntoView({ behavior: ruhig() ? 'auto' : 'smooth' });
    else if (t.dataset.weg) { var n = Number(t.dataset.weg); if (n === wahl && e.detail !== 0) global.location.assign(B[jetzt].wege[n][3]); else zeige(n, true); }
    else filmAuf();
  });

  function weg() {
    var id = idAus(global.location.hash);
    if (!Object.prototype.hasOwnProperty.call(B, id)) { global.location.replace('/willkommen/'); return; }
    if (id === jetzt) return;
    var erst = jetzt === null;
    zeichne(id);
    if (!erst) { global.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }
  global.addEventListener('hashchange', weg);
  weg();
  if (global.VUNavigation) global.VUNavigation.dock({});
})(window);
