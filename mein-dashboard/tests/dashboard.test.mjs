// Mein Dashboard (/mein-dashboard/): Seitenstruktur und Datengrenzen. Den Weg im Browser prueft
// scripts/account/journey-qa.mjs gegen die lokale Simulation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
const js = readFileSync(join(ROOT, 'dashboard.js'), 'utf8');
const code = js.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

test('Seite: gemeinsame Shell, Theme, noindex, nur eigene Skripte, keine Inline-Handler', () => {
  for (const must of ['<vu-navigation theme="light" theme-switch no-preview>', '/assets/site-navigation.js', '/assets/site-navigation.css',
    'vu-discover-theme-v1', '<meta name="robots" content="noindex,nofollow">', '<meta name="referrer" content="no-referrer">',
    'viewport-fit=cover', '/konto/config.js', '/konto/account-api.js', '/konto/konto.css', '/core/watchlist-view.js', '/assets/vu-ui.css', '/assets/vu-ui.js', '/assets/vu-chart.js', '/mein-dashboard/today.js', '/mein-dashboard/events.js', '/mein-dashboard/dashboard.js']) {
    assert.ok(html.includes(must), must);
  }
  assert.ok(!/<script[^>]+src="https?:/.test(html), 'keine externen Skripte');
  assert.ok(!/\son[a-z]+=/.test(html), 'keine Inline-Handler');
  assert.ok(!/style="/.test(html), 'keine Inline-Styles');
  assert.ok(html.indexOf('/core/watchlist-view.js') < html.indexOf('/mein-dashboard/dashboard.js'));
});

test('nur nach Anmeldung, nur bestehende Schnittstellen, keine eigene Datenhaltung', () => {
  assert.match(code, /A\.get\('\/v1\/session'\)[^]*authenticated[^]*location\.replace\('\/konto\/anmelden\/\?next='/, 'ohne Sitzung zur Anmeldung');
  const calls = [...code.matchAll(/A\.(get|post|patch)\('([^']+)'/g)].map(m => m[2]).sort();
  // Abmelden liegt seit dem Redesign im Konto (E07, Platz 3 der Leiste), nicht mehr in einer Link-Zeile hier.
  assert.deepEqual([...new Set(calls)], ['/v1/me', '/v1/session', '/v1/watchlist', '/v1/watchlist/import',
    '/v1/watchlist/items', '/v1/watchlist/items/remove'], 'nur die vorhandenen Konto- und Watchlist-Aufrufe');
  // Eine einzige Ausnahme (Owner 06.12.2026): die Auswahl, welche Welten unter „Was sich getan hat“ erscheinen, eine reine
  // Anzeige-Einstellung wie das Erscheinungsbild. Keine Aktie, kein Kurs, keine Liste; die lokalen Listen bleiben nur gelesen.
  const writes = [...code.matchAll(/localStorage\.setItem\(([A-Z_]+|'[^']*')/g)].map(m => m[1]);
  assert.deepEqual(writes, ['FILTER_KEY'], 'schreibt nur die Welten-Auswahl in den Browser-Speicher');
  assert.match(code, /FILTER_KEY = 'vu-dashboard-event-filter-v1'/);
  assert.match(code, /localStorage\.setItem\(FILTER_KEY, JSON\.stringify\(E\.hiddenWorlds\(hidden\)\)\)/, 'gespeichert wird nur die geprüfte Liste der Welten');
  assert.match(code, /W\.legacyTickers/, 'lokale Listen ueber dieselbe Leseregel wie /konto/watchlist/');
  assert.ok(!/insertAdjacentHTML|document\.write|outerHTML/.test(code), 'kein freies HTML');
  // innerHTML nur an einer Stelle (markup) und nur mit Ausgabe der Bausteine (VUUI maskiert jede Eingabe; VUChart.sparkline nur Zahlen).
  assert.equal((code.match(/innerHTML/g) || []).length, 1, 'innerHTML nur in markup()');
  for (const line of code.split('\n').filter(l => /markup\(/.test(l) && !/function markup/.test(l))) assert.match(line, /markup\(el\([^)]*\), (U\.[a-z]+\(|html\))/i, 'markup nur mit VUUI: ' + line.trim());
  assert.ok(!/localStorage\.(removeItem|clear)/.test(code), 'loescht nichts im Browser-Speicher');
});

test('keine nicht freigegebenen Inhalte: kein Quant-Gesamtscore, keine Supertrader-Signale', () => {
  // Ereignisse der Welten kommen nur aus mein-dashboard/events.js (eigener Test); das Dashboard selbst liest keine Zustaende.
  assert.ok(!/composite|quantScore|universeRank|\.quant\b|supertrader\.(status|entries)|VALID_SIGNAL/.test(code), 'liest weder Quant noch Supertrader-Zustaende');
  assert.match(code, /v\.price/, 'zeigt nur den veroeffentlichten Schluss');
  assert.match(code, /E\.load\(fetchJson, fetchGz, Id, stocks/, 'Ereignisse ueber events.js');
});

test('gesperrte Identitaet (Ticker-Wiederverwendung): kein Verweis, auch kein Discover-Ersatz; Text aus der Ansicht', () => {
  assert.match(code, /function stockHref\(v\) \{\s*if \(v\.identity && v\.identity\.reason === 'IDENTITY_QUARANTINED'\) return null;/,
    'vor Produktverweis und Discover-Rueckfall');
  assert.match(code, /v\.identity && v\.identity\.reasonText \? v\.identity\.reasonText/, 'Grund als Text der Ansicht, nie als Code');
});

test('Leerstaat, Detailansicht und Erweiterbarkeit', () => {
  assert.match(html, /id="md-watch-empty"[^]*Noch keine Aktien gespeichert/);
  assert.match(html, /href="\/konto\/watchlist\/"/, 'Detailansicht bleibt /konto/watchlist/');
  assert.match(code, /var MODULES = \[\]/, 'Bereiche als Module');
  for (const id of ['greeting', 'today', 'watchlist', 'events', 'learn', 'add', 'local', 'shortcuts']) assert.match(code, new RegExp(`id: '${id}'`), id);
  // Aufbau von oben nach unten (HANDOVER Entscheidung 1)
  const order = ['md-today', 'md-strip', 'md-feed', 'md-learn', 'md-tiles'].map(id => html.indexOf(`id="${id}"`));
  assert.ok(order.every((v, i) => v > 0 && (!i || v > order[i - 1])), 'Heute · Watchlist · Was sich getan hat · Weiter lernen · Deine Welten');
  assert.ok(!/localStorage\.setItem\(SEEN_KEY/.test(code), 'Gesehen-Merker der Willkommensseite nur gelesen');
  for (const p of ['discover', 'quant', 'fundamental', 'technical']) assert.match(code, new RegExp(`id: '${p}'`), `Schnellzugriff ${p}`);
});

test('Ich nach Prototyp App-Konzept 2 (#v-ich): Reiter, Ring, Liste, Einstellungen aus Vorhandenem; nichts Erfundenes', () => {
  // Reiter im Inhalt wie im Prototyp (der Rahmen zeigt dann keine eigene Reiterzeile); heller Standard des Rahmens (Owner 25.12.2026)
  assert.match(html, /<html lang="de" data-vu-tabs="inhalt">/);
  assert.match(html, /<meta name="theme-color" content="#ffffff">/);
  assert.match(html, /var w="light";try\{var v=localStorage\.getItem\("vu-discover-theme-v1"\);if\(v==="dark"\|\|v==="light"\)w=v;\}/, 'gespeicherte Wahl (auch Dunkel) gilt');
  assert.match(html, /<nav class="md-tabs" aria-label="Mein Bereich">\s*<a class="md-tab" href="#\/" data-md-tab="watchlist">Ich<\/a><a class="md-tab" href="#\/gespeichert" data-md-tab="gespeichert">Gespeichert<\/a><a class="md-tab" href="\/konto\/">Konto<\/a>/);
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, 'genau eine h1');
  // Reihenfolge des Prototyps: Ring-Kachel, Watchlist, (Zusatz: Was sich getan hat, Weiter lernen, Deine Welten), Konto und Einstellungen, Daten & Hinweise
  const order = ['id="md-today"', 'id="md-strip"', 'id="md-feed"', 'id="md-learn"', 'id="md-tiles"', 'href="/konto/einstellungen/"', 'data-vu-frame-hinweise'].map(s => html.indexOf(s));
  assert.ok(order.every((v, i) => v > 0 && (!i || v > order[i - 1])), 'Reihenfolge wie im Prototyp');
  // gemeinsame Bausteine: Ring 150 px (wie viele im Plus, today.js#summary), Pille, Logo, Verlauf
  for (const part of ['T.summary(', "U.ring(", 'size: 150, stroke: 14', 'U.chg(v.pct', 'U.logo(v.ticker)', 'Chart.sparkline(']) assert.ok(code.includes(part), part);
  assert.match(html, /\/assets\/vu-ui\.css\?v=vu-ui-1\.4\.0/); assert.match(html, /\/assets\/vu-ui\.js\?v=vu-ui-1\.4\.0/);
  // Aktien-Zeilen sind Verweise auf die Aktienseite und tragen data-vu-stock: ein Tipp oeffnet ueber den Rahmen die Vorschau (Fenster „stock“)
  assert.match(code, /return t \? '\/aktie\/#\/' \+ encodeURIComponent\(t\) : null;/);
  assert.match(code, /'data-vu-stock': href \? v\.ticker : null, 'data-vu-stock-name': href \? name : null/);
  assert.ok(!/U\.popup\(|openStock/.test(code), 'kein eigenes Aktienfenster neben der Vorschau des Rahmens');
  assert.match(code, /removeItem\(v, remove\)/, 'Entfernen ueber „×“ mit Rückgängig');
  // Pille: rot bei Minus, neongruen bei Plus (Owner)
  assert.match(readFileSync(join(ROOT, 'dashboard.css'), 'utf8'), /\.md \.vu-chg--down\{background:#c4281c;color:#fff\}/);
  // Wege, die es vorher gab, bleiben; neue Zeilen fuehren nur zu bestehenden Seiten
  for (const href of ['/konto/', '/konto/einstellungen/', '/konto/watchlist/', '#/gespeichert', '/willkommen/', '/ask/']) assert.ok(html.includes(`href="${href}"`), href);
  const text = [html.replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->|<[^>]+>/g, ' '), ...(code.match(/'[^'\n]*'/g) || [])].join(' ').toLowerCase();
  for (const word of ['tagesrunde', 'punkte', 'stufe ', 'abzeichen', 'aufgaben', 'sammlung', 'quiz', 'community', 'deine woche', 'in folge', 'kennengelernt']) assert.ok(!text.includes(word), 'nicht vorhanden: ' + word);
  for (const word of ['für dich', 'signal', 'kursziel', 'top-pick', 'geheimtipp']) assert.ok(!text.includes(word), 'vermeiden: ' + word);
  assert.ok(!/empfehlung/.test(text.replace(/keine empfehlung/g, '')), '„Empfehlung“ nur verneint');
});

test('Firmenname ohne Rechtsform und ohne Web-Endung (Owner 09.12.2026: Amazon, nicht Amazon.com)', () => {
  const src = readFileSync(new URL('../dashboard.js', import.meta.url), 'utf8');
  const line = src.split('\n').find(l => l.trim().startsWith('function cleanName('));
  assert.ok(line, 'cleanName vorhanden');
  const cleanName = new Function(line + '; return cleanName;')();
  assert.equal(cleanName('Amazon.com Inc.'), 'Amazon');
  assert.equal(cleanName('Amazon.com, Inc.'), 'Amazon');
  assert.equal(cleanName('Apple Inc.'), 'Apple');
  assert.equal(cleanName('NVIDIA Corporation'), 'NVIDIA');
  assert.equal(cleanName('Alphabet Inc. Class A'), 'Alphabet');
});
