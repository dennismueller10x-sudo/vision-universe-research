/* Aktienreport im Web (landing/scripts/report-mag7.mjs): Kapitel-Leiste, Fortschritt, Diagramme zum Antippen.
   Ohne Skript bleiben die Tabellen unter jedem Diagramm sichtbar. */
(function () {
  'use strict';
  var de = function (x, d) { return Number(x).toLocaleString('de-DE', {minimumFractionDigits: d || 0, maximumFractionDigits: d || 0}); };
  var NS = 'http://www.w3.org/2000/svg';
  var el = function (tag, attrs, parent) { var e = document.createElementNS(NS, tag); for (var k in attrs) e.setAttribute(k, attrs[k]); if (parent) parent.appendChild(e); return e; };
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Fortschritt und aktives Kapitel
  var bar = document.querySelector('.mr-fortschritt i');
  var navi = document.querySelector('.mr-navi');
  if (bar) {
    var tick = false;
    window.addEventListener('scroll', function () {
      if (tick) return; tick = true;
      requestAnimationFrame(function () { var h = document.documentElement; bar.style.transform = 'scaleX(' + Math.min(1, h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)) + ')'; tick = false; });
    }, {passive: true});
  }
  if (navi && 'IntersectionObserver' in window) {
    var links = {}; navi.querySelectorAll('a').forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting || !links[e.target.id]) return;
        navi.querySelectorAll('a.an').forEach(function (a) { a.classList.remove('an'); });
        var a = links[e.target.id]; a.classList.add('an');
        var box = navi.querySelector('.w'); box.scrollTo({left: a.offsetLeft - box.clientWidth / 2 + a.offsetWidth / 2, behavior: still ? 'auto' : 'smooth'});
      });
    }, {rootMargin: '-45% 0px -50% 0px'});
    document.querySelectorAll('.mr-k[id]').forEach(function (s) { io.observe(s); });
  }

  // Balken wachsen, sobald das Diagramm ins Bild kommt.
  if ('IntersectionObserver' in window && !still) {
    var auf = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.remove('zu'); auf.unobserve(e.target); } }); }, {rootMargin: '0px 0px -12% 0px'});
    document.querySelectorAll('.mr-chart').forEach(function (c) { if (c.querySelector('.mr-sparten,.mr-quartal,.mr-kgv,.mr-saeulen-f')) { c.classList.add('zu'); auf.observe(c); } });
  }

  // Tabelle zu jedem Diagramm ein- und ausblenden.
  document.querySelectorAll('.mr-chart').forEach(function (c) {
    var t = c.querySelector('.mr-tab'); if (!t || !c.querySelector('.mr-saeulen-f,.mr-linie-f,.mr-rang-f')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'mr-tab-k'; b.textContent = 'Als Tabelle zeigen';
    b.addEventListener('click', function () { var an = c.classList.toggle('tabelle'); b.textContent = an ? 'Tabelle ausblenden' : 'Als Tabelle zeigen'; });
    t.parentNode.insertBefore(b, t);
  });

  function tabs(box, attr, fn) {
    box.querySelectorAll('[' + attr + ']').forEach(function (b) {
      b.addEventListener('click', function () {
        box.querySelectorAll('[' + attr + ']').forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        fn(b.getAttribute(attr));
      });
    });
  }

  // Säulen über die Jahre (Mrd. $)
  document.querySelectorAll('.mr-saeulen').forEach(function (c) {
    var d = JSON.parse(c.getAttribute('data-saeulen')), f = c.querySelector('.mr-saeulen-f');
    function zeichne(k) {
      var w = d.daten[k], max = Math.max.apply(null, w.map(function (v) { return Math.abs(v || 0); })) * 1.05;
      f.innerHTML = d.jahre.map(function (j, i) {
        var v = w[i]; if (v == null) return '<div><em>–</em><span style="--h:0%"></span><small>' + j + '</small></div>';
        var txt, einheit;
        if (k === 'marge') { txt = de(v * 100, Math.abs(v) < .1 ? 1 : 0) + ' %'; einheit = ''; }
        else if (k === 'eps') { txt = de(v, Math.abs(v) < 10 ? 2 : 1); einheit = ' $'; }
        else { var mrd = v / 1e9; txt = de(mrd, Math.abs(mrd) < 10 ? 1 : 0); einheit = ' Mrd. $'; }
        return '<div' + (v < 0 ? ' class="neg"' : '') + ' title="' + j + ': ' + txt + einheit + '"><em>' + txt + '</em><span style="--h:' + (Math.abs(v) / max * 100).toFixed(1) + '%"></span><small>' + (window.innerWidth < 520 ? "'" + String(j).slice(2) : j) + '</small></div>';
      }).join('');
    }
    tabs(c, 'data-reihe', zeichne); zeichne('umsatz');
  });

  // Rangliste der sieben, Kennzahl wählbar. Negative Werte links der Null-Linie.
  document.querySelectorAll('.mr-rang').forEach(function (c) {
    var D = JSON.parse(c.querySelector('.mr-rang-d').textContent), f = c.querySelector('.mr-rang-f'), e = c.querySelector('.mr-rang-e');
    function zeichne(k) {
      var reihe = D.werte[k].filter(function (x) { return x[1] != null; }).sort(function (a, b) { return b[1] - a[1]; });
      var hi = Math.max(0, reihe[0][1]), lo = Math.min(0, reihe[reihe.length - 1][1]), kappe = null;
      // Ein Ausreißer (z. B. KGV über 100) würde alle anderen Balken zu Strichen machen: Skala kappen, Wert trotzdem nennen.
      if (k === 'kgv' && reihe.length > 2 && hi > 2.5 * reihe[1][1]) { kappe = reihe[1][1] * 1.6; hi = kappe; }
      var spanne = (hi - lo) || 1, rand = f.clientWidth < 420 ? 36 : f.clientWidth < 700 ? 28 : 20, nullX = (-lo) / spanne * (100 - rand);
      var html = '';
      reihe.forEach(function (x) {
        var v = kappe ? Math.min(x[1], kappe) : x[1], l = v >= 0 ? nullX : nullX + v / spanne * (100 - rand), w = Math.abs(v) / spanne * (100 - rand);
        var lab = v >= 0 ? 'left:calc(' + (l + w) + '% + 6px)' : 'left:calc(' + l + '% - 6px);transform:translate(-100%,-50%)';
        html += '<div class="mr-rz' + (x[0] === D.meta.fokus ? ' fokus' : '') + '"><b><i style="background:' + D.meta.farben[x[0]] + '"></i>' + D.meta.namen[x[0]] + '</b><div class="bahn"><span style="left:' + l + '%;width:' + Math.max(w, .6) + '%;background:' + D.meta.farben[x[0]] + (kappe && x[1] > kappe ? ';border-radius:5px 0 0 5px;-webkit-mask:linear-gradient(90deg,#000 88%,transparent)' : '') + '"></span><em style="' + lab + '">' + x[2] + (kappe && x[1] > kappe ? ' ›' : '') + '</em></div></div>';
      });
      f.innerHTML = html;
      var bahn = f.querySelector('.bahn');
      if (bahn) {
        var x0 = bahn.offsetLeft, bw = bahn.offsetWidth;
        if (lo < 0) { var n = document.createElement('div'); n.className = 'null'; n.style.left = (x0 + nullX / 100 * bw) + 'px'; f.appendChild(n); }
        if (k === 'kgv' && D.meta.median.kgv) { var m = document.createElement('div'); m.className = 'med'; m.style.left = (x0 + (nullX + D.meta.median.kgv / spanne * (100 - rand)) / 100 * bw) + 'px'; m.innerHTML = '<i>Markt-Median ' + de(D.meta.median.kgv, 1) + '</i>'; f.appendChild(m); }
      }
      e.textContent = D.meta.erklaer[k] || '';
    }
    tabs(c, 'data-kz', zeichne); zeichne(c.getAttribute('data-start'));
    var t; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { var a = c.querySelector('[data-kz][aria-selected="true"]'); zeichne(a ? a.getAttribute('data-kz') : c.getAttribute('data-start')); }, 150); });
  });

  // Kurslinien als Index (Start = 100)
  var MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  document.querySelectorAll('.mr-linie').forEach(function (c) {
    var S = JSON.parse(c.querySelector('.mr-serien').textContent), f = c.querySelector('.mr-linie-f');
    var an = c.getAttribute('data-an').split(','), zeit = 'j1';
    var tip = document.createElement('div'); tip.className = 'mr-tip'; f.appendChild(tip);
    var aktuell = null;
    function zeichne() {
      f.querySelectorAll('svg').forEach(function (s) { s.remove(); });
      var W = f.clientWidth, H = f.clientHeight, L = 40, R = W < 560 ? 84 : 104, T = 12, B = 26;
      var reihen = an.filter(function (t) { return S[t]; }).map(function (t) { return {t: t, s: S[t], p: S[t][zeit]}; });
      if (!reihen.length) { aktuell = null; return; }
      // Gemeinsame Zeitachse: Datum als Zahl.
      var ms = function (d) { return Date.parse(d + 'T00:00:00Z'); };
      var x0 = Infinity, x1 = -Infinity, y0 = 100, y1 = 100;
      reihen.forEach(function (r) { x0 = Math.min(x0, ms(r.p[0][0])); x1 = Math.max(x1, ms(r.p[r.p.length - 1][0])); r.p.forEach(function (q) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }); });
      var log = y1 / y0 > 8; // lange Zeiträume mit großem Anstieg: logarithmische Achse, sonst wäre der Anfang flach.
      var fy = log ? function (v) { return Math.log(v); } : function (v) { return v; };
      var a = fy(y0) - (fy(y1) - fy(y0)) * .04, b = fy(y1) + (fy(y1) - fy(y0)) * .06;
      var X = function (d) { return L + (ms(d) - x0) / (x1 - x0) * (W - L - R); }, Y = function (v) { return T + (b - fy(v)) / (b - a) * (H - T - B); };
      var svg = el('svg', {viewBox: '0 0 ' + W + ' ' + H, 'aria-hidden': 'true'}, null);
      var g = el('g', {'class': 'gitter'}, svg);
      var stufen = log ? [25, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000] : (function () { var s = [], st = 10, sp = y1 - y0; [10, 20, 25, 50, 100, 200, 250, 500, 1000].some(function (x) { st = x; return sp / x <= 6; }); for (var v = Math.ceil(y0 / st) * st; v <= y1; v += st) s.push(v); return s; })();
      stufen.filter(function (v) { return fy(v) >= a && fy(v) <= b; }).forEach(function (v) {
        el('line', {x1: L, x2: W - R, y1: Y(v), y2: Y(v)}, g); var t = el('text', {x: L - 6, y: Y(v) + 4, 'text-anchor': 'end'}, g); t.textContent = de(v);
      });
      el('line', {'class': 'basis', x1: L, x2: W - R, y1: Y(100), y2: Y(100)}, svg);
      var ax = el('g', {'class': 'achse'}, svg), span = (x1 - x0) / 864e5, schritt = span > 2000 ? 2 : span > 900 ? 1 : 0;
      var d0 = new Date(x0), d1 = new Date(x1);
      if (schritt) { for (var j = d0.getUTCFullYear() + 1; j <= d1.getUTCFullYear(); j += schritt) { var tx = el('text', {x: X(j + '-01-01'), y: H - 6, 'text-anchor': 'middle'}, ax); tx.textContent = j; } }
      else { for (var m = 0; m < 13; m += (W < 560 ? 3 : 2)) { var dd = new Date(Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + m + 1, 1)); if (dd.getTime() > x1) break; var t2 = el('text', {x: X(dd.toISOString().slice(0, 10)), y: H - 6, 'text-anchor': 'middle'}, ax); t2.textContent = MON[dd.getUTCMonth()] + (dd.getUTCMonth() === 0 ? ' ' + String(dd.getUTCFullYear()).slice(2) : ''); } }
      reihen.forEach(function (r) { el('path', {'class': 'l', d: r.p.map(function (q, i) { return (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1); }).join(''), stroke: r.s.farbe}, svg); });
      // Endbeschriftung, gegen Überlappung auseinandergeschoben.
      var enden = reihen.map(function (r) { var q = r.p[r.p.length - 1]; return {r: r, y: Y(q[1]), v: q[1]}; }).sort(function (p, q) { return p.y - q.y; });
      for (var i = 1; i < enden.length; i++) if (enden[i].y - enden[i - 1].y < 15) enden[i].y = enden[i - 1].y + 15;
      var eg = el('g', {'class': 'ende'}, svg);
      enden.forEach(function (e) { el('circle', {cx: W - R, cy: Y(e.v), r: 4, fill: e.r.s.farbe}, eg); var t = el('text', {x: W - R + 8, y: e.y + 4}, eg); t.textContent = (W < 560 ? e.r.t : e.r.s.name) + ' ' + de(e.v); });
      var kreuz = el('line', {'class': 'kreuz', y1: T, y2: H - B, x1: -10, x2: -10}, svg);
      var punkte = el('g', {}, svg);
      f.insertBefore(svg, tip);
      aktuell = {reihen: reihen, X: X, Y: Y, L: L, R: R, W: W, kreuz: kreuz, punkte: punkte, ms: ms, x0: x0, x1: x1};
    }
    function zeige(ev) {
      if (!aktuell) return;
      var box = f.getBoundingClientRect(), px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - box.left;
      var A = aktuell; if (px < A.L || px > A.W - A.R) { verstecke(); return; }
      var ziel = A.x0 + (px - A.L) / (A.W - A.L - A.R) * (A.x1 - A.x0), datum = null, zeilen = [];
      A.punkte.innerHTML = '';
      A.reihen.forEach(function (r) {
        var best = null; r.p.forEach(function (q) { if (!best || Math.abs(A.ms(q[0]) - ziel) < Math.abs(A.ms(best[0]) - ziel)) best = q; });
        datum = datum || best[0]; el('circle', {cx: A.X(best[0]), cy: A.Y(best[1]), r: 4.5, fill: r.s.farbe}, A.punkte);
        zeilen.push([best[1], '<div><i style="background:' + r.s.farbe + '"></i>' + r.s.name + ': ' + de(best[1]) + '</div>']);
      });
      zeilen.sort(function (p, q) { return q[0] - p[0]; });
      A.kreuz.setAttribute('x1', A.X(datum)); A.kreuz.setAttribute('x2', A.X(datum));
      tip.innerHTML = '<b>' + datum.split('-').reverse().join('.') + ' · Start = 100</b>' + zeilen.map(function (z) { return z[1]; }).join('');
      tip.classList.add('an');
      var tw = tip.offsetWidth, x = A.X(datum) + 14; if (x + tw > A.W) x = A.X(datum) - tw - 14;
      tip.style.left = Math.max(0, x) + 'px'; tip.style.top = '8px';
    }
    function verstecke() { tip.classList.remove('an'); if (aktuell) { aktuell.kreuz.setAttribute('x1', -10); aktuell.kreuz.setAttribute('x2', -10); aktuell.punkte.innerHTML = ''; } }
    f.addEventListener('pointermove', zeige); f.addEventListener('pointerdown', zeige); f.addEventListener('pointerleave', verstecke);
    f.addEventListener('touchmove', zeige, {passive: true}); f.addEventListener('touchend', function () { setTimeout(verstecke, 1600); });
    tabs(c.querySelector('.mr-zeit'), 'data-zeit', function (z) { zeit = z; verstecke(); zeichne(); });
    c.querySelectorAll('[data-firma]').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-firma'), i = an.indexOf(t);
        if (i >= 0) { if (an.length === 1) return; an.splice(i, 1); } else an.push(t);
        b.setAttribute('aria-pressed', i >= 0 ? 'false' : 'true'); verstecke(); zeichne();
      });
    });
    zeichne();
    var t; window.addEventListener('resize', function () { clearTimeout(t); t = setTimeout(zeichne, 150); });
  });

  // Produkt-Reiter
  document.querySelectorAll('.mr-tabs').forEach(function (t) {
    var knoepfe = t.querySelectorAll('[role="tab"]'), felder = t.querySelectorAll('[role="tabpanel"]');
    t.classList.add('an');
    function zeige(i) { knoepfe.forEach(function (b, j) { b.setAttribute('aria-selected', i === j ? 'true' : 'false'); b.tabIndex = i === j ? 0 : -1; }); felder.forEach(function (f, j) { f.hidden = i !== j; }); }
    knoepfe.forEach(function (b, i) {
      b.addEventListener('click', function () { zeige(i); });
      b.addEventListener('keydown', function (e) { var n = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (n) { var z = (i + n + knoepfe.length) % knoepfe.length; zeige(z); knoepfe[z].focus(); } });
    });
    zeige(0);
  });

  // Wusstest-du-Karten
  document.querySelectorAll('.mr-karte').forEach(function (k) { k.addEventListener('click', function () { k.setAttribute('aria-pressed', k.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'); }); });

  // Bildergalerie: Wischen oder Pfeile
  document.querySelectorAll('.mr-galerie').forEach(function (g) {
    var l = g.querySelector('.mr-gal-l');
    g.querySelectorAll('[data-g]').forEach(function (b) { b.addEventListener('click', function () { l.scrollBy({left: Number(b.getAttribute('data-g')) * l.clientWidth * .85, behavior: still ? 'auto' : 'smooth'}); }); });
  });

  // Zeitreise-Rechner
  document.querySelectorAll('.mr-rechner').forEach(function (c) {
    var S = JSON.parse(c.querySelector('.mr-r-d').textContent), t = c.getAttribute('data-start'), betrag = 1000;
    var sl = c.querySelector('.mr-r-slider'), dat = c.querySelector('.mr-r-datum'), wert = c.querySelector('.mr-r-wert'), fak = c.querySelector('.mr-r-faktor'), sp = c.querySelector('.mr-r-spark');
    function rechne() {
      var p = S[t].p, i = Math.min(p.length - 2, Math.round(sl.value / 100 * (p.length - 2))), start = p[i], ende = p[p.length - 1];
      var x = ende[1] / start[1], jahre = (Date.parse(ende[0]) - Date.parse(start[0])) / 31557600000;
      dat.textContent = start[0].split('-').reverse().join('.');
      wert.textContent = de(betrag * x, betrag * x < 100 ? 2 : 0) + ' $';
      wert.className = 'mr-r-wert' + (x < 1 ? ' minus' : '');
      fak.textContent = (x >= 1 ? '+' : '−') + de(Math.abs(x - 1) * 100, 0) + ' %' + (jahre >= 1 ? ' · im Schnitt ' + (x >= 1 ? '+' : '−') + de(Math.abs(Math.pow(x, 1 / jahre) - 1) * 100, 1) + ' % pro Jahr' : '') + ' · ' + S[t].name;
      var W = sp.clientWidth || 600, H = 70, teil = p.slice(i), lo = Infinity, hi = -Infinity;
      teil.forEach(function (q) { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); });
      var d = teil.map(function (q, j) { return (j ? 'L' : 'M') + (j / Math.max(1, teil.length - 1) * W).toFixed(1) + ' ' + (H - 4 - (q[1] - lo) / ((hi - lo) || 1) * (H - 8)).toFixed(1); }).join('');
      sp.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><path d="' + d + '" fill="none" stroke="' + S[t].farbe + '" stroke-width="2.2" vector-effect="non-scaling-stroke"/></svg>';
    }
    sl.addEventListener('input', rechne);
    c.querySelectorAll('[data-rb]').forEach(function (b) { b.addEventListener('click', function () { betrag = Number(b.getAttribute('data-rb')); c.querySelectorAll('[data-rb]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); }); rechne(); }); });
    var fb = c.querySelector('.mr-r-firma'); if (fb) tabs(fb, 'data-rf', function (x) { t = x; rechne(); });
    rechne();
  });
})();
