/* Fundamental – Chart-Baukasten: mehrere Aktien, mehrere Kennzahlen und der Kurs auf einer Zeitachse (UMD).
 * Konzept und Regeln: docs/FUNDAMENTAL.md, Abschnitt „Chart-Baukasten“.
 *
 * Rechnet keine Kennzahl neu: jeder Wert kommt unverändert aus catalog.js#seriesOf, der Kurs aus der langen Wochenreihe.
 * Diese Datei legt nur fest, wo ein Wert auf der Zeitachse steht, was sich vergleichen lässt, welcher Satz daraus folgt
 * und welche Szenen die Story bekommt.
 *
 *  - Ein Geschäftsjahr steht im Kalenderjahr, in dem seine Mitte liegt (Quartale ebenso). Bewertung steht am Kursdatum
 *    nach dem Jahresbericht.
 *  - Wachstum und Zeitraffer vergleichen nur Zeiträume, für die alle Aktien Werte haben.
 *  - Beträge in verschiedenen Berichtswährungen werden nicht nebeneinander gestellt: dann gilt US-Dollar, andere fehlen.
 *  - Nichts wird geschätzt oder aufgefüllt. */
(function (global) {
  'use strict';
  var C = typeof module !== 'undefined' && module.exports ? require('./catalog.js') : global.VUFundamental.Catalog;
  var VERSION = 'fundamental-bench-1.0.0';
  var DAY = 864e5, MAX_FIRMS = 4, MAX_METRICS = 4, YEAR_MIN = 2000;
  var KIND = { money: 'money', ratio: 'pct', growth: 'growth', multiple: 'x' };
  var FORMS = { b: 'bar', s: 'stack', l: 'line' };
  var RANGES = ['3', '5', '10', 'max', 'q'];
  function isNum(v) { return typeof v === 'number' && isFinite(v); }

  /* Je Aktie gerechnete Werte (Split-Basis), Stückzahlen, Tage und Punkte bleiben außen vor. */
  var DEFS = { price: { id: 'price', l: 'Aktienkurs', k: 'price', desc: 'Wochenschluss, um Splits bereinigt', cat: 'bewertung' } };
  C.METRICS.forEach(function (m) {
    if (!KIND[m.kind] || m.unit || m.streak || (m.snap && !m.hist)) return;
    DEFS[m.id] = { id: m.id, l: m.id === 'market_cap' ? 'Börsenwert' : m.label, k: KIND[m.kind], snap: !!m.snap, q: !!m.q && !m.snap, desc: m.desc || '', cat: m.cat };
  });
  /* „Von 100 $ Umsatz bleiben“ stimmt nur für Margen. */
  var MARGIN = { gross_margin: 1, operating_margin: 1, net_margin: 1, ebitda_margin: 1, fcf_margin: 1 };
  var BEIM = { revenue: 'beim Umsatz', gross_profit: 'beim Bruttogewinn', net_income: 'beim Nettogewinn', free_cash_flow: 'beim Free Cashflow', operating_cash_flow: 'beim operativen Cashflow',
    market_cap: 'beim Börsenwert', research_and_development: 'beim Forschungsaufwand', ebitda: 'beim EBITDA', operating_income: 'beim operativen Ergebnis' };
  var canBar = function (m) { return m !== 'price' && !DEFS[m].snap; };
  var canStack = function (m) { return canBar(m) && DEFS[m].k === 'money'; };

  /* ------------------------------------------------------------ Adresse: #/baukasten/chart?f=NVDA~AMD&k=revenue.b.k~pe.l&z=10&v=eins */
  function metric(m, px, f) {
    var d = DEFS[m], form = f || (canBar(m) && d.k !== 'pct' ? 'bar' : 'line');
    if (form === 'stack' && !canStack(m)) form = canBar(m) ? 'bar' : 'line';
    if (form === 'bar' && !canBar(m)) form = 'line';
    return { m: m, f: form, px: !!px && m !== 'price' };
  }
  function parse(query) {
    var q = {}, f = [], p = [], seen = {};
    String(query || '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) { try { q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); } catch (e) { /* kaputte Angabe auslassen */ } } });
    (q.f || '').toUpperCase().split('~').forEach(function (t) { if (/^[A-Z0-9][A-Z0-9.-]{0,11}$/.test(t) && f.indexOf(t) < 0 && f.length < MAX_FIRMS) f.push(t); });
    (q.k || '').split('~').forEach(function (x) { var a = x.split('.'); if (Object.prototype.hasOwnProperty.call(DEFS, a[0]) && !seen[a[0]] && p.length < MAX_METRICS) { seen[a[0]] = 1; p.push(metric(a[0], a[2] === 'k', FORMS[a[1]])); } });
    if (!f.length) return null;
    return { f: f.map(function (t, i) { return [t, i]; }), p: p.length ? p : [metric('revenue', true), metric('pe')], z: RANGES.indexOf(q.z) >= 0 ? q.z : '10', one: q.v === 'eins' };
  }
  function query(S) {
    return 'f=' + S.f.map(function (x) { return encodeURIComponent(x[0]); }).join('~') + '&k=' + S.p.map(function (p) { return p.m + '.' + p.f.charAt(0) + (p.px ? '.k' : ''); }).join('~') + '&z=' + S.z + (S.one ? '&v=eins' : '');
  }
  function href(S) { return '#/baukasten/chart?' + query(S); }
  var TEMPLATES = [
    { n: 'KI-Chips', q: 'f=NVDA~AMD~AVGO&k=revenue.b.k~pe.l&z=10' },
    { n: 'Big Tech', q: 'f=MSFT~GOOGL~META~AMZN&k=revenue.s~operating_margin.l&z=10' },
    { n: 'Apple und sein KGV', q: 'f=AAPL&k=revenue.b~pe.l.k&z=10' },
    { n: 'Cola gegen Pepsi', q: 'f=KO~PEP&k=revenue.b~net_margin.l~price.l&z=10' },
    { n: 'Chips je Quartal', q: 'f=NVDA~AMD~AVGO&k=revenue.b.k~gross_margin.l&z=q' }
  ];

  /* ------------------------------------------------------------ Zahlen und Zeit */
  var SYM = { USD: '$', EUR: '€', GBP: '£', JPY: '¥' };
  function de(v, n) { return v.toLocaleString('de-DE', { minimumFractionDigits: n, maximumFractionDigits: n }).replace('-', '−'); }
  function und(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' und ' + a[a.length - 1]; }
  function times(v) { return '×' + de(v, v >= 10 ? 0 : 1); }
  function bucket(end, per) {
    var m = new Date(Date.parse(end) - (per === 'a' ? 182 : 45) * DAY), y = m.getUTCFullYear(), n = per === 'a' ? 12 : 3, q = per === 'a' ? 0 : Math.floor(m.getUTCMonth() / 3);
    return { a: Date.UTC(y, q * n, 1), b: Date.UTC(y, q * n + n, 1) };
  }
  function bucketAt(x, per) { var d = new Date(x), n = per === 'a' ? 12 : 3, m = per === 'a' ? 0 : Math.floor(d.getUTCMonth() / 3) * 3; return { a: Date.UTC(d.getUTCFullYear(), m, 1), b: Date.UTC(d.getUTCFullYear(), m + n, 1) }; }
  function bucketLabel(a, per) { var d = new Date(a); return per === 'a' ? String(d.getUTCFullYear()) : 'Q' + (d.getUTCMonth() / 3 + 1) + ' ' + d.getUTCFullYear(); }

  /** Eine Aktie für den Baukasten: Buch aus catalog.js und Wochenreihe. long fehlt -> kein Kurs, keine Bewertung. */
  function firm(t, name, book, long) {
    var pts = long && Array.isArray(long.points) ? long.points : [], cache = {};
    return {
      t: t, n: name || t, cur: book ? book.currency || 'USD' : null, ok: !!book,
      price: pts.filter(function (p) { return isNum(p[1]) && p[1] > 0; }).map(function (p) { return { x: Date.parse(p[0]), v: p[1] }; }),
      rows: function (m, per) {
        var k = m + per, d = DEFS[m];
        if (cache[k]) return cache[k];
        if (!book || (per === 'q' && !d.q)) return (cache[k] = []);
        var by = {};
        C.seriesOf(book, C.BY_ID[m], per === 'q' ? 'quarterly' : 'annual').forEach(function (r) {
          if (!isNum(r.v) || !(r.end || r.priceDate)) return;
          var b = d.snap ? bucketAt(Date.parse(r.priceDate || r.end), 'a') : bucket(r.end, per);
          by[b.a] = { b: b, x: d.snap ? Date.parse(r.priceDate || r.end) : (b.a + b.b) / 2, v: r.v, l: r.label, end: r.end || null };
        });
        return (cache[k] = Object.keys(by).map(Number).sort(function (a, b) { return a - b; }).map(function (a) { return by[a]; }));
      }
    };
  }

  /** Blick auf eine Auswahl S mit den geladenen Aktien D ({Kürzel: firm}). */
  function model(S, D) {
    var per = S.z === 'q' ? 'q' : 'a', firms = S.f.filter(function (x) { return D[x[0]] && D[x[0]].ok; }), solo = S.f.length === 1;
    var last = 0, first = Infinity;
    firms.forEach(function (x) { var f = D[x[0]]; if (f.price.length) last = Math.max(last, f.price[f.price.length - 1].x); S.p.forEach(function (p) { (p.m === 'price' ? [] : f.rows(p.m, 'a')).forEach(function (r) { first = Math.min(first, r.b.a); }); }); if (S.p.some(function (p) { return p.m === 'price'; }) && f.price.length) first = Math.min(first, f.price[0].x); });
    firms.forEach(function (x) { S.p.forEach(function (p) { if (p.m !== 'price') D[x[0]].rows(p.m, per).forEach(function (r) { last = Math.max(last, r.x); }); }); });
    if (!last) last = Date.now();
    var end = bucketAt(last, per).b, e = new Date(end), x0, x1 = end;
    if (per === 'q') x0 = Date.UTC(e.getUTCFullYear(), e.getUTCMonth() - 27, 1);
    else { var y1 = e.getUTCFullYear(), n = S.z === 'max' ? y1 - Math.max(YEAR_MIN, isFinite(first) ? new Date(first).getUTCFullYear() : y1 - 10) : +S.z; x0 = Date.UTC(y1 - Math.max(2, n), 0, 1); }
    var curs = firms.map(function (x) { return D[x[0]].cur; }).filter(function (c, i, a) { return a.indexOf(c) === i; }), cur = curs.length === 1 ? curs[0] : 'USD', sym = SYM[cur] || cur;

    function name(t) { return D[t] ? D[t].n : t; }
    function pts(t, m) {
      var f = D[t], k = DEFS[m].k; if (!f || !f.ok) return [];
      if (k === 'money' && f.cur !== cur) return [];
      return (m === 'price' ? f.price : f.rows(m, per)).filter(function (p) { return p.x >= x0 && p.x < x1; });
    }
    function fmt(k, v) {
      if (!isNum(v)) return '–';
      if (k === 'pct' || k === 'growth') return de(v * 100, 1) + ' %';
      if (k === 'x') return de(v, 1); if (k === 'price') return de(v, 2) + ' $'; if (k === 'ix') return de(v, 0);
      var a = Math.abs(v); return a >= 1e12 ? de(v / 1e12, 2) + ' Bio. ' + sym : a >= 1e9 ? de(v / 1e9, a >= 1e11 ? 0 : 1) + ' Mrd. ' + sym : de(v / 1e6, a < 1e7 ? 1 : 0) + ' Mio. ' + sym;
    }
    /* Kurse: eine Aktie in Dollar, mehrere als Index ab dem ersten gemeinsamen Datum. */
    function prices() {
      var s = S.f.map(function (x) { return { t: x[0], c: x[1], p: pts(x[0], 'price') }; }).filter(function (z) { return z.p.length > 1; });
      if (s.length < 2) return { k: 'price', s: s };
      var b = Math.max.apply(null, s.map(function (z) { return z.p[0].x; }));
      return { k: 'ix', from: b, s: s.map(function (z) { var q = z.p.filter(function (p) { return p.x >= b - 3 * DAY; }); return q.length ? { t: z.t, c: z.c, p: q.map(function (p) { return { x: p.x, v: p.v / q[0].v * 100 }; }) } : null; }).filter(Boolean) };
    }
    function series(m) { return S.f.map(function (x) { return { t: x[0], c: x[1], p: pts(x[0], m) }; }).filter(function (s) { return s.p.length; }); }
    /** Zeiträume, für die alle Aktien mit Werten einen Wert haben. */
    function common(m) {
      var se = series(m); if (m === 'price' || !se.length) return null;
      var at = function (s, k) { for (var i = 0; i < s.p.length; i++) if (s.p[i].b.a === k) return s.p[i].v; return null; };
      var ks = se[0].p.map(function (q) { return q.b.a; }).filter(function (k) { return se.every(function (s) { return at(s, k) !== null; }); });
      return { se: se, ks: ks, at: at };
    }
    /** Der wichtigste Satz zu einer Kennzahl: Wachstum seit dem ersten gemeinsamen positiven Zeitraum, sonst letzter Stand. */
    function finding(m) {
      var d = DEFS[m], L = d.l, k = d.k, two = S.f.length === 2;
      if (m === 'price') {
        var P = prices(); if (!P.s.length) return null;
        var pr = P.s.map(function (s) { return { t: s.t, c: s.c, v: s.p[s.p.length - 1].v / s.p[0].v }; }).sort(function (a, b) { return b.v - a.v; }), von = String(new Date(P.s[0].p[0].x).getUTCFullYear());
        return { kind: 'growth', from: von, to: bucketLabel(bucketAt(x1 - DAY, per).a, per), rows: pr.map(function (r) { return { t: r.t, c: r.c, v: r.v, s: times(r.v) }; }), kick: 'Aktienkurs seit ' + von + ', ohne Dividenden',
          text: pr.length === 1 ? 'Aktienkurs seit ' + von + ': ' + (pr[0].v >= 1 ? 'das ' + de(pr[0].v, 1) + '-Fache.' : 'gefallen auf ' + de(pr[0].v * 100, 0) + ' Prozent.') : name(pr[0].t) + (pr[0].v > 1 ? ' ist im Kurs ' + (two ? 'stärker' : 'am stärksten') + ' gestiegen.' : ' ist im Kurs ' + (two ? 'weniger' : 'am wenigsten') + ' gefallen.') };
      }
      var Cc = common(m); if (!Cc) return null;
      var one = Cc.se.length === 1, latest = Cc.se.map(function (s) { var z = s.p[s.p.length - 1]; return { t: s.t, c: s.c, v: z.v, s: fmt(k, z.v) }; }).sort(function (a, b) { return b.v - a.v; });
      if (k === 'money' && Cc.ks.length > 2) {
        var pos = Cc.ks.filter(function (x) { return Cc.se.every(function (s) { return Cc.at(s, x) > 0; }); }), a = pos[0], z = Cc.ks[Cc.ks.length - 1];
        if (a !== undefined && z > a && pos[pos.length - 1] === z) {
          var r = Cc.se.map(function (s) { return { t: s.t, c: s.c, v: Cc.at(s, z) / Cc.at(s, a) }; }).sort(function (x, y) { return y.v - x.v; }), A = bucketLabel(a, per), Z = bucketLabel(z, per);
          r.forEach(function (x) { x.s = times(x.v); });
          var w = BEIM[m], am = two ? 'schneller' : 'am schnellsten', txt;
          if (one) txt = L + ' seit ' + A + ': ' + (r[0].v >= 1 ? 'auf das ' + de(r[0].v, 1) + '-Fache gestiegen.' : 'gesunken auf ' + de(r[0].v * 100, 0) + ' Prozent.');
          else if (r[0].v <= 1) txt = L + ': bei ' + (r.length === 2 ? 'beiden' : 'allen') + ' gesunken.';
          else if (r.length === 2 && r[1].v < .995 && w) txt = name(r[0].t) + ' wächst ' + w + ', ' + name(r[1].t) + ' schrumpft.';
          else txt = w ? name(r[0].t) + ' ist ' + w + ' ' + am + ' gewachsen.' : L + ': bei ' + name(r[0].t) + ' ' + am + ' gewachsen.';
          return { kind: 'growth', from: A, to: Z, rows: r, kick: L + ', ' + A + ' bis ' + Z, text: txt };
        }
      }
      var t0 = name(latest[0].t), text = latest.length === 1 ? L + ': zuletzt ' + latest[0].s + '.' : MARGIN[m] ? 'Bei ' + t0 + ' bleibt ' + (latest.length === 2 ? 'mehr' : 'am meisten') + ' vom Umsatz.'
        : m === 'revenue_growth' ? t0 + ' wächst zuletzt ' + (latest.length === 2 ? 'schneller.' : 'am schnellsten.') : (latest.length === 2 ? 'Höherer' : 'Höchster') + ' Wert bei ' + L + ': ' + t0 + '.';
      return { kind: 'latest', rows: latest, kick: L + ', letzter Stand', text: text };
    }
    /** Alle Reihen als Index ab dem ersten Zeitraum, in dem jede Berichtszahl positiv ist. Wachstumsraten nehmen nicht teil. */
    function indexed() {
      var ms = S.p.map(function (p) { return p.m; }); if (S.p.some(function (p) { return p.px; }) && ms.indexOf('price') < 0) ms.push('price');
      var use = ms.filter(function (m) { return DEFS[m].k !== 'growth' && !(per === 'q' && m !== 'price' && !DEFS[m].q); }), se = [], base = null;
      use.forEach(function (m) { series(m).forEach(function (s) { if (s.p.some(function (q) { return q.v > 0; })) se.push({ t: s.t, c: s.c, m: m, p: s.p }); }); });
      var fix = se.filter(function (s) { return canBar(s.m); }), all = fix.length ? fix : se; if (!all.length) return null;
      all.slice().sort(function (a, b) { return b.p[0].x - a.p[0].x; })[0].p.some(function (q) {
        if (!all.every(function (s) { return s.p.some(function (y) { return fix.length ? y.b.a === q.b.a && y.v > 0 : y.x >= q.x - 3 * DAY && y.x < q.x + 400 * DAY && y.v > 0; }); })) return false;
        base = q; return true;
      });
      if (!base) return null;
      var out = se.map(function (s) { var q = s.p.filter(function (y) { return y.x >= base.x - 3 * DAY; }), b = q.filter(function (y) { return y.v > 0; })[0]; return b ? { t: s.t, c: s.c, m: s.m, p: q.filter(function (y) { return y.x >= b.x && y.v > 0; }).map(function (y) { return { x: y.x, v: y.v / b.v * 100 }; }) } : null; }).filter(Boolean);
      return { series: out, use: use, off: ms.filter(function (m) { return use.indexOf(m) < 0; }), base: bucketLabel(bucketAt(base.x, per).a, per) };
    }
    /** Wert je Aktie zu einem Zeitraum (Ablesen); Kurs und Bewertung: letzter Stand bis zum Ende des Zeitraums. */
    function at(t, m, b) { var p = pts(t, m), r = null; p.forEach(function (q) { if (m === 'price' || DEFS[m].snap ? q.x < b.b : q.b.a === b.a) r = q; }); return r; }

    /* ---------------------------------------------------------- Story: Szenen für den Player aktie/reel.js */
    function story() {
      var o = [], N = firms.map(function (x) { return x[0]; }), asked = null, two = N.length === 2, am = two ? 'schneller' : 'am schnellsten';
      if (!N.length) return o;
      S.p.forEach(function (p) {
        var m = p.m, d = DEFS[m], Cc = d.k === 'money' ? common(m) : null; if (!Cc || Cc.ks.length < 3) return;
        var fi = finding(m), frames = Cc.ks.map(function (k) { return { l: bucketLabel(k, per), v: Cc.se.map(function (s) { var v = Cc.at(s, k); return { v: v, s: fmt('money', v) }; }) }; });
        o.push({ kind: 'bk-race', name: d.l + ' im Zeitraffer', dur: frames.length * .75 + 3.2, label: d.l + (d.snap ? ' nach dem Jahresbericht' : per === 'a' ? ' je Geschäftsjahr' : ' je Quartal'), long: per === 'q', firms: Cc.se.map(function (s) { return { t: s.t, n: name(s.t) }; }), frames: frames,
          max: Math.max.apply(null, frames.map(function (f) { return Math.max.apply(null, f.v.map(function (x) { return Math.abs(x.v); })); })) || 1, loss: frames.some(function (f) { return f.v.some(function (x) { return x.v < 0; }); }) });
        if (!asked && fi && fi.kind === 'growth' && fi.rows.length > 1 && fi.rows[0].v > 1) {
          asked = BEIM[m] ? 'Wer ist ' + BEIM[m] + ' *' + am + '* gewachsen?' : d.l + ': Wo ging es *' + am + '* nach oben?';
          o.push({ kind: 'bk-guess', name: 'Schätz mal', dur: 0, q: BEIM[m] ? 'Wer ist ' + BEIM[m] + ' seit ' + fi.from + ' ' + am + ' gewachsen?' : d.l + ' seit ' + fi.from + ': Wo ging es ' + am + ' nach oben?',
            items: order(fi.rows), best: fi.rows[0].t, answer: name(fi.rows[0].t) + ': ' + fi.rows[0].s + ' von ' + fi.from + ' bis ' + fi.to + '.' });
        }
      });
      function order(rows) { return N.map(function (t) { var r = rows.filter(function (x) { return x.t === t; })[0]; return r ? { t: t, n: name(t), s: r.s } : null; }).filter(Boolean); }
      if (!asked && N.length > 1 && S.p[0].m !== 'price') {
        var m0 = S.p[0].m, f0 = finding(m0), d0 = DEFS[m0];
        if (f0 && f0.kind === 'latest' && f0.rows.length > 1) {
          var hi = f0.rows.length === 2;
          asked = MARGIN[m0] ? 'Bei wem bleibt ' + (hi ? 'mehr' : 'am meisten') + ' vom Umsatz? (' + d0.l + ')' : m0 === 'revenue_growth' ? 'Wer wächst zuletzt ' + (hi ? 'schneller?' : 'am schnellsten?') : d0.l + ': Wer hat den ' + (hi ? 'höheren' : 'höchsten') + ' Wert?';
          o.unshift({ kind: 'bk-guess', name: 'Schätz mal', dur: 0, q: asked, items: order(f0.rows), best: f0.rows[0].t, answer: name(f0.rows[0].t) + ': ' + f0.rows[0].s + '.' });
        }
      }
      S.p.forEach(function (p) {
        var m = p.m, d = DEFS[m], r = d.k === 'money' || m === 'price' ? null : finding(m); if (!r) return;
        var mar = !!MARGIN[m], max = mar ? 1 : Math.max.apply(null, r.rows.map(function (x) { return Math.abs(x.v); })) * 1.02 || 1, neg = r.rows.some(function (x) { return x.v < 0; });
        o.push({ kind: 'bk-rows', name: d.l, dur: 7, label: d.l + (d.snap ? ' nach dem letzten Jahresbericht' : ''), title: mar ? 'Von 100 ' + sym + ' Umsatz bleiben:' : m === 'pe' ? 'So viele Jahresgewinne kostet die Aktie:' : m === 'ps' ? 'So viele Jahresumsätze kostet die Firma:' : r.text,
          rows: r.rows.map(function (x) { return { t: x.t, n: name(x.t), s: mar ? de(x.v * 100, 0) + ' ' + sym : x.s, w: Math.max(0, x.v) / max * 100 }; }),
          note: mar && neg ? 'Minus heißt: Die Kosten waren höher als der Umsatz.' : m === 'pe' || m === 'ps' ? 'Hoch heißt: Der Markt erwartet viel. Ob das eintritt, sagt die Zahl nicht.' : '' });
      });
      if (S.p.some(function (p) { return p.px || p.m === 'price'; })) {
        var P = prices();
        if (P.s.length) o.push({ kind: 'bk-zeit', name: 'Die Zeitreise', dur: 9, from: P.s[0].p[0].x, lines: P.s.map(function (s) { var b = s.p[0].v; return { t: s.t, n: name(s.t), p: s.p.filter(function (_, i) { return i % 3 === 0 || i === s.p.length - 1; }).map(function (q) { return [q.x, q.v / b * 1e4]; }) }; })
          .sort(function (a, b) { return b.p[b.p.length - 1][1] - a.p[a.p.length - 1][1]; }) });
      }
      if (!o.length) return o;
      var f1 = finding(S.p[0].m);
      o.unshift({ kind: 'bk-cover', name: 'Story startet', dur: 5, firms: N.map(function (t) { return { t: t, n: name(t) }; }), hook: asked || (f1 ? f1.text : '') });
      o.push({ kind: 'bk-karte', name: 'Die Karte', dur: 0, heads: S.p.slice(0, 3).map(function (p) { return DEFS[p.m].l; }), rows: N.map(function (t) { return { t: t, n: name(t), v: S.p.slice(0, 3).map(function (p) { var q = pts(t, p.m); return q.length ? fmt(DEFS[p.m].k, q[q.length - 1].v) : '–'; }) }; }) });
      o.forEach(function (s, i) { s.theme = i === 0 ? 'dark' : i % 2 ? 'lime' : 'white'; });
      return o;
    }
    return { per: per, x0: x0, x1: x1, solo: solo, firms: firms, cur: cur, sym: sym, name: name, pts: pts, fmt: fmt, prices: prices, series: series, common: common, finding: finding, indexed: indexed, at: at, story: story,
      missing: function (m) { return S.f.filter(function (x) { return !pts(x[0], m).length; }).map(function (x) { return name(x[0]); }); } };
  }

  /* ------------------------------------------------------------ Skalen */
  function ticks(lo, hi) { var s = (hi - lo) / 4, p = Math.pow(10, Math.floor(Math.log10(s))), st = [1, 2, 5, 10].map(function (k) { return k * p; }).filter(function (k) { return k >= s; })[0] || p * 10, o = []; for (var v = Math.ceil(lo / st) * st; v <= hi + st * 1e-6; v += st) o.push(Math.abs(v) < st * 1e-9 ? 0 : v); return o; }
  function logTicks(lo, hi) { var o = []; for (var e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) [1, 2, 5].forEach(function (k) { var v = k * Math.pow(10, e); if (v >= lo && v <= hi) o.push(v); }); while (o.length > 5) o = o.filter(function (_, i) { return i % 2 === 0; }); return o; }
  function scale(vs, h, top, o) {
    o = o || {}; var lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
    if (o.log && lo > 0) { lo *= .92; hi *= 1.08; var a = Math.log(lo), b = Math.log(hi); return { y: function (v) { return top + h - (Math.log(v) - a) / (b - a) * h; }, t: logTicks(lo, hi) }; }
    if (o.zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    var p = (hi - lo || Math.abs(hi) || 1) * .07; if (lo < 0 || !o.zero) lo -= p; if (hi > 0 || !o.zero) hi += p;
    return { y: function (v) { return top + h - (v - lo) / (hi - lo) * h; }, t: ticks(lo, hi) };
  }

  /* ------------------------------------------------------------ Szenen zeichnen (hängen sich an VUReel.RENDER, wie vorsorge/ui/etf-reel.js) */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function mark(s) { return esc(s).replace(/\*([^*]{2,40})\*/g, '<mark>$1</mark>'); }
  function logo(t) { return global.VUUI ? global.VUUI.logo(t) : '<span class="vu-logo-tile">' + esc(String(t).slice(0, 5)) + '</span>'; }
  function d(i) { return ' style="--d:' + i.toFixed(2) + 's"'; }
  var MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  function cash(v) { return v >= 1e6 ? de(v / 1e6, 2) + ' Mio. $' : de(Math.round(v / 100) * 100, 0) + ' $'; }
  function path(p, X, Y, gap) { var o = '', l = null; p.forEach(function (q) { o += (l !== null && (!gap || q.x - l < gap) ? 'L' : 'M') + X(q.x).toFixed(1) + ' ' + Y(q.v).toFixed(1); l = q.x; }); return o; }
  var COVER = [[6, 8, 112], [56, 0, 128], [38, 46, 104], [2, 56, 96]], TILT = [-8, 7, -4, 9], STROKE = [[4, 1], [2.6, .62], [1.8, .5], [1.3, .45]];
  function raceFrame(s, i) {
    var f = s.frames[i], r = f.v.map(function (x, k) { return { k: k, v: x.v, s: x.s }; }).sort(function (a, b) { return b.v - a.v; });
    return r.map(function (x, pos) { return { k: x.k, pos: pos, s: x.s, w: Math.abs(x.v) / s.max * 100, neg: x.v < 0 }; });
  }
  var raceRun = 0;
  /* Zeitraffer: die Zeilen gleiten an ihren Platz. Läuft nur, solange die Szene steht; Pause hält an. */
  function raceStart(s) {
    var id = ++raceRun, doc = global.document; if (!doc || !global.setTimeout) return id;
    global.setTimeout(function () {
      var box = doc.querySelector('[data-bk-race="' + id + '"]'), year = doc.querySelector('[data-bk-year="' + id + '"]'), i = 0;
      if (!box || (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
      (function step() {
        if (!box.isConnected) return;
        if (!box.closest('.is-paused')) {
          raceFrame(s, i).forEach(function (x) { var row = box.children[x.k], b = row.querySelector('u i'); row.style.transform = 'translateY(' + x.pos * 78 + 'px)'; row.className = x.pos ? '' : 'is-first'; row.querySelector('.vr-num').textContent = x.s; b.style.width = x.w + '%'; b.className = x.neg ? 'is-neg' : ''; });
          year.textContent = s.frames[i].l; i++;
        }
        if (i < s.frames.length) global.setTimeout(step, 750);
      })();
    }, 0);
    return id;
  }
  var RENDER = {
    'bk-cover': function (s) {
      var n = s.firms.length;
      return '<div class="vr-float">' + s.firms.map(function (f, i) { var w = n === 1 ? 190 : COVER[i][2]; return '<div class="vr-fl vr-pop" style="left:' + COVER[i][0] + '%;top:' + COVER[i][1] + '%;--d:' + (i * .12).toFixed(2) + 's;rotate:' + TILT[i] + 'deg"><div class="vr-fl-t bk-fl' + (i ? '' : ' is-first') + '" style="width:' + w + 'px;height:' + w + 'px;animation-delay:' + i * .5 + 's">' + logo(f.t) + '</div></div>'; }).join('') + '</div>' +
        '<p class="vr-kick vr-a">Story</p><p class="vr-giant vr-a" style="--d:.1s;font-size:' + (n === 1 ? 60 : n === 2 ? 50 : 40) + 'px">' + s.firms.map(function (f) { return esc(f.n); }).join('<br>') + '</p><p class="vr-hook vr-a" style="--d:.2s;font-size:19px">' + mark(s.hook) + '</p>';
    },
    'bk-race': function (s) {
      var id = raceStart(s), last = raceFrame(s, s.frames.length - 1), by = {}; last.forEach(function (x) { by[x.k] = x; });
      return '<p class="vr-kick vr-a">' + esc(s.label) + '</p><div class="bk-year' + (s.long ? ' is-long' : '') + '" data-bk-year="' + id + '">' + esc(s.frames[s.frames.length - 1].l) + '</div><div class="bk-race" data-bk-race="' + id + '" style="height:' + s.firms.length * 78 + 'px">' +
        s.firms.map(function (f, i) { var x = by[i]; return '<div class="' + (x.pos ? '' : 'is-first') + '" style="transform:translateY(' + x.pos * 78 + 'px)"><p><span>' + esc(f.n) + '</span><span class="vr-num">' + esc(x.s) + '</span></p><u><i class="' + (x.neg ? 'is-neg' : '') + '" style="width:' + x.w.toFixed(1) + '%"></i></u></div>'; }).join('') + '</div>' + (s.loss ? '<p class="vr-xs">Gestrichelt: Minus.</p>' : '');
    },
    'bk-guess': function (s, st) {
      var done = st.open !== null && st.open !== undefined, right = done && s.items[st.open].t === s.best;
      return '<span class="vr-chip vr-a bk-chip">Schätz mal</span><h2 class="vr-h vr-a">' + esc(s.q) + '</h2>' + s.items.map(function (x, i) {
        return '<button type="button" class="vr-opt vr-a' + (done ? x.t === s.best ? ' is-best' : ' is-rest' : '') + '"' + d(.1 + i * .08) + (done ? ' disabled' : ' data-vr="open:' + i + '"') + '>' + logo(x.t) + '<span class="bk-gn">' + esc(x.n) + '</span>' + (done ? '<span class="vr-num">' + esc(x.s) + '</span>' : '') + '</button>';
      }).join('') + (done ? '<p class="vr-sm" role="status"><b>' + (right ? 'Richtig.' : 'Knapp daneben.') + '</b> ' + esc(s.answer) + '</p>' : '');
    },
    'bk-rows': function (s) {
      return '<p class="vr-kick vr-a">' + esc(s.label) + '</p><h2 class="vr-h vr-a">' + esc(s.title) + '</h2>' + s.rows.map(function (x, i) {
        return '<div class="vr-a"' + d(.15 + i * .15) + '><div class="vr-keep">' + logo(x.t) + '<span>' + esc(x.n) + '</span><b class="vr-num">' + esc(x.s) + '</b></div><div class="vr-meter"><i style="width:' + x.w.toFixed(1) + '%;animation-delay:' + (.3 + i * .15).toFixed(2) + 's"></i></div></div>';
      }).join('') + (s.note ? '<p class="vr-xs">' + esc(s.note) + '</p>' : '');
    },
    'bk-zeit': function (s) {
      var all = s.lines.reduce(function (a, l) { return a.concat(l.p.map(function (q) { return q[1]; })); }, []), x1 = Math.max.apply(null, s.lines.map(function (l) { return l.p[l.p.length - 1][0]; })), sc = scale(all, 190, 10, { log: true }), dt = new Date(s.from);
      var X = function (t) { return 4 + (t - s.from) / (x1 - s.from) * 342; };
      return '<p class="vr-kick vr-a">Die Zeitreise, seit ' + MON[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear() + '</p><h2 class="vr-h vr-a">Aus 10.000 $ wurden:</h2><svg class="bk-lines" viewBox="0 0 350 210" aria-hidden="true">' + s.lines.map(function (l, i) { return '<path pathLength="1" d="' + path(l.p.map(function (q) { return { x: q[0], v: q[1] }; }), X, sc.y) + '" stroke-width="' + STROKE[i][0] + '" opacity="' + STROKE[i][1] + '"/>'; }).join('') + '</svg>' +
        s.lines.map(function (l, i) { return '<div class="vr-row2 vr-a bk-zl"' + d(.5 + i * .2) + '><span><svg width="26" height="6" aria-hidden="true"><line x1="2" x2="24" y1="3" y2="3" stroke="currentColor" stroke-linecap="round" stroke-width="' + STROKE[i][0] + '" opacity="' + STROKE[i][1] + '"/></svg>' + esc(l.n) + '</span><b class="vr-num">' + cash(l.p[l.p.length - 1][1]) + '</b></div>'; }).join('') +
        '<p class="vr-xs">Logarithmische Skala, ohne Dividenden und Steuern. Vergangene Kurse sagen nichts über künftige.</p>';
    },
    'bk-karte': function (s) {
      var one = s.rows.length === 1;
      return '<div class="vr-card bk-karte"><p class="vr-kick">Vision Universe</p><p class="vr-card-t" style="font-size:' + (one ? 40 : 28) + 'px">' + s.rows.map(function (r) { return esc(r.n); }).join('<br>') + '</p><table><tr><th></th>' + s.heads.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr>' +
        s.rows.map(function (r) { return '<tr><td>' + (one ? 'Zuletzt' : esc(r.n)) + '</td>' + r.v.map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>'; }).join('') + '</table></div>' +
        '<div class="bk-mehr vr-a"' + d(.4) + '><p class="vr-kick">' + (one ? 'Reel zur Firma' : 'Reels zu den Firmen') + '</p><div>' + s.rows.map(function (r) { return '<a href="/aktie/#/' + encodeURIComponent(r.t) + '/reel">' + esc(r.n) + ' ›</a>'; }).join('') + '</div></div>' +
        '<div class="bk-cta vr-a"' + d(.5) + '><button type="button" class="vr-btn vr-btn-fg" data-vr="restart">Nochmal</button><button type="button" class="vr-btn" data-vr="close">Zum Chart</button></div><p class="vr-xs">Keine Anlageempfehlung.</p>';
    }
  };
  function register(R) { if (R && R.RENDER) Object.keys(RENDER).forEach(function (k) { R.RENDER[k] = RENDER[k]; }); }
  /** Die Auswahl als Reel für VUReel.open. */
  function reel(S, D) { var M = model(S, D), sc = M.story(), n = M.firms.map(function (x) { return M.name(x[0]); }); return { ticker: 'BAUKASTEN', logo: 'VU', name: und(n), short: und(n), scenes: sc }; }

  var api = { VERSION: VERSION, MAX_FIRMS: MAX_FIRMS, MAX_METRICS: MAX_METRICS, DEFS: DEFS, TEMPLATES: TEMPLATES, DAY: DAY, metric: metric, parse: parse, query: query, href: href, canBar: canBar, canStack: canStack, firm: firm, model: model, scale: scale, path: path,
    bucket: bucket, bucketAt: bucketAt, bucketLabel: bucketLabel, de: de, und: und, esc: esc, RENDER: RENDER, register: register, reel: reel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.VUFundamental = global.VUFundamental || {};
  global.VUFundamental.Bench = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
