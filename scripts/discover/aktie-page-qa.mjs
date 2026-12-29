/** Europäische Aktien auf der Aktienseite /aktie/ in den Browser-QAs (global-live-qa, europe-public-live-qa,
 * europe-continuity-live-qa).
 *
 * Seit #3130 (Owner 21.12.2026: „eine europäische Aktie ist eine Aktie wie jede andere“) öffnet ein Europa-Treffer
 * /aktie/#/<securityId>; die Adresse wird dort zum Kürzel (/aktie/#/ALV.DE). Die alte Discover-Adresse
 * #/s/EUROPE/<securityId> leitet dorthin um (discover/ui/europe.js#bindRoute). Die QAs prüfen darum die Inhalte, die
 * früher die Discover-Detailseite zeigte, auf /aktie/: Name, Logo, Kurs in Euro, Chart mit Zeiträumen, Merken.
 * Die kanonischen Daten (Freigabe, Reihe, Frische) lesen sie wie bisher über die Discover-Schnittstelle
 * (VUDiscover.europeProduct), bevor sie die Seite wechseln.
 *
 * Importieren startet keinen Browser und liest keine Zugangsdaten. */

/** Zeiträume der Discover-Seite -> Knopf der Aktienseite (assets/vu-chart.js RANGES). 3M gibt es dort nicht. */
export const AKTIE_RANGE = Object.freeze({ '1M': '1M', '3M': null, '6M': '6M', '1Y': '1J', '3Y': '3J', '5Y': '5J', MAX: 'Max' });
/** Fenster je Knopf wie assets/vu-stock-sheet.js (DAYS, windowOf): ab „letzter Tag minus Tage“. */
export const AKTIE_DAYS = Object.freeze({ '1W': 7, '1M': 31, '6M': 183, '1J': 366, '3J': 1096, '5J': 1827, Max: null });

/** Tagesschlüsse eines Knopfs aus der ganzen Reihe (dieselbe Regel wie die Seite). */
export function aktieWindow(points, label) {
  const ok = (points || []).filter((p) => Array.isArray(p) && Number.isFinite(p[1]) && p[1] > 0);
  const days = AKTIE_DAYS[label];
  if (!days || !ok.length) return ok;
  const from = new Date(Date.parse(ok.at(-1)[0]) - days * 864e5).toISOString().slice(0, 10);
  return ok.filter((p) => p[0] >= from);
}

/** Europa-Schnittstelle der Discover-Seite bereitstellen, ohne die Adresse zu ändern (wie selectUniverse, ohne Hash). */
export async function ensureEuropeProduct(page) {
  await page.evaluate(async () => {
    const D = window.VUDiscover;
    for (let i = 0; i < 600 && !D.europeProduct; i++) {
      if (D.EuropeBootstrap && D.EuropeBootstrap.ensure) { try { await D.EuropeBootstrap.ensure(); } catch (_) { /* nächster Versuch */ } }
      if (D.europePublicLoader && !D.europeProduct) { try { await D.europePublicLoader.connect(); } catch (_) { /* nächster Versuch */ } }
      if (!D.europeProduct) await new Promise((r) => setTimeout(r, 25));
    }
    if (!D.europeProduct) throw Error('EUROPE_PRODUCT_REQUIRED');
  });
}

/** Kanonische Angaben einer freigegebenen Europa-Aktie (vor dem Seitenwechsel gelesen). */
export async function europeFacts(page, id) {
  await ensureEuropeProduct(page);
  return page.evaluate(async (id) => {
    const r = await VUDiscover.europeProduct.detail(id);
    if (r.state !== 'AVAILABLE') throw Error('EUROPE_DETAIL_UNAVAILABLE:' + id);
    const d = r.data;
    return { id, ticker: d.symbol, name: d.companyName, isin: d.isin, currency: d.currency, price: d.price && d.price.value,
      asOf: d.asOf, freshness: d.freshness, logoKey: d.logoKey, homeCardQuality: d.homeCardQuality, cardFundamentals: d.cardFundamentals,
      publicationAllowed: r.publicationAllowed, privatePreview: r.privatePreview };
  }, id);
}

