/* Vision Universe · /mein-depot/core.js
   Rechenkern ohne DOM, ohne Netz und ohne Speicher: erkennt Wertpapiere in gelesenem Text, rechnet das Depot durch.
   Euro-Beträge eines Screenshots dienen hier nur dazu, Anteile in Prozent zu bilden; kein Ergebnis enthält einen Betrag.
   UMD: Browser globalThis.VUMeinDepot, Node module.exports (Tests). */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUMeinDepot = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var FORM = { aktiengesellschaft: 1, gesellschaft: 1, technologies: 1, se: 1, ag: 1, inc: 1, corp: 1, corporation: 1, plc: 1, nv: 1, sa: 1, co: 1, company: 1, ltd: 1, limited: 1, kgaa: 1, holding: 1, holdings: 1, group: 1, the: 1, com: 1, class: 1, cl: 1, vz: 1, vzo: 1, st: 1, spa: 1, asa: 1, ab: 1, oyj: 1, gmbh: 1, platforms: 1, adr: 1 };
  /* Wörter, die fast jeder ETF trägt: sie allein machen keinen Treffer. */
  var SYN = { accumulating: 'acc', thesaurierend: 'acc', thes: 'acc', distributing: 'dist', ausschuttend: 'dist', dis: 'dist', emerging: 'em', markets: 'em', sp: 'sp500' };
  var WEAK = { ucits: 1, etf: 1, fund: 1, fonds: 1, usd: 1, eur: 1, acc: 1, dist: 1, index: 1, shares: 1, d: 1, c: 1, a: 1, b: 1, i: 1 };
  /* Rufnamen, unter denen Banken-Apps diese Werte zeigen. */
  var RUF = { 'MUV2.DE': 'Münchener Rück Munich Re', 'BMW.DE': 'BMW', 'MC.PA': 'LVMH', 'RMS.PA': 'Hermes', 'MBG.DE': 'Mercedes', 'VOW3.DE': 'VW Volkswagen', 'DTE.DE': 'Telekom', 'TSM': 'TSMC Taiwan Semiconductor' };
  var HAUS = { ishares: 1, xtrackers: 1, vanguard: 1, amundi: 1, lyxor: 1, spdr: 1, invesco: 1, ubs: 1, hsbc: 1, vaneck: 1, wisdomtree: 1, fidelity: 1, deka: 1, dws: 1, templeton: 1, franklin: 1, carmignac: 1, flossbach: 1, jpmorgan: 1, pictet: 1, blackrock: 1, schroder: 1, robeco: 1, nordea: 1 };
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function norm(s) {
    return String(s || '').toLowerCase().replace(/ä|ae(?=\b)/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/s\s*&\s*p\s*-?\s*500/g, 'sp500').replace(/&/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function tokens(s) { return norm(s).split(' ').filter(Boolean).map(function (t) { return SYN[t] || t; }).filter(function (t, i, a) { return a.indexOf(t) === i; }); }

  /** Ein Verzeichnis über Aktien, ETFs und Fonds. id: "A:<Kürzel>", "E:<ISIN>", "F:<ISIN>". */
  function catalog(data) {
    var list = [], byId = {}, post = {};
    function add(o) {
      o.tok = tokens(o.name); o.core = o.tok.filter(function (t) { return o.typ === 'A' ? !FORM[t] && t.length > 1 : !WEAK[t]; });
      if (!o.core.length) o.core = o.tok;
      var i = list.push(o) - 1; byId[o.id] = o;
      o.ruf = o.typ === 'A' && RUF[o.kurz] ? tokens(RUF[o.kurz]) : null;
      o.tok.concat(o.ruf || []).filter(function (t, k, a) { return a.indexOf(t) === k; }).forEach(function (t) { (post[t] = Object.prototype.hasOwnProperty.call(post, t) ? post[t] : []).push(i); });
    }
    (data.aktien || []).forEach(function (a, i) {
      add({ id: 'A:' + a[0], typ: 'A', i: i, name: a[1], kurz: a[0], isin: a[2], d: a[3], chg: a[4], m1: a[5], hoch: a[6], seit: a[7], logo: a[8], href: a[9], kosten: 0, groesse: 0 });
    });
    (data.etfs || []).forEach(function (e, i) {
      add({ id: 'E:' + e[0], typ: 'E', i: i, name: e[2], kurz: e[0], isin: e[0], wkn: e[1], kosten: e[3], d: e[4], chg: e[5], groesse: e[6] || 0, index: e[7], klasse: e[8], h: e[9] || [], ersatz: e[10], hstand: e[11], au: e[12] === 'T' ? 'acc' : e[12] ? 'dist' : null, jahr: e[13], href: '/vorsorge/#/etf/' + e[0] });
    });
    (data.fonds || []).forEach(function (f, i) {
      add({ id: 'F:' + f.isin, typ: 'F', i: i, name: f.name, kurz: f.isin, isin: f.isin, wkn: f.wkn, kosten: f.laufendeKosten, chg: null, d: null, groesse: 1e6, fonds: f, h: [] });
    });
    var N = list.length, idf = {};
    Object.keys(post).forEach(function (t) { idf[t] = Math.log(1 + N / post[t].length) * (WEAK[t] ? 0.1 : 1); });
    return { list: list, byId: byId, post: post, idf: idf, max: Math.log(1 + N), data: data, aktien: data.aktien || [], namen: data.namen || [] };
  }

  function near(a, b) { // höchstens ein Lesefehler
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++e > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return e + (a.length - i) + (b.length - j) <= 1;
  }

  /** Bestes Papier für eine Textzeile: {id, sicher 0..1} oder null. */
  function match(cat, line) {
    var raw = String(line || ''), up = raw.toUpperCase(), isin = up.match(/\b[A-Z]{2}[A-Z0-9]{9}[0-9]\b/), hit = null;
    if (isin) { hit = cat.list.filter(function (o) { return o.isin === isin[0]; })[0]; if (hit) return { id: hit.id, sicher: 1 }; }
    var wkn = up.match(/\b(?=[A-Z0-9]*[0-9])[A-Z0-9]{6}\b/g) || [];
    for (var w = 0; w < wkn.length; w++) { hit = cat.list.filter(function (o) { return o.wkn === wkn[w]; })[0]; if (hit) return { id: hit.id, sicher: 1 }; }
    var q = tokens(raw.replace(/[-+−]?\d[\d.,]*\s*(€|%|stk|stück|\$)/gi, ' ').replace(/[€%▲▼$]/g, ' ')).filter(function (t) { return !/^\d+$/.test(t) || cat.idf[t]; }).slice(0, 14);
    if (!q.length) return null;
    q = q.map(function (t) {
      if (cat.post[t] || t.length < 6) return t;
      var k = Object.keys(cat.post); for (var i = 0; i < k.length; i++) if (k[i].length > 5 && near(t, k[i])) return k[i];
      return t;
    });
    var haus = q.filter(function (t) { return HAUS[t]; })[0];
    var seen = {}, best = null, sumQ = 0;
    q.forEach(function (t) { sumQ += (cat.idf[t] || (t.length < 3 ? 1 : cat.max * 0.5)); (cat.post[t] || []).forEach(function (i) { seen[i] = 1; }); });
    Object.keys(seen).forEach(function (i) {
      var o = cat.list[i], common = o.core.filter(function (t) { return q.indexOf(t) >= 0; });
      var ruf = o.ruf && o.ruf.some(function (t) { return q.indexOf(t) >= 0 && !o.core.some(function (c) { return c === t && o.core.length > 1 && t.length < 4; }); });
      if (!common.length && !ruf) return;
      if (o.typ === 'A' && common.length < o.core.length && !ruf) return; // Aktien: der ganze Name muss dastehen
      if (haus && o.typ !== 'A' && o.tok.indexOf(haus) < 0) return; // anderer Anbieter: lieber kein Treffer als ein falscher
      var all = o.tok.concat(o.ruf || []).filter(function (t, k, a) { return a.indexOf(t) === k; }).filter(function (t) { return q.indexOf(t) >= 0; });
      function sum(a) { return a.reduce(function (s, t) { return s + (cat.idf[t] || 0); }, 0); }
      var got = sum(all), score = 2 * got / (sumQ + sum(o.tok));
      if (o.typ === 'A') score = Math.max(score, got / sumQ);
      /* Gleichstand: bei ETFs der größere Fonds, bei Aktien die Heimatbörse mit ISIN. */
      var rank = score + Math.min(0.06, Math.log(1 + (o.groesse || 0)) / 200) + (o.au && q.indexOf(o.au) >= 0 ? 0.03 : 0) + (o.typ === 'A' && o.isin ? 0.01 : 0) + (o.jahr ? (2100 - o.jahr) / 1e5 : 0);
      if (!best || rank > best.rank) best = { id: o.id, sicher: Math.min(1, score), rank: rank };
    });
    return best && best.sicher >= 0.52 ? { id: best.id, sicher: Math.round(best.sicher * 100) / 100 } : null;
  }

  function amounts(line) {
    var out = [], m, re = /([-+−]?)\s*(\d{1,3}(?:[.\s'’]\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?|\d{1,3}(?:,\d{3})+\.\d{2}|\d+\.\d{2})\s*(?:€|EUR\b)|€\s*(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?)/g;
    while ((m = re.exec(line))) {
      if (m[1] && m[1] !== '') continue; // Gewinn oder Verlust, kein Bestand
      var s = (m[2] || m[3]).replace(/[\s'’]/g, ''), dec = /[.,]\d{1,2}$/.exec(s), v;
      v = dec ? Number(s.slice(0, dec.index).replace(/[.,]/g, '') + '.' + dec[0].slice(1)) : Number(s.replace(/[.,]/g, ''));
      if (isNum(v) && v > 0) out.push(v);
    }
    return out;
  }

  var KOPF = /^(depot|gesamt|summe|portfolio|cash|guthaben|verf.gbar|heute|kaufen|verkaufen|wertpapiere|suche|investments?|positionen|mein)\b/i;
  /** Gelesener Text -> [{id, sicher, w}] mit w = Anteil in % (Summe 100). Ohne lesbare Beträge bekommen alle den gleichen Anteil. */
  function parse(cat, text) {
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l.length > 1; });
    var rows = [], cur = null, offen = null, fremd = [];
    lines.forEach(function (l) {
      var m = /[a-zA-Z]{2}/.test(l) && !KOPF.test(l) ? match(cat, l) : null;
      if (/^(cash|guthaben|verf.gbar|verrechnungskonto|gesamt|summe)/i.test(l)) { cur = offen = null; return; }
      if (m) offen = null; else if (/^[a-zäöü]/i.test(l) && /[a-zäöü]{4}/i.test(l) && !KOPF.test(l) && !NEBEN.test(l)) offen = l.replace(/[-+−]?\d[\d.,]*\s*(€|%|EUR).*$/, '').trim();
      if (m && !(cur && cur.id === m.id)) { cur = { id: m.id, sicher: m.sicher, v: 0 }; rows.push(cur); }
      var am = amounts(l);
      /* Ein Name ohne Treffer mit eigenem Betrag ist ein Wert, den wir nicht kennen: melden statt dem Vorgänger zurechnen. */
      if (offen && am.length && !(cur && cur.v === 0)) { if (fremd.indexOf(offen) < 0) fremd.push(offen); cur = null; return; }
      if (cur) am.forEach(function (v) { if (v > cur.v) cur.v = v; });
    });
    var byId = {}, list = [];
    rows.forEach(function (r) { if (byId[r.id]) { byId[r.id].v += r.v; return; } byId[r.id] = r; list.push(r); });
    var mit = list.every(function (r) { return r.v > 0; }), sum = list.reduce(function (s, r) { return s + r.v; }, 0);
    return { mitAnteil: mit && list.length > 0, fremd: fremd, rows: list.map(function (r) { return { id: r.id, sicher: r.sicher, w: Math.round(1000 * (mit ? r.v / sum : 1 / list.length)) / 10 }; }) };
  }

  /** Suche zum Antippen. */
  function search(cat, q, max) {
    var t = norm(q), u = String(q || '').trim().toUpperCase(); if (t.length < 2) return [];
    var parts = t.split(' ').map(function (x) { return SYN[x] || x; }), out = [];
    cat.list.forEach(function (o) {
      var s = 0;
      if (o.isin === u || o.wkn === u || o.kurz === u) s = 100;
      else if (parts.every(function (p) { return o.tok.some(function (k) { return k.indexOf(p) === 0; }); })) s = 10 + (o.tok[0].indexOf(parts[0]) === 0 ? 5 : 0) + (o.typ === 'F' ? 4 : 0) + (o.core.length === parts.length && o.core[0] === parts[0] ? 8 : 0) + Math.min(6, (o.groesse || 0) / 20000) + (o.typ === 'A' && o.isin ? 1 : 0) - o.tok.length * 0.1;
      if (s) out.push([s, o]);
    });
    return out.sort(function (a, b) { return b[0] - a[0]; }).slice(0, max || 12).map(function (x) { return x[1]; });
  }

  var NEBEN = /^(aktien?|etfs?|fonds|st.ck|stk|gewinn|verlust|rendite|kurs|wert|einstand|kaufkurs|performance|seit|anteile?|isin|wkn|technologie|finanzen)\b/i;
  function days(a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) / 864e5; }

  /** Das ganze Depot. pos: [{id, w}] -> Anteile normiert, Tagesbewegung, Durchsicht, Kosten. */
  function analyse(cat, pos) {
    var rows = (pos || []).map(function (p) { return { o: cat.byId[p.id], w: Number(p.w) }; }).filter(function (r) { return r.o && r.w > 0; });
    var sum = rows.reduce(function (s, r) { return s + r.w; }, 0);
    rows.forEach(function (r) { r.w = r.w / sum; });
    rows.sort(function (a, b) { return b.w - a.w; });
    /* Tag: nur Werte, deren letzter Kurs höchstens vier Kalendertage hinter dem neuesten liegt (Wochenende, Feiertag). */
    var neu = rows.map(function (r) { return r.o.d; }).filter(Boolean).sort().pop() || null, wd = 0, td = 0;
    rows.forEach(function (r) { r.chg = isNum(r.o.chg) && r.o.d && days(r.o.d, neu) <= 4 ? r.o.chg : null; if (r.chg !== null) { wd += r.w; td += r.w * r.chg; } });
    /* Durchsicht */
    var firm = {}, ohne = 0, rest = 0, ersatz = false;
    function put(key, name, w, direkt) { var f = firm[key] = firm[key] || { key: key, name: name, direkt: 0, versteckt: 0, ueber: 0 }; if (direkt) f.direkt += w; else { f.versteckt += w; f.ueber++; } }
    rows.forEach(function (r) {
      var o = r.o;
      if (o.typ === 'A') return put(firmKey(o.name), o.name, r.w, true);
      var h = o.h;
      if (o.typ === 'F') { var t = (o.fonds && o.fonds.top10) || []; if (!t.length) { ohne += r.w; return; } var s = 0; t.forEach(function (x) { s += x[1]; var m = aktie(cat, x[0]); put(firmKey(m ? m.name : x[0]), m ? m.name : x[0], r.w * x[1] / 100, false); }); rest += r.w * Math.max(0, 1 - s / 100); return; }
      if (!h.length) { ohne += r.w; return; }
      if (o.ersatz) ersatz = true;
      var got = 0;
      for (var i = 0; i < h.length; i += 2) { var n = h[i] >= 0 ? cat.aktien[h[i]][1] : cat.namen[-1 - h[i]], g = h[i + 1] / 1e4; got += g; put(firmKey(n), n, r.w * g, false); }
      rest += r.w * Math.max(0, 1 - got);
    });
    var firmen = Object.keys(firm).map(function (k) { var f = firm[k]; f.w = f.direkt + f.versteckt; return f; }).sort(function (a, b) { return b.w - a.w; });
    /* Kosten: laufend, in % des Depots je Jahr. Unbekannte Kosten zählen nie als null. */
    var k = 0, bekannt = 0;
    rows.forEach(function (r) { if (isNum(r.o.kosten)) { bekannt += r.w; r.k = r.w * r.o.kosten; k += r.k; } else r.k = null; });
    var teuer = rows.filter(function (r) { return r.k > 0; }).sort(function (a, b) { return b.k - a.k; })[0] || null;
    var mit = rows.filter(function (r) { return r.chg !== null; }).map(function (r) { return { r: r, c: r.w * r.chg }; }).sort(function (a, b) { return b.c - a.c; });
    return {
      rows: rows, stand: neu, tag: wd ? td / wd : null, tagAbdeckung: wd,
      hoch: mit[0] && mit[0].c > 0 ? mit[0].r : null, runter: mit.length && mit[mit.length - 1].c < 0 ? mit[mit.length - 1].r : null,
      firmen: firmen, versteckt: firmen.filter(function (f) { return f.direkt > 0 && f.versteckt > 0; })[0] || null, ohneDurchsicht: ohne, rest: rest, ersatz: ersatz,
      kosten: bekannt ? k : null, kostenAbdeckung: bekannt, teuerster: teuer && k > 0 ? { r: teuer, anteil: teuer.k / k } : null
    };
  }
  /* Eine Firma, ein Schlüssel: „NVIDIA“, „NVIDIA CORP“ und „Nvidia“ sind dieselbe. */
  function firmKey(n) { var t = tokens(n).filter(function (x) { return !FORM[x] && x.length > 1; }); return (t.length ? t : tokens(n)).join(' ').replace(/^alphabet.*/, 'alphabet'); }
  function aktie(cat, n) { var k = firmKey(n); cat.fk = cat.fk || cat.list.reduce(function (m, o) { if (o.typ === 'A') { var x = firmKey(o.name); if (!m[x]) m[x] = o; } return m; }, {}); return Object.prototype.hasOwnProperty.call(cat.fk, k) ? cat.fk[k] : null; }

  /** Endwert eines Sparplans. rate je Monat, jahre, brutto und kosten in % p. a., aufschlag in % je Kauf. */
  function sparplan(rate, jahre, brutto, kosten, aufschlag) {
    var r = (1 + brutto / 100) * (1 - kosten / 100) - 1, i = Math.pow(1 + r, 1 / 12) - 1, n = jahre * 12, m = rate / (1 + (aufschlag || 0) / 100);
    return Math.abs(i) < 1e-12 ? m * n : m * (Math.pow(1 + i, n) - 1) / i;
  }

  /** Anzeigename ohne Rechtsform. */
  function kurzname(n) {
    var s = String(n || '').replace(/\s+(Aktiengesellschaft|AG|SE|N\.?V\.?|S\.?A\.?|S\.?p\.?A\.?|A\/S|ASA|PLC|Inc\.?|Corp\.?|Class [A-C]|UCITS ETF|UCITS)(?=\s|$)/gi, '').replace(/\s+(\(?(USD|EUR)\)?)?\s*(Acc|Accumulating|Dist|Distributing|[12][CD])?$/i, '').trim() || String(n);
    if (/^M.nchener R.ckvers/i.test(s)) return 'Münchener Rück';
    if (/^Bayerische Motoren/i.test(s)) return 'BMW';
    return s === s.toUpperCase() && s.length > 4 ? s.toLowerCase().replace(/(^|[\s-])\S/g, function (c) { return c.toUpperCase(); }) : s;
  }

  /** Nur Kennung und Anteil gehen in den Speicher. */
  function pack(pos) { return JSON.stringify((pos || []).filter(function (p) { return p && p.w > 0; }).map(function (p) { return [p.id, Math.round(p.w * 10) / 10]; })); }
  function unpack(s) { try { return JSON.parse(s).filter(function (x) { return Array.isArray(x) && typeof x[0] === 'string' && x[1] > 0 && x[1] <= 1000; }).map(function (x) { return { id: x[0], w: x[1] }; }); } catch (e) { return []; } }

  return Object.freeze({ norm: norm, tokens: tokens, catalog: catalog, match: match, amounts: amounts, parse: parse, search: search, analyse: analyse, sparplan: sparplan, firmKey: firmKey, kurzname: kurzname, pack: pack, unpack: unpack });
});
