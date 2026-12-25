// /news/ zeigt nur eigene Texte (Owner 25.12.2026): Insights-Artikel und Marktbriefing, keine Meldungen fremder Anbieter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { permitted } from '../../../scripts/vu2/build-release.mjs';

const N = createRequire(import.meta.url)('../../../news/news.js');
const url = (p) => new URL('../../../' + p, import.meta.url), read = (p) => readFileSync(url(p), 'utf8');
const art = (slug, datum, rubrik, x = {}) => ({ slug, datum, rubrik, titel: 'Titel ' + slug, teaser: 'Teaser', href: `/insights/${slug}/`, bild: `/insights/img/${slug}.jpg`, bildMittel: `/insights/img/v/${slug}-800.jpg`, ...x });

test('NS-1 · Artikel neueste zuerst, nur eigene Adressen; Rubriken nur, wenn es sie gibt', () => {
  const list = N.articles({ artikel: [art('a', '2026-12-20', 'Tagesthema'), art('b', '2026-12-25', 'Nebenwert im Fokus'), art('c', '2026-12-24', 'Tagesthema'), art('d', '2026-12-25', 'X', { href: 'https://de.investing.com/news/d' })] });
  assert.deepEqual(list.map((a) => a.slug), ['b', 'c', 'a']);
  assert.deepEqual(N.rubrics(list), ['Tagesthema', 'Nebenwert im Fokus']);
  const html = N.page(list, '', false);
  assert.match(html, /href="\/insights\/b\/"/); assert.match(html, /25\.12\.2026/); assert.match(html, /Alle Artikel/); assert.match(html, /b-800\.jpg/);
  assert.equal((N.grid(list, 'Tagesthema').match(/class="in-karte"/g) || []).length, 2);
});

test('NS-2 · Fehler- und Leerzustand ehrlich, das Marktbriefing bleibt sichtbar', () => {
  const b = N.briefing({ session: '2026-12-24', title: 'Die Weihnachtsrally ist da', url: 'https://www.visionuniverse.de/marktbriefing/2026-12-24/' });
  assert.match(b, /Börsentag 24\.12\.2026/);
  assert.match(N.page([], b, true), /ließen sich gerade nicht laden/); assert.match(N.page([], b, true), /Weihnachtsrally/);
  assert.match(N.page([], '', false), /noch keine Artikel/);
  assert.equal(N.briefing(null), ''); assert.equal(N.briefing({ session: '2026-12-24', title: 'x', url: 'https://example.com/' }), '');
});

test('NS-3 · Kein Newsticker mehr: kein Erzeuger, kein Zeitplan, keine Datenart, keine Auslieferung, keine Fremdquelle auf der Seite', () => {
  assert.equal(existsSync(url('products/news/producer/update_news.mjs')), false);
  assert.doesNotMatch(read('.github/workflows/content.yml'), /update_news|news_feed|content-news/);
  assert.ok(!JSON.parse(read('core/registry/schedule.json')).entries.some((s) => s.id === 'content-news'));
  for (const f of ['domains', 'data-branch']) assert.ok(!JSON.parse(read(`core/registry/${f}.json`)).domains.some((d) => d.id === 'news'), f);
  assert.equal(permitted('dashboard/data/news_feed.json'), false);
  assert.doesNotMatch(read('news/news.js') + read('news/index.html') + read('core/client.js'), /investing\.com|wallstreet|finanznachrichten|frankfurt|news_feed/i);
});