/** Auf der Aktienseite der Aktie ticker warten: Adresse = Kürzel, Seite fertig, Chart gezeichnet. */
export async function waitForAktie(page, ticker) {
  await page.waitForURL((u) => new URL(u).pathname === '/aktie/' && decodeURIComponent(new URL(u).hash) === '#/' + ticker);
  await page.waitForSelector('#ak-main[aria-busy="false"]');
  await page.waitForSelector('#ak-chart[data-mounted="' + ticker + '"] .vu-chart svg');
}

/** Kurs im Kopf („482,60 €“, ab 1.000 ohne Nachkommastellen „1.262 €“, assets/vu-stock-sheet.js#money) -> Zahl oder null. */
export function euroValue(text) {
  const m = /^\s*(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d{2}))?\s*€\s*$/.exec(String(text || ''));
  return m ? Number(m[1].replace(/\./g, '') + (m[2] ? '.' + m[2] : '')) : null;
}
/** Derselbe Kurs, wie die Seite ihn zeigen muss (gerundet wie money()). */
export function euroShown(value) {
  return Math.abs(value) >= 1000 ? Math.round(value) : Math.round(value * 100) / 100;
}

/** Knopf label wählen und warten, bis die Seite genau dieses Fenster gezeichnet hat (expected: aktieWindow). Zeichnet sie ein
 * anderes, prüft validateAktieChart danach mit Grund statt einer bloßen Zeitüberschreitung. */
export async function selectAktieRange(page, label, expected) {
  await page.locator('#ak-chart .vu-ranges button[data-range="' + label + '"]').click();
  const want = { label, n: expected.length, first: expected[0]?.[0], last: expected.at(-1)?.[0] };
  await page.waitForFunction((w) => {
    const on = document.querySelector('#ak-chart .vu-ranges button[aria-pressed="true"]');
    const g = document.querySelector('#ak-chart .vu-chart svg')?.__vuGeometry;
    return on && on.dataset.range === w.label && g && g.pts.length === w.n && g.pts[0].t === w.first && g.pts.at(-1).t === w.last;
  }, want, { timeout: 15000 }).catch(() => {});
}

/** Beleg aus dem gezeichneten SVG der Aktienseite (echte Browser-Geometrie, keine geschätzten Textbreiten). */
export async function captureAktieChart(page, label) {
  return page.evaluate((label) => {
    const svg = document.querySelector('#ak-chart .vu-chart svg'), g = svg && svg.__vuGeometry;
    if (!g) throw Error('REAL_BROWSER_SVG_REQUIRED');
    const r = svg.getBoundingClientRect();
    return {
      label,
      pressed: document.querySelector('#ak-chart .vu-ranges button[aria-pressed="true"]')?.dataset.range || null,
      viewBox: svg.getAttribute('viewBox').trim().split(/\s+/).map(Number),
      points: g.pts.map((p) => ({ date: p.t, close: p.v, x: p.x, y: p.y })),
      linePaths: [...svg.querySelectorAll('.vu-chart-line')].map((p) => p.getAttribute('d')),
      fillPaths: [...svg.querySelectorAll('.vu-chart-area')].map((p) => p.getAttribute('d')),
      labels: [...svg.querySelectorAll('.vu-chart-axis')].map((n) => {
        const b = n.getBBox();
        return { text: n.textContent, kind: n.getAttribute('y') === String(g.h - 6) ? 'date' : 'price', x: b.x, y: b.y, width: b.width, height: b.height };
      }),
      since: document.getElementById('ak-since')?.innerText || '',
      layout: { width: r.width, height: r.height, documentWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth },
    };
  }, label);
}

