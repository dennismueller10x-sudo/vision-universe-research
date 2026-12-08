// Aktienreport „Magnificent 7“ im Web (Owner 07.12.2026: wie der PDF-Report zu Take-Two, aber als Seite zum Durchklicken).
// Startseite /report/magnificent-7/ mit dem Vergleich der sieben, je Firma eine Unterseite /report/magnificent-7/<slug>/.
// Inhalt: landing/report-inhalt/mag7/ (start.json, <ticker>.json, daten.json aus scripts/mag7-daten.mjs).
// Serienregeln wie im PDF-Report: jede Zahl mit Zeitraum, Stand und Quelle; Bewertung gegen Markt-Median und eigene Geschichte;
// Kurse als Index (Start = 100); kein Kursziel; Stärken und Schwächen nebeneinander (Wortwahl docs/legal/WORTWAHL.md).
// Sichtbar für Suchmaschinen erst mit "oeffentlich": true in start.json (Owner-Freigabe), bis dahin noindex und nicht in der Sitemap.
//   node landing/scripts/report-mag7.mjs --out DIR
import {readFileSync, existsSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {seite, root} from './ratgeber.mjs';

const SITE = 'https://www.visionuniverse.de';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
const zahl = (x, d = 0) => Number(x).toLocaleString('de-DE', {minimumFractionDigits: d, maximumFractionDigits: d});
const MONAT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'];
// Farbe folgt der Firma (validierte Kategorie-Palette, Reihenfolge fest), nie dem Rang.
export const FARBE = {NVDA: '#257de0', AAPL: '#f47230', MSFT: '#00b894', AMZN: '#f2a600', GOOGL: '#ee7fac', META: '#008a17', TSLA: '#6a4ce2'};

export function laden(base = root) {
  const dir = resolve(base, 'report-inhalt/mag7');
  const daten = JSON.parse(readFileSync(resolve(dir, 'daten.json'), 'utf8'));
  const start = JSON.parse(readFileSync(resolve(dir, 'start.json'), 'utf8'));
  const reports = {};
  for (const f of daten.firmen) { const p = resolve(dir, `${f.ticker.toLowerCase()}.json`); if (existsSync(p)) reports[f.ticker] = JSON.parse(readFileSync(p, 'utf8')); }
  let indizes = null;
  try { indizes = JSON.parse(readFileSync(resolve(base, 'ratgeber-inhalt/indizes.json'), 'utf8')); } catch { /* ohne Indexanteil */ }
  return {daten, start, reports, indizes};
}

/* ------------------------------------------------------------- Platzhalter ------------------------------------------------------------- */
// {{NVDA.kgv|d1}}, {{markt.kgvMedian|d1}}, {{stand|datum}}, {{jahr.NVDA.umsatz.2016|mrd0}}, {{summe.marktwertUSD|bio1}},
// {{erster.kgv}} (Name der Firma mit dem höchsten Wert), {{letzterWert.kgv|d1}}, {{anteil.sp500|pct0}}, {{fonds.NVDA|datum}}.
const zeitraum = (z) => { if (!z?.bis) return '–'; const b = new Date(z.bis + 'T00:00:00Z'), v = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() - 11, 1)); return `${MONAT[v.getUTCMonth()]} ${v.getUTCFullYear()} bis ${MONAT[b.getUTCMonth()]} ${b.getUTCFullYear()}`; };
export const FORMATE = {
  d0: (x) => zahl(x, 0), d1: (x) => zahl(x, 1), d2: (x) => zahl(x, 2), usd: (x) => `${zahl(x, 2)} $`,
  mrd0: (x) => `${zahl(x / 1e9, 0)} Mrd. $`, mrd1: (x) => `${zahl(x / 1e9, 1)} Mrd. $`, bio1: (x) => `${zahl(x / 1e12, 1)} Bio. $`, bio2: (x) => `${zahl(x / 1e12, 2)} Bio. $`,
  pct0: (x) => `${zahl(x * 100, 0)} %`, pct1: (x) => `${zahl(x * 100, 1)} %`, spct0: (x) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${zahl(Math.abs(x * 100), 0)} %`,
  datum: (x) => String(x).slice(0, 10).split('-').reverse().join('.'), text: (x) => String(x), zeitraum,
};
export function wert(ctx, pfad) {
  const {daten, indizes} = ctx, F = Object.fromEntries(daten.firmen.map((f) => [f.ticker, f]));
  const [a, b, c, d] = pfad.split('.');
  const liste = (feld) => daten.firmen.filter((f) => f.kennzahlen[feld] != null).sort((x, y) => y.kennzahlen[feld] - x.kennzahlen[feld]);
  if (a === 'stand') return daten.stand;
  if (a === 'markt') return daten.markt[b];
  if (a === 'summe') return daten.firmen.reduce((s, f) => s + (f.kennzahlen[b] || 0), 0);
  if (a === 'erster') return liste(b)[0].name;
  if (a === 'letzter') return liste(b).at(-1).name;
  if (a === 'ersterWert') return liste(b)[0].kennzahlen[b];
  if (a === 'letzterWert') return liste(b).at(-1).kennzahlen[b];
  if (a === 'rang') return liste(c).findIndex((f) => f.ticker === b) + 1;
  if (a === 'fonds') return F[b].fonds?.stichtag;
  if (a === 'jahr') return (F[b].jahre[c].find(([fy]) => String(fy) === d) || [])[1];
  if (a === 'anteil') {
    const i = indizes?.indizes.find((x) => x.id === 'sp-500');
    if (!i) return null;
    return b === 'sp500Stand' ? i.stichtag : i.top.filter((x) => F[x[4] === 'GOOG' ? 'GOOGL' : x[4]]).reduce((s, x) => s + x[1], 0);
  }
  if (F[a]) return b === 'fonds' ? F[a].fonds?.fonds : b === 'zeitraum' ? F[a].kennzahlen.zeitraum : F[a].kennzahlen[b];
  return undefined;
}
export function fuellen(text, ctx) {
  return String(text).replace(/\{\{([\w.]+)(?:\|(\w+))?\}\}/g, (m, p, f) => {
    const v = wert(ctx, p);
    if (v == null) throw new Error(`Report Mag 7: Platzhalter ohne Wert ${m}`);
    const fmt = f || (p.endsWith('zeitraum') ? 'zeitraum' : typeof v === 'string' ? 'text' : 'd1');
    if (!FORMATE[fmt]) throw new Error(`Report Mag 7: unbekanntes Format ${m}`);
    return FORMATE[fmt](v);
  });
}
const tief = (x, ctx) => (typeof x === 'string' ? fuellen(x, ctx) : Array.isArray(x) ? x.map((y) => tief(y, ctx)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, tief(v, ctx)])) : x);

/* ---------------------------------------------------------------- Bausteine ---------------------------------------------------------------- */
const IMG = (pre) => `${pre}web/img/report/mag7/`;
const quelle = (t) => `<p class="mr-q">Quelle: ${t}</p>`;
const foto = (b, pre, cls = '') => `<figure class="mr-foto ${cls}"><img src="${IMG(pre)}${b.src}" alt="${esc(b.alt)}" loading="lazy" width="${b.w || 1600}" height="${b.h || 900}">${b.text ? `<figcaption>${esc(b.text)} <span>Bild: ${esc(b.quelle)}</span></figcaption>` : `<figcaption><span>Bild: ${esc(b.quelle)}</span></figcaption>`}</figure>`;
const kapitel = (id, nr, kicker, titel, inhalt, cls = '') => `<section class="mr-k${cls ? ' ' + cls : ''}" id="${id}" data-kapitel="${esc(kicker)}"><div class="w"><p class="mr-kick"><span>${nr}</span>${esc(kicker)}</p><h2>${titel}</h2>${inhalt}</div></section>`;
const mrd = (x) => `${zahl(x / 1e9, Math.abs(x) < 1e10 ? 1 : 0)}`;

// Säulen über die Jahre (Umsatz / Gewinn / Free Cashflow), umschaltbar. Negative Werte hängen nach unten.
function jahresSaeulen(f) {
  const reihen = {umsatz: 'Umsatz', gewinn: 'Gewinn', fcf: 'Free Cashflow', marge: 'Marge', eps: 'Gewinn je Aktie'};
  const jahre = f.jahre.umsatz.map(([fy]) => fy).slice(-11);
  const wertIn = (k, fy) => (f.jahre[k].find(([x]) => x === fy) || [, null])[1];
  const daten = Object.fromEntries(Object.keys(reihen).map((k) => [k, jahre.map((fy) => (k === 'marge' ? (wertIn('gewinn', fy) != null && wertIn('umsatz', fy) ? wertIn('gewinn', fy) / wertIn('umsatz', fy) : null) : k === 'eps' ? null : wertIn(k, fy)))]));
  // Gewinn je Aktie: wie gemeldet, auf die heutige Aktienzahl umgerechnet wäre eine eigene Rechnung; hier wie gemeldet, mit Hinweis.
  daten.eps = jahre.map((fy) => wertIn('eps', fy));
  return `<div class="mr-chart mr-saeulen" data-saeulen='${esc(JSON.stringify({jahre, daten}))}'>
<div class="mr-chips" role="tablist">${Object.entries(reihen).map(([k, n], i) => `<button type="button" role="tab" aria-selected="${i ? 'false' : 'true'}" data-reihe="${k}">${n}</button>`).join('')}</div>
<div class="mr-saeulen-f" aria-hidden="true"></div>
<table class="mr-tab"><caption>${esc(f.name)}: Umsatz, Gewinn und Free Cashflow (Mrd. $), Nettomarge und Gewinn je Aktie (auf heutige Aktienzahl umgerechnet) je Geschäftsjahr</caption><thead><tr><th>Jahr</th>${Object.values(reihen).map((n) => `<th>${n}</th>`).join('')}</tr></thead><tbody>${jahre.map((fy, i) => `<tr><td>${fy}</td>${Object.keys(reihen).map((k) => `<td>${daten[k][i] == null ? '–' : k === 'marge' ? FORMATE.pct1(daten[k][i]) : k === 'eps' ? FORMATE.usd(daten[k][i]) : mrd(daten[k][i])}</td>`).join('')}</tr>`).join('')}</tbody></table>
${quelle('SEC-Jahresberichte (Form 10-K), Vision Universe Datenbank. Geschäftsjahr wie von der Firma gemeldet.')}</div>`;
}

// Zeitreise-Rechner: Betrag und Startdatum wählen, Wert am Stichtag (nur Kursveränderung; Vergangenheit, keine Prognose).
function rechner(ctx, fokus = null) {
  const {daten} = ctx, firmen = fokus ? daten.firmen.filter((f) => f.ticker === fokus) : daten.firmen;
  const serien = Object.fromEntries(firmen.map((f) => [f.ticker, {name: f.name, farbe: FARBE[f.ticker], p: f.kurs.j10}]));
  return `<div class="mr-chart mr-rechner" data-start="${firmen[0].ticker}">
${firmen.length > 1 ? `<div class="mr-chips mr-r-firma" role="tablist">${firmen.map((f, i) => `<button type="button" role="tab" aria-selected="${i ? 'false' : 'true'}" data-rf="${f.ticker}"><i style="background:${FARBE[f.ticker]}"></i>${esc(f.name)}</button>`).join('')}</div>` : ''}
<div class="mr-r-g"><div class="mr-r-ein"><label>Betrag<span class="mr-chips mr-r-betrag">${[100, 1000, 10000].map((b, i) => `<button type="button" aria-pressed="${i === 1}" data-rb="${b}">${zahl(b)} $</button>`).join('')}</span></label>
<label for="mr-r-${fokus || 'alle'}">Gekauft am <b class="mr-r-datum"></b></label><input type="range" id="mr-r-${fokus || 'alle'}" class="mr-r-slider" min="0" max="100" value="0" step="1"></div>
<div class="mr-r-aus" aria-live="polite"><span>wären am ${FORMATE.datum(daten.stand)}</span><b class="mr-r-wert">–</b><small class="mr-r-faktor"></small></div></div>
<div class="mr-r-spark" aria-hidden="true"></div>
<script type="application/json" class="mr-r-d">${JSON.stringify(serien).replace(/</g, '\\u003c')}</script>
${quelle('Nur Kursveränderung (Schlusskurse, split-bereinigt, wöchentlich), ohne Dividenden, Kosten und Steuern. Ein Blick zurück, keine Aussage über die Zukunft.')}</div>`;
}

// Liniendiagramm Kurs als Index (Start = 100), Zeitraum und Firmen wählbar. Zeichnet ratgeber/report.js.
function kursChart(ctx, an, titel) {
  const {daten} = ctx;
  const serien = Object.fromEntries(daten.firmen.map((f) => [f.ticker, {name: f.name, farbe: FARBE[f.ticker], j1: f.kurs.j1, j5: f.kurs.j5, j10: f.kurs.j10}]));
  return `<div class="mr-chart mr-linie" data-an="${an.join(',')}">
<div class="mr-chips mr-zeit" role="tablist">${[['j1', '1 Jahr'], ['j5', '5 Jahre'], ['j10', '10 Jahre']].map(([k, n], i) => `<button type="button" role="tab" aria-selected="${i ? 'false' : 'true'}" data-zeit="${k}">${n}</button>`).join('')}</div>
<div class="mr-chips mr-firmen">${daten.firmen.map((f) => `<button type="button" aria-pressed="${an.includes(f.ticker)}" data-firma="${f.ticker}"><i style="background:${FARBE[f.ticker]}"></i>${esc(f.name)}</button>`).join('')}</div>
<div class="mr-linie-f" role="img" aria-label="${esc(titel)}"></div>
<table class="mr-tab"><caption>${esc(titel)}: Indexstand am ${FORMATE.datum(daten.stand)} (Start = 100)</caption><thead><tr><th>Firma</th><th>1 Jahr</th><th>5 Jahre</th><th>10 Jahre</th></tr></thead><tbody>${daten.firmen.map((f) => `<tr><td>${esc(f.name)}</td>${['j1', 'j5', 'j10'].map((k) => `<td>${zahl(f.kurs[k].at(-1)[1], 0)}</td>`).join('')}</tr>`).join('')}</tbody></table>
<script type="application/json" class="mr-serien">${JSON.stringify(serien).replace(/</g, '\\u003c')}</script>
${quelle(`Schlusskurse, split-bereinigt, ohne Dividenden; ein Jahr täglich, fünf und zehn Jahre wöchentlich. Stand ${FORMATE.datum(daten.stand)}. Vergangene Kurse sagen nichts über künftige.`)}</div>`;
}

// Waagerechte Balken für die sieben (Rangliste), Kennzahl wählbar. Farbe = Firma.
const KENNZAHLEN = [
  ['marktwertUSD', 'Börsenwert', 'bio2'], ['umsatzUSD', 'Umsatz', 'mrd0'], ['gewinnUSD', 'Gewinn', 'mrd0'], ['freeCashflowUSD', 'Free Cashflow', 'mrd0'],
  ['umsatzWachstum', 'Wachstum', 'spct0'], ['marge', 'Marge', 'pct0'], ['kgv', 'KGV', 'd1'], ['rendite12m', 'Kurs 12 Monate', 'spct0'],
];
const ERKLAER = {marktwertUSD: 'Kurs mal Zahl der Aktien', umsatzUSD: 'letzte zwölf Monate', gewinnUSD: 'Nettogewinn, letzte zwölf Monate', freeCashflowUSD: 'Geld aus dem Geschäft minus Investitionen, zwölf Monate',
  umsatzWachstum: 'Umsatz zwölf Monate zum Jahr davor', marge: 'Gewinn geteilt durch Umsatz', kgv: 'Kurs geteilt durch Gewinn je Aktie', rendite12m: 'Kursveränderung in zwölf Monaten'};
function rangliste(ctx, start = 'marktwertUSD', fokus = null) {
  const {daten} = ctx;
  const werte = Object.fromEntries(KENNZAHLEN.map(([k, , f]) => [k, daten.firmen.map((x) => [x.ticker, x.kennzahlen[k], x.kennzahlen[k] == null ? '–' : FORMATE[f](x.kennzahlen[k])])]));
  const meta = {namen: Object.fromEntries(daten.firmen.map((f) => [f.ticker, f.name])), farben: FARBE, erklaer: ERKLAER, fokus, median: {kgv: daten.markt.kgvMedian}};
  return `<div class="mr-chart mr-rang" data-start="${start}">
<div class="mr-chips" role="tablist">${KENNZAHLEN.map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === start}" data-kz="${k}">${n}</button>`).join('')}</div>
<p class="mr-rang-e"></p><div class="mr-rang-f"></div>
<table class="mr-tab"><caption>Magnificent 7: Kennzahlen am ${FORMATE.datum(daten.stand)}</caption><thead><tr><th>Firma</th>${KENNZAHLEN.map(([, n]) => `<th>${n}</th>`).join('')}</tr></thead><tbody>${daten.firmen.map((f, i) => `<tr><td>${esc(f.name)}</td>${KENNZAHLEN.map(([k]) => `<td data-v="${f.kennzahlen[k] ?? ''}">${werte[k][i][2]}</td>`).join('')}</tr>`).join('')}</tbody></table>
<script type="application/json" class="mr-rang-d">${JSON.stringify({werte, meta}).replace(/</g, '\\u003c')}</script>
${quelle(`Vision Universe Datenbank (SEC-Berichte, Schlusskurse). Kurs vom ${FORMATE.datum(daten.stand)}, Geschäftszahlen der letzten zwölf gemeldeten Monate (je Firma unterschiedliche Quartale). KGV: Median aller ${zahl(daten.markt.anzahl)} US-Aktien mit Gewinn ${zahl(daten.markt.kgvMedian, 1)}.`)}</div>`;
}

/* ----------------------------------------------------------------- Seiten ----------------------------------------------------------------- */
const KOPF = (pre) => `<link rel="stylesheet" href="${pre}web/report.css"><script src="${pre}web/report.js" defer></script>\n`;
const krumen = (pre, teile) => `<nav class="rg-crumb mr-crumb" aria-label="Brotkrumen"><a href="${pre}">Startseite</a>${teile.map(([n, h]) => `<span aria-hidden="true">/</span>${h ? `<a href="${h}">${esc(n)}</a>` : `<span aria-current="page">${esc(n)}</span>`}`).join('')}</nav>`;
const ldKrumen = (teile) => ({'@type': 'BreadcrumbList', itemListElement: teile.map(([n, u], i) => ({'@type': 'ListItem', position: i + 1, name: n, item: u}))});
const ORG = {'@id': `${SITE}/#organisation`};
const faqHtml = (faq) => `<div class="rg-faq">${faq.map((f) => `<details><summary>${esc(f.f)}<i aria-hidden="true">+</i></summary><p>${f.a}</p></details>`).join('')}</div>`;
const HINWEIS = '<p class="mr-hinweis"><b>Keine Anlageberatung.</b> Dieser Report erklärt Zahlen und Zusammenhänge. Er ist keine Empfehlung, eine Aktie zu kaufen, zu halten oder zu verkaufen. Vergangene Entwicklungen sind kein verlässlicher Hinweis auf künftige.</p>';

function teilNav(ctx, pre, aktiv) {
  const {daten, reports} = ctx;
  return `<nav class="mr-sieben" aria-label="Die sieben Reports">${daten.firmen.map((f, i) => {
    const da = reports[f.ticker], an = f.ticker === aktiv;
    const inhalt = `<i style="background:${FARBE[f.ticker]}"></i><span class="mr-s-n">${i + 1}</span><b>${esc(f.name)}</b>${da ? '' : '<em>bald</em>'}`;
    return da && !an ? `<a href="${pre}report/magnificent-7/${f.slug}/">${inhalt}</a>` : `<span${an ? ' aria-current="page" class="an"' : ' class="bald"'}>${inhalt}</span>`;
  }).join('')}</nav>`;
}

function startSeite(ctx) {
  const {daten, start, reports} = ctx, pfad = 'report/magnificent-7/index.html', pre = '../../', url = `${SITE}/report/magnificent-7/`;
  const s = tief(start, ctx);
  // Logos statt Fotos (Owner 08.12.2026): Logo-Wand im Kopf, Karten mit großem Logo. Logos: Wikimedia Commons (gemeinfrei/Wortmarke).
  // Bildmarken (Apple, Tesla) sind hoch statt breit und dürfen die ganze Höhe nutzen.
  const logo = (f) => `<img class="mr-logo${['AAPL', 'TSLA'].includes(f.ticker) ? ' hoch' : ''}" src="${IMG(pre)}logo-${f.slug}.svg" alt="${esc(f.name)}" loading="lazy">`;
  const kacheln = daten.firmen.map((f, i) => {
    const k = f.kennzahlen, da = reports[f.ticker];
    const inhalt = `<span class="mr-t-top"><span>${i + 1} / 7</span>${da ? '' : '<em>bald</em>'}</span><span class="mr-t-logo">${logo(f)}</span><span class="mr-t-w">${FORMATE.bio2(k.marktwertUSD)}<small>Börsenwert</small></span><span class="mr-t-z"><span>KGV ${zahl(k.kgv, k.kgv >= 100 ? 0 : 1)}</span><span class="${k.rendite12m < 0 ? 'minus' : 'plus'}">${FORMATE.spct0(k.rendite12m)} in 12 Mon.</span></span>${da ? '<span class="mr-t-go mr-t-btn">Report lesen <i aria-hidden="true">→</i></span>' : ''}`;
    return da ? `<a class="mr-tile mr-tile-logo" style="--c:${FARBE[f.ticker]}" href="${pre}report/magnificent-7/${f.slug}/" aria-label="Report ${esc(f.name)}">${inhalt}</a>` : `<div class="mr-tile mr-tile-logo bald">${inhalt}</div>`;
  }).join('') + `<a class="mr-tile mr-tile-alle" href="#vergleich"><span class="mr-t-top"><span>Alle sieben</span></span><b>Im direkten Vergleich</b><span class="mr-t-go">Zur Rangliste <i aria-hidden="true">→</i></span></a>`;
  const wand = `<div class="mr-wand" aria-label="Die sieben Firmen">${daten.firmen.map((f) => reports[f.ticker] ? `<a href="${pre}report/magnificent-7/${f.slug}/" style="--c:${FARBE[f.ticker]}">${logo(f)}</a>` : `<span>${logo(f)}</span>`).join('')}</div>`;
  const body = `<div class="mr">
<section class="mr-held mr-held-start"><div class="w">${krumen(pre, [['Aktienreport', `${pre}report/`], ['Magnificent 7', null]])}
<div class="mr-held-g"><div><p class="mr-reihe">Aktienreport · Spezial · Stand ${FORMATE.datum(daten.stand)}</p><h1>${s.h1}</h1><p class="mr-sub">${esc(s.untertitel)}</p></div>
${wand}</div>
<div class="mr-summe"><div><b>${FORMATE.bio1(wert(ctx, 'summe.marktwertUSD'))}</b><span>zusammen wert</span></div><div><b>${FORMATE.bio2(wert(ctx, 'summe.umsatzUSD'))}</b><span>Umsatz in zwölf Monaten</span></div><div><b>${FORMATE.mrd0(wert(ctx, 'summe.gewinnUSD'))}</b><span>Gewinn in zwölf Monaten</span></div>${wert(ctx, 'anteil.sp500') ? `<div><b>${FORMATE.pct0(wert(ctx, 'anteil.sp500'))}</b><span>vom S&amp;P 500</span></div>` : ''}</div></div></section>
<section class="mr-k" id="die-sieben"><div class="w"><p class="mr-kick"><span>01</span>Die sieben</p><h2>Je Firma ein eigener Report.</h2><div class="mr-tiles">${kacheln}</div></div></section>
<section class="mr-k dunkel" id="vergleich"><div class="w"><p class="mr-kick"><span>02</span>Vergleich</p><h2>Wer ist am größten, wer am teuersten?</h2><p class="mr-lead">Tippe auf eine Kennzahl. Die Balken sortieren sich neu.</p>${rangliste(ctx)}</div></section>
<section class="mr-k" id="kurse"><div class="w"><p class="mr-kick"><span>03</span>Die Aktien</p><h2>Was aus 100 Dollar geworden wäre.</h2><p class="mr-lead">Jede Linie startet bei 100. Wähle Zeitraum und Firmen.</p>${kursChart(ctx, daten.firmen.map((f) => f.ticker), 'Kursverlauf der Magnificent 7')}</div></section>
<section class="mr-k grau" id="zeitreise"><div class="w"><p class="mr-kick"><span>04</span>Zeitreise</p><h2>Was wäre, wenn du damals gekauft hättest?</h2><p class="mr-lead">Wähle Firma, Betrag und Kaufdatum.</p>${rechner(ctx)}</div></section>
<section class="mr-k" id="was"><div class="w mr-schmal"><p class="mr-kick"><span>05</span>Erklärt</p><h2>Was sind die Magnificent 7?</h2>${s.was}</div></section>
<section class="mr-k grau" id="fragen"><div class="w mr-schmal"><p class="mr-kick"><span>06</span>Fragen</p><h2>Häufige Fragen</h2>${faqHtml(s.faq)}${HINWEIS}</div></section>
</div>`;
  const ld = [{'@type': 'CollectionPage', '@id': url, name: strip(s.h1), headline: s.titel, description: s.beschreibung, url, inLanguage: 'de-DE', publisher: ORG, dateModified: daten.stand,
    hasPart: daten.firmen.filter((f) => reports[f.ticker]).map((f) => ({'@type': 'Article', headline: reports[f.ticker].titel, url: `${SITE}/report/magnificent-7/${f.slug}/`}))},
  {'@type': 'FAQPage', mainEntity: s.faq.map((f) => ({'@type': 'Question', name: f.f, acceptedAnswer: {'@type': 'Answer', text: strip(f.a)}}))},
  ldKrumen([['Vision Universe', `${SITE}/`], ['Aktienreport', `${SITE}/report/`], ['Magnificent 7', url]])];
  return {pfad, stand: daten.stand, html: seite({pfad, titel: `${s.titel} · Vision Universe`, beschreibung: s.beschreibung, ld, body, newsHtml: ctx.newsHtml, aktiv: 'report', kopf: KOPF(pre),
    bild: existsSync(resolve(root, teilDatei(pfad))) ? `${SITE}/${teilDatei(pfad)}` : `${SITE}/web/img/report/mag7/mag7-logos-hoch.jpg`})};
}

function firmenSeite(f, roh, ctx) {
  const {daten} = ctx, a = tief(roh, ctx), T = f.ticker, k = f.kennzahlen;
  const pfad = `report/magnificent-7/${f.slug}/index.html`, pre = '../../../', url = `${SITE}/report/magnificent-7/${f.slug}/`;
  const nr = daten.firmen.indexOf(f) + 1;
  let n = 0; const N = () => String(++n).padStart(2, '0');
  const kap = [], h2 = a.h2 || {};
  kap.push(kapitel('auf-einen-blick', N(), 'Auf einen Blick', `${esc(f.name)} in zwölf Zahlen.`, `<div class="mr-zwoelf">${a.zwoelf.map(([w, l, z]) => `<div><b>${esc(w)}</b><span>${esc(l)}</span><small>${esc(z)}</small></div>`).join('')}</div>`, 'dunkel'));
  // Die Firma: Steckbrief, Geschäft, Umsatz je Sparte im letzten Quartal (Balken zum Antippen: Anteil am Umsatz).
  const g = a.geschaeft, max = Math.max(...g.sparten.map((x) => x[1])), summe = g.sparten.reduce((x, y) => x + y[1], 0);
  const [zJetzt, zVor] = g.spartenZeitraum || ['letztes Quartal', 'ein Jahr davor'];
  const steck = a.steckbrief ? `<dl class="mr-steck">${a.steckbrief.map(([l, w]) => `<div><dt>${esc(l)}</dt><dd>${esc(w)}</dd></div>`).join('')}</dl>` : '';
  kap.push(kapitel('geschaeft', N(), 'Die Firma', esc(h2.geschaeft), `${steck}<div class="mr-zwei"><div>${g.text}</div>${foto(g.bild, pre)}</div>
<div class="mr-chart"><h3>Umsatz nach Bereichen im Quartal</h3><p class="mr-leg"><span><i class="neu"></i>${esc(zJetzt)}</span><span><i class="alt"></i>${esc(zVor)}</span></p>
<div class="mr-anteil" role="img" aria-label="Anteile am Umsatz">${g.sparten.map(([name, jetzt], i) => `<span${jetzt / summe < .08 ? ' class="klein"' : ''} style="--a:${(jetzt / summe * 100).toFixed(2)}%;--i:${i}" title="${esc(name)}: ${zahl(jetzt / summe * 100, 0)} %"><em>${zahl(jetzt / summe * 100, 0)} %</em></span>`).join('')}</div>
<div class="mr-sparten">${g.sparten.map(([name, jetzt, vor, text], i) => `<div class="mr-sp" style="--i:${i}"><div class="mr-sp-k"><b><i></i>${esc(name)}</b><span>${esc(text)}</span></div><div class="mr-sp-b"><span class="neu${jetzt / max < .3 ? ' schmal' : ''}" style="--w:${(jetzt / max * 100).toFixed(1)}%"><em>${zahl(jetzt, 1)} Mrd. $</em></span>${vor == null ? '' : `<span class="alt" style="--w:${(vor / max * 100).toFixed(1)}%"><em>${zahl(vor, 1)}</em></span>`}</div><div class="mr-sp-p">${vor ? FORMATE.spct0(jetzt / vor - 1) : ''}</div></div>`).join('')}</div>${quelle(g.spartenQuelle)}</div>`));
  // Produkte: Reiter zum Antippen (ohne Skript stehen alle untereinander).
  if (a.produkte) kap.push(kapitel('produkte', N(), 'Die Produkte', esc(h2.produkte || 'Was die Firma genau verkauft.'), `<div class="mr-schmal">${a.produkte.intro || ''}</div>
<div class="mr-tabs"><div class="mr-tabs-l" role="tablist">${a.produkte.liste.map((x, i) => `<button type="button" role="tab" id="pt-${i}" aria-controls="pp-${i}" aria-selected="${i ? 'false' : 'true'}"><b>${esc(x.name)}</b><span>${esc(x.kurz || '')}</span></button>`).join('')}</div>
${a.produkte.liste.map((x, i) => `<div class="mr-tab-p" role="tabpanel" id="pp-${i}" aria-labelledby="pt-${i}">${x.bild ? `<figure class="mr-foto"><img src="${IMG(pre)}${x.bild.src}" alt="${esc(x.bild.alt)}" loading="lazy" width="${x.bild.w || 1600}" height="${x.bild.h || 900}"><figcaption><span>Bild: ${esc(x.bild.quelle)}</span></figcaption></figure>` : '<div class="mr-tab-leer" aria-hidden="true"><b>' + esc(x.name) + '</b></div>'}<div><h3>${esc(x.name)}</h3><p>${esc(x.text)}</p>${x.zahl ? `<p class="mr-tab-z"><b>${esc(x.zahl)}</b><span>${esc(x.zahlText || '')}</span></p>` : ''}</div></div>`).join('')}</div>`));
  if (a.vorteile) kap.push(kapitel('was-auszeichnet', N(), 'Was auszeichnet', esc(h2.vorteile || `Was ${f.name} auszeichnet.`), `<div class="mr-schmal">${a.vorteile.intro || ''}</div><div class="mr-vorteile">${a.vorteile.liste.map((x, i) => `<div><span class="mr-v-n">${String(i + 1).padStart(2, '0')}</span><b>${esc(x.zahl)}</b><small>${esc(x.einheit || '')}</small><h3>${esc(x.titel)}</h3><p>${esc(x.text)}</p>${x.quelle ? `<p class="mr-q">${esc(x.quelle)}</p>` : ''}</div>`).join('')}</div>`, 'dunkel'));
  kap.push(kapitel('geschichte', N(), 'Die Geschichte', esc(h2.geschichte), `<ol class="mr-zeit-l">${a.geschichte.map(([j, t, x]) => `<li><span class="mr-zj">${esc(j)}</span><div><b>${esc(t)}</b><p>${esc(x)}</p></div></li>`).join('')}</ol>${foto(a.geschichteBild, pre, 'breit')}`));
  kap.push(kapitel('zahlen', N(), 'Die Zahlen', esc(h2.zahlen), `<div class="mr-schmal">${a.zahlen}</div>${jahresSaeulen(f)}`, 'grau'));
  const q = a.quartal, qmax = Math.max(...q.reihe.map((x) => x[1])), prog = q.prognose !== false;
  kap.push(kapitel('quartal', N(), 'Das letzte Quartal', esc(h2.quartal), `<div class="mr-schmal">${q.text}</div><div class="mr-zwei"><div class="mr-chart"><h3>Umsatz je Quartal, Mrd. $</h3><div class="mr-quartal">${q.reihe.map(([l, v], i) => { const letzt = i === q.reihe.length - 1; return `<div class="${letzt && prog ? 'prog' : (prog ? i === q.reihe.length - 2 : letzt) ? 'neu' : ''}"><em>${zahl(v, 1)}</em><span style="--h:${(v / qmax * 100).toFixed(1)}%"></span><small>${esc(l)}</small></div>`; }).join('')}</div></div>
<div class="mr-fakten">${q.fakten.map(([l, w, z]) => `<div><span>${esc(l)}</span><b>${esc(w)}</b><small>${esc(z)}</small></div>`).join('')}</div></div>${quelle(q.quelle)}`));
  const fu = a.fuehrung;
  if (fu) kap.push(kapitel('fuehrung', N(), fu.kicker || 'Die Führung', esc(h2.fuehrung), `<div class="mr-zwei">${foto(fu.bild, pre)}<div>${fu.text}${fu.zitat ? `<blockquote class="mr-zitat">„${esc(fu.zitat[0])}“<cite>${esc(fu.zitat[1])}</cite></blockquote>` : ''}${quelle(fu.quelle)}</div></div>`, 'dunkel'));
  if (a.wettbewerb) kap.push(kapitel('wettbewerb', N(), 'Der Wettbewerb', esc(h2.wettbewerb || 'Wer Konkurrenz macht.'), `<div class="mr-schmal">${a.wettbewerb.intro || ''}</div><div class="mr-wett">${a.wettbewerb.liste.map(([n, x]) => `<div><b>${esc(n)}</b><p>${esc(x)}</p></div>`).join('')}</div>`));
  // Bewertung: eigenes KGV über die Jahre (mit Markt-Median), dann gegen die anderen sechs.
  const kj = f.jahre.kgv.filter(([, v]) => v != null), kgvKappe = Math.max(80, daten.markt.kgvMedian * 4);
  const kmax = Math.min(kgvKappe, Math.max(...kj.map(([, v]) => v), k.kgv || 0, daten.markt.kgvMedian)) * 1.08;
  const hoehe = (v) => (Math.min(v, kgvKappe) / kmax * 100).toFixed(1);
  const kgvSaeulen = `<div class="mr-chart"><h3>KGV am Ende jedes Geschäftsjahres und heute</h3><div class="mr-kgv" style="--m:${(daten.markt.kgvMedian / kmax * 100).toFixed(1)}%">${[...kj, ['heute', k.kgv]].filter(([, v]) => v != null).map(([j, v]) => `<div class="${j === 'heute' ? 'heute' : ''}${v > kgvKappe ? ' gekappt' : ''}"><em>${zahl(v, 0)}</em><span style="--h:${hoehe(v)}%"></span><small>${j === 'heute' ? 'heute' : `<i class="lang">${j}</i><i class="kurz">’${String(j).slice(2)}</i>`}</small></div>`).join('')}<p class="mr-median"><span>Markt-Median ${zahl(daten.markt.kgvMedian, 1)}</span></p></div>
${quelle(`Kurs am Geschäftsjahresende (split-bereinigt) geteilt durch den gemeldeten Gewinn je Aktie (SEC-Jahresbericht), auf dieselbe Aktienbasis gebracht; Jahre mit Verlust fehlen${kj.some(([, v]) => v > kgvKappe) || k.kgv > kgvKappe ? `; Säulen über ${kgvKappe} gekappt` : ''}. „Heute“: Kurs vom ${FORMATE.datum(k.kursStand)}, Gewinn der zwölf Monate ${zeitraum(k.zeitraum)}. Median: alle ${zahl(daten.markt.anzahl)} US-Aktien mit Gewinn.`)}</div>`;
  kap.push(kapitel('bewertung', N(), 'Die Bewertung', esc(h2.bewertung || 'Teuer oder günstig?'), `<div class="mr-schmal">${a.bewertung}</div><div class="mr-zwei mr-zwei-gleich">${kgvSaeulen}<div><h3 class="mr-h3">Im Vergleich mit den anderen sechs</h3>${rangliste(ctx, 'kgv', T)}</div></div>`));
  kap.push(kapitel('aktie', N(), 'Die Aktie', 'Was aus 100 Dollar geworden wäre.', `<div class="mr-schmal">${a.aktie}</div>${kursChart(ctx, [T], `Kursverlauf ${f.name} im Vergleich`)}<h3 class="mr-h3 mr-rech-h">Zeitreise: Rechne selbst nach</h3>${rechner(ctx, T)}`, 'grau'));
  const fo = f.fonds;
  if (fo) kap.push(kapitel('grosse-fonds', N(), 'Große Fonds', 'Was große Fonds gemeldet haben.', `<div class="mr-schmal"><p>Große US-Fonds müssen jedes Quartal melden, welche Aktien sie halten (Formular 13F). Von den Fonds, die wir verfolgen, hielten ${fo.fonds} zum ${FORMATE.datum(fo.stichtag)} Aktien von ${esc(f.name)}. ${fo.aufgestockt + fo.neu} haben ihren Bestand im Quartal erhöht oder neu gekauft, ${fo.verringert} haben ihn verringert.</p></div>
<div class="mr-zwei"><div class="mr-fstat"><div><b>${fo.fonds}</b><span>Fonds halten die Aktie</span></div><div><b>${fo.neu + fo.aufgestockt}</b><span>neu oder aufgestockt</span></div><div><b>${fo.verringert}</b><span>verringert</span></div></div>
<div class="mr-chart"><h3>Größter Anteil am eigenen Depot</h3><ol class="mr-flist">${fo.top.slice(0, 6).map((x) => `<li><div><b>${esc(x.name)}</b><span>${esc(x.manager || '')}</span></div><span class="mr-fb" style="--w:${Math.min(100, x.anteil / fo.top[0].anteil * 100).toFixed(1)}%"></span><em>${zahl(x.anteil, 1)} %</em><small>${{new: 'neu', added: 'aufgestockt', reduced: 'verringert', sold: 'verkauft'}[x.status] || 'gehalten'}</small></li>`).join('')}</ol></div></div>
${quelle(`13F-Meldungen an die SEC zum ${FORMATE.datum(fo.stichtag)}, gemeldet bis zu 45 Tage später. Anteil = Gewicht der Aktie im gemeldeten US-Aktiendepot des Fonds. Eine Meldung ist eine Momentaufnahme, keine Empfehlung.`)}`));
  if (a.wusstest) kap.push(kapitel('wusstest-du', N(), 'Wusstest du?', 'Tippe auf eine Karte.', `<div class="mr-karten">${a.wusstest.map(([v, r]) => `<button type="button" class="mr-karte" aria-pressed="false"><span class="vorne"><i>?</i>${esc(v)}</span><span class="hinten">${esc(r)}</span></button>`).join('')}</div>`, 'lime'));
  kap.push(kapitel('staerken-schwaechen', N(), 'Stärken und Schwächen', 'Zwei Seiten derselben Aktie.', `<div class="mr-sw"><div class="mr-sw-p"><h3><i>+</i>Stärken laut Zahlen</h3>${a.staerken.map(([t, x]) => `<div><b>${esc(t)}</b><p>${esc(x)}</p></div>`).join('')}</div><div class="mr-sw-m"><h3><i>−</i>Schwächen und Risiken</h3>${a.schwaechen.map(([t, x]) => `<div><b>${esc(t)}</b><p>${esc(x)}</p></div>`).join('')}</div></div>`, 'dunkel'));
  if (a.galerie?.length) kap.push(kapitel('bilder', N(), 'In Bildern', esc(h2.galerie || `${f.name} in Bildern.`), `<div class="mr-galerie"><div class="mr-gal-l">${a.galerie.map((b) => `<figure><img src="${IMG(pre)}${b.src}" alt="${esc(b.alt)}" loading="lazy" width="${b.w || 1600}" height="${b.h || 900}"><figcaption>${esc(b.text || '')} <span>Bild: ${esc(b.quelle)}</span></figcaption></figure>`).join('')}</div><div class="mr-gal-k"><button type="button" data-g="-1" aria-label="Vorheriges Bild">←</button><button type="button" data-g="1" aria-label="Nächstes Bild">→</button></div></div>`));
  kap.push(kapitel('ausblick', N(), 'Was als Nächstes kommt', 'Termine und offene Punkte.', `<div class="mr-termine">${a.termine.map(([d, t, x]) => `<div><span>${esc(d)}</span><b>${esc(t)}</b><small>${esc(x)}</small></div>`).join('')}</div>
<aside class="mr-app"><div class="mr-app-ph"><img src="${pre}web/img/app/${a.app.bild}.jpg" alt="Vision Universe App" loading="lazy" width="390" height="844"></div><div><span class="rg-gk">Vision Universe</span><b>${esc(a.app.titel)}</b><p>${esc(a.app.text)}</p><a class="rg-btn lime" href="${pre}#newsletter">Zum Start benachrichtigen <span aria-hidden="true">→</span></a></div></aside>`));
  kap.push(kapitel('fragen', N(), 'Fragen', `Häufige Fragen zu ${esc(f.name)}`, `<div class="mr-schmal">${faqHtml(a.faq)}${HINWEIS}</div>`));
  const nf = daten.firmen[nr % daten.firmen.length], nDa = ctx.reports[nf.ticker] && nf !== f;
  const weiter = nDa ? `<a class="mr-weiter" href="${pre}report/magnificent-7/${nf.slug}/"><span>${nr < daten.firmen.length ? `Weiter mit Teil ${nr + 1}` : 'Zurück zu Teil 1'}</span><b>${esc(nf.name)}</b><small>Report lesen →</small></a>` : `<a class="mr-weiter" href="${pre}report/magnificent-7/"><span>Magnificent 7</span><b>Alle sieben im Vergleich</b><small>Zur Übersicht →</small></a>`;
  const navi = [...kap.join('').matchAll(/id="([\w-]+)" data-kapitel="([^"]+)"/g)].map(([, id, t]) => `<a href="#${id}">${t}</a>`).join('');
  const body = `<div class="mr mr-report"><div class="mr-fortschritt" aria-hidden="true"><i></i></div>
<section class="mr-held mr-cover2"><div class="w">${krumen(pre, [['Aktienreport', `${pre}report/`], ['Magnificent 7', `${pre}report/magnificent-7/`], [f.name, null]])}
<div class="mr-cv-g"><div class="mr-cv-t"><span class="mr-cv-logo"><img class="mr-logo${['AAPL', 'TSLA'].includes(f.ticker) ? ' hoch' : ''}" src="${IMG(pre)}logo-${f.slug}.svg" alt="${esc(f.name)}"></span>
<p class="mr-reihe">Magnificent 7 · Teil ${nr} von 7 · Stand ${FORMATE.datum(daten.stand)}</p><h1>${a.h1}</h1><p class="mr-sub">${esc(a.untertitel)}</p>
<p class="mr-meta"><span>Kürzel ${esc(f.ticker)}</span><span>${FORMATE.usd(k.kurs)} am ${FORMATE.datum(k.kursStand)}</span><span>${kap.length} Kapitel</span></p></div>
<figure class="mr-cv-bild"><img src="${IMG(pre)}${a.aufmacher.src}" alt="${esc(a.aufmacher.alt)}" width="1600" height="900" fetchpriority="high"><figcaption>Bild: ${esc(a.aufmacher.quelle)}</figcaption></figure></div></div></section>
<nav class="mr-navi" aria-label="Kapitel"><div class="w">${navi}</div></nav>
<section class="mr-kurz"><div class="w"><h2>Das Wichtigste in 30 Sekunden</h2><ul>${a.kurz.map((x) => `<li>${x}</li>`).join('')}</ul></div></section>
${kap.join('\n')}
<section class="mr-k mr-ende"><div class="w">${weiter}${teilNav(ctx, pre, T)}</div></section>
</div>`;
  const ld = [{'@type': 'Article', '@id': `${url}#report`, headline: a.titel, description: a.beschreibung, url, inLanguage: 'de-DE', author: ORG, publisher: ORG, datePublished: roh.erschienen || daten.stand, dateModified: daten.stand,
    image: `${SITE}/web/img/report/mag7/${a.aufmacher.src}`, about: {'@type': 'Corporation', name: f.firma, tickerSymbol: f.ticker}, isPartOf: {'@id': `${SITE}/report/magnificent-7/`}},
  {'@type': 'FAQPage', mainEntity: a.faq.map((x) => ({'@type': 'Question', name: x.f, acceptedAnswer: {'@type': 'Answer', text: strip(x.a)}}))},
  ldKrumen([['Vision Universe', `${SITE}/`], ['Aktienreport', `${SITE}/report/`], ['Magnificent 7', `${SITE}/report/magnificent-7/`], [f.name, url]])];
  return {pfad, stand: daten.stand, html: seite({pfad, titel: `${a.titel} · Vision Universe`, beschreibung: a.beschreibung, ld, body, newsHtml: ctx.newsHtml, aktiv: 'report', kopf: KOPF(pre),
    bild: existsSync(resolve(root, teilDatei(pfad))) ? `${SITE}/${teilDatei(pfad)}` : `${SITE}/web/img/report/mag7/${a.aufmacher.src}`})};
}

// Teilen-Bilder (scripts/share-images.mjs --nur-report): je Seite assets/share/report-magnificent-7[-<slug>].jpg mit Titelfoto.
const CHART = '<path d="M4 19h16"/><path d="M7 16V10"/><path d="M12 16V6"/><path d="M17 16v-4"/>';
export const teilDatei = (pfad) => `assets/share/${pfad.replace(/\/index\.html$/, '').replace(/\//g, '-')}.jpg`;
export function reportKarten(base = root) {
  const ctx = laden(base), s = ctx.start;
  return [{schluessel: 'report-magnificent-7', icon: CHART, bereich: 'Aktienreport · Magnificent 7', h1: s.h1, satz: s.untertitel, foto: 'web/img/report/mag7/mag7-logos-hoch.jpg'},
    ...ctx.daten.firmen.filter((f) => ctx.reports[f.ticker]).map((f) => { const a = ctx.reports[f.ticker]; return {schluessel: `report-magnificent-7-${f.slug}`, icon: CHART, bereich: `Aktienreport · ${f.name}`, h1: a.h1, satz: a.untertitel, foto: `web/img/report/mag7/${a.aufmacher.src}`}; })];
}

export function reportSeiten(base = root) {
  const ctx = {...laden(base), newsHtml: readFileSync(resolve(base, 'news/index.html'), 'utf8')};
  const seiten = [startSeite(ctx), ...ctx.daten.firmen.filter((f) => ctx.reports[f.ticker]).map((f) => firmenSeite(f, ctx.reports[f.ticker], ctx))];
  // Block für /report/ (landing/report/index.html, eingefügt in build.mjs): die sieben als Leiste mit Link.
  const teaser = (pre) => `<section class="full mr7"><a class="mr7-k" href="${pre}report/magnificent-7/"><span class="mr7-t">Neu · kostenlos im Web</span><b>Magnificent 7: <mark>sieben Reports zum Durchklicken.</mark></b><span class="mr7-s">${ctx.daten.firmen.map((f) => `<i style="background:${FARBE[f.ticker]}"></i>${esc(f.name)}`).join(' ')}</span><span class="mr7-l">Zum Report →</span></a></section>`;
  return {seiten, oeffentlich: ctx.start.oeffentlich === true, ctx, teaser};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--out');
  if (i < 0) { console.error('Aufruf: node landing/scripts/report-mag7.mjs --out DIR'); process.exit(2); }
  const out = resolve(process.argv[i + 1]);
  const {seiten} = reportSeiten();
  for (const s of seiten) { mkdirSync(dirname(resolve(out, s.pfad)), {recursive: true}); writeFileSync(resolve(out, s.pfad), s.html); }
  console.log(`Report Mag 7: ${seiten.length} Seiten → ${out}`);
}
