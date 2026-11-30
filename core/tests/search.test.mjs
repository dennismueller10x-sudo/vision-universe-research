/* Gemeinsame Suchlogik core/search.js (Owner 29.11.2026: „Suche verbessern, Tippfehler auf jeden Fall auch umsetzen“).
   Eigene kleine Titelliste statt Produktionsdaten: der Test hängt an der Logik, nicht am Datenstand. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Search = require('../search.js'), Universe = require('../discover-universe.js'), Client = require('../client.js');
const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

const us = (s, n, extra = {}) => ({ i: 'vu_' + s, s, n, m: 1, a: null, securityId: 'ref_' + s.replace(/-/g, '_'), companyId: 'iss_' + s, listingId: 'vu_' + s, ticker: s, region: 'US',
  href: '#/s/US_REAL/' + s, aliases: ['ref_' + s.replace(/-/g, '_')], isin: null, homePrimary: false, ...extra });
const eu = (ticker, n, isin, mic = 'XETR') => ({ i: 'vu_' + ticker, s: 'ref_' + ticker.replace(/\./g, '_') + '_' + mic, n, m: 1, securityId: 'ref_' + ticker.replace(/\./g, '_') + '_' + mic, companyId: 'LEI:' + ticker,
  listingId: 'marketstack:' + mic + ':' + ticker, ticker, displaySymbol: ticker, region: 'EUROPE', href: '#/s/EUROPE/x', aliases: [ticker, n], isin, country: 'DE', mic, currency: 'EUR', asOf: '2026-11-27',
  a: mic, homePrimary: true, catalogSha256: 'bound' });
const entries = [
  us('AAPL', 'Apple', { a: 'iPhone, Mac und App Store' }), us('APLE', 'Apple Hospitality REIT'), us('APP', 'Applovin Class A'), us('AMAT', 'Applied Materials'),
  us('NVDA', 'NVIDIA', { a: 'Grafikchips' }), us('MSFT', 'Microsoft', { a: 'Windows, Office, Azure' }), us('MBOT', 'Microbot Medical'), us('MU', 'Micron Technology'),
  us('AMZN', 'Amazon.com', { a: 'Onlinehandel und Cloud' }), us('AMZE', 'Amaze Holdings'), us('TSLA', 'Tesla', { a: 'Elektroautos' }), us('TSLX', 'Sixth Street Specialty Lending'),
  us('GOOGL', 'Alphabet Class A'), us('GOOG', 'Alphabet Class C'), us('BRK-A', 'Berkshire Hathaway Class A'), us('BRK-B', 'Berkshire Hathaway Class B'), us('BHLB', 'Berkshire Hills Bancorp'),
  us('SAP', 'Sap SE'), us('T', 'AT&T'), us('TE', 'T1 Energy'), us('MLI', 'Mueller Industries'), us('JPM', 'JPMorgan Chase & Co'), us('MRK', 'Merck & Co Inc'),
  us('GLT', null), us('ZZK', 'ZZK', { nameFallback: true }),
  eu('SAP.DE', 'SAP SE', 'DE0007164600'), eu('ADS.DE', 'adidas AG', 'DE000A1EWWW0'), eu('MLL.DE', 'Müller - Die lila Logistik SE', 'DE0006214687'),
  eu('DTE.DE', 'DEUTSCHE TELEKOM AG', 'DE0005557508'), eu('SIX2.DE', 'Sixt SE', 'DE0007231326'), eu('STR.DE', 'Straßenbau Aktiengesellschaft', 'DE0007000004'),
  eu('ASML.AS', 'ASML Holding N.V.', 'NL0010273215', 'XAMS')
];
const index = { entries };
const session = (d) => ({ date: '2026-11-' + d, close: '2026-11-' + d + 'T16:30:00Z' });
const calendar = (mic) => ({ mic, coverageFrom: '2026-11-01', coverageTo: '2026-12-31', sessions: ['25', '26', '27', '30'].map(session) });
const options = { authority: { allowed: true, catalogSha256: 'bound', calendar: { calendars: { XETR: calendar('XETR'), XAMS: calendar('XAMS') } } }, now: '2026-11-28T10:00:00Z' };
const symbols = (q, o) => Universe.search(index, q, { ...options, ...o }).map((d) => d.ticker);
const query = (q) => Universe.query(index, q, options);

test('Tippfehler: der gemeinte Titel steht an erster oder zweiter Stelle', () => {
  for (const [typed, wanted] of [['appel', 'AAPL'], ['nvdia', 'NVDA'], ['microsft', 'MSFT'], ['amazn', 'AMZN'], ['tesal', 'TSLA'], ['alfabet', 'GOOGL'], ['berkshire hataway', 'BRK-A'], ['telekon', 'DTE.DE']]) {
    const hits = symbols(typed);
    assert.ok(hits.slice(0, 2).includes(wanted), typed + ' -> ' + hits.join(','));
    assert.equal(query(typed).fuzzyOnly, true, typed + ' ist als ähnliche Schreibweise gekennzeichnet');
  }
  assert.deepEqual(symbols('berkshire hataway').slice(0, 2).sort(), ['BRK-A', 'BRK-B']);
  assert.deepEqual(symbols('alfabet').slice(0, 2).sort(), ['GOOG', 'GOOGL']);
  assert.equal(symbols('berkshirehathaway')[0], 'BRK-A', 'fehlendes Leerzeichen');
});

test('Genaue Treffer und Kürzel stehen immer vor unscharfen', () => {
  const r = query('apple');
  assert.equal(r.entries[0].ticker, 'AAPL');
  assert.equal(r.fuzzyOnly, false);
  const mixed = query('Müller');
  assert.equal(mixed.entries[0].ticker, 'MLL.DE');
  const firstFuzzy = mixed.marks.findIndex((m) => m.fuzzy);
  assert.ok(firstFuzzy > 0 && mixed.marks.slice(firstFuzzy).every((m) => m.fuzzy), 'unscharfe Treffer stehen geschlossen am Ende');
  assert.equal(symbols('tsla')[0], 'TSLA');
  assert.deepEqual(symbols('app').slice(0, 2), ['APP', 'AAPL'], 'Kürzel genau vor Namensanfang, bekannter Name vor unbekanntem');
  const found = Search.find(entries, 'tesla');
  assert.deepEqual(found.hits.map((h) => h.rank), [...found.hits.map((h) => h.rank)].sort((a, b) => a - b));
});

test('Kurze Eingaben (1–3 Zeichen) werden nie unscharf gesucht', () => {
  for (const q of ['a', 'ap', 'te', 'xq', 'zzq', 'tsl', 'qqq']) assert.equal(query(q).marks.some((m) => m.fuzzy), false, q);
  assert.deepEqual(symbols('xq'), []);
  assert.equal(Search.allowance(3), 0); assert.equal(Search.allowance(4), 1); assert.equal(Search.allowance(6), 1); assert.equal(Search.allowance(7), 2);
  assert.equal(Search.find(entries, 'appel', { fuzzy: false }).hits.length, 0);
});

test('Umlaute, ß, Groß-/Kleinschreibung und Rechtsformen', () => {
  for (const q of ['müller', 'MULLER', 'Müller']) assert.equal(symbols(q)[0], 'MLL.DE', q);
  for (const q of ['strassenbau', 'Straßenbau', 'STRAẞENBAU']) assert.equal(symbols(q)[0], 'STR.DE', q);
  for (const q of ['Deutsche Telekom', 'deutsche telekom ag', 'DEUTSCHE TELEKOM AKTIENGESELLSCHAFT'.slice(0, 16), 'telekom deutsche']) assert.equal(symbols(q)[0], 'DTE.DE', q);
  for (const q of ['merck', 'Merck & Co', 'merck & co inc', 'Merck & Co. Inc.']) assert.equal(symbols(q)[0], 'MRK', q);
  for (const q of ['adidas', 'Adidas AG', 'ADIDAS']) assert.equal(symbols(q)[0], 'ADS.DE', q);
  assert.equal(symbols('asml holding nv')[0], 'ASML.AS');
  assert.equal(Search.normalize('Müller Straße'), 'muller strasse');
  assert.equal(Search.companyKey('SAP SE'), 'sap');
});

test('Kürzel mit Gattung: brk.b, brk-b, brk b und brkb', () => {
  for (const q of ['brk.b', 'brk-b', 'brk b', 'BRK.B', 'brkb']) assert.equal(symbols(q)[0], 'BRK-B', q);
  assert.equal(symbols('brk.a')[0], 'BRK-A');
  assert.deepEqual(symbols('brk').sort(), ['BRK-A', 'BRK-B']);
});

test('Zwei Notierungen desselben Unternehmens bleiben getrennt und sind gekennzeichnet', () => {
  const r = query('sap');
  assert.deepEqual(r.entries.slice(0, 2).map((d) => d.ticker), ['SAP.DE', 'SAP'], 'Heimatbörse zuerst');
  assert.deepEqual(r.marks.slice(0, 2).map((m) => m.twin), [true, true]);
  assert.equal(query('apple').marks[0].twin, false);
  assert.equal(Universe.search({ entries: [entries[0], entries[0]] }, 'apple', options).length, 1, 'derselbe Eintrag erscheint nie doppelt');
});

test('ISIN und WKN: vorhandene Kennungen sind suchbar, sonst ein ehrlicher Hinweis', () => {
  assert.equal(symbols('DE0007164600')[0], 'SAP.DE');
  assert.equal(symbols('de 000 716 460 0')[0], 'SAP.DE');
  assert.equal(symbols('716460')[0], 'SAP.DE', 'WKN aus der deutschen ISIN');
  assert.equal(symbols('a1ewww')[0], 'ADS.DE');
  assert.equal(Search.wknFromIsin('DE0007164600'), '716460');
  assert.equal(Search.wknFromIsin('NL0010273215'), null, 'keine WKN aus einer nichtdeutschen ISIN');
  assert.equal(Search.wknFromIsin(null), null);
  const isin = query('US0378331005'), wkn = query('865985');
  assert.deepEqual(isin.entries, []); assert.match(isin.notice, /ISIN/); assert.equal(isin.kind, 'ISIN');
  assert.deepEqual(wkn.entries, []); assert.match(wkn.notice, /WKN/);
  assert.equal(query('xqzzy').notice, null, 'kein Kennungs-Hinweis bei gewöhnlicher Eingabe');
  assert.equal(Search.identifier('amazon'), null); assert.equal(Search.identifier('BRK.B'), null); assert.equal(Search.identifier('A1EWWW'), 'WKN');
});

test('Einträge ohne Namen brechen die Suche nicht; jede Ein- und Zwei-Zeichen-Eingabe läuft durch', async () => {
  assert.equal(symbols('glt')[0], 'GLT');
  assert.equal(symbols('zzk')[0], 'ZZK');
  const nameless = { entries: [us('GLT', null), us('GRTS', null), us('GA', 'Gamma'), us('GB', undefined), us('G', null)] };
  assert.deepEqual(Universe.search(nameless, 'g', options).map((d) => d.ticker), ['G', 'GA', 'GB', 'GLT', 'GRTS']);
  const letters = 'abcdefghijklmnopqrstuvwxyz0123456789äöüß.-& '.split(''), client = Client.create({ load: async () => index });
  let runs = 0;
  for (const a of letters) for (const b of [''].concat(letters)) {
    const r = Universe.query(index, a + b, options);
    assert.ok(Array.isArray(r.entries) && r.entries.length === r.marks.length, a + b);
    const viaClient = await client.getDiscoverSearch(a + b, options);
    assert.equal(viaClient.state, 'AVAILABLE', a + b);
    assert.deepEqual(viaClient.data.entries, r.entries);
    runs++;
  }
  assert.equal(runs, letters.length * (letters.length + 1));
  for (const odd of [null, undefined, '', '   ', '%%%', '\u0000', 'ß', 'a'.repeat(300)]) assert.ok(Array.isArray(Universe.search(index, odd, options)));
});

test('Damerau-Levenshtein: Vertauschung zählt einmal, die Schranke bricht früh ab', () => {
  assert.equal(Search.distance('appel', 'apple', 2), 1);
  assert.equal(Search.distance('tesal', 'tesla', 2), 1);
  assert.equal(Search.distance('alfabet', 'alphabet', 2), 2);
  assert.equal(Search.distance('nvdia', 'nvidia', 1), 1);
  assert.equal(Search.distance('abc', 'abc', 1), 0);
  assert.equal(Search.distance('apple', 'microsoft', 2), 3);
  assert.equal(Search.distance('kitten', 'sitting', 2), 3);
});

test('Deterministisch und schnell genug für 6.000 Titel bei jedem Tastendruck', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const syll = ['al', 'ber', 'cor', 'da', 'en', 'fi', 'gro', 'hol', 'in', 'ka', 'lu', 'mi', 'no', 'or', 'pa', 'qua', 're', 'so', 'tec', 'ul', 'va', 'wes', 'xo', 'yo', 'zen'];
  const word = () => Array.from({ length: 2 + Math.floor(rnd() * 3) }, () => syll[Math.floor(rnd() * syll.length)]).join('');
  const many = entries.slice();
  for (let i = 0; many.length < 6000; i++) many.push(us('X' + i.toString(36).toUpperCase(), [word(), word(), ['Inc', 'Corp', 'Holdings', 'AG'][i % 4]].join(' ')));
  const big = { entries: many }, queries = [];
  for (const base of ['appel', 'nvdia', 'microsft', 'amazn', 'tesal', 'alfabet', 'berkshire hataway', 'apple', 'sap', 'deutsche tele', 'xyzqwert', 'alberco inc']) for (let i = 1; i <= base.length; i++) queries.push(base.slice(0, i));
  const first = queries.map((q) => Universe.search(big, q, options).map((d) => d.securityId));
  /* Gemessen wird die Rechenzeit dieses Prozesses (process.cpuUsage), nicht die Uhr: die Suite läuft parallel, eine Wanduhr-Grenze
     würde unter Last kippen. Richtwert am Entwicklungsrechner: p95 unter 6 ms je Abfrage (Ziel < 15 ms), Mittel etwa 3 ms. */
  const rounds = 3, before = process.cpuUsage();
  for (let round = 0; round < rounds; round++) queries.forEach((q, k) => assert.deepEqual(Universe.search(big, q, options).map((d) => d.securityId), first[k], 'gleiche Eingabe, gleiche Treffer: ' + q));
  const used = process.cpuUsage(before), mean = (used.user + used.system) / 1000 / (rounds * queries.length);
  assert.ok(mean < 15, 'mittlere Rechenzeit je Abfrage ' + mean.toFixed(1) + ' ms (Grenze 15 ms)');
  assert.equal(Universe.search(big, 'appel', options)[0].ticker, 'AAPL');
});

