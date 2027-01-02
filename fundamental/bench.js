/* Fundamental – Chart-Baukasten, Ansicht #/baukasten/chart?f=…&k=… (docs/FUNDAMENTAL.md, „Chart-Baukasten“).
 * Zeichnet, was engine/bench.js liefert; lädt erst, wenn die Ansicht geöffnet wird (app.js#benchView). Der Player der Story
 * ist der des Unternehmens-Reels (aktie/reel.js); er lädt erst beim Start der Story. */
(function (global) {
  'use strict';
  /* Auf Englisch trifft die Suche auch die Übersetzung (assets/vu-lang.js). */
  function beide(s) { var L = window.VULang; return L && L.also ? L.also(s) : s; }
  var B = global.VUFundamental.Bench, C = global.VUFundamental.Catalog, UI = global.VUUI, DEFS = B.DEFS, esc = B.esc, DAY = B.DAY;
  var KEY = 'vu-baukasten-v1', MAX_SAVED = 24, LAST = null;
  var PATHS = { x: 'M6 6l12 12M18 6 6 18', plus: 'M12 5v14M5 12h14', up: 'M12 19V5M6 11l6-6 6 6', share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7', play: 'M7 4v16l13-8z' };
  function ic(n) { return '<svg class="bk-i" viewBox="0 0 24 24" aria-hidden="true"><path d="' + PATHS[n] + '"/></svg>'; }
  function saved() { try { var a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter(function (x) { return x && typeof x.n === 'string' && B.parse(x.q); }).slice(0, MAX_SAVED) : []; } catch (e) { return []; } }
  function store(a) { try { localStorage.setItem(KEY, JSON.stringify(a.slice(0, MAX_SAVED))); return true; } catch (e) { return false; } }
  function dat(t) { return new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }); }
  function short(k, v, sym) { return k === 'money' ? B.de(v / 1e9, Math.abs(v) < 995e7 ? 1 : 0) : k === 'pct' || k === 'growth' ? B.de(v * 100, 0) + ' %' : k === 'price' ? B.de(v, 0) + ' $' : B.de(v, k === 'x' && Math.abs(v) < 10 ? 1 : 0); }
  function axis(k, v) { return k === 'money' ? B.de(v / 1e9, v && Math.abs(v) < 1e10 && v % 1e9 ? (Math.abs(v) < 1e8 ? 2 : 1) : 0) : k === 'pct' || k === 'growth' ? B.de(v * 100, 0) + ' %' : B.de(v, v && Math.abs(v) < 10 && v % 1 ? 1 : 0); }

  /* H: Bausteine aus app.js {el, frag, put, sheet, pickFirm, loadFirm, loadStyle, loadScript, main}. */
  function view(host, start, H) {
    var S = start || B.parse(LAST || B.TEMPLATES[0].q), D = {}, M = null, hits = [], sel = null, alive = function () { return host.isConnected; };
    host.innerHTML = '<div class="bk"><svg class="bk-defs" aria-hidden="true"><defs><pattern id="bk-hat" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="7" height="7" fill="var(--bk-card)"/><rect width="2.6" height="7" fill="var(--bk-ink)"/></pattern></defs></svg>' +
      '<div class="bk-hd"><div><p class="bk-kick">Chart-Baukasten</p><h1 data-bk="title"></h1></div><button type="button" class="bk-pl" data-share aria-label="Chart teilen">' + ic('share') + '<span>Teilen</span></button></div>' +
      '<div class="bk-firms" data-bk="firms"></div><div class="bk-duo" data-bk="duo"></div>' +
      '<div class="bk-sh"><h2>Kennzahlen</h2><span>bis zu vier</span></div><div class="bk-pills" data-bk="mets"></div><div class="bk-ctl" data-bk="ctl"></div>' +
      '<div class="bk-charts" data-bk="charts"></div><p class="bk-note" data-bk="note"></p><details class="bk-card bk-det"><summary>Alle Werte als Tabelle</summary><div class="bk-scroll" data-bk="table"></div></details>' +
      '<div class="bk-sh"><h2>Meine Charts</h2><span>auf diesem Gerät</span></div><div class="bk-rail" data-bk="mine"></div><div class="bk-sh"><h2>Vorlagen</h2><span>Antippen zum Öffnen</span></div><div class="bk-rail" data-bk="tpl"></div>' +
      '<p class="bk-foot">Geschäftszahlen aus den Pflichtmeldungen der Unternehmen (SEC). Kurse: Wochenschluss, um Splits bereinigt, ohne Dividenden. Bewertung je Jahresbericht zum ersten Wochenschluss nach der Veröffentlichung. Keine Anlageempfehlung.</p></div>';
    function $(n) { return host.querySelector('[data-bk="' + n + '"]'); }
    var charts = $('charts');
    function nm(t) { return esc(M.name(t)); }

    /* ---------------------------------------------------------- Farben: ein Platz je Aktie; eine Aktie allein ist schwarz, der letzte Wert neongrün. */
    var COL = ['var(--bk-lime)', 'var(--bk-ink)', 'var(--bk-c2)', 'url(#bk-hat)'], LINE = ['var(--bk-lime)', 'var(--bk-ink)', 'var(--bk-c2)', 'var(--bk-card)'];
    function slot(c) { return M.solo ? 1 : c; }
    function line(dd, c, w, dash) {
      c = slot(c); var a = ' d="' + dd + '" fill="none" stroke-linejoin="round" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + dash + '"' : '');
      return (c === 0 || c === 3 ? '<path' + a + ' stroke="' + (c ? 'var(--bk-ink)' : 'var(--bk-case)') + '" stroke-width="' + (w + 2.4) + '"/>' : '') + '<path' + a + ' stroke="' + LINE[c] + '" stroke-width="' + w + '"/>';
    }
    function tags(list, x, lo, hi) {
      list.sort(function (a, b) { return a.y - b.y; });
      for (var i = 1; i < list.length; i++) list[i].y = Math.max(list[i].y, list[i - 1].y + 21);
      for (i = list.length - 1; i >= 0; i--) list[i].y = Math.min(list[i].y, i === list.length - 1 ? hi : list[i + 1].y - 21);
      return list.map(function (t) {
        var w = t.s.length * 6.9 + 13, c = M.solo ? 0 : t.c;
        return '<rect x="' + x + '" y="' + (t.y - 9.5) + '" width="' + w + '" height="19" rx="9.5" fill="' + (c === 3 ? 'var(--bk-bg)' : COL[c]) + '"' + (c === 3 ? ' stroke="var(--bk-ink)" stroke-width="1.5"' : '') + '/><text class="bk-tg" x="' + (x + w / 2) + '" y="' + (t.y + 4) + '" text-anchor="middle" style="fill:' + (c === 1 ? 'var(--bk-inv)' : c === 3 ? 'var(--bk-ink)' : '#000') + '">' + t.s + '</text>';
      }).join('');
    }
    function xaxis(X, y, W) {
      var o = '', d0 = new Date(M.x0), a;
      if (M.per === 'a') { var y0 = d0.getUTCFullYear(), y1 = new Date(M.x1).getUTCFullYear() - 1, st = Math.ceil((y1 - y0 + 1) / ((W - 90) / 46)); for (a = y0; a <= y1; a++) if ((y1 - a) % st === 0) o += '<text x="' + X(Date.UTC(a, 6, 1)) + '" y="' + y + '" text-anchor="middle">' + a + '</text>'; }
      else for (a = M.x0; a < M.x1; a = B.bucketAt(a, 'q').b) { var i = Math.round((a - M.x0) / (91 * DAY)); if (W > 620 || i % 2 === 0) o += '<text x="' + X(a + 45 * DAY) + '" y="' + y + '" text-anchor="middle">' + B.bucketLabel(a, 'q').replace(/ \d\d(\d\d)$/, ' ’$1') + '</text>'; }
      return o;
    }
    function legend() { return M.solo ? '' : '<div class="bk-lg">' + S.f.map(function (f) { return '<span><i class="bk-k' + f[1] + '"></i>' + nm(f[0]) + '</span>'; }).join('') + '</div>'; }
    function gap() { return (M.per === 'a' ? 550 : 140) * DAY; }
    function frame(W, H0) { var l = 4, r = W < 620 ? 60 : 76; return { l: l, r: r, X: function (t) { return l + (t - M.x0) / (M.x1 - M.x0) * (W - l - r); }, W: W, H: H0 }; }
    function open(G, label, top, ph, o) { return '<svg class="bk-c" height="' + G.H + '" viewBox="0 0 ' + G.W + ' ' + G.H + '" tabindex="0" role="img" aria-label="' + esc(label) + ' Pfeiltasten zum Ablesen, Werte auch in der Tabelle."><rect class="bk-hl" y="' + (top - 8) + '" height="' + (ph + 8) + '" rx="10" opacity="0"/>' + o + '</svg>'; }

    function panel(p, i, W) {
      var m = p.m, def = DEFS[m], isPx = m === 'price', sm = W < 620, R, H0, G, X, top = 16, ph;
      var pr = isPx || p.px ? M.prices() : null, se = isPx ? pr.s : M.series(m), px = p.px && !isPx && pr.s.length > 0, k = isPx ? pr.k : def.k, miss = S.f.filter(function (f) { return !se.some(function (s) { return s.t === f[0]; }); }).map(function (f) { return M.name(f[0]); });
      H0 = se.length ? Math.round((S.p.length === 1 ? 430 : i === 0 ? 350 : S.p.length > 2 ? 220 : 260) * (sm ? .82 : 1)) : 110; G = frame(W, H0); X = G.X; ph = H0 - top - 28; R = W - G.r + 10;
      var o = '<defs><linearGradient id="bk-g' + i + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".62"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs>', warn = '', tg = [], tl = [];
      function area(dd, q) { return '<path d="' + dd + 'L' + X(q[q.length - 1].x) + ' ' + (top + ph) + 'L' + X(q[0].x) + ' ' + (top + ph) + 'Z" fill="url(#bk-g' + i + ')"/>'; }
      function lbl(x, y, t) { return '<text class="bk-v" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" text-anchor="middle">' + t + '</text>'; }
      if (se.length) {
        var neg = se.some(function (s) { return s.p.some(function (q) { return q.v < 0; }); }), bars = p.f !== 'line' && B.canBar(m), st = p.f === 'stack' && !neg && se.length > 1, cap = null, tot = {}, cnt = {};
        var vs = se.reduce(function (a, s) { return a.concat(s.p.map(function (q) { return q.v; })); }, []);
        if (p.f === 'stack' && neg && se.length > 1) warn = 'nicht stapelbar wegen negativer Werte';
        if (st) { se.forEach(function (s) { s.p.forEach(function (q) { tot[q.b.a] = (tot[q.b.a] || 0) + q.v; cnt[q.b.a] = (cnt[q.b.a] || 0) + 1; }); }); vs = Object.keys(tot).map(function (a) { return tot[a]; }); }
        if (def.k === 'x' && vs.length > 5) { var so = vs.slice().sort(function (a, b) { return a - b; })[Math.floor(vs.length * .8)]; if (so > 0 && Math.max.apply(null, vs) > so * 2) cap = so * 1.5; }
        var mh = px && bars ? ph * .66 : ph, mt = top + ph - mh, sc = B.scale(cap ? vs.map(function (v) { return Math.min(v, cap); }) : vs, mh, mt, { zero: bars || def.k === 'x' || def.k === 'money', log: isPx }), Y = function (v) { return sc.y(cap ? Math.min(v, cap) : v); };
        sc.t.forEach(function (t) { if (t === 0 || !bars) o += '<line x1="' + G.l + '" x2="' + (W - G.r) + '" y1="' + sc.y(t) + '" y2="' + sc.y(t) + '" stroke="var(--bk-hair)"' + (t === 0 ? '' : ' stroke-dasharray="2 5"') + '/>'; tl.push([sc.y(t), axis(k, t)]); });
        if (px) {
          var s2 = B.scale(pr.s.reduce(function (a, s) { return a.concat(s.p.map(function (q) { return q.v; })); }, []), bars ? ph * .62 : ph, top, { log: true });
          pr.s.slice().sort(function (a, b) { return b.c - a.c; }).forEach(function (s) { var dd = B.path(s.p, X, s2.y); o += pr.s.length === 1 ? area(dd, s.p) + (bars ? line(dd, s.c, 1.6) : '') : line(dd, s.c, 1.5); });
        }
        if (bars) {
          var n = S.f.length, acc = {}, lastB = Math.max.apply(null, se[0].p.map(function (q) { return q.b.a; }));
          se.forEach(function (s) {
            var j = S.f.map(function (f) { return f[0]; }).indexOf(s.t);
            s.p.forEach(function (q) {
              var wide = st || n === 1, bw = Math.min((X(q.b.b) - X(q.b.a)) * (wide ? .66 : .86), wide ? 84 : 190), w = wide ? bw : Math.max(1.2, bw / n - (bw / n > 12 ? 3 : 1)), x = X((q.b.a + q.b.b) / 2) - bw / 2 + (st ? 0 : j * bw / n + (n > 1 ? 1 : 0));
              var b0 = st ? acc[q.b.a] || 0 : 0, ya = sc.y(b0 + q.v), yb = sc.y(b0), h = Math.max(2, Math.abs(ya - yb) - (st ? 2.5 : 0)), y = Math.min(ya, yb), hot = M.solo && q.b.a === lastB, c = slot(s.c), tx = short(def.k, q.v);
              acc[q.b.a] = b0 + q.v;
              o += '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" rx="' + Math.min(6, w / 4, h / 2).toFixed(1) + '" fill="' + (hot ? COL[0] : COL[c]) + '"' + (hot ? ' stroke="var(--bk-case)" stroke-width="1.5"' : c === 3 ? ' stroke="var(--bk-ink)" stroke-width="1.5"' : '') + '/>';
              if (st) { if (h > 17 && w > 24) o += (c === 3 ? '<rect x="' + (x + w / 2 - tx.length * 3.7 - 6) + '" y="' + (y + h / 2 - 9) + '" width="' + (tx.length * 7.4 + 12) + '" height="18" rx="9" fill="var(--bk-card)"/>' : '') + '<text class="bk-tg" x="' + (x + w / 2) + '" y="' + (y + h / 2 + 4) + '" text-anchor="middle" style="fill:' + (c === 1 ? 'var(--bk-inv)' : c === 3 ? 'var(--bk-ink)' : '#000') + '">' + tx + '</text>'; }
              else if (w >= tx.length * 6.7 - 1) o += lbl(x + w / 2, q.v < 0 ? y + h + 14 : y - 6, tx);
            });
          });
          if (st) Object.keys(tot).forEach(function (a) { if (cnt[a] === S.f.length) o += lbl(X((+a + B.bucketAt(+a, M.per).b) / 2), sc.y(tot[a]) - 8, short(def.k, tot[a])); });
        } else {
          var used = [];
          se.slice().sort(function (a, b) { return b.c - a.c; }).forEach(function (s) { var dd = B.path(s.p, X, Y, isPx ? 0 : gap()); if (isPx && M.solo) o += area(dd, s.p); o += line(dd, s.c, isPx ? 2 : 3.2); });
          se.forEach(function (s) {
            var z = s.p[s.p.length - 1], c = slot(s.c);
            if (!isPx) s.p.forEach(function (q, x) { var out = cap && q.v > cap; if (out || (M.solo && x < s.p.length - 1)) { var lx = X(q.x), ly = Y(q.v) - (M.solo ? 12 : 9); if (!used.some(function (u) { return Math.abs(u[0] - lx) < 36 && Math.abs(u[1] - ly) < 14; })) { used.push([lx, ly]); o += lbl(lx, ly, (out ? '↑ ' : '') + short(def.k, q.v)); } } });
            o += '<circle cx="' + X(z.x) + '" cy="' + Y(z.v) + '" r="5.5" fill="' + (M.solo ? COL[0] : LINE[c]) + '" stroke="var(--bk-ink)" stroke-width="2.4"/>'; tg.push({ y: Y(z.v), c: s.c, s: short(k, z.v) });
          });
          o += tags(tg, R - 5, top + 8, top + ph - 8);
        }
        tl.forEach(function (t) { if (!tg.some(function (g) { return Math.abs(g.y - t[0]) < 17; })) o += '<text x="' + R + '" y="' + (t[0] + 4) + '">' + t[1] + '</text>'; });
      } else o += '<text x="' + (W - G.r) / 2 + '" y="' + H0 / 2 + '" text-anchor="middle">' + (M.per === 'q' && !isPx && !def.q ? (def.snap ? 'Bewertung gibt es nur je Jahresbericht.' : 'Diese Kennzahl gibt es nur je Jahr.') : 'Keine Werte in diesem Zeitraum.') + '</text>';
      o += xaxis(X, H0 - 5, W); hits.push({ G: G, m: m, px: px });
      var sub = [isPx ? (k === 'ix' ? 'Start = 100, logarithmisch' : 'in Dollar, logarithmisch') : def.k === 'money' ? 'in Mrd. ' + M.sym : def.k === 'x' ? '' : 'in Prozent', def.snap ? 'nach jedem Jahresbericht' : isPx ? '' : M.per === 'q' ? 'je Quartal' : 'je Geschäftsjahr', px ? (pr.s.length === 1 ? 'Fläche: Aktienkurs' : 'dünne Linien: Kurs, Start = 100') : '', se.length && miss.length ? 'ohne ' + miss.join(', ') : '', warn].filter(Boolean).join(' · ');
      function b(a, t, on, c) { return '<button type="button"' + (c ? ' class="' + c + '"' : '') + ' data-a="' + a + '" data-i="' + i + '" aria-pressed="' + !!on + '">' + t + '</button>'; }
      return '<section class="bk-card bk-pn"><div class="bk-pt"><div><h3>' + esc(def.l) + '</h3><small>' + esc(sub) + '</small>' + legend() + '</div><div class="bk-sw" role="group" aria-label="Darstellung ' + esc(def.l) + '">' + (B.canBar(m) ? b('bar', 'Balken', p.f === 'bar') + (B.canStack(m) && !M.solo ? b('stack', 'Gestapelt', p.f === 'stack') : '') + b('line', 'Linie', p.f === 'line') : '') + (isPx ? '' : b('px', '+ Kurs', p.px, 'bk-px')) +
        (i ? '<button type="button" class="bk-up" data-a="up" data-i="' + i + '" aria-label="' + esc(def.l) + ' nach oben">' + ic('up') + '</button>' : '') + '</div></div>' + open(G, def.l + ': ' + B.und(S.f.map(function (f) { return M.name(f[0]); })) + '.', top, ph, o) + '</section>';
    }

    var DASH = ['', '8 6', '2 6', '14 5 2 5', '1 7'];
    function single(W) {
      var ix = M.indexed(), H0 = W < 620 ? 380 : 520, G = frame(W, H0), top = 18, ph = H0 - 48, X = G.X;
      if (!ix || !ix.series.length) { single.note = ''; hits.push({ G: G, m: S.p[0].m }); return '<section class="bk-card bk-pn"><h3>Kein gemeinsames Startjahr</h3><p class="bk-note">Dafür müssen alle Zahlen im selben Zeitraum positiv sein. Bitte Zeitraum oder Auswahl ändern oder „Je Kennzahl“ nutzen.</p></section>'; }
      var sc = B.scale(ix.series.reduce(function (a, s) { return a.concat(s.p.map(function (q) { return q.v; })); }, []), ph, top, { log: true }), o = '', tg = [];
      sc.t.forEach(function (t) { o += '<line x1="4" x2="' + (W - G.r) + '" y1="' + sc.y(t) + '" y2="' + sc.y(t) + '" stroke="var(--bk-hair)" stroke-dasharray="2 5"/>'; });
      ix.series.slice().sort(function (a, b) { return (a.m === 'price' ? 0 : 1) - (b.m === 'price' ? 0 : 1); }).forEach(function (s) { var P = s.m === 'price'; o += line(B.path(s.p, X, sc.y, P ? 0 : gap()), s.c, P ? 1.3 : 3, P ? '' : DASH[ix.use.indexOf(s.m)]); if (s.m === ix.use[0]) { var l = s.p[s.p.length - 1]; tg.push({ y: sc.y(l.v), c: s.c, s: B.de(l.v, 0) }); } });
      o += tags(tg, W - G.r + 5, top + 8, top + ph - 8); sc.t.forEach(function (t) { if (!tg.some(function (g) { return Math.abs(g.y - sc.y(t)) < 17; })) o += '<text x="' + (W - G.r + 10) + '" y="' + (sc.y(t) + 4) + '">' + B.de(t, 0) + '</text>'; }); o += xaxis(X, H0 - 6, W);
      hits.push({ G: G, m: ix.use[0], px: true });
      single.note = 'Jede Linie startet ' + ix.base + ' bei 100, dem ersten Zeitraum mit positiven Werten für alle. Bewertungen starten bei ihrem ersten Wert danach. Schilder rechts: ' + DEFS[ix.use[0]].l + '.' + (ix.off.length ? ' Nicht im Schaubild: ' + ix.off.map(function (m) { return DEFS[m].l; }).join(', ') + '.' : '');
      return '<section class="bk-card bk-pn"><div class="bk-pt"><div><h3>Alles in einem Schaubild</h3><small>Start = 100 · logarithmisch</small>' + legend() + '</div><div class="bk-lg">' + ix.use.map(function (m, j) { return '<span><svg width="34" height="8" aria-hidden="true"><line x1="2" x2="32" y1="4" y2="4" stroke="var(--bk-ink)" stroke-linecap="round" stroke-width="' + (m === 'price' ? 1.3 : 3) + '" stroke-dasharray="' + (m === 'price' ? '' : DASH[j]) + '"/></svg>' + esc(DEFS[m].l) + '</span>'; }).join('') + '</div></div>' + open(G, 'Alle Kennzahlen, Start 100.', top, ph, o) + '</section>';
    }

    /* ---------------------------------------------------------- Ablesen */
    function tip(i, x) {
      var h = hits[i], svgs = charts.querySelectorAll('svg.bk-c'); if (!h || !svgs[i]) return;
      var b = B.bucketAt(Math.max(M.x0, Math.min(M.x1 - DAY, x)), M.per); sel = b.a;
      [].forEach.call(svgs, function (s, j) { var r = s.querySelector('.bk-hl'), g = hits[j].G; r.setAttribute('x', g.X(b.a)); r.setAttribute('width', g.X(b.b) - g.X(b.a)); r.setAttribute('opacity', '.07'); });
      var want = (h.G.W < 620 ? [h.m].concat(h.px ? ['price'] : []) : S.p.map(function (p) { return p.m; }).concat('price')), ms = want.filter(function (m, k) { return want.indexOf(m) === k; }), el = charts.querySelector('.bk-tip');
      if (!el) { el = document.createElement('div'); el.className = 'bk-tip'; el.setAttribute('role', 'status'); charts.append(el); }
      el.innerHTML = '<table><tr><th>' + B.bucketLabel(b.a, M.per) + '</th>' + ms.map(function (m) { return '<th>' + esc(DEFS[m].l) + '</th>'; }).join('') + '</tr>' + S.f.map(function (f) { return '<tr><td>' + nm(f[0]) + '</td>' + ms.map(function (m) { var r = M.at(f[0], m, b); return '<td>' + (r ? M.fmt(DEFS[m].k, r.v) : '–') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
      var c = charts.getBoundingClientRect(), r = svgs[i].getBoundingClientRect(), cx = r.left - c.left + h.G.X((b.a + b.b) / 2), half = (h.G.X(b.b) - h.G.X(b.a)) / 2 + 8, w = el.offsetWidth, L = cx + half; if (L + w > c.width) L = cx - half - w;
      el.style.left = Math.max(4, Math.min(c.width - w - 4, L)) + 'px'; el.style.top = (r.top - c.top + 6) + 'px';
    }
    function untip() { var t = charts.querySelector('.bk-tip'); if (t) t.remove(); [].forEach.call(charts.querySelectorAll('.bk-hl'), function (r) { r.setAttribute('opacity', '0'); }); }
    function move(e) { var s = e.target.closest('svg.bk-c'); if (!s) { if (e.pointerType === 'mouse') untip(); return; } var i = [].indexOf.call(charts.querySelectorAll('svg.bk-c'), s), h = hits[i], r = s.getBoundingClientRect(); if (h) tip(i, M.x0 + ((e.clientX - r.left) * h.G.W / r.width - h.G.l) / (h.G.W - h.G.l - h.G.r) * (M.x1 - M.x0)); }
    charts.addEventListener('pointermove', move); charts.addEventListener('pointerdown', move); charts.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') untip(); });
    charts.addEventListener('focusout', untip);
    charts.addEventListener('keydown', function (e) {
      var s = e.target.closest('svg.bk-c'); if (!s || !/^(ArrowLeft|ArrowRight|Escape)$/.test(e.key)) return; e.preventDefault(); if (e.key === 'Escape') return untip();
      var on = charts.querySelector('.bk-tip'), x = !on || sel === null ? M.x1 - DAY : e.key === 'ArrowLeft' ? sel - DAY : B.bucketAt(sel, M.per).b + DAY; tip([].indexOf.call(charts.querySelectorAll('svg.bk-c'), s), x);
    });

    /* ---------------------------------------------------------- Seite */
    function firmCard(f) {
      var t = f[0], c = f[1], m = S.p[0].m, k = DEFS[m].k, p = M.pts(t, m), l = p[p.length - 1], q = p.filter(function (z) { return z.v > 0; })[0], lab = function (z) { return z.b && !DEFS[m].snap ? B.bucketLabel(z.b.a, M.per) : String(new Date(z.x).getUTCFullYear()); }, ch = '', ft, yr = l && q ? (l.x - q.x) / (365.25 * DAY) : 0;
      if (l) {
        ft = esc(DEFS[m].l) + ' ' + (m === 'price' ? dat(l.x) : lab(l));
        if ((k === 'money' || k === 'price') && l.v > 0 && yr >= .9) { var pa = yr >= 1.5 && M.per === 'a', g = pa ? Math.pow(l.v / q.v, 1 / yr) - 1 : l.v / q.v - 1; ch = '<span class="bk-chg' + (g < 0 ? ' is-dn' : '') + '">' + (g < 0 ? '▼ −' : '▲ +') + B.de(Math.abs(g) * 100, 0) + ' %</span><span>' + (pa ? 'pro Jahr ' : '') + 'seit ' + lab(q) + '</span>'; }
        else if (p.length > 1) ch = '<span class="bk-chg is-nt">' + lab(p[0]) + ': ' + M.fmt(k, p[0].v) + '</span>';
      } else ft = !D[t] ? 'wird geladen …' : !D[t].ok ? 'keine SEC-Geschäftszahlen' : k === 'money' && D[t].cur !== M.cur ? 'meldet in ' + esc(D[t].cur) + ', nicht vergleichbar' : 'kein Wert in diesem Zeitraum';
      return '<div class="bk-card bk-fc">' + (S.f.length > 1 ? '<button type="button" class="bk-x" data-rf="' + esc(t) + '" aria-label="' + nm(t) + ' entfernen">' + ic('x') + '</button>' : '') + '<button type="button" class="bk-fh" data-swap="' + esc(t) + '" aria-label="' + nm(t) + ' gegen eine andere Aktie tauschen">' + UI.logo(t) + '<b>' + nm(t) + '<small>' + esc(t) + ' · <u>tauschen</u></small></b></button>' +
        '<div class="bk-num">' + (l ? M.fmt(k, l.v) : '–') + '</div><div class="bk-mu">' + ft + '</div><div class="bk-ft">' + ch + '</div><div class="bk-key ' + (M.solo ? 'bk-k1' : 'bk-k' + c) + '" aria-hidden="true"></div></div>';
    }
    function duo() {
      var m = S.p[0].m, f = M.finding(m), sc = M.story(), mx = f ? Math.max.apply(null, f.rows.map(function (r) { return Math.abs(r.v); })) || 1 : 1, one = M.solo && m !== 'price' ? M.pts(S.f[0][0], m).slice(-12) : [], h1 = Math.max.apply(null, one.map(function (q) { return q.v; }).concat(0)) || 1;
      var body = !f ? '' : one.length > 2 ? '<div class="bk-sb" aria-hidden="true">' + one.map(function (q, i) { return '<i style="height:' + Math.max(3, Math.max(0, q.v) / h1 * 100).toFixed(1) + '%;opacity:' + (i === one.length - 1 ? 1 : .32) + '"></i>'; }).join('') + '</div>' : f.rows.map(function (r) { return '<div class="bk-fx"><span>' + nm(r.t) + '</span><u><i style="width:' + Math.max(0, r.v / mx * 100).toFixed(1) + '%"></i></u><em>' + r.s + '</em></div>'; }).join('');
      var mini = one.length > 2 ? one.slice(-4).map(function (q) { return Math.max(0, q.v) / h1; }) : f ? f.rows.slice().reverse().map(function (r) { return Math.max(0, r.v) / mx; }) : [], n = S.f.length;
      return '<div class="bk-say">' + (f ? '<span class="bk-kick">' + esc(f.kick) + '</span><h2>' + esc(f.text) + '</h2>' + body : '<h2>Keine Werte in diesem Zeitraum.</h2>') + '</div>' +
        (sc.length ? '<button type="button" class="bk-story" data-story><span><span class="bk-kick">Story</span><strong>' + (n === 1 ? nm(S.f[0][0]) + ' in einer Minute' : n === 2 ? nm(S.f[0][0]) + ' gegen ' + nm(S.f[1][0]) : (n === 3 ? 'Drei' : 'Vier') + ' Aktien im Vergleich') + '</strong><small>' + sc.length + ' Szenen: ' + esc(sc.slice(1).map(function (s) { return s.name; }).join(', ')) + '</small><span class="bk-go">' + ic('play') + '<span>Story starten</span></span></span><span class="bk-ph" aria-hidden="true"><i></i><i></i><span>' + mini.map(function (v) { return '<b style="height:' + Math.max(6, v * 78).toFixed(0) + '%"></b>'; }).join('') + '</span></span></button>' : '');
    }
    function seg(a, o, v, label) { return '<div class="bk-seg" role="group" aria-label="' + label + '">' + o.map(function (x) { return '<button type="button" data-g="' + a + '" data-v="' + x[0] + '" aria-pressed="' + (x[0] === v) + '">' + x[1] + '</button>'; }).join('') + '</div>'; }
    function chartCard(n, q, i) { var s = B.parse(q); return '<div class="bk-mw"><button type="button" class="bk-card bk-mc" data-q="' + esc(q) + '"' + (B.query(S) === B.query(s) ? ' aria-current="true"' : '') + '><span class="bk-ml">' + s.f.map(function (f) { return UI.logo(f[0]); }).join('') + '</span><b>' + esc(n) + '</b><small>' + esc(s.p.map(function (p) { return DEFS[p.m].l; }).join(', ')) + '</small></button>' + (i === undefined ? '' : '<button type="button" class="bk-x" data-del="' + i + '" aria-label="' + esc(n) + ' löschen">' + ic('x') + '</button>') + '</div>'; }
    function table() {
      var ms = S.p.map(function (p) { return p.m; }).filter(function (m) { return m !== 'price'; }), by = {};
      ms.forEach(function (m) { S.f.forEach(function (f) { M.pts(f[0], m).forEach(function (q) { (by[q.b.a] = by[q.b.a] || {})[f[0] + '|' + m] = q; }); }); });
      return ms.length ? '<table class="bk-val"><thead><tr><th scope="col">Zeitraum</th>' + ms.map(function (m) { return S.f.map(function (f) { return '<th scope="col">' + esc(DEFS[m].l) + '<br>' + nm(f[0]) + '</th>'; }).join(''); }).join('') + '</tr></thead><tbody>' + Object.keys(by).map(Number).sort(function (a, b) { return b - a; }).map(function (a) { return '<tr><th scope="row">' + B.bucketLabel(a, M.per) + '</th>' + ms.map(function (m) { return S.f.map(function (f) { var q = by[a][f[0] + '|' + m]; return '<td>' + (q ? M.fmt(DEFS[m].k, q.v) + '<small>' + (DEFS[m].snap ? 'Kurs vom ' + dat(q.x) : esc(q.l || '') + (q.end ? ', bis ' + dat(Date.parse(q.end)) : '')) + '</small>' : '–') + '</td>'; }).join(''); }).join('') + '</tr>'; }).join('') + '</tbody></table>' : '<p class="bk-note">Nur der Kurs ist ausgewählt.</p>';
    }
    var drawn = 0;
    function draw() {
      drawn = charts.clientWidth; hits = []; var W = Math.max(250, charts.clientWidth - (charts.clientWidth < 700 ? 24 : 36)), n = [];
      charts.innerHTML = S.one ? single(W) : S.p.map(function (p, i) { return panel(p, i, W); }).join('');
      if (S.one) { if (single.note) n.push(single.note); } else if (S.p.some(function (p) { return p.px; })) n.push('Der Kurs hat eine eigene, logarithmische Skala: Schnittpunkte mit Balken oder Linien bedeuten nichts.');
      if (charts.textContent.indexOf('↑ ') >= 0) n.push('↑ markiert Ausreißer über dem Bildrand.');
      n.push(M.per === 'a' ? 'Jedes Geschäftsjahr steht im Kalenderjahr, in dem der größte Teil liegt.' : 'Jedes Quartal steht im Kalenderquartal, in dem seine Mitte liegt.'); $('note').textContent = n.join(' ');
    }
    function paint() {
      M = B.model(S, D); var q = B.query(S); LAST = q;
      if (location.hash !== '#/baukasten/chart?' + q) history.replaceState(history.state, '', '#/baukasten/chart?' + q);
      var names = S.f.map(function (f) { return M.name(f[0]); }); $('title').textContent = B.und(names); document.title = B.und(names) + ' · Chart-Baukasten · Vision Universe®';
      $('firms').innerHTML = S.f.map(firmCard).join('') + (S.f.length < B.MAX_FIRMS ? '<button type="button" class="bk-plus" data-add><i>' + ic('plus') + '</i>Aktie dazu</button>' : '');
      $('duo').innerHTML = duo();
      $('mets').innerHTML = S.p.map(function (p) { return '<span class="bk-pl is-on">' + esc(DEFS[p.m].l) + (S.p.length > 1 ? '<button type="button" data-rm="' + p.m + '" aria-label="' + esc(DEFS[p.m].l) + ' entfernen">' + ic('x') + '</button>' : '') + '</span>'; }).join('') + (S.p.length < B.MAX_METRICS ? '<button type="button" class="bk-pl is-add" data-addm>' + ic('plus') + 'Kennzahl</button>' : '');
      $('ctl').innerHTML = seg('z', [['3', '3 J'], ['5', '5 J'], ['10', '10 J'], ['max', 'Max'], ['q', 'Quartale']], S.z, 'Zeitraum') + seg('one', [['', 'Je Kennzahl'], ['1', 'Ein Schaubild']], S.one ? '1' : '', 'Ansicht');
      $('mine').innerHTML = saved().map(function (x, i) { return chartCard(x.n, x.q, i); }).join('') + '<button type="button" class="bk-plus" data-save><i>' + ic('plus') + '</i>Chart speichern</button>';
      $('tpl').innerHTML = B.TEMPLATES.map(function (x) { return chartCard(x.n, x.q); }).join('');
      draw(); $('table').innerHTML = table();
    }
    /* Lädt fehlende Aktien; der alte Stand bleibt stehen, bis alles da ist. */
    var run = 0;
    function load() {
      var my = ++run, need = S.f.map(function (f) { return f[0]; }).filter(function (t) { return !D[t]; });
      if (!need.length) { paint(); return Promise.resolve(); }
      host.setAttribute('aria-busy', 'true'); if (!M) charts.innerHTML = '<div class="bk-card bk-wait" role="status">Zahlen werden geladen …</div>';
      return Promise.all(need.map(function (t) { return H.loadFirm(t).then(function (x) { D[t] = B.firm(t, x.name, x.book, x.long); }).catch(function () { D[t] = null; }); })).then(function () {
        if (my !== run || !alive()) return; host.removeAttribute('aria-busy');
        var bad = S.f.filter(function (f) { return D[f[0]] === null; });
        if (bad.length) { bad.forEach(function (f) { delete D[f[0]]; }); if (bad.length === S.f.length) { charts.innerHTML = '<div class="bk-card bk-wait" role="alert">Die Zahlen konnten nicht geladen werden. <button type="button" class="bk-pl is-on" data-retry>Neu laden</button></div>'; return; } S.f = S.f.filter(function (f) { return bad.indexOf(f) < 0; }); say(B.und(bad.map(function (f) { return f[0]; })) + ' konnte nicht geladen werden.'); }
        paint();
      });
    }
    function say(text) { var d = document.createElement('div'); d.className = 'bk-toast'; d.setAttribute('role', 'status'); d.textContent = text; host.firstChild.append(d); setTimeout(function () { d.remove(); }, 3200); }
    function addFirm(old) {
      H.pickFirm(S.f.map(function (f) { return f[0]; }), function (t) {
        if (S.f.some(function (f) { return f[0] === t; })) return;
        var used = S.f.map(function (f) { return f[1]; });
        if (old) S.f = S.f.map(function (f) { return f[0] === old ? [t, f[1]] : f; }); else if (S.f.length < B.MAX_FIRMS) S.f.push([t, [0, 1, 2, 3].filter(function (c) { return used.indexOf(c) < 0; })[0]]);
        load();
      });
    }
    function addMetric() {
      var input = H.el('input', { class: 'fu-input fu-input-sm', type: 'search', placeholder: 'Kennzahl suchen, z. B. Cashflow', 'aria-label': 'Kennzahl suchen', autocomplete: 'off' }), list = H.el('div', { class: 'bk-pick' }), d;
      var cats = [{ id: '', label: 'Häufig' }].concat(C.CATS), FIRST = ['revenue', 'net_income', 'free_cash_flow', 'pe', 'operating_margin', 'price', 'market_cap'];
      function fill() {
        var q = input.value.trim().toLowerCase(), free = Object.keys(DEFS).filter(function (m) { return !S.p.some(function (p) { return p.m === m; }) && (!q || (beide(DEFS[m].l) + ' ' + beide(DEFS[m].desc) + ' ' + m).toLowerCase().indexOf(q) >= 0); });
        list.innerHTML = cats.map(function (c) { var ms = c.id ? free.filter(function (m) { return DEFS[m].cat === c.id && (q || FIRST.indexOf(m) < 0); }) : q ? [] : FIRST.filter(function (m) { return free.indexOf(m) >= 0; }); return ms.length ? '<h3>' + esc(c.label) + '</h3>' + ms.map(function (m) { var n = S.f.filter(function (f) { return M.pts(f[0], m).length; }).length; return '<button type="button" data-m="' + m + '"' + (n ? '' : ' disabled') + '><b>' + esc(DEFS[m].l) + '</b><small>' + (n ? esc(DEFS[m].desc) : 'keine Werte für diese Auswahl') + (n && n < S.f.length ? ' · für ' + n + ' von ' + S.f.length + ' Aktien' : '') + '</small></button>'; }).join('') : ''; }).join('') || '<p class="bk-note">Keine Kennzahl gefunden.</p>';
      }
      input.addEventListener('input', fill); list.addEventListener('click', function (e) { var b = e.target.closest('[data-m]'); if (!b) return; d.shut(); S.p.push(B.metric(b.dataset.m)); paint(); });
      fill(); d = H.sheet('Kennzahl dazu', H.el('div', { class: 'bk' }, [input, list]));
    }
    function save() {
      var input = H.el('input', { class: 'fu-input fu-input-sm', type: 'text', maxlength: '40', value: B.und(S.f.map(function (f) { return M.name(f[0]); })).slice(0, 40), 'aria-label': 'Name des Charts' }), d;
      var go = function (e) { if (e) e.preventDefault(); var a = saved(), q = B.query(S), n = input.value.trim() || 'Chart'; a = a.filter(function (x) { return x.q !== q; }); if (a.length >= MAX_SAVED) { d.shut(); return say('Mehr als ' + MAX_SAVED + ' Charts gehen nicht. Bitte erst einen löschen.'); } a.unshift({ n: n, q: q }); d.shut(); say(store(a) ? 'Gespeichert auf diesem Gerät.' : 'Speichern ist in diesem Browser nicht möglich.'); paint(); };
      d = H.sheet('Chart speichern', H.el('form', { class: 'bk bk-save', onsubmit: go }, [input, H.el('button', { type: 'submit', class: 'bk-ok', text: 'Speichern' }), H.el('p', { class: 'bk-note', text: 'Bleibt auf diesem Gerät. Zum Mitnehmen den Link teilen.' })]));
    }
    function share() {
      var url = location.origin + location.pathname + '#/baukasten/chart?' + B.query(S);
      if (navigator.share && /Mobi|Android|iPhone|iPad/.test(navigator.userAgent)) return navigator.share({ title: document.title, url: url }).catch(function () {});
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { say('Link kopiert.'); }, function () { say('Kopieren ging nicht. Der Link steht in der Adresszeile.'); }); else say('Der Link steht in der Adresszeile.');
    }
    function play() {
      H.loadPlayer().then(function () { if (!alive()) return; B.register(global.VUReel); var b = host.querySelector('[data-story]'); if (b) b.focus({ preventScroll: true }); global.VUReel.open(B.reel(S, D)); }).catch(function () { say('Die Story lädt gerade nicht. Bitte noch einmal versuchen.'); });
    }
    host.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.closest('dialog')) return; var x = b.dataset;
      if (x.rf) { S.f = S.f.filter(function (f) { return f[0] !== x.rf; }); paint(); }
      else if (x.swap) addFirm(x.swap); else if ('add' in x) addFirm(); else if ('addm' in x) addMetric(); else if ('save' in x) save(); else if ('share' in x) share(); else if ('story' in x) play(); else if ('retry' in x) load();
      else if (x.rm) { S.p = S.p.filter(function (p) { return p.m !== x.rm; }); paint(); }
      else if (x.g) { if (x.g === 'z') S.z = x.v; else S.one = x.v === '1'; paint(); refocus('[data-g="' + x.g + '"][data-v="' + x.v + '"]'); }
      else if (x.a) { var i = +x.i, p = S.p[i]; if (x.a === 'px') p.px = !p.px; else if (x.a === 'up') { S.p.splice(i, 1); S.p.splice(i - 1, 0, p); i--; } else p.f = x.a; paint(); refocus('[data-a="' + x.a + '"][data-i="' + i + '"]'); }
      else if (x.q) { S = B.parse(x.q); global.scrollTo({ top: 0 }); load(); }
      else if (x.del) { var a = saved(); a.splice(+x.del, 1); store(a); paint(); }
    });
    function refocus(q) { var n = host.querySelector(q); if (n) n.focus({ preventScroll: true }); }
    if (typeof ResizeObserver === 'function') { var ro = new ResizeObserver(function () { if (!alive()) return ro.disconnect(); if (M && charts.clientWidth !== drawn) draw(); }); ro.observe(charts); }
    return load();
  }
  global.VUFundamental.BenchView = view;
})(typeof globalThis !== 'undefined' ? globalThis : this);