const NUM = /[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?/g;
/** DOM-unabhängige Prüfung des Belegs gegen die kanonische Reihe.
 * e: captureAktieChart(); expected: aktieWindow(kanonisch, label); latest: {date, close} der veröffentlichten Sitzung;
 * exactValues: Euro-Titel (Kurse 1:1); sonst (umgerechnet über den FX-Layer der Seite) gelten Tage und Reihenfolge. */
export function validateAktieChart(e, expected, latest, exactValues = true) {
  const demand = (ok, reason) => { if (!ok) throw Error(reason); };
  demand(e && e.label && Array.isArray(expected) && expected.length >= 2, 'EXPECTED_REAL_POINTS_REQUIRED');
  demand(e.pressed === e.label, 'RENDERED_RANGE_MISMATCH');
  demand(e.viewBox.length === 4 && e.viewBox.every(Number.isFinite) && e.viewBox[2] > 0 && e.viewBox[3] > 0, 'INVALID_VIEWBOX');
  demand(Array.isArray(e.points) && e.points.length === expected.length, 'RENDERED_POINT_COUNT_MISMATCH');
  e.points.forEach((p, i) => {
    demand(p.date === expected[i][0], 'RENDERED_APPROVED_DATE_MISMATCH');
    demand(exactValues ? p.close === expected[i][1] : Number.isFinite(p.close) && p.close > 0, 'RENDERED_APPROVED_POINT_MISMATCH');
    demand(Number.isFinite(p.x) && Number.isFinite(p.y), 'NONFINITE_RENDERED_POINT');
    demand(p.x >= -0.11 && p.y >= -0.11 && p.x <= e.viewBox[2] + 0.11 && p.y <= e.viewBox[3] + 0.11, 'POINT_OUTSIDE_VIEWBOX');
    if (i) demand(p.x >= e.points[i - 1].x, 'RENDERED_ORDER_MISMATCH');
  });
  demand(latest && expected.at(-1)[0] === latest.date && e.points.at(-1).date === latest.date, 'LATEST_CANONICAL_MISMATCH');
  if (exactValues) demand(e.points.at(-1).close === latest.close, 'LATEST_CANONICAL_MISMATCH');
  demand(e.linePaths.length === 1, 'EMPTY_LINE_PATH');
  for (const path of [...e.linePaths, ...e.fillPaths]) {
    demand(typeof path === 'string' && path.trim().length > 0 && !/NaN|Infinity|undefined|null/.test(path), 'NONFINITE_SVG_PATH');
    demand(!/[^MLZmlz\d\s.,+\-eE]/.test(path), 'INVALID_SVG_PATH_COMMAND');
    demand((path.match(NUM) || []).map(Number).every(Number.isFinite), 'NONFINITE_SVG_PATH');
  }
  /* Jede veröffentlichte Beobachtung ist genau ein Punkt der Linie, an ihrer Stelle (eine Linie, kein erfundener Zwischenwert). */
  const commands = [...e.linePaths[0].matchAll(/([ML])([-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)[\s,]+([-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?)/g)]
    .map((m) => ({ command: m[1], x: Number(m[2]), y: Number(m[3]) }));
  demand(commands.length === e.points.length, 'LINE_OBSERVATION_OMISSION');
  commands.forEach((c, i) => demand(c.command === (i ? 'L' : 'M') && Math.abs(c.x - e.points[i].x) <= 0.06 && Math.abs(c.y - e.points[i].y) <= 0.06, 'LINE_POINT_MISMATCH'));
  demand(e.fillPaths.length === 1 && (e.fillPaths[0].match(/Z/g) || []).length === 1, 'FILL_PATH_MISMATCH');
  const dates = e.labels.filter((l) => l.kind === 'date');
  demand(dates.length >= 2 && e.labels.every((l) => l.text.trim() && Number.isFinite(l.x) && Number.isFinite(l.y) && l.x >= -1 && l.y >= -1 &&
    l.x + l.width <= e.viewBox[2] + 1 && l.y + l.height <= e.viewBox[3] + 1), 'AXIS_LABEL_CLIPPED_OR_INVALID');
  demand(e.layout.width > 0 && e.layout.height > 0 && e.layout.documentWidth <= e.layout.viewportWidth + 1, 'CHART_LAYOUT_OVERFLOW');
  return { range: e.label, from: expected[0][0], to: expected.at(-1)[0], points: e.points.length, exactValues: !!exactValues,
    dateLabels: dates.map((l) => l.text), since: e.since, passed: true };
}