test('Fachbegriffe: eigene Treffergruppe aus vorhandenen Quellen, Datei passt zum Erzeuger', async () => {
  const { buildTerms, serialize } = await import('../../scripts/core/build-search-terms.mjs');
  assert.equal(read('core/search-terms.json'), serialize(buildTerms()), 'core/search-terms.json ist veraltet: node scripts/core/build-search-terms.mjs');
  const terms = JSON.parse(read('core/search-terms.json')).terms, titles = (q) => Search.terms(terms, q, 4).map((t) => t.t);
  assert.equal(titles('KGV')[0], 'KGV (TTM)');
  assert.equal(titles('rsi')[0], 'RSI');
  assert.ok(titles('umsatz').includes('Umsatz (Revenue)'));
  assert.ok(titles('bolinger').some((t) => /Bollinger/.test(t)), 'Tippfehler bei Begriffen');
  assert.deepEqual(titles('k'), [], 'ein Zeichen liefert keine Begriffe');
  assert.deepEqual(titles('apple'), []);
  for (const t of terms) { assert.ok(t.t && t.g && /^\/(screener|technical|academy)\//.test(t.href), JSON.stringify(t)); }
  const fields = require('../../screener/engine/fields.js');
  for (const t of terms.filter((x) => x.g === 'Screener-Kriterium')) assert.ok(fields.field(new URL(t.href, 'https://x').searchParams.get('kriterium')).available);
});

test('Eine Suchlogik: Discover, Fundamental und Screener rufen core/search.js, keine zweite Kopie', () => {
  assert.match(read('core/discover-universe.js'), /Search\.find\(/);
  assert.doesNotMatch(read('core/discover-universe.js'), /function near\(|function score\(/);
  assert.match(read('fundamental/engine/model.js'), /Search\.find\(/);
  assert.match(read('screener/app.js'), /VUCore\.Search\.find\(/);
  for (const page of ['discover/index.html', 'fundamental/index.html', 'screener/index.html']) assert.match(read(page), /<script src="\/core\/search\.js"><\/script>/, page);
  const html = read('discover/index.html');
  assert.ok(html.indexOf('/core/search.js') < html.indexOf('/core/discover-universe.js'), 'core/search.js lädt vor core/discover-universe.js');
  assert.match(read('screener/app.js'), /get\('kriterium'\)/);
  assert.match(read('scripts/discover/global-search-index.mjs'), /nameFallback:true/);
});
