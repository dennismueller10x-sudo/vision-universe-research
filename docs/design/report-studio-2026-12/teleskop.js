/* Teleskop – Report Studio, Konzept 2 (12/2026).
   Leitidee: Alle Aktien sind Sterne. Jede Bedingung ist eine Linse. Was übrig bleibt, ist ein Sternbild; daraus wird der Report.
   Rechnen und PDF kommen aus studio.js (window.VUR). Ein Zustand = Ort + Linsen + Blickwinkel, als Adresse teilbar. */
(function () {
  'use strict';
  var V = window.VUR, D = V.D, C = V.C, F = V.F, N = C.s.length, nf = V.nf;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); };
  var store = V.store;

  /* ---------- Sternkarte: fester Platz je Aktie (Sektor = Sternhaufen, Größe = Börsenwert) ---------- */
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
  function rng(seed) { return function () { seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var secCount = {}; C.sec.forEach(function (s) { s = s || 'other'; secCount[s] = (secCount[s] || 0) + 1; });
  var secs = Object.keys(secCount).sort(function (a, b) { return secCount[b] - secCount[a]; }), CEN = {};
  secs.forEach(function (s, j) {
    var inner = j < 3, n = inner ? 3 : secs.length - 3, k = inner ? j : j - 3, a = k / n * Math.PI * 2 + (inner ? 0.5 : -1.2);
    CEN[s] = [0.5 + (inner ? 0.2 : 0.38) * Math.cos(a), 0.5 + (inner ? 0.19 : 0.37) * Math.sin(a), inner ? 0.1 : 0.07];
  });
  var PX = new Float32Array(N), PY = new Float32Array(N), PR = new Float32Array(N);
  for (var i0 = 0; i0 < N; i0++) {
    var r0 = rng(hash(C.s[i0])), c0 = CEN[C.sec[i0] || 'other'], g = Math.sqrt(-2 * Math.log(r0() + 1e-9)), th = r0() * 6.2832;
    PX[i0] = Math.min(0.975, Math.max(0.025, c0[0] + g * Math.cos(th) * c0[2]));
    PY[i0] = Math.min(0.965, Math.max(0.035, c0[1] + g * Math.sin(th) * c0[2]));
    PR[i0] = Math.min(3.4, Math.max(0.55, (Math.log10(C.mcap[i0]) - 8.4) * 0.72));
  }
  /* Verbindungslinien eines Sternbilds: kürzester Spannbaum über die Treffer (höchstens 70) */
  function tree(ids, ax) {
    if (ids.length < 2 || ids.length > 70) return [];
    var inT = [ids[0]], rest = ids.slice(1), out = [], dist = rest.map(function (j) { return d2(ids[0], j); }), from = rest.map(function () { return ids[0]; });
    function d2(a, b) { var dx = (PX[a] - PX[b]) * ax, dy = PY[a] - PY[b]; return dx * dx + dy * dy; }
    while (rest.length) {
      var m = 0; for (var k = 1; k < rest.length; k++) if (dist[k] < dist[m]) m = k;
      var j = rest[m]; out.push([from[m], j]); rest.splice(m, 1); dist.splice(m, 1); from.splice(m, 1); inT.push(j);
      for (k = 0; k < rest.length; k++) { var d = d2(j, rest[k]); if (d < dist[k]) { dist[k] = d; from[k] = j; } }
    }
    return out;
  }
  /* Beschriftungen: größte zuerst, keine zwei übereinander */
  function labelIds(ids, W, H, max, fs) {
    var out = [], boxes = [];
    ids.slice().sort(function (a, b) { return C.mcap[b] - C.mcap[a]; }).some(function (i) {
      var x = PX[i] * W + 6, y = PY[i] * H - 5, w = C.s[i].length * fs * 0.68 + 4;
      if (x + w > W - 4 || y < fs + 2) return false;
      if (boxes.some(function (b) { return x < b[0] + b[2] && x + w > b[0] && Math.abs(y - b[1]) < fs * 1.25; })) return false;
      boxes.push([x, y, w]); out.push(i); return out.length >= max;
    });
    return out;
  }
  /* Sternbild als SVG (Karten, Sammlung, PDF-Deckblatt). Ohne Verläufe und Schatten, damit es im PDF sauber bleibt. */
  function art(ids, W, H, every, labels) {
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg"><rect width="' + W + '" height="' + H + '" fill="#0a0a0b"/>', k = Math.min(W, H) / 300;
    for (var i = 0; i < N; i += every) s += '<circle cx="' + (PX[i] * W).toFixed(1) + '" cy="' + (PY[i] * H).toFixed(1) + '" r="' + (PR[i] * 0.42 * k).toFixed(2) + '" fill="#fff" opacity=".22"/>';
    tree(ids, W / H).forEach(function (e) { s += '<line x1="' + (PX[e[0]] * W).toFixed(1) + '" y1="' + (PY[e[0]] * H).toFixed(1) + '" x2="' + (PX[e[1]] * W).toFixed(1) + '" y2="' + (PY[e[1]] * H).toFixed(1) + '" stroke="#c8f531" stroke-width="' + (0.8 * k).toFixed(2) + '" opacity=".55"/>'; });
    ids.forEach(function (i) { s += '<circle cx="' + (PX[i] * W).toFixed(1) + '" cy="' + (PY[i] * H).toFixed(1) + '" r="' + (Math.max(1.5, PR[i] * 1.15) * k).toFixed(2) + '" fill="#c8f531"/>'; });
    if (labels) labelIds(ids, W, H, labels, 8.5 * k).forEach(function (i) { s += '<text x="' + (PX[i] * W + 5 * k).toFixed(1) + '" y="' + (PY[i] * H - 4 * k).toFixed(1) + '" fill="#fff" font-family="Inter,sans-serif" font-weight="800" font-size="' + (8.5 * k).toFixed(1) + '">' + C.s[i] + '</text>'; });
    return s + '</svg>';
  }
  window.VUR_COVER_ART = function (rows) { return art(rows, 1000, 275, 2, 8); };

  /* ---------- Orte, Linsen, Blickwinkel ---------- */
  var WO = [['all', 'Ganzes Universum'], ['SP500', 'S&P 500'], ['NDX', 'Nasdaq-100'], ['DJIA', 'Dow Jones'], ['wl', 'Meine Watchlist'],
    ['list:fallen-angels', 'Fallen Angels'], ['list:new-52-week-highs', 'Neue Jahreshochs'], ['list:comeback', 'Comeback?'], ['list:qualitaet-zum-preis', 'Qualität zum Preis'],
    ['list:thema-ki', 'KI'], ['list:thema-halbleiter-chips', 'Halbleiter'], ['list:thema-cybersecurity', 'Cybersecurity'], ['list:thema-rechenzentren-cloud', 'Rechenzentren'], ['list:thema-raumfahrt', 'Raumfahrt']];
  var woLabel = function (w) { return (WO.filter(function (x) { return x[0] === w; })[0] || [0, V.baseLabel(w)])[1]; };
  /* Linse: Kennzahl, Richtung, drei Stärken (locker, mittel, streng) in Anzeige-Einheiten, passender Blickwinkel */
  var GROUPS = [
    { q: 'Wächst es?', bw: 'wachstum', items: [['rev', 'Umsatz wächst', 'revGrowth', 'gte', [10, 20, 40]], ['ni', 'Gewinn wächst', 'niGrowthTtm', 'gte', [10, 25, 50]], ['qg', 'Quant: Wachstum hoch', 'fGrowth', 'gte', [60, 70, 80]]] },
    { q: 'Verdient es Geld?', bw: 'qualitaet', items: [['mar', 'Hohe Marge', 'netMargin', 'gte', [10, 15, 25]], ['roic', 'Hohe Kapitalrendite', 'roic', 'gte', [10, 20, 30]], ['debt', 'Wenig Schulden', 'debtToEquity', 'lte', [1, 0.5, 0.2]], ['qq', 'Quant: Qualität hoch', 'fQuality', 'gte', [60, 70, 80]], ['qp', 'Quant: Profitabilität hoch', 'fProfitability', 'gte', [60, 75, 90]]] },
    { q: 'Was kostet es?', bw: 'bewertung', items: [['pe', 'Niedriges KGV', 'pe', 'lte', [25, 18, 12]], ['ps', 'Niedriges KUV', 'ps', 'lte', [5, 3, 1.5]], ['dpe', 'KGV gesunken', 'dpe', 'lte', [-10, -25, -40], 'zeit'], ['dps', 'KUV gesunken', 'dps', 'lte', [-10, -25, -40], 'zeit'], ['fcf', 'Hohe FCF-Rendite', 'fcfYield', 'gte', [3, 5, 8]]] },
    { q: 'Wie läuft der Kurs?', bw: 'kurs', items: [['up', 'Im Aufwind', 'perf6m', 'gte', [10, 25, 50]], ['hi', 'Nahe am Hoch', 'dist52wH', 'gte', [-10, -5, -2]], ['lo', 'Weit unter dem Hoch', 'dist52wH', 'lte', [-20, -35, -50]], ['rs', 'Stärker als der Markt', 'rsPct', 'gte', [70, 80, 90]], ['dn', 'Ein Jahr im Minus', 'perf1y', 'lte', [0, -20, -40]]] },
    { q: 'Wie groß?', bw: 'bewertung', items: [['big', 'Groß', 'mcap', 'gte', [10, 50, 200]], ['small', 'Klein', 'mcap', 'lte', [10, 5, 2]]] }
  ];
  var LENS = {}; GROUPS.forEach(function (gr) { gr.items.forEach(function (x) { LENS[x[0]] = { id: x[0], l: x[1], f: x[2], op: x[3], v: x[4], bw: x[5] || gr.bw }; }); });
  var BW = {
    bewertung: ['Bewertung', ['pe', 'ps', 'pb', 'evEbitda', 'fcfYield', 'mcap'], ['pe', 1]],
    zeit: ['Bewertung im Jahresvergleich', ['pe', 'pe1y', 'dpe', 'ps', 'ps1y', 'dps'], ['dpe', 1]],
    wachstum: ['Wachstum', ['revGrowth', 'niGrowthTtm', 'fGrowth', 'grossMargin', 'netMargin', 'mcap'], ['revGrowth', -1]],
    qualitaet: ['Qualität', ['fQuality', 'fProfitability', 'roic', 'netMargin', 'debtToEquity', 'mcap'], ['fQuality', -1]],
    kurs: ['Kurs', ['perf1m', 'perf6m', 'perf1y', 'dist52wH', 'rsPct', 'mcap'], ['perf1y', -1]],
    quant: ['Quant-Faktoren', ['fQuality', 'fGrowth', 'fProfitability', 'fValue', 'fMomentum', 'fRisk'], ['fQuality', -1]]
  };
  var STR = ['locker', 'mittel', 'streng'];
  function thr(x, lv) { var v = x.v[lv], u = F[x.f].u; return (x.op === 'gte' ? 'ab ' : 'bis ') + nf(v, v % 1 ? 1 : 0) + (u === 'pct' ? ' %' : u === 'big' ? ' Mrd. $' : ''); }

  /* ---------- Zustand ---------- */
  var S = null, view = 'home', hits = { all: [], rows: [], base: 0 };
  var fresh = function (wo) { return { wo: wo || 'all', L: {}, bw: null, n: 25, t: '' }; };
  var lensIds = function (s) { return Object.keys(s.L).filter(function (k) { return LENS[k]; }); };
  function bwOf(s) { if (s.bw && BW[s.bw]) return s.bw; var ids = lensIds(s); if (ids.some(function (k) { return LENS[k].bw === 'zeit'; })) return 'zeit'; return ids.length ? LENS[ids[ids.length - 1]].bw : 'bewertung'; }
  function autoTitle(s) { var p = [woLabel(s.wo)].concat(lensIds(s).slice(0, 2).map(function (k) { return LENS[k].l; })); return p.join(' · '); }
  function recipe(s) {
    var b = BW[bwOf(s)];
    return { t: s.t || autoTitle(s), sub: '', b: s.wo, f: lensIds(s).map(function (k) { var x = LENS[k]; return [x.f, x.op, x.v[s.L[k]]]; }), c: b[1].slice(), s: b[2].slice(), n: s.n || 25, k: ['cover', 'chart', 'table', 'cards', 'method'] };
  }
  var count = function (s) { return V.run(recipe(s)).all.length; };
  function sharp(n, base) { if (!n) return ['leer', 0]; var p = n / Math.max(1, base); return n <= 10 ? ['Nadel im Heuhaufen', 4] : p <= 0.05 ? ['sehr scharf', 3] : p <= 0.25 ? ['scharf', 2] : ['weit', 1]; }
  var link = function (v, s) { return '#/' + v + '/' + V.enc(s); };

  /* ---------- Stempel (Entdecker-Pass): belohnt das Ausprobieren des Werkzeugs, nie Käufe oder Kursentwicklung ---------- */
  var STAMPS = [['first', 'Erstes Sternbild', 'Ein Ergebnis angesehen'], ['three', 'Dreifach-Linse', 'Drei Linsen kombiniert'], ['needle', 'Nadel im Heuhaufen', 'Höchstens zehn Treffer'], ['dice', 'Würfelglück', 'Einmal gewürfelt'],
    ['daily', 'Frage des Tages', 'Die Tagesfrage geöffnet'], ['views', 'Blickwechsel', 'Drei Blickwinkel probiert'], ['pdf', 'Dunkelkammer', 'Ersten Report entwickelt'], ['shelf', 'Sammler', 'Fünf Reports in der Sammlung']];
  function stamp(id) {
    var st = store.get('vu-rs-stamps', {}); if (st[id]) return; st[id] = 1; store.set('vu-rs-stamps', st);
    var s = STAMPS.filter(function (x) { return x[0] === id; })[0]; toast('★ Neuer Stempel: ' + s[1]); buzz(30);
  }
  function rank() { var n = Object.keys(store.get('vu-rs-stamps', {})).length; return [n, n >= 6 ? 'Astronom' : n >= 3 ? 'Kartograf' : 'Sterngucker']; }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { } }
  function toast(t) { var e = $('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(function () { e.className = ''; }, 2200); }

  /* ---------- Fertige Sternbilder und Frage des Tages ---------- */
  function mk(t, wo, L, bw, n) { return { wo: wo, L: L, bw: bw, n: n || 25, t: t }; }
  var LIB = [
    ['Beliebt', [mk('Fallen Angels', 'list:fallen-angels', {}, 'kurs'), mk('Neue Jahreshochs', 'list:new-52-week-highs', {}, 'kurs'), mk('Nasdaq-100: KGV gesunken', 'NDX', { dpe: 1 }, 'zeit', 50), mk('Profitables Wachstum', 'all', { rev: 1, mar: 1, big: 0 }, 'wachstum', 50)]],
    ['Quant', [mk('Qualität hoch', 'all', { qq: 1 }, 'quant', 50), mk('Stark in drei Faktoren', 'all', { qq: 0, qg: 0, qp: 0 }, 'quant', 50), mk('S&P 500: Wachstum hoch', 'SP500', { qg: 1 }, 'wachstum')]],
    ['Themen', [mk('KI', 'list:thema-ki', {}, 'wachstum', 30), mk('Halbleiter', 'list:thema-halbleiter-chips', {}, 'zeit', 30), mk('Cybersecurity', 'list:thema-cybersecurity', {}, 'wachstum', 30), mk('Raumfahrt', 'list:thema-raumfahrt', {}, 'kurs', 30)]]
  ];
  var DAILY = [
    ['Welche Nasdaq-100-Aktien haben heute ein deutlich niedrigeres KGV als vor einem Jahr?', mk('Nasdaq-100: KGV gesunken', 'NDX', { dpe: 2 }, 'zeit')],
    ['Wer wächst zweistellig und verdient dabei richtig Geld?', mk('Wachstum mit Marge', 'all', { rev: 1, mar: 2 }, 'wachstum')],
    ['Welche großen Unternehmen stehen weit unter ihrem Hoch?', mk('Große Namen unter dem Hoch', 'all', { big: 1, lo: 1 }, 'kurs')],
    ['Welche S&P-500-Aktien haben hohe Qualität und ein niedriges KGV?', mk('S&P 500: Qualität, niedriges KGV', 'SP500', { qq: 0, pe: 1 }, 'qualitaet')],
    ['Wer ist klein, wächst stark und läuft dem Markt voraus?', mk('Klein, schnell, stark', 'all', { small: 1, rev: 2, rs: 1 }, 'wachstum')],
    ['Welche KI-Aktien sind beim KUV gesunken?', mk('KI: KUV gesunken', 'list:thema-ki', { dps: 0 }, 'zeit')],
    ['Wer hat kaum Schulden und eine hohe Kapitalrendite?', mk('Solide und rentabel', 'all', { debt: 1, roic: 2, big: 0 }, 'qualitaet')]
  ];
  var today = function () { var d = new Date(); return DAILY[(d.getFullYear() * 372 + d.getMonth() * 31 + d.getDate()) % DAILY.length]; };

  /* ---------- Sternenhimmel (Canvas) ---------- */
  var sky = { lit: new Float32Array(N), tgt: new Float32Array(N), dim: 0.5, dimT: 0.5, edges: [], ids: [], raf: 0, shown: 0, target: 0 };
  function setSky(ids, filtered) {
    sky.tgt.fill(0); if (filtered) ids.forEach(function (i) { sky.tgt[i] = 1; });
    sky.dimT = filtered ? 0.13 : 0.5; sky.ids = filtered ? ids : []; sky.edges = filtered ? tree(ids, 1.25) : []; sky.target = ids.length;
    if (!sky.raf) sky.raf = requestAnimationFrame(frame);
  }
  function frame() {
    var cv = $('#sky'); sky.raf = 0; if (!cv) return;
    var moving = false, k = 0.2;
    for (var i = 0; i < N; i++) { var d = sky.tgt[i] - sky.lit[i]; if (d > 0.01 || d < -0.01) { sky.lit[i] += d * k; moving = true; } else sky.lit[i] = sky.tgt[i]; }
    var dd = sky.dimT - sky.dim; if (Math.abs(dd) > 0.005) { sky.dim += dd * k; moving = true; } else sky.dim = sky.dimT;
    var dc = sky.target - sky.shown; if (Math.abs(dc) >= 1) { sky.shown += dc * 0.22 + (dc > 0 ? 1 : -1) * 0.5; if ((dc > 0) !== (sky.target - sky.shown > 0)) sky.shown = sky.target; moving = true; } else sky.shown = sky.target;
    var cn = $('#cnt'); if (cn) cn.textContent = nf(Math.round(sky.shown), 0);
    draw(cv);
    if (moving) sky.raf = requestAnimationFrame(frame);
  }
  function draw(cv) {
    var dpr = Math.min(3, window.devicePixelRatio || 1), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    var x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.globalAlpha = sky.dim;
    for (var i = 0; i < N; i++) { var r = PR[i] * 0.55; x.beginPath(); x.arc(PX[i] * W, PY[i] * H, r, 0, 6.2832); x.fill(); }
    if (sky.dim > 0.3) { x.globalAlpha = (sky.dim - 0.3) * 2.2; x.fillStyle = '#a1a7af'; x.font = '700 9px Inter,sans-serif'; x.textAlign = 'center'; secs.forEach(function (s) { var lx = CEN[s][0], ly = CEN[s][1]; if (!D.sectors[s] || s === 'other' || ly > 0.72) return; x.fillText(D.sectors[s].toUpperCase(), lx * W, ly * H + 3); }); }
    x.strokeStyle = '#c8f531'; x.lineWidth = 1; x.globalAlpha = 0.45;
    sky.edges.forEach(function (e) { var a = Math.min(sky.lit[e[0]], sky.lit[e[1]]); if (a < 0.05) return; x.globalAlpha = 0.45 * a; x.beginPath(); x.moveTo(PX[e[0]] * W, PY[e[0]] * H); x.lineTo(PX[e[1]] * W, PY[e[1]] * H); x.stroke(); });
    x.fillStyle = '#c8f531';
    for (i = 0; i < N; i++) { var l = sky.lit[i]; if (l < 0.02) continue; x.globalAlpha = l; x.beginPath(); x.arc(PX[i] * W, PY[i] * H, Math.max(1.6, PR[i] * 1.25) * (0.6 + 0.4 * l), 0, 6.2832); x.fill(); }
    if (sky.ids.length && sky.ids.length <= 60) {
      x.fillStyle = '#fff'; x.font = '800 10px Inter,sans-serif'; x.textAlign = 'left';
      labelIds(sky.ids, W, H, 10, 10).forEach(function (j) { x.globalAlpha = sky.lit[j]; x.fillText(C.s[j], PX[j] * W + 6, PY[j] * H - 5); });
    }
    x.globalAlpha = 1;
  }

  /* ---------- Bildschirme ---------- */
  function coverCard(s, extra) {
    var r = V.run(recipe(s));
    return '<a class="cv" href="' + link('s', s) + '"><div class="cv-a">' + art(r.rows, 300, 300, 7) + '</div><div class="cv-t">' + esc(s.t || autoTitle(s)) + '</div><div class="cv-s">' + r.all.length + ' Sterne</div>' + (extra || '') + '</a>';
  }
  function home() {
    document.body.className = 'lib'; view = 'home'; S = null;
    var q = today(), qh = V.run(recipe(q[1])), shelf = store.get('vu-rs-shelf', []), st = store.get('vu-rs-stamps', {}), rk = rank();
    var h = '<header class="top"><span class="ic">✦</span><b>Reports</b><span class="sp"></span><span class="stand">Stand ' + V.dateDe(D.asOf) + '</span></header>' +
      '<div class="hero"><div class="hero-a">' + art(qh.rows, 390, 366, 2, 6) + '</div><div class="hero-t"><div class="eb l">Teleskop</div><h1>' + nf(N, 0) + ' Sterne.<br>Welche suchst du?</h1>' +
      '<div class="hero-b"><a class="btn" href="' + link('s', fresh()) + '">Teleskop ausrichten</a><button class="btn ol" id="dice0">⚄ Würfeln</button></div></div></div>' +
      '<div class="wrap"><a class="daily" href="' + link('s', q[1]) + '" data-daily="1"><div class="eb">Frage des Tages</div><div class="daily-q">' + esc(q[0]) + '</div><div class="daily-f"><span class="pill bk">' + qh.all.length + ' Sterne</span><span>Antwort ansehen →</span></div></a></div>';
    LIB.forEach(function (gr) { h += '<section class="wrap"><h2>' + gr[0] + '</h2><div class="rail">' + gr[1].map(function (s) { return coverCard(s); }).join('') + '</div></section>'; });
    h += '<section class="wrap"><h2>Meine Sammlung</h2>' + (shelf.length ? '<div class="rail">' + shelf.map(function (s, i) { return coverCard(s, '<button class="del" data-del="' + i + '" title="Entfernen">✕</button>'); }).join('') + '</div>' : '<p class="lead sm">Noch leer. Jedes Sternbild lässt sich mit einem Tipp hier ablegen.</p>') + '</section>' +
      '<section class="wrap"><div class="pass"><div class="pass-h"><div><div class="eb l">Entdecker-Pass</div><h2>' + rk[1] + '</h2></div><div class="pass-n"><b>' + rk[0] + '</b>/8</div></div><div class="stamps">' +
      STAMPS.map(function (x) { return '<div class="stp' + (st[x[0]] ? ' on' : '') + '"><i>★</i><b>' + x[1] + '</b><span>' + x[2] + '</span></div>'; }).join('') + '</div></div></section>' +
      '<p class="wrap legal">Trefferlisten nach festen Regeln auf dem Datenstand vom ' + V.dateDe(D.asOf) + '. Keine Anlageberatung, keine Empfehlung. Stempel gibt es für das Ausprobieren des Werkzeugs, nie für Käufe oder Kursentwicklung. Prototyp mit ' + nf(N, 0) + ' von ' + nf(D.universe.total, 0) + ' US-Aktien. <a href="profi.html">Profi-Modus (alle Kennzahlen einzeln)</a></p>';
    $('#app').innerHTML = h; $('#pdf').innerHTML = ''; window.scrollTo(0, 0);
  }
  function scope(keep) {
    document.body.className = 'rep p-build'; view = 's';
    if (!keep || !$('#sky')) {
      $('#app').innerHTML = '<header class="top"><a class="rnd" href="#/" title="Zurück">←</a><b>Teleskop</b><span class="sp"></span><button class="rnd" id="reset" title="Alle Linsen abnehmen">↺</button><button class="rnd l" id="dice" title="Würfeln">⚄</button></header>' +
        '<div class="scope"><canvas id="sky"></canvas><div class="ring"></div><div class="read"><b id="cnt">0</b><span id="cnt-s"></span></div><div class="sharp" id="sharp"></div></div>' +
        '<div class="wrap"><div class="q">Wo suchen?</div><div class="rail chips-r" id="wo"></div><div id="tray"></div></div><div class="dock" id="cta"></div>';
      sky.shown = N; sky.lit.fill(0); sky.dim = 0.5;
    }
    updScope(); renderPdf();
  }
  function updScope() {
    var r = V.run(recipe(S)); hits = r;
    var ids = lensIds(S), filtered = ids.length > 0 || S.wo !== 'all', sh = sharp(r.all.length, N);
    setSky(r.all, filtered);
    $('#cnt-s').innerHTML = (r.all.length === 1 ? 'Stern' : 'Sterne') + ' von ' + nf(N, 0);
    $('#sharp').innerHTML = filtered ? '<span class="sh sh' + sh[1] + '"><i></i><i></i><i></i><i></i>' + sh[0] + '</span>' : '<span class="sh">Setz eine Linse auf</span>';
    var wo = $('#wo'), sl = wo.scrollLeft;
    wo.innerHTML = WO.map(function (w) { return '<button class="chip' + (S.wo === w[0] ? ' on' : '') + '" data-wo="' + w[0] + '">' + esc(w[1]) + '</button>'; }).join(''); wo.scrollLeft = sl;
    $('#tray').innerHTML = GROUPS.map(function (gr) {
      var act = gr.items.filter(function (x) { return S.L[x[0]] != null; });
      return '<div class="q">' + gr.q + '</div><div class="lenses">' + gr.items.map(function (x) {
        var on = S.L[x[0]] != null, pv = '';
        if (!on) { var t = JSON.parse(JSON.stringify(S)); t.L[x[0]] = 1; var n = count(t); pv = '<em' + (n ? '' : ' class="z"') + '>' + nf(n, 0) + '</em>'; }
        return '<button class="lens' + (on ? ' on' : '') + '" data-lens="' + x[0] + '"><i></i>' + esc(x[1]) + pv + '</button>';
      }).join('') + '</div>' + act.map(function (x) {
        return '<div class="tune"><span>' + esc(x[1]) + '</span><div class="seg3">' + [0, 1, 2].map(function (lv) { return '<button class="' + (S.L[x[0]] === lv ? 'on' : '') + '" data-tune="' + x[0] + '" data-lv="' + lv + '"><b>' + STR[lv] + '</b>' + thr(LENS[x[0]], lv) + '</button>'; }).join('') + '</div></div>';
      }).join('');
    }).join('') + '<p class="legal">Die kleine Zahl an jeder Linse zeigt, wie viele Sterne übrig bleiben, wenn du sie aufsetzt.</p>';
    $('#cta').innerHTML = r.all.length ? '<a class="btn" href="' + link('e', S) + '">Sternbild ansehen · ' + nf(r.all.length, 0) + '</a>' : '<span class="btn off">Kein Stern übrig. Nimm eine Linse ab.</span>';
    if (ids.length >= 3) stamp('three');
    if (filtered && r.all.length > 0 && r.all.length <= 10) stamp('needle');
    history.replaceState(null, '', link('s', S));
  }
  function result() {
    document.body.className = 'rep p-build'; view = 'e';
    var rc = recipe(S), r = V.run(rc); hits = r; var bw = bwOf(S), sf = rc.s[0], sh = sharp(r.all.length, N);
    var vals = r.rows.map(function (i) { return C[sf][i]; }).filter(function (v) { return v != null; }), mx = Math.max.apply(null, vals.map(Math.abs).concat([1e-9]));
    $('#app').innerHTML = '<header class="top"><a class="rnd" href="' + link('s', S) + '" title="Zurück zum Teleskop">←</a><b>Dein Sternbild</b><span class="sp"></span><button class="rnd" id="share" title="Link kopieren">⤴</button></header>' +
      '<div class="wrap"><div class="plate"><div class="plate-a">' + art(r.rows, 390, 250, 2, 8) + '</div><div class="plate-t"><textarea id="title" rows="2" maxlength="70" aria-label="Name des Sternbilds">' + esc(rc.t) + '</textarea><div class="plate-f"><span class="pill">' + nf(r.all.length, 0) + ' Sterne</span><span class="pill dk">' + sh[0] + '</span></div></div></div>' +
      '<div class="q">Aus welchem Blickwinkel?</div><div class="lenses">' + Object.keys(BW).map(function (k) { return '<button class="lens' + (k === bw ? ' on' : '') + '" data-bw="' + k + '"><i></i>' + BW[k][0] + '</button>'; }).join('') + '</div>' +
      '<div class="q">Wie viele in den Report?</div><div class="lenses">' + [10, 25, 50, 100].map(function (n) { return '<button class="lens' + (S.n === n ? ' on' : '') + '" data-n="' + n + '"><i></i>Erste ' + n + '</button>'; }).join('') + '</div>' +
      '<div class="eb rule">' + esc(F[sf].l) + ' · ' + (rc.s[1] < 0 ? 'höchste zuerst' : 'niedrigste zuerst') + '</div>' +
      r.rows.slice(0, 30).map(function (i, n) {
        var v = C[sf][i];
        return '<a class="row" href="https://research.visionuniverse.de/aktie/#/' + C.s[i] + '" target="_blank" rel="noopener"><span class="rk">' + (n + 1) + '</span><span class="av">' + esc(C.s[i].slice(0, 4)) + '</span><span class="f1"><b>' + esc(C.n[i]) + '</b><span class="mb"><i class="' + (v < 0 ? 'neg' : '') + '" style="width:' + (v == null ? 0 : Math.max(3, Math.abs(v) / mx * 100)).toFixed(1) + '%"></i></span></span><span class="val">' + V.fmt(sf, v) + '</span></a>';
      }).join('') + (r.rows.length > 30 ? '<p class="legal">… und ' + (r.rows.length - 30) + ' weitere im Report.</p>' : '') + '</div>' +
      '<div class="dock two"><button class="btn" id="develop">Report entwickeln</button><button class="btn ol" id="keep">＋ Sammlung</button></div>';
    stamp('first');
    var seen = store.get('vu-rs-bws', []); if (seen.indexOf(bw) < 0) { seen.push(bw); store.set('vu-rs-bws', seen); } if (seen.length >= 3) stamp('views');
    renderPdf(); history.replaceState(null, '', link('e', S));
  }
  function pdfView() {
    document.body.className = 'rep p-pdf'; view = 'p';
    $('#app').innerHTML = '<header class="top"><a class="rnd" href="' + link('e', S) + '" title="Zurück">←</a><b>Dein Report</b><span class="sp"></span><button class="btn sm" id="print">PDF sichern</button></header>';
    renderPdf(); window.scrollTo(0, 0);
  }
  function renderPdf() { if (S) V.pdf(recipe(S)); }

  /* ---------- Würfeln: zufälliger Ort und zwei bis drei Linsen, bis 5 bis 60 Sterne übrig sind ---------- */
  function dice() {
    var keys = Object.keys(LENS), best = null;
    for (var t = 0; t < 60; t++) {
      var s = fresh(['all', 'all', 'all', 'SP500', 'NDX'][Math.random() * 5 | 0]), k = 2 + (Math.random() * 2 | 0);
      while (lensIds(s).length < k) { var id = keys[Math.random() * keys.length | 0]; s.L[id] = Math.random() * 3 | 0; }
      if ((s.L.hi != null && s.L.lo != null) || (s.L.big != null && s.L.small != null) || (s.L.up != null && s.L.dn != null)) continue;
      var n = count(s); if (n >= 5 && n <= 60) { best = s; break; }
    }
    if (!best) return toast('Kein Wurf gefunden. Noch einmal?');
    S = best; buzz([15, 40, 15]); stamp('dice');
    if (view === 's' && $('#sky')) { updScope(); renderPdf(); } else { location.hash = link('s', S); }
    toast('⚄ ' + autoTitle(S));
  }

  /* ---------- Bedienung ---------- */
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,a[data-daily]'); if (!t) return; var d = t.dataset;
    if (d.daily) return stamp('daily');
    if (t.id === 'dice0' || t.id === 'dice') return dice();
    if (d.del != null) { e.preventDefault(); var m = store.get('vu-rs-shelf', []); m.splice(+d.del, 1); store.set('vu-rs-shelf', m); return home(); }
    if (!S) return;
    if (t.id === 'reset') { S = fresh(); buzz(10); return updScope(); }
    if (d.wo) { S.wo = d.wo; buzz(8); return updScope(), renderPdf(); }
    if (d.lens) { if (S.L[d.lens] != null) delete S.L[d.lens]; else S.L[d.lens] = 1; S.bw = null; buzz(12); return updScope(), renderPdf(); }
    if (d.tune) { S.L[d.tune] = +d.lv; buzz(8); return updScope(), renderPdf(); }
    if (d.bw) { S.bw = d.bw; buzz(8); return result(); }
    if (d.n) { S.n = +d.n; return result(); }
    if (t.id === 'keep') { var sh = store.get('vu-rs-shelf', []); var c = JSON.parse(JSON.stringify(S)); c.t = recipe(S).t; c.bw = bwOf(S); sh.unshift(c); store.set('vu-rs-shelf', sh.slice(0, 24)); toast('In der Sammlung abgelegt'); if (sh.length >= 5) stamp('shelf'); return; }
    if (t.id === 'share') { (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(function () { toast('Link kopiert'); }, function () { toast('Link steht in der Adresszeile'); }); return; }
    if (t.id === 'develop') { var dv = $('#dev'); dv.className = 'on'; buzz([10, 60, 10, 60, 30]); setTimeout(function () { dv.className = ''; stamp('pdf'); if (window.innerWidth < 1000) location.hash = link('p', S); else { var p = $('#pdf'); p.scrollTop = 0; p.classList.add('flash'); setTimeout(function () { p.classList.remove('flash'); }, 700); toast('Fertig. „PDF sichern“ erzeugt die Datei.'); $('#develop').textContent = 'PDF sichern'; $('#develop').id = 'print'; } }, 1300); return; }
    if (t.id === 'print') { document.title = recipe(S).t + ' · Vision Universe Report'; window.print(); }
  });
  document.addEventListener('change', function (e) { if (e.target.id === 'title' && S) { S.t = e.target.value.replace(/\s+/g, ' ').trim(); history.replaceState(null, '', link('e', S)); renderPdf(); } });
  function route() {
    var m = location.hash.match(/^#\/([sep])\/(.+)$/), s = m && V.dec(m[2]);
    if (s && s.wo && s.L) { S = s; if (m[1] === 's') scope(); else if (m[1] === 'e') result(); else pdfView(); window.scrollTo(0, 0); } else home();
  }
  window.addEventListener('hashchange', route);
  window.addEventListener('resize', function () { var cv = $('#sky'); if (cv) draw(cv); });
  route();
})();
