// Datenbox der Insights-Artikel (Fehlercheck 25.12.2026): Firmenname im Satz, Grundgesamtheit der Fonds, Rundung, Zeiträume;
// Tagesbewegung mit Datum und für Europa-Aktien; Magazin verspricht keinen Rhythmus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { anzeigeName, fondsSatz, pct, prozent, datenBox } from '../build.mjs';

const read = (p) => readFileSync(new URL('../../../' + p, import.meta.url), 'utf8');

test('DB-1 · Name im Satz: nie nur das erste Wort, ohne Rechtsform und Aktiengattung', () => {
  assert.equal(anzeigeName('General Motors'), 'General Motors');
  assert.equal(anzeigeName('Home Depot'), 'Home Depot');
  assert.equal(anzeigeName("Unicredit, Societa' PER Azioni"), 'Unicredit');
  assert.equal(anzeigeName('COMMERZBANK Aktiengesellschaft'), 'Commerzbank');
  assert.equal(anzeigeName('Palo Alto Networks'), 'Palo Alto Networks');
  assert.equal(anzeigeName('Crowdstrike Holdings Class A'), 'Crowdstrike');
  assert.equal(anzeigeName('Kohl`s'), 'Kohl’s');
});

test('DB-2 · Fonds: mit Grundgesamtheit, in der Einzahl richtig, ältere Artikel ohne Gesamtzahl', () => {
  assert.equal(fondsSatz({ anzahl: 7, ausgewertet: 76 }, 'General Motors'), '<strong>7</strong> von 76 ausgewerteten Fonds halten General Motors');
  assert.equal(fondsSatz({ anzahl: 1, ausgewertet: 76 }, 'X'), '<strong>1</strong> von 76 ausgewerteten Fonds hält X');
  assert.equal(fondsSatz({ anzahl: 1 }, 'X'), '<strong>1</strong> ausgewerteter Fonds hält X');
  assert.equal(fondsSatz({ anzahl: 415 }, 'NVIDIA'), '<strong>415</strong> ausgewertete Fonds halten NVIDIA');
  assert.equal(fondsSatz({ anzahl: 0, ausgewertet: 76 }, 'X'), 'Keiner der 76 ausgewerteten Fonds hält X');
  assert.match(read('products/insights/snapshot.mjs'), /ausgewertet: \(H\.funds \|\| \[\]\)\.length/, 'neue Artikel frieren die Gesamtzahl mit ein');
});

test('DB-3 · Rundung: kein „−0 %“, unter einem Prozent eine Nachkommastelle', () => {
  assert.equal(prozent(-0.003), '−0,3&nbsp;%');
  assert.equal(prozent(-0.0002), '0&nbsp;%');
  assert.equal(prozent(0.12), '12&nbsp;%');
  assert.equal(prozent(null), '–');
  assert.equal(pct(-0.003), '−0,3&nbsp;%');
  assert.equal(pct(0.0001), '0&nbsp;%');
  assert.equal(pct(-0.104), '−10&nbsp;%');
});

test('DB-4 · Umsatzwachstum und Gesundheitscheck nennen ihren Zeitraum', () => {
  const d = { name: 'Gilead Sciences', kursStand: '2026-12-18', kurs: 100, r12m: 0.1, abstandHoch: -0.1, marktwert: 1e11, umsatzTTM: 3e10, wachstum: 0.0654, nettomarge: 0.2, kgv: 15, trend: null, gesundheit: [['Wachstum', 'Rückläufig'], ['Bilanz', 'Solide']], fonds: null, logo: null, ttmBis: 'FY2026Q3' };
  const html = datenBox('GILD', { daten: { aktien: { GILD: d } } });
  assert.match(html, /\+7&nbsp;% zum Vorjahr/);
  assert.match(html, /<i>Wachstum, mehrere Jahre<\/i>Rückläufig/);
  assert.match(html, /So zeigt Vision Universe Gilead Sciences/);
});

test('DB-5 · Das Magazin verspricht keinen Rhythmus', () => {
  for (const f of ['insights/index.html', 'insights/magazin/index.html']) assert.doesNotMatch(read(f), /[Jj]ede Woche|wöchentlich/, f);
});

test('DB-6 · Tagesbewegung: Tag steht sichtbar dabei, Europa-Aktie aus der Europa-Reihe', async () => {
  const html = read('insights/index.html') + read('insights/news.js');
  assert.match(html, /data-in-eu/);
  const slots = [{ t: 'NVDA' }, { t: 'CBK.DE', eu: 'ref_CBK_DE_XETR' }].map((x) => ({ ...x, innerHTML: '', getAttribute: (k) => (k === 'data-in-chg' ? x.t : k === 'data-in-eu' ? x.eu || null : null) }));
  const geladen = [];
  const doc = { readyState: 'complete', documentElement: {}, addEventListener() {}, createElement: () => ({}), getElementById: () => null, head: { appendChild() {} },
    querySelector: (q) => { const m = /data-in-chg="([^"]+)"\]\[data-in-eu\]/.exec(q); return m ? slots.find((s) => s.t === m[1] && s.eu) || null : null; },
    querySelectorAll: (q) => { const m = /data-in-chg="([^"]+)"/.exec(q); return q === '[data-in-chg]' ? slots : m ? slots.filter((s) => s.t === m[1]) : []; } };
  const w = { document: doc, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, location: { hash: '', search: '', pathname: '/insights/' },
    fetch: async (u) => { geladen.push(u); return { ok: true, json: async () => (u.includes('/europe/') ? { securityId: 'ref_CBK_DE_XETR', points: [['2026-12-22', 32.26], ['2026-12-23', 33.35]] } : { reihe: 1 }) }; },
    VUCore: { Identity: { securityIdForTicker: (t) => 'ref_' + t } }, VUPublishedClose: { dayChange: () => ({ change: 0.0072, date: '2026-12-24' }) },
    VUDiscover: { EuropeDetail: { lastSession: (p) => ({ date: p[1][0], previousDate: p[0][0], changePct: (p[1][1] / p[0][1] - 1) * 100 }) } } };
  w.window = w;
  Object.assign(w, { setTimeout, clearTimeout, console, Promise, Date, encodeURIComponent, getComputedStyle: () => ({ getPropertyValue: () => '' }) });
  vm.runInNewContext(read('insights/news.js'), w);
  await new Promise((ok) => setTimeout(ok, 30));
  assert.match(slots[0].innerHTML, /\+0,72&nbsp;%<small>24\.12\.<\/small>/);
  assert.match(slots[1].innerHTML, /\+3,38&nbsp;%<small>23\.12\.<\/small>/);
  assert.ok(geladen.includes('/discover/data/europe/series/ref_CBK_DE_XETR.json') && !geladen.some((u) => u.includes('ref_CBK.DE')), geladen.join(' '));
});
