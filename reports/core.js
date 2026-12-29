/* Reports (/reports/) – Rechenkern und PDF.
   Ein Report ist ein Rezept (Grundmenge, Bedingungen, Spalten, Sortierung, Bausteine) von wenigen hundert Zeichen.
   Gerechnet wird im Browser auf dem gemeinsamen Datenstand des Abends (/reports/data/data.js, products/reports/producer/build-data.mjs);
   das PDF entsteht über den Druckdialog. Kein Server, keine Kundendaten. Oberfläche: app.js. */
(function () {
  'use strict';
  var D = window.VU_REPORT_DATA; if (!D || !D.cols) return;
  var C = D.cols, N = C.s.length;
  /* Europa (20.12.2026): data.js trägt einen eigenen Block `europe` (products/reports/producer/build-data.mjs#buildEuropeReportData).
     Seine Zeilen werden hier hinten angehängt; die US-Zeilen bleiben unverändert (Spalten, die nur Europa hat, sind dort null).
     Europa wird behandelt wie neu aufgenommene US-Aktien (Owner 21.12.2026): „Alle Aktien“, die Sektoren und die Watchlist rechnen
     gemischt (MIXED); „Alle US-Aktien“, US-Indizes und Discover-Listen = US; „Alle Europa-Aktien“, europäische Indizes und Börsenländer
     = Europa (optionaler Reiter). Gemischt gilt eine Basis: Beträge (Kurs, Börsenwert) werden für Grenzen, Sortierung und Mediane mit
     genau einem EZB-Referenzkurs EUR/USD (europe.compare, wie im Screener: screener/engine/adapters.js) in US-Dollar umgerechnet;
     angezeigt werden europäische Zeilen weiter in Euro. Quoten wie KGV, Margen und Renditen sind währungsfrei. */
  var EUB = D.europe && D.europe.cols && D.europe.cols.s ? D.europe : null, NUS = N, EU_IDX = {};
  if (EUB) {
    var NE = EUB.cols.s.length, nul = function (n) { var a = []; for (var z = 0; z < n; z++) a.push(null); return a; }, ks = {};
    Object.keys(C).concat(Object.keys(EUB.cols)).forEach(function (k) { ks[k] = 1; });
    Object.keys(ks).forEach(function (k) { C[k] = (C[k] || nul(NUS)).concat(EUB.cols[k] || nul(NE)); });
    D.spark = (D.spark || nul(NUS)).concat(EUB.spark || nul(NE));
    N = C.s.length;
    for (var e0 = NUS; e0 < N; e0++) (C.idx[e0] || []).forEach(function (x) { EU_IDX[x] = 1; });
  }
  /* Firmennamen der Quelle tragen den Apostroph als Akzentzeichen (McDonald`s) */
  C.n = C.n.map(function (n) { return typeof n === 'string' ? n.replace(/`/g, '’') : n; });
  var isEU = function (i) { return !!(C.rg && C.rg[i] === 'EUROPE'); };
  var regionOf = function (b) {
    if (!EUB) return 'US';
    if (b === 'eu' || b.indexOf('land:') === 0 || EU_IDX[b]) return 'EUROPE';
    return b === 'all' || b === 'wl' || b.indexOf('sec:') === 0 ? 'MIXED' : 'US';
  };
  var REG = 'US', CUR = 'USD';
  var setReg = function (b) { REG = regionOf(b); CUR = REG === 'EUROPE' ? 'EUR' : 'USD'; };
  var regIds = function () { var a = []; for (var z = 0; z < N; z++) if (REG === 'MIXED' || (REG === 'EUROPE') === isEU(z)) a.push(z); return a; };
  /* Vergleichskurs EUR -> USD (EZB) für gemischte Reports; fehlt er, nehmen europäische Zeilen an Beträgen nicht teil */
  var CMP = EUB && EUB.compare && EUB.compare.currency === 'USD' && EUB.compare.perUnit && EUB.compare.perUnit.EUR > 0 ? EUB.compare : null;
  var MONEY = { usd: 1, big: 1 };
  /* Wert einer Zelle für Grenzen, Sortierung und Mediane: gemischt europäische Beträge in US-Dollar, sonst unverändert */
  var val = function (k, i) {
    var v = C[k] ? C[k][i] : null;
    if (v == null || REG !== 'MIXED' || !isEU(i) || !F[k] || !MONEY[F[k].u]) return v;
    return CMP ? v * CMP.perUnit.EUR : null;
  };
  var country = function (c) { return EUB && EUB.countries && EUB.countries[c] || c || ''; };
  /* Gruppe einer Zeile: der Sektor; nur im Europa-Reiter das Börsenland (der Sektor liegt für Europa erst für einen Teil vor).
     Angezeigt wird bei Europa „Sektor · Börsenland“, wenn er vorliegt. */
  var grpName = function (i) { return isEU(i) && REG === 'EUROPE' ? country(C.co[i]) : D.sectors[C.sec[i]] || ''; };
  var secName = function (i) { return isEU(i) ? (C.sec[i] && D.sectors[C.sec[i]] ? D.sectors[C.sec[i]] + ' · ' : '') + country(C.co[i]) : D.sectors[C.sec[i]] || ''; };
  var asOfReg = function () { return REG === 'EUROPE' && EUB.asOf ? EUB.asOf : D.asOf; };
  /* Tag des letzten Schlusses je Zeile (europe.closes; ältere Datenstände haben nur europe.asOf) und der Stand einer Auswahl:
     ein Datum oder „23.12. bis 24.12.2026“, wenn die Börsen verschieden lange offen hatten. */
  var closeDay = function (i) { return isEU(i) ? (EUB.closes && EUB.closes[i - NUS]) || EUB.asOf || D.asOf : D.asOf; };
  function stand(ids) {
    var d = (ids || []).map(closeDay).filter(Boolean).sort(), a = d[0], b = d[d.length - 1];
    if (!a) return dateDe(asOfReg());
    return a === b ? dateDe(a) : (a.slice(0, 4) === b.slice(0, 4) ? dateDe(a).slice(0, 6) : dateDe(a)) + ' bis ' + dateDe(b);
  }
  /* Discover-Listen: Der Datenstand trägt nur die vorderen Plätze (die Karten der Reihe), nicht alle Aktien der Reihe. */
  function listNote(b) {
    var l = b.indexOf('list:') === 0 ? LISTS[b.slice(5)] : null;
    return l && l.matched > l.symbols.length ? 'Grundlage: ' + nf(l.symbols.length, 0) + ' Aktien von den vorderen Plätzen der Discover-Reihe (ab ' + usd(3e8, 0, 'USD') + ' Börsenwert), nicht alle ' + nf(l.matched, 0) + ' Aktien der Reihe.' : '';
  }
  /* Kennzahlen, für die mindestens eine Zeile einen Wert hat: eine Spalte nur aus Strichen sagt nichts. */
  function withValue(keys, ids) { return keys.filter(function (k) { return C[k] && ids.some(function (i) { return C[k][i] != null; }); }); }
  var APP = 'https://research.visionuniverse.de';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); };

  /* ---------- Kennzahlen (eine Definition für App, Tabelle, PDF und Methodik-Seite) ---------- */
  var F = {
    price: { l: 'Kurs', u: 'usd', g: 'Kurs', d: 'Letzter Tagesschlusskurs in US-Dollar.' },
    chg1d: { l: 'Tag', u: 'pct', tone: 1, g: 'Kurs', d: 'Veränderung zum Schluss des Vortags.' },
    mcap: { l: 'Börsenwert', u: 'big', g: 'Kurs', d: 'Kurs × ausstehende Aktien laut letztem Unternehmensbericht.' },
    perf1m: { l: '1 Monat', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über einen Monat.' },
    perf3m: { l: '3 Monate', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über drei Monate.' },
    perf6m: { l: '6 Monate', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über sechs Monate.' },
    perfYtd: { l: 'Seit Jahresbeginn', s: 'Lfd. Jahr', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung seit dem letzten Schluss des Vorjahres.' },
    perf1y: { l: '1 Jahr', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über zwölf Monate.' },
    dist52wH: { l: 'Abstand zum 52-Wochen-Hoch', s: 'Zum Hoch', u: 'pct', g: 'Kurs', d: 'Schlusskurs gegenüber dem höchsten Schluss der letzten zwölf Monate.' },
    rsPct: { l: 'Relative Stärke (Rang)', s: 'Rel. Stärke', u: 'score', g: 'Kurs', d: 'Rang der Kursstärke im Universum, 0 bis 100.' },
    rsi14: { l: 'RSI (14 Tage)', s: 'RSI', u: 'num', g: 'Kurs', d: 'RSI nach Wilder, 14 Tage, Tagesschluss.' },
    pe: { l: 'KGV', u: 'x', g: 'Bewertung', d: 'Kurs / Gewinn je Aktie der letzten zwölf Monate (TTM).' },
    pe1y: { l: 'KGV vor 1 Jahr', s: 'KGV vor 1 J.', u: 'x', calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KGV × (1 + Gewinnwachstum TTM) / (1 + Kurs 1 Jahr). Näherung ohne Veränderung der Aktienzahl.' },
    dpe: { l: 'KGV-Veränderung', s: 'KGV Δ', u: 'pct', arrow: 1, calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KGV heute gegenüber KGV vor einem Jahr.' },
    ps: { l: 'KUV', u: 'x', g: 'Bewertung', d: 'Börsenwert / Umsatz der letzten zwölf Monate (TTM).' },
    ps1y: { l: 'KUV vor 1 Jahr', s: 'KUV vor 1 J.', u: 'x', calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KUV × (1 + Umsatzwachstum TTM) / (1 + Kurs 1 Jahr). Näherung ohne Veränderung der Aktienzahl.' },
    dps: { l: 'KUV-Veränderung', s: 'KUV Δ', u: 'pct', arrow: 1, calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KUV heute gegenüber KUV vor einem Jahr.' },
    pb: { l: 'KBV', u: 'x', g: 'Bewertung', d: 'Börsenwert / Eigenkapital laut letztem Bericht.' },
    evEbitda: { l: 'EV/EBITDA', u: 'x', g: 'Bewertung', d: 'Unternehmenswert / EBITDA (TTM).' },
    fcfYield: { l: 'FCF-Rendite', u: 'pct', g: 'Bewertung', d: 'Freier Cashflow (TTM) / Börsenwert.' },
    revGrowth: { l: 'Umsatzwachstum', s: 'Umsatz +', u: 'pct', tone: 1, g: 'Geschäft', d: 'Umsatz der letzten zwölf Monate gegenüber dem Vorjahreszeitraum.' },
    niGrowthTtm: { l: 'Gewinnwachstum', s: 'Gewinn +', u: 'pct', tone: 1, g: 'Geschäft', d: 'Gewinn der letzten zwölf Monate gegenüber dem Vorjahreszeitraum.' },
    grossMargin: { l: 'Bruttomarge', u: 'pct', g: 'Geschäft', d: 'Bruttogewinn / Umsatz (TTM).' },
    opMargin: { l: 'Operative Marge', s: 'Op. Marge', u: 'pct', g: 'Geschäft', d: 'Operatives Ergebnis / Umsatz (TTM).' },
    netMargin: { l: 'Nettomarge', u: 'pct', g: 'Geschäft', d: 'Gewinn / Umsatz (TTM).' },
    roic: { l: 'Kapitalrendite (ROIC)', s: 'ROIC', u: 'pct', g: 'Geschäft', d: 'Operatives Ergebnis nach Steuern / eingesetztes Kapital.' },
    debtToEquity: { l: 'Schulden / Eigenkapital', s: 'Schulden/EK', u: 'x', g: 'Geschäft', d: 'Finanzschulden / Eigenkapital laut letztem Bericht.' },
    fQuality: { l: 'Quant-Faktor Qualität', s: 'Qualität', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Qualität, 0 bis 100 (Faktorevidenz Quant V2).' },
    fGrowth: { l: 'Quant-Faktor Wachstum', s: 'Wachstum', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Wachstum, 0 bis 100.' },
    fProfitability: { l: 'Quant-Faktor Profitabilität', s: 'Profitab.', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Profitabilität, 0 bis 100.' },
    fValue: { l: 'Quant-Faktor Bewertung', s: 'Bewertung', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Bewertung, 0 bis 100.' },
    fMomentum: { l: 'Quant-Faktor Momentum', s: 'Momentum', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Momentum, 0 bis 100.' },
    fRisk: { l: 'Quant-Faktor Risiko', s: 'Risiko', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Risiko, 0 bis 100 (höher = ruhiger).' },
    perf1w: { l: 'Woche (5 Handelstage)', s: 'Woche', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über fünf Handelstage.' },
    fcfMargin: { l: 'FCF-Marge', u: 'pct', g: 'Geschäft', d: 'Freier Cashflow / Umsatz (TTM).' },
    roe: { l: 'Eigenkapitalrendite', s: 'EK-Rendite', u: 'pct', g: 'Geschäft', d: 'Gewinn / Eigenkapital.' },
    divYield: { l: 'Dividendenrendite', s: 'Div.-Rendite', u: 'pct', g: 'Dividende', d: 'Gezahlte Dividenden des letzten Geschäftsjahres / Börsenwert heute.' },
    divGr: { l: 'Dividendenwachstum', s: 'Div. +', u: 'pct', tone: 1, g: 'Dividende', d: 'Dividende je Aktie gegenüber dem Vorjahr.' },
    divYrs: { l: 'Dividende steigt seit', s: 'Steigt seit', u: 'yrs', g: 'Dividende', d: 'Geschäftsjahre in Folge mit höherer Dividende je Aktie (split-bereinigt, ab Beginn der SEC-Daten).' },
    payout: { l: 'Ausschüttung / Free Cashflow', s: 'Ausschüttung', u: 'pct', g: 'Dividende', d: '(Dividenden + Aktienrückkäufe) / freier Cashflow. Über 100 %: Es wird mehr ausgeschüttet, als an freiem Cashflow entsteht.' },
    repAgo: { l: 'Zahlen gemeldet am', s: 'Gemeldet', u: 'ago', g: 'Termine', d: 'Tag, an dem der jüngste Quartals- oder Jahresbericht bei der SEC eingereicht wurde.' }
  };
  var GROUPS = ['Kurs', 'Bewertung', 'Geschäft', 'Dividende', 'Termine', 'Quant'];
  var PER = 22; /* Tabellenzeilen je A4-Seite */
  var QF = ['fQuality', 'fGrowth', 'fProfitability', 'fValue', 'fMomentum', 'fRisk'];
  C.dpe = C.pe.map(function (v, i) { return v > 0 && C.pe1y[i] > 0 ? v / C.pe1y[i] - 1 : null; });
  C.dps = C.ps.map(function (v, i) { return v > 0 && C.ps1y[i] > 0 ? v / C.ps1y[i] - 1 : null; });
  var IDX = {}; C.s.forEach(function (s, i) { IDX[s] = i; });
  var LISTS = {}; D.lists.forEach(function (l) { LISTS[l.id] = l; });

  /* ---------- Zahlenformat ---------- */
  var nf = function (v, d) { return v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  // Beträge nur über den gemeinsamen Formatierer (quant/engines/fx/money-format.js); dec = Nachkommastellen der Kurzform, ohne dec der volle Kurs
  // ccy: Währung der Zeile (Einheit je Zeile); ohne Angabe die Währung der Region des Reports (US: USD, Europa: EUR)
  var usd = function (v, dec, ccy) {
    var M = window.VUFx && window.VUFx.Format; ccy = ccy || CUR;
    if (!M) return nf(v, dec == null ? 2 : 0) + ' ' + ccy;
    return dec == null ? M.formatPrice(v, ccy, { numberLocale: 'de-DE' }) : M.formatCompact(v, ccy, { numberLocale: 'de-DE', decimals: dec, trimZeros: dec === 1 });
  };
  var limit = function (k, v) { var u = F[k].u; return u === 'big' ? usd(v * 1e9, 1) : u === 'usd' ? usd(v) : u === 'yrs' ? v + ' Jahren' : u === 'ago' ? v + ' Tage' : nf(v, v % 1 ? 1 : 0) + (u === 'pct' ? ' %' : ''); };
  /* Tag relativ zum Datenstand: ago = vor v Tagen, in = in v Tagen */
  var WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  function dayOf(v) { var t = Date.parse(D.asOf + 'T12:00:00Z') + v * 864e5, d = new Date(t); return d; }
  function dayDe(v, wd) { var d = dayOf(v); return (wd ? WD[d.getUTCDay()] + ' ' : '') + ('0' + d.getUTCDate()).slice(-2) + '.' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '.'; }
  function fmt(k, v, i) {
    if (v == null || !isFinite(v)) return '–';
    var u = F[k].u, cc = i != null ? C.cur && C.cur[i] || 'USD' : null;
    if (u === 'pct') { var p = v * 100, a = Math.abs(p); return (p > 0 && (F[k].tone || F[k].arrow) ? '+' : p < 0 ? '−' : '') + nf(a, a >= 100 ? 0 : 1) + ' %'; } /* Pluszeichen nur bei Veränderungen: eine Rendite oder Marge ist ein Stand */
    if (u === 'x') return nf(v, v >= 100 ? 0 : 1);
    if (u === 'usd') return usd(v, null, cc);
    if (u === 'big') return usd(v, v >= 1e12 ? 2 : v >= 1e9 ? 1 : 0, cc);
    if (u === 'score') return nf(v, 0);
    if (u === 'yrs') return nf(v, 0) + (v === 1 ? ' Jahr' : ' Jahren');
    if (u === 'ago') return dayDe(-v, 1);
    return nf(v, 1);
  }
  var plain = function (k, v, i) { return fmt(k, v, i).replace(/^\+/, ''); };
  var toRaw = function (k, v) { return F[k].u === 'pct' ? v / 100 : F[k].u === 'big' ? v * 1e9 : v; };
  function median(a) { a = a.filter(function (x) { return x != null; }).sort(function (x, y) { return x - y; }); if (!a.length) return null; var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  var dateDe = function (iso) { var p = iso.split('-'); return p[2] + '.' + p[1] + '.' + p[0]; };

  /* ---------- Rezept ---------- */
  var BASES = [['all', 'Alle Aktien'], ['us', 'Alle US-Aktien'], ['SP500', 'S&P 500'], ['NDX', 'Nasdaq-100'], ['DJIA', 'Dow Jones'], ['wl', 'Meine Watchlist'], ['eu', 'Alle Europa-Aktien']];
  var BLOCKS = [['cover', 'Deckblatt mit Kennzahlen'], ['chart', 'Grafiken'], ['table', 'Tabelle'], ['cards', 'Steckbriefe der ersten sechs'], ['method', 'Regeln, Definitionen, Hinweise']];
  var NAMES = {}; /* Anzeigenamen der Discover-Reihen und Themen, gesetzt von app.js (VUR.names) */
  function baseLabel(b) { if (NAMES[b]) return (b.indexOf('list:thema-') === 0 ? 'Thema ' : 'Discover: ') + NAMES[b]; if (b.indexOf('sec:') === 0) return 'Sektor ' + (D.sectors[b.slice(4)] || b.slice(4)); if (b.indexOf('land:') === 0) return 'Börsenland ' + country(b.slice(5)); if (b.indexOf('list:') === 0) { var l = LISTS[b.slice(5)]; return 'Discover: ' + cap(l ? l.title : b.slice(5)); } return (BASES.filter(function (x) { return x[0] === b; })[0] || [0, b])[1]; }
  function cap(t) { return t.charAt(0) + t.slice(1).toLowerCase().replace(/(^|[\s+–-])([a-zäöü])/g, function (m, a, b) { return a + b; }); }
  var enc = function (r) { return btoa(unescape(encodeURIComponent(JSON.stringify(r)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  var dec = function (s) { try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; } };
  var ALLK = ['cover', 'notes', 'chart', 'table', 'cards', 'profile', 'method'];
  var store = { get: function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  /* Watchlist: dieselbe Liste im Gerät wie Discover und Screener (screener/engine/store.js) */
  var watchlist = function () { var a = store.get('vu-discover-watchlist-v1', []); return (Array.isArray(a) ? a : []).filter(function (s) { return IDX[s] != null; }); };
  /* Europa-Liste von Discover und Screener (vu.core.europe.watchlist.v1, securityIds); Zeilen über die Spalte eu */
  var EUX = {}; if (EUB) for (var e3 = NUS; e3 < N; e3++) if (C.eu[e3]) EUX[C.eu[e3]] = e3;
  var watchlistEu = function () { var v = store.get('vu.core.europe.watchlist.v1', null), a = v && Array.isArray(v.securityIds) ? v.securityIds : []; return a.filter(function (s) { return EUX[s] != null; }); };

  /* ---------- Rechnen ---------- */
  function run(r) {
    var ids = [];
    setReg(r.b);
    if (r.b === 'eu') { for (var e1 = 0; e1 < N; e1++) if (isEU(e1)) ids.push(e1); }
    else if (r.b.indexOf('land:') === 0) { for (var e2 = 0; e2 < N; e2++) if (isEU(e2) && C.co[e2] === r.b.slice(5)) ids.push(e2); }
    else if (r.b.indexOf('list:') === 0) (LISTS[r.b.slice(5)] || { symbols: [] }).symbols.forEach(function (s) { ids.push(IDX[s]); });
    else if (r.b === 'wl') { watchlist().forEach(function (s) { ids.push(IDX[s]); }); watchlistEu().forEach(function (s) { ids.push(EUX[s]); }); }
    else if (r.b.indexOf('sec:') === 0) { for (var j = 0; j < N; j++) if (C.sec[j] === r.b.slice(4)) ids.push(j); }
    else for (var i = 0; i < N; i++) if (r.b === 'all' || (r.b === 'us' ? !isEU(i) : (C.idx[i] || []).indexOf(r.b) >= 0)) ids.push(i);
    var base = ids.length;
    r.f.forEach(function (c) {
      if (!F[c[0]] || c[2] === '' || c[2] == null || isNaN(c[2])) return;
      var k = c[0], v = toRaw(k, +c[2]);
      ids = ids.filter(function (i) { var x = val(k, i); return x != null && (c[1] === 'gte' ? x >= v : x <= v); });
    });
    var sk = r.s[0], dir = r.s[1];
    ids.sort(function (a, b) { var x = val(sk, a), y = val(sk, b); if (x == null) return y == null ? 0 : 1; if (y == null) return -1; return dir * (x - y); });
    return { base: base, all: ids, rows: ids.slice(0, r.n || ids.length) };
  }
  function ruleText(r) {
    setReg(r.b);
    var p = [baseLabel(r.b)];
    r.f.forEach(function (c) { if (F[c[0]] && c[2] !== '' && c[2] != null) p.push(F[c[0]].l + (c[1] === 'gte' ? ' ab ' : ' bis ') + limit(c[0], +c[2])); });
    return p.join(' · ') + ' · sortiert nach ' + F[r.s[0]].l + (r.s[1] < 0 ? ' (höchste zuerst)' : ' (niedrigste zuerst)');
  }

  var cur = null, res = null, lastHtml = '';

  /* ---------- Unternehmensprofile: dieselben Texte wie auf der Aktienseite (aktie/reel-content/<T>.json, Skill reel-inhalte) ----------
     Statische Dateien, je Unternehmen etwa 7 KB, nur für die Profilseiten des PDFs geladen. */
  var PROF = {};
  var profN = function (r) { return r.b === 'wl' ? 25 : 10; };
  function loadProfiles(r, out) {
    out.rows.slice(0, profN(r)).forEach(function (i) { if (isEU(i)) PROF[C.s[i]] = null; }); /* Profiltexte gibt es nur für US-Aktien */
    var want = out.rows.slice(0, profN(r)).map(function (i) { return C.s[i]; }).filter(function (t) { return !(t in PROF); });
    if (!want.length || typeof fetch !== 'function') return Promise.resolve();
    var one = function (t) { return fetch('/aktie/reel-content/' + encodeURIComponent(t) + '.json').then(function (x) { return x.ok ? x.json() : null; }).then(function (j) { PROF[t] = j && j.satz ? j : null; }, function () { PROF[t] = null; }); };
    return Promise.race([Promise.all(want.map(one)), new Promise(function (ok) { setTimeout(ok, 6000); })]);
  }
  var clean = function (t) { return esc(String(t || '').replace(/\*/g, '')); };
  function profilePage(i, n, r, run_, foot) {
    var p = PROF[C.s[i]]; if (!p) return '';
    var dd = function (iso) { var x = String(iso || '').split('-'); return x.length === 3 ? x[2] + '.' + x[1] + '.' + x[0] : ''; };
    var gq = p.geldquellen && p.geldquellen.items && p.geldquellen.items.length ? '<div class="h4">Geldquellen' + (p.geldquellen.gj ? ' · Geschäftsjahr ' + p.geldquellen.gj : '') + '</div>' + p.geldquellen.items.slice(0, 5).map(function (g) {
      return '<div class="br"><span class="bn w">' + clean(g.name) + '</span><span class="bt"><i style="width:' + Math.max(2, Math.min(100, g.anteil || 0)) + '%"></i></span><span class="bv">' + (g.anteil != null ? g.anteil + ' %' : '') + '</span></div>'; }).join('') : '';
    var gs = p.geschaeft && p.geschaeft.schritte ? '<div class="h4">So verdient es Geld</div>' + p.geschaeft.schritte.slice(0, 3).map(function (x) { return '<p class="pt"><b>' + clean(x.titel) + ':</b> ' + clean(x.text) + '</p>'; }).join('') : '';
    var bg = p.burggraben && p.burggraben.satz ? '<div class="h4">Was es schwer angreifbar macht</div><p class="pt">' + clean(p.burggraben.satz) + '</p>' : '';
    var li = function (a, h) { return a && a.length ? '<div class="h4">' + h + '</div>' + a.slice(0, 3).map(function (x) { return '<p class="pt"><b>' + clean(x.titel) + '.</b> ' + clean(x.text || x.kurz) + '</p>'; }).join('') : ''; };
    var zl = p.zuletzt && p.zuletzt.length ? '<div class="h4">Zuletzt passiert</div>' + p.zuletzt.slice(0, 2).map(function (x) { return '<p class="pt"><b>' + dd(x.datum) + '</b> ' + clean(x.text) + '</p>'; }).join('') : '';
    var kv = r.c.concat(['pe', 'revGrowth', 'netMargin', 'perf1y', 'dist52wH', 'divYield']).filter(function (k, j, a) { return F[k] && a.indexOf(k) === j && k !== 'mcap'; }).slice(0, 8);
    return '<div class="page prof">' + run_ + '<div class="pad"><span class="kick">Im Profil · Platz ' + (n + 1) + '</span>' +
      '<div class="ph2">' + plogo(i, 'b') + '<div class="f1">' + link(i, '<div class="h2 s">' + esc(C.n[i]) + '</div>') + '<span class="tk">' + C.s[i] + ' · ' + esc(secName(i)) + ' · Börsenwert ' + fmt('mcap', C.mcap[i], i) + '</span></div><div class="psp">' + pspark(i, 220, 44) + '</div></div>' +
      '<div class="card lime pk"><b>' + clean(p.karte) + '</b><p>' + clean(p.satz) + '</p></div>' +
      '<div class="two pcol"><div>' + gs + gq + bg + '</div><div>' + li(p.staerken, 'Stärken') + li(p.risiken, 'Risiken') + '</div></div>' + zl +
      '<div class="kv pkv">' + kv.map(function (k) { return '<div><span>' + esc(F[k].s || F[k].l) + '</span><b>' + fmt(k, C[k][i], i) + '</b></div>'; }).join('') + '</div>' +
      '<div class="qf">' + QF.map(function (k) { var v = C[k][i]; return '<div><span>' + F[k].s + '</span><span class="sc"><i style="width:' + (v || 0) + '%"></i></span><b>' + (v == null ? '–' : nf(v, 0)) + '</b></div>'; }).join('') + '</div>' +
      '<p class="psrc">Profiltext Stand ' + dd(p.stand) + ', Geschäftszahlen bis ' + dd(p.datenstand) + ' (Unternehmensberichte). Beschreibend, keine Bewertung.</p></div>' + foot() + '</div>';
  }


  /* ---------- Was auffällt: Sätze aus den Zahlen (beschreibend, keine Bewertung), für App und PDF ---------- */
  var secKey = function (i) { return isEU(i) && REG === 'EUROPE' ? 'co:' + (C.co[i] || '') : D.sectors[C.sec[i]] && C.sec[i] !== 'other' ? C.sec[i] : 'other'; };
  var keyName = function (k) { return k.indexOf('co:') === 0 ? country(k.slice(3)) || 'Sonstige' : D.sectors[k] || 'Sonstige'; };
  var pctTxt = function (v) { return fmt('perf1y', v); };
  var names = function (ids, n) { var a = ids.slice(0, n || 3).map(function (i) { return C.n[i]; }); return a.length > 1 ? a.slice(0, -1).join(', ') + ' und ' + a[a.length - 1] : a[0] || ''; };
  function facts(r, out) {
    var all = out.all, n = all.length, f = [];
    if (!n) return f;
    var sec = {}; all.forEach(function (i) { var k = secKey(i); sec[k] = (sec[k] || 0) + 1; });
    var sk = Object.keys(sec).sort(function (a, b) { return sec[b] - sec[a]; });
    var EUr = REG === 'EUROPE', ri = regIds();
    if (r.b.indexOf('sec:') !== 0 && r.b.indexOf('land:') !== 0 && n >= 5) {
      if (EUr && sec[sk[0]] === n) { /* alle aus einem Börsenland (z. B. DAX): kein eigener Satz */ }
      else if (sec[sk[0]] / n >= 0.4) f.push(sec[sk[0]] + ' von ' + n + ' Treffern ' + (EUr ? 'notieren in ' + keyName(sk[0]) : 'gehören zum Sektor ' + keyName(sk[0])) + '.');
      else if (sk.length >= 4) f.push('Breit gestreut: Die ' + n + ' Treffer verteilen sich auf ' + sk.filter(function (k) { return k !== 'other'; }).length + (EUr ? ' Börsenländer' : ' Sektoren') + ', am häufigsten ' + keyName(sk[0]) + ' mit ' + sec[sk[0]] + '.');
    }
    var m1 = median(all.map(function (i) { return C.perf1y[i]; })), mA = median(ri.map(function (i) { return C.perf1y[i]; }));
    if (m1 != null && mA != null && n >= 3) f.push('Kurs über ein Jahr im Median ' + pctTxt(m1) + ', über alle ' + nf(ri.length, 0) + (EUr ? ' europäischen' : '') + ' Aktien im Datenstand ' + pctTxt(mA) + '.');
    /* Europa: DAX als Vergleich über den ETF-Proxy EXS1 (EUB.dax, products/reports/producer/build-data.mjs; dieselbe Rechnung wie
       Aktienseite, KI und Insights: core/europe-stock-brief.js#daxReturns). Nur wenn dax.json fehlt, der beschriftete Ersatz:
       Median der DAX-Mitglieder im Datenstand, kein Indexstand (Indexstände sind lizenzierte Daten). */
    if (EUr && n >= 3) {
      var dx = EUB.dax;
      if (dx && dx.perf1y != null) f.push('Zum Vergleich: der DAX (über den ETF iShares Core DAX, EXS1) ' + pctTxt(dx.perf1y) + ' über ein Jahr' + (r.b === 'DAX' ? ', die DAX-Werte im Median ' : ', die Treffer im Median ') + pctTxt(m1) + '.');
      else {
        var dax = ri.filter(function (i) { return (C.idx[i] || []).indexOf('DAX') >= 0; }), mD = median(dax.map(function (i) { return C.perf1y[i]; }));
        if (mD != null && dax.length >= 10) f.push((r.b === 'DAX' ? 'Alle ' : 'Zum Vergleich: die ') + dax.length + ' DAX-Werte im Median ' + pctTxt(mD) + ' über ein Jahr' + (r.b === 'DAX' ? '' : ', die Treffer ' + pctTxt(m1)) + ' (Ersatz: Median der Mitglieder, kein Indexstand; der DAX-Vergleichswert liegt noch nicht vor).');
      }
    }
    var near = all.filter(function (i) { return C.dist52wH[i] != null && C.dist52wH[i] >= -0.05; }), far = all.filter(function (i) { return C.dist52wH[i] != null && C.dist52wH[i] <= -0.3; });
    if (near.length >= Math.max(2, n * 0.3)) f.push(near.length + ' von ' + n + ' notieren weniger als 5 % unter ihrem 52-Wochen-Hoch.');
    else if (far.length >= Math.max(2, n * 0.3)) f.push(far.length + ' von ' + n + ' liegen mehr als 30 % unter ihrem 52-Wochen-Hoch.');
    var wk = all.filter(function (i) { return C.perf1w[i] != null; }).sort(function (a, b) { return C.perf1w[b] - C.perf1w[a]; });
    if (wk.length >= 3 && C.perf1w[wk[0]] > 0.02) f.push('Stärkste Woche: ' + C.n[wk[0]] + ' (' + fmt('perf1w', C.perf1w[wk[0]]) + ')' + (C.perf1w[wk[wk.length - 1]] < -0.02 ? ', schwächste: ' + C.n[wk[wk.length - 1]] + ' (' + fmt('perf1w', C.perf1w[wk[wk.length - 1]]) + ').' : '.'));
    var just = all.filter(function (i) { return C.repAgo[i] != null && C.repAgo[i] <= 7; });
    if (just.length && r.s[0] !== 'repAgo') f.push(just.length === 1 ? names(just) + ' hat in den letzten 7 Tagen neue Zahlen gemeldet.' : just.length + ' haben in den letzten 7 Tagen neue Zahlen gemeldet, darunter ' + names(just) + '.');
    var dv = all.filter(function (i) { return C.divYield[i] > 0; });
    if (dv.length >= Math.max(3, n * 0.5) && r.s[0] !== 'divYield') f.push(dv.length + ' von ' + n + ' zahlen eine Dividende, Rendite im Median ' + plain('divYield', median(dv.map(function (i) { return C.divYield[i]; }))) + '.');
    return f.slice(0, 5);
  }

  /* Europa: Herkunft der Zahlen und was fehlt (Methodik-Seite) */
  var EU_DEF = { rsPct: 'Rang der Kursstärke, 0 bis 100, gemessen gegen den DAX (ETF EXS1) über 3, 6 und 12 Monate.', rsi14: 'RSI nach Wilder, 14 Tage, Tagesschluss in Euro.',
    divYield: 'Gezahlte Dividenden der letzten zwölf Monate, sonst des letzten Geschäftsjahres (in Euro) / Börsenwert heute. Ein Strich steht auch, wenn die jüngste Ausschüttung noch nicht in den Daten ist.', mcap: 'Kurs in Euro × ausstehende Aktien laut letztem Geschäftsbericht.',
    repAgo: 'Für europäische Aktien liegen noch keine Meldetermine vor.', divYrs: 'Für europäische Aktien liegt noch keine Dividendenhistorie vor.', divGr: 'Für europäische Aktien liegt noch keine Dividendenhistorie vor.' };
  function euData(ids) {
    var fa = EUB.fundamentalsAsOf ? ', Stand ' + dateDe(EUB.fundamentalsAsOf) : '';
    return 'Kurse: Tagesschluss vom ' + stand((ids || []).filter(isEU)) + ' in Euro; Notierungen in anderer Währung mit EZB-Referenzkursen umgerechnet. Geschäftszahlen: Geschäftsberichte der Unternehmen über einen lizenzierten Datenanbieter' + fa +
      '. Beträge in der Berichtswährung des Unternehmens werden mit EZB-Referenzkursen in Euro umgerechnet (Umsatz, Gewinn, Cashflow zum Durchschnitt des Zeitraums, Bilanzwerte zum Stichtag); Wachstumsraten in Euro enthalten den Wechselkurseffekt. ' +
      (REG === 'EUROPE' ? 'Gruppiert wird nach Börsenland; der Sektor steht, wo er vorliegt, hinter dem Kürzel. '
        : 'Europäische Aktien ohne Sektorangabe stehen unter Sonstige. ') +
      'Quant-Faktoren: dieselben Faktoren wie bei US-Aktien, 0 bis 100. RSI, Woche und laufendes Jahr auf den Tagesschlüssen in Euro. Relative Stärke: Rang 0 bis 100, gemessen gegen den DAX (ETF EXS1) über 3, 6 und 12 Monate, dieselbe Rechnung wie bei US-Aktien gegen den S&P 500. ' +
      'Für europäische Aktien gibt es noch keine Dividendenhistorie und keine Meldetermine: dort steht ein Strich. ' +
      (EUB.dax ? 'Vergleich mit dem DAX: Kursentwicklung des ETF iShares Core DAX UCITS ETF (EXS1, Xetra) bis ' + dateDe(EUB.dax.asOf) + ', derselbe Wert wie auf der Aktienseite; der ETF bildet den DAX ab, ein lizenzierter Indexstand wird nicht verwendet. '
        : 'Vergleich mit dem DAX: ersatzweise Median der DAX-Mitglieder im Datenstand, kein Indexstand (Indexstände sind lizenzierte Daten; der Vergleichswert über den ETF EXS1 liegt noch nicht vor). ') +
      'Ein Strich bedeutet: Für diese Kennzahl liegt kein belastbarer Wert vor; es wird nichts geschätzt.';
  }

  /* Gemischte Reports: Beträge je Zeile in ihrer Währung, verglichen in einer Basis (US-Dollar) */
  var MIX_DEF = { price: 'Letzter Tagesschlusskurs: US-Aktien in US-Dollar, europäische Aktien in Euro.', mcap: 'Kurs × ausstehende Aktien laut letztem Unternehmensbericht: US-Aktien in US-Dollar, europäische Aktien in Euro.' };
  function mixData() {
    return 'Der Report enthält US- und europäische Aktien. Beträge stehen in der Währung der Aktie (US-Aktien in US-Dollar, europäische in Euro). ' +
      (CMP ? 'Für Grenzen, Sortierung und Mediane werden Beträge europäischer Aktien mit dem EZB-Referenzkurs vom ' + dateDe(CMP.asOf || asOfReg()) + ' (1 Euro = ' + nf(CMP.perUnit.EUR, 4) + ' US-Dollar) in US-Dollar umgerechnet. '
        : 'Ein EZB-Referenzkurs für den Vergleich liegt nicht vor: an Grenzen und Sortierungen nach Beträgen nehmen europäische Aktien deshalb nicht teil. ') +
      'Quoten wie KGV, Margen und Renditen sind währungsfrei und werden direkt verglichen.';
  }

  /* ---------- PDF (A4 hoch, Heft-Design) ---------- */
  function pill(k, v, i) {
    if (v == null) return '<span class="na">–</span>';
    if (F[k].tone) return '<span class="pl ' + (v < 0 ? 'dn' : 'up') + '">' + (v < 0 ? '▼' : '▲') + ' ' + plain(k, Math.abs(v), i) + '</span>';
    if (F[k].arrow) return '<span class="pl nt">' + (v < 0 ? '▼' : '▲') + ' ' + plain(k, Math.abs(v), i) + '</span>';
    if (F[k].q) return '<span class="sc"><i style="width:' + Math.max(0, Math.min(100, v)) + '%"></i></span><b class="scn">' + fmt(k, v, i) + '</b>';
    return fmt(k, v, i);
  }
  var link = function (i, inner) { return '<a href="' + APP + (isEU(i) ? '/discover/#/s/EUROPE/' + encodeURIComponent(C.eu[i]) : '/aktie/#/' + C.s[i]) + '">' + inner + '</a>'; };
  /* Logo und Kursform (ein Jahr, ohne Kursniveau) für das PDF */
  var A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function plogo(i, cls) { return '<span class="plg ' + (cls || '') + '">' + (C.lg && C.lg[i] === 0 ? '' : '<img src="/discover/logos/files/' + encodeURIComponent(C.s[i]) + '.png" alt="" onerror="this.remove()">') + '</span>'; }
  function pspark(i, w, h) {
    var sp = D.spark && D.spark[i]; if (!sp) return '';
    var d = '', n = sp.length, x = 0, y = 0;
    for (var k = 0; k < n; k++) { x = k / (n - 1) * w; y = h - 3 - A62.indexOf(sp[k]) / 61 * (h - 6); d += (k ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><path d="' + d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z" fill="#c8f531" opacity=".55"/><path d="' + d + '" fill="none" stroke="#000" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
  }
  function renderPdf() {
    var r = cur, rows = res.rows, pages = [], has = function (k) { return r.k.indexOf(k) >= 0; };
    var sf = r.s[0], today = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    var TOPN = 10, tc = withValue(r.c, rows);
    var run_ = '<div class="run"><span class="wm"><i class="dot"></i>Vision Universe · Report</span><span>' + esc(r.t) + '</span></div>';
    var foot = function () { return '<div class="foot"><span><b>Datenstand ' + stand(rows) + '</b> · erstellt am ' + today + ' · Keine Anlageberatung, keine Empfehlung</span><span>Seite <b class="pn"></b></span></div>'; };
    var stats = r.c.filter(function (k) { return rows.some(function (i) { return C[k][i] != null; }); }).slice(0, 3).map(function (k) { return '<div class="stat"><div class="v">' + plain(k, median(rows.map(function (i) { return val(k, i); }))) + '</div><div class="l">Median ' + esc(F[k].l) + '</div></div>'; }).join('');
    if (has('cover')) pages.push('<div class="page cover">' + run_ + '<div class="pad"><span class="kick l">Report auf Knopfdruck</span><div class="h1">' + esc(r.t) + '</div><p class="lead">' + esc(ruleText(r)) + '.</p>' +
      '<div class="stats"><div class="stat lime"><div class="v">' + rows.length + '</div><div class="l">Aktien im Report' + (res.all.length > rows.length ? ' (von ' + res.all.length + ' Treffern)' : '') + '</div></div>' + stats + '</div>' +
      '<div class="pod3">' + rows.slice(0, 3).map(function (i, n) { return '<div class="pc"><div class="pr"><span class="pn2">' + (n + 1) + '</span>' + plogo(i, 'b') + '</div>' + link(i, '<b>' + esc(C.n[i]) + '</b>') + '<span class="tk">' + C.s[i] + ' · ' + esc(secName(i)) + '</span><div class="psp">' + pspark(i, 200, 46) + '</div><div class="pv"><span class="mu">' + esc(F[sf].l) + '</span>' + pill(sf, C[sf][i], i) + '</div></div>'; }).join('') + '</div>' +
      (rows.length > 3 ? '<div class="h3">Plätze 4 bis ' + Math.min(TOPN, rows.length) + ' nach ' + esc(F[sf].l) + '</div><table class="t top8"><tbody>' + rows.slice(3, TOPN).map(function (i, n) { return '<tr><td class="rk">' + (n + 4) + '</td><td>' + link(i, plogo(i) + '<b>' + esc(C.n[i]) + '</b> <span class="tk">' + C.s[i] + '</span>') + '</td><td class="mu">' + esc(secName(i)) + '</td><td class="r">' + pill(sf, C[sf][i], i) + '</td></tr>'; }).join('') + '</tbody></table>' : '') +
      '</div>' + foot() + '</div>');
    if (has('notes') && rows.length) {
      var fx = facts(r, res);
      var secT = '';
      if (r.b.indexOf('list:') !== 0 && r.b.indexOf('sec:') !== 0 && r.b.indexOf('land:') !== 0 && r.b !== 'wl' && res.all.length >= 20) {
        var g = {}; res.all.forEach(function (i) { var k = secKey(i); (g[k] = g[k] || []).push(i); });
        var gk = Object.keys(g).sort(function (a, b) { return (a === 'other') - (b === 'other') || g[b].length - g[a].length; });
        var md = function (ids, k) { return median(ids.map(function (i) { return C[k][i]; })); };
        secT = '<div class="h3">Die Treffer nach ' + (REG === 'EUROPE' ? 'Börsenland' : 'Sektor') + ' (Median)</div><table class="t"><thead><tr><th>' + (REG === 'EUROPE' ? 'Börsenland' : 'Sektor') + '</th><th class="r">Aktien</th><th class="r">1 Jahr</th><th class="r">KGV</th><th class="r">Umsatz +</th><th class="r">Nettomarge</th></tr></thead><tbody>' +
          gk.map(function (k) { var ids = g[k]; return '<tr><td><b>' + esc(keyName(k)) + '</b></td><td class="r">' + ids.length + '</td><td class="r">' + pill('perf1y', md(ids, 'perf1y')) + '</td><td class="r">' + fmt('pe', md(ids, 'pe')) + '</td><td class="r">' + fmt('revGrowth', md(ids, 'revGrowth')) + '</td><td class="r">' + fmt('netMargin', md(ids, 'netMargin')) + '</td></tr>'; }).join('') + '</tbody></table>';
      }
      if (fx.length || secT) pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">Auf einen Blick</span><div class="h2">Was auffällt</div>' +
        (fx.length ? '<ol class="fx">' + fx.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol>' : '') + secT + '</div>' + foot() + '</div>');
    }
    if (has('chart') && rows.length > 1) {
      var top = rows.filter(function (i) { return C[sf][i] != null; }).slice(0, 12), mx = Math.max.apply(null, top.map(function (i) { return Math.abs(val(sf, i) || 0); })) || 1;
      var bars = top.map(function (i) { var v = C[sf][i]; return '<div class="br"><span class="bn">' + link(i, esc(C.s[i])) + '</span><span class="bt"><i class="' + (v < 0 ? 'neg' : '') + '" style="width:' + (Math.abs(val(sf, i) || 0) / mx * 100).toFixed(1) + '%"></i></span><span class="bv">' + fmt(sf, v, i) + '</span></div>'; }).join('');
      var sec = {}; rows.forEach(function (i) { var s = grpName(i) || 'Sonstige'; sec[s] = (sec[s] || 0) + 1; });
      var sl = Object.keys(sec).sort(function (a, b) { return sec[b] - sec[a]; }).slice(0, 8), smx = sec[sl[0]];
      var secs = sl.map(function (s) { return '<div class="br"><span class="bn w">' + esc(s) + '</span><span class="bt"><i class="ink" style="width:' + (sec[s] / smx * 100).toFixed(1) + '%"></i></span><span class="bv">' + sec[s] + '</span></div>'; }).join('');
      var pair = r.c.indexOf('pe1y') >= 0 || r.c.indexOf('dpe') >= 0 ? ['pe', 'pe1y'] : r.c.indexOf('ps1y') >= 0 || r.c.indexOf('dps') >= 0 ? ['ps', 'ps1y'] : null, second;
      if (pair) {
        var dr = rows.filter(function (i) { return C[pair[0]][i] != null && C[pair[1]][i] != null; }).slice(0, 12), dv = dr.map(function (i) { return Math.max(C[pair[0]][i], C[pair[1]][i]); }).sort(function (x, y) { return y - x; }), dm = (dv.length > 2 && dv[0] > 2 * dv[1] ? dv[1] * 1.15 : dv[0]) || 1; /* ein Ausreißer staucht die Skala nicht */
        second = '<div class="h3">' + F[pair[0]].l + ': heute und vor einem Jahr</div><div class="lg"><span><i class="d now"></i>heute</span><span><i class="d old"></i>vor einem Jahr (eigene Rechnung)</span></div>' + dr.map(function (i) {
          var a = Math.min(100, C[pair[1]][i] / dm * 100), b2 = Math.min(100, C[pair[0]][i] / dm * 100);
          return '<div class="br"><span class="bn">' + link(i, esc(C.s[i])) + '</span><span class="bt db"><u style="left:' + Math.min(a, b2).toFixed(1) + '%;width:' + Math.abs(a - b2).toFixed(1) + '%"></u><i class="d old" style="left:' + a.toFixed(1) + '%"></i><i class="d now" style="left:' + b2.toFixed(1) + '%"></i></span><span class="bv">' + fmt(pair[0], C[pair[0]][i], i) + '</span></div>';
        }).join('');
      } else {
        var qf = QF.map(function (k) { return [k, median(rows.map(function (i) { return C[k][i]; }))]; });
        second = '<div class="h3">Quant-Faktoren der Treffer (Median, 0 bis 100)</div>' + qf.map(function (x) { return '<div class="br"><span class="bn w">' + esc(F[x[0]].s) + '</span><span class="bt"><i style="width:' + (x[1] || 0) + '%"></i></span><span class="bv">' + (x[1] == null ? '–' : nf(x[1], 0)) + '</span></div>'; }).join('');
      }
      pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">Grafiken</span><div class="h2">Das Bild hinter der Liste</div><div class="h3">' + esc(F[sf].l) + ': die ersten ' + top.length + '</div>' + bars +
        '<div class="two"><div>' + second + '</div><div><div class="h3">Verteilung nach ' + (REG === 'EUROPE' ? 'Börsenland' : 'Sektor') + '</div>' + secs + '</div></div></div>' + foot() + '</div>');
    }
    if (has('table')) for (var p = 0; p < rows.length; p += PER) {
      pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">Tabelle' + (rows.length > PER ? ' · ' + (p + 1) + ' bis ' + Math.min(p + PER, rows.length) : '') + '</span><div class="h2 s">' + esc(r.t) + '</div>' +
        '<table class="t main"><thead><tr><th>#</th><th>Aktie</th>' + tc.map(function (k) { return '<th class="r' + (k === sf ? ' srt' : '') + '">' + esc(F[k].s || F[k].l) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        rows.slice(p, p + PER).map(function (i, n) { return '<tr><td class="rk">' + (p + n + 1) + '</td><td class="nm">' + link(i, plogo(i) + '<span><b>' + esc(C.n[i]) + '</b><span class="tk">' + C.s[i] + ' · ' + esc(secName(i)) + '</span></span>') + '</td>' + tc.map(function (k) { return '<td class="r">' + pill(k, C[k][i], i) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' + foot() + '</div>');
    }
    var profs = has('profile') ? rows.slice(0, profN(r)).map(function (i, n) { return profilePage(i, n, r, run_, foot); }).filter(Boolean) : [];
    if (has('cards') && rows.length && !profs.length) pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">Steckbriefe</span><div class="h2">Die ersten ' + Math.min(6, rows.length) + ' im Profil</div><div class="cards">' + rows.slice(0, 6).map(function (i, n) {
      return '<div class="card"><div class="ch"><span class="rk">' + (n + 1) + '</span>' + plogo(i, 'b') + '<div>' + link(i, '<b>' + esc(C.n[i]) + '</b>') + '<span class="tk">' + C.s[i] + ' · ' + esc(secName(i)) + ' · ' + fmt('mcap', C.mcap[i], i) + '</span></div></div>' + (C.was[i] ? '<p class="was">' + esc(C.was[i]) + '</p>' : '') +
        '<div class="kv">' + tc.slice(0, 6).map(function (k) { return '<div><span>' + esc(F[k].s || F[k].l) + '</span><b>' + fmt(k, C[k][i], i) + '</b></div>'; }).join('') + '</div>' +
        '<div class="qf">' + QF.map(function (k) { var v = C[k][i]; return '<div><span>' + F[k].s + '</span><span class="sc"><i style="width:' + (v || 0) + '%"></i></span><b>' + (v == null ? '–' : nf(v, 0)) + '</b></div>'; }).join('') + '</div></div>';
    }).join('') + '</div></div>' + foot() + '</div>');
    pages = pages.concat(profs);
    if (has('method')) {
      var defs = r.c.concat(r.f.map(function (c) { return c[0]; }), [sf]).filter(function (k, i, a) { return F[k] && a.indexOf(k) === i; });
      var l = r.b.indexOf('list:') === 0 ? LISTS[r.b.slice(5)] : null;
      pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">So ist dieser Report entstanden</span><div class="h2">Regeln, Definitionen, Hinweise</div>' +
        '<div class="card lime"><div class="h3">Die Regel in einem Satz</div><p class="sm">' + esc(ruleText(r)) + '. Im Report stehen die ersten ' + rows.length + ' von ' + res.all.length + ' Treffern.' + (listNote(r.b) ? ' ' + esc(listNote(r.b)) : '') + '</p>' + (l && l.rule ? '<p class="sm"><b>Regel der Discover-Liste:</b> ' + esc(l.rule) + '</p>' : '') + '</div>' +
        '<div class="h3">Kennzahlen in diesem Report</div><table class="t defs"><tbody>' + defs.map(function (k) { return '<tr><td><b>' + esc(F[k].l) + '</b>' + (F[k].calc ? ' <span class="tag">eigene Rechnung</span>' : '') + '</td><td>' + esc(REG === 'EUROPE' ? (EU_DEF[k] || F[k].d.replace('in US-Dollar', 'in Euro')) : REG === 'MIXED' && MIX_DEF[k] ? MIX_DEF[k] : F[k].d) + '</td></tr>'; }).join('') + '</tbody></table>' +
        (REG === 'EUROPE' ? '<div class="h3">Daten</div><p class="sm">' + esc(euData(rows)) + '</p>' :
        '<div class="h3">Daten</div><p class="sm">' + (REG === 'MIXED' ? 'US-Aktien: ' : '') + 'Kurse: Tagesschluss vom ' + dateDe(D.asOf) + '. Geschäftszahlen: Unternehmensberichte (SEC), Stand ' + dateDe(D.fundamentalsAsOf) + '. Sektor nach SIC-Code. Ein Strich bedeutet: Für diese Kennzahl liegt kein belastbarer Wert vor; es wird nichts geschätzt.</p>' +
        (REG === 'MIXED' ? '<p class="sm">' + esc(mixData()) + '</p><p class="sm">Europäische Aktien: ' + esc(euData(rows)) + '</p>' : '')) +
        '<div class="h3">Hinweise</div><p class="sm">Dieser Report ist eine Trefferliste nach den oben genannten, von der Nutzerin oder dem Nutzer eingestellten Regeln. Er beschreibt Kennzahlen und Kursverhalten zum Datenstand. Er ist keine Anlageberatung, keine Empfehlung und enthält kein Kursziel. Quant-Faktoren sind relative Kennzahlen innerhalb des Universums und keine Wahrscheinlichkeiten. Wertentwicklungen der Vergangenheit sagen nichts über die Zukunft.</p>' +
        '</div>' + foot() + '</div>');
    }
    lastHtml = '<div class="sheets">' + pages.join('') + '</div>';
    $('#pdf').innerHTML = lastHtml;
    /* Breite Tabellen (lange Köpfe, „18 Jahren“, Name) liefen über den Seitenrand: dann alle Tabellenseiten in der engen Fassung. */
    var tabs = [].slice.call(document.querySelectorAll('#pdf table.main'));
    if (tabs.some(function (t) { var q = t.parentNode, cs = getComputedStyle(q); return t.offsetWidth > q.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1; })) {
      tabs.forEach(function (t) { t.classList.add('eng'); });
      lastHtml = $('#pdf').innerHTML;
    }
    [].forEach.call(document.querySelectorAll('#pdf .pn'), function (e, i, a) { e.textContent = (i + 1) + ' / ' + a.length; });
    fit();
  }
  /* Verkleinern per transform, nicht per zoom: iOS-Safari skaliert mit zoom Schrift und Maße verschieden */
  function fit() {
    var s = $('#pdf .sheets'), box = $('#pdf'); if (!s) return;
    var cs = getComputedStyle(box), w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    s.style.transform = ''; s.style.margin = '';
    if (document.body.classList.contains('pv')) return; /* im Leser passt app.js jede Seite einzeln ein */
    var k = Math.min(1, w / s.offsetWidth); if (k >= 1) return;
    s.style.transformOrigin = '0 0'; s.style.transform = 'scale(' + k + ')';
    s.style.margin = '0 ' + (-(s.offsetWidth * (1 - k))) + 'px ' + (-(s.offsetHeight * (1 - k))) + 'px 0';
  }
  window.addEventListener('resize', fit);

  window.VUR = { F: F, C: C, D: D, run: run, isEU: isEU, region: function () { return REG; }, nUS: NUS, countries: EUB ? EUB.countries : {}, euIndexes: Object.keys(EU_IDX), secName: secName, grpName: grpName, val: val, enc: enc, dec: dec, fmt: fmt, limit: limit, usd: usd, nf: nf, ruleText: ruleText, baseLabel: baseLabel, dateDe: dateDe, stand: stand, listNote: listNote, withValue: withValue, watchlist: watchlist, store: store,
    names: NAMES, loadProfiles: function (r) { return loadProfiles(r, run(r)); }, facts: facts, dayDe: dayDe, html: function () { return lastHtml; }, number: function () { [].forEach.call(document.querySelectorAll('#pdf .pn'), function (e, i, a) { e.textContent = (i + 1) + ' / ' + a.length; }); },
    pdf: function (r) { cur = r; res = run(r); renderPdf(); return res; } };
})();
