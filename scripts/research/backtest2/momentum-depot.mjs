#!/usr/bin/env node
/**
 * Backtest 2.0 – Musterdepot „Momentum“ im Vorwärtslauf, intern. Forschung, nicht zertifiziert; Rechenmodell, kein echtes Geld.
 * Protokoll: docs/research/backtest2/PROTOKOLL.md §4ag (registriert am 01.01.2027, zählt ab Stichtag 31.12.2026).
 *
 * Regel (fest): die 20 Titel mit der höchsten Kursrendite von vor 12 bis vor 1 Monat unter den 1.000 größten US-Firmen, gleich
 * gewichtet, Stichtag letzter Monatsschluss, Handel zur nächsten Eröffnung, nach Kosten, Vergleich S&P 500.
 * Daneben laufen alle Strategien des Katalogs (strategien.mjs) in allen vier Welten stumm mit, damit später nicht ausgesucht werden kann.
 * Aktienlisten stehen nur im Artefakt (--out); in der Konsole stehen Prüfsummen.
 *
 *   node scripts/research/backtest2/momentum-depot.mjs --latest --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --insider F --sue F --out DIR
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadInputs, parseArgs } from './merkmale.mjs';
import { valueAt } from './search.mjs';
import { CATALOG, WORLDS, F, table, world, picksAt, runStrategy, loadMembership } from './strategien.mjs';

export const VERSION = 'backtest2-momentum-depot-1.0.0', START = '2026-12-31', TITEL = 20;
export const digest = (date, ids) => crypto.createHash('sha256').update(date + '\n' + ids.slice().sort().join('\n')).digest('hex');
const ticker = (id) => id.replace(/^ref_/, '');

/** Bestand am letzten Stichtag und Renditen der abgeschlossenen Monate ab START für alle Strategien. */
export function forward(m, tab, { spyAt, start = START } = {}) {
  const dates = tab.months.map((x) => x.date), stichtag = dates.at(-1), out = [];
  if (!stichtag || stichtag < start) throw new Error('NOCH_KEIN_STICHTAG: letzter Monatsschluss liegt vor ' + start);
  for (const w of WORLDS) {
    const d = world(m, tab, w), E = d.E, n = w.sizes[0];
    for (const st of CATALOG) {
      const now = picksAt(d, st, E - 1, n), ids = now.map((i) => m.ids[d.sid[i]]), r = E > 1 ? runStrategy(m, { ...d, E: E - 1 }, st, n) : { monthly: [] };
      const before = E > 1 ? new Set(picksAt(d, st, E - 2, n).map((i) => m.ids[d.sid[i]])) : null;
      out.push({
        welt: w.id, id: st.id, name: st.name, stichtag, titel: ids.length, pruefsumme: digest(stichtag, ids),
        monate: r.monthly.map((x, e) => ({ von: dates[e], bis: dates[e + 1], rendite: x, sp500: spyAt(dates[e + 1]) / spyAt(dates[e]) - 1 })),
        liste: now.map((i, k) => ({ platz: k + 1, ticker: ticker(m.ids[d.sid[i]]), gewicht: 1 / Math.max(now.length, n / 2), boersenwert: d.cap[i], momentum: d.raw[i * d.K + F.momentum12_1], neu: before ? !before.has(m.ids[d.sid[i]]) : true })),
      });
    }
  }
  const main = out.find((x) => x.welt === 'usa1000' && x.id === 'momentum');
  return { schema: VERSION, label: 'Forschung, nicht zertifiziert. Rechenmodell, kein echtes Geld.', start, stichtag, momentum: main, alle: out, gesamtPruefsumme: digest(stichtag, out.map((x) => `${x.welt}:${x.id}:${x.pruefsumme}`)) };
}

async function main() {
  const a = parseArgs(process.argv), { m, bench, cikOf, bundleOf } = loadInputs({ ...a, latest: true });
  const sic = JSON.parse(fs.readFileSync(path.join(a.fundamentals, 'index.json'), 'utf8')).issuers || {}, ev = (f) => (f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).events || {} : {});
  const start = a.start || START, tab = table(m, bundleOf, { from: start.slice(0, 7), openLast: true, cikOf, sicOf: (s) => sic[String(cikOf(s) || '').padStart(10, '0')]?.sic, member: loadMembership(m, cikOf), insider: ev(a.insider), sue: ev(a.sue) });
  const tr = bench.SPY.at(-1)[0] >= m.dates.at(-1), r = forward(m, tab, { start, spyAt: (d) => (tr ? valueAt(bench.SPY, d) : m.spyClose[m.dates.indexOf(d)]) });
  r.sp500Art = tr ? 'mit Dividenden' : 'ohne Dividenden';
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, 'momentum-depot.json'), JSON.stringify(r, (_, v) => (typeof v === 'number' ? +v.toFixed(6) : v), 1));
  console.log('MOMDEPOT ' + JSON.stringify({ stichtag: r.stichtag, titel: r.momentum.titel, pruefsumme: r.momentum.pruefsumme, monate: r.momentum.monate.length, strategien: r.alle.length, gesamtPruefsumme: r.gesamtPruefsumme }));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
