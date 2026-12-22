#!/usr/bin/env node
'use strict';
// KI-Depots A/B – Vorprüfung des Wochenlaufs (Ablauf: docs/research/edge2/ki/WOCHENAUFTRAG.md, Schritt 2).
// Forschung, nicht zertifiziert. Ändert kein Fachmodell und keinen Prompt; prüft nur, ob der Lauf auf aktuellem Datenstand
// arbeitet und ob heute eine Entscheidung im Protokollfenster liegt.
//
// Hintergrund (22.12.2026): SPY (quant/data/market/multi-asset/series) und die EZB-Kurse wachsen seit dem 06.11.2026 nur
// noch im Datenzweig data/live (core/registry/data-branch.json, BRANCH_ONLY). Ein Lauf auf reinem main hätte mit
// Datenstand 06.11. entschieden. Deshalb spielt der Lauf vorher den Datenzweig ein (scripts/ci/seed-data-branch.sh, unsichtbar
// für git) und bricht hier ab, wenn die Kurse trotzdem alt sind.
//
// Protokoll (BLIND_PROTOKOLL.json "forward", WOCHENAUFTRAG.md): eine Entscheidung je Kalendermonat in der ersten Handelswoche
// (erste Dienstagssitzung, also Tag 1–7 des Monats). Verpasste Monate werden nicht nachgeholt: das Depot hält seinen Bestand
// bis zur nächsten regulären Entscheidung.
//
//   node scripts/research/edge2/ki-lauf-check.cjs [--today YYYY-MM-DD] [--max-age-days 5]
//   -> JSON { ok, today, data, decisionWindow, decide: {A, B}, missedMonths: {A, B} }; Exit 2 bei veralteten Daten.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.resolve(__dirname, '../../..');

const DAY = 86400000;
const ageDays = (today, date) => (date ? Math.round((Date.parse(today) - Date.parse(date)) / DAY) : Infinity);
const monthAdd = (m, k) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + k, 1)); return d.toISOString().slice(0, 7); };

function lastDate(file, today, dataRoot) {
  const f = path.join(dataRoot, file);
  if (!fs.existsSync(f)) return null;
  const doc = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (Array.isArray(doc.points)) { const p = doc.points.filter(x => x[0] <= today && x[1] > 0); return p.length ? p.at(-1)[0] : null; }
  return typeof doc.latest === 'string' ? doc.latest : null;
}

function decisions(ledgerFile) {
  if (!fs.existsSync(ledgerFile)) return [];
  return fs.readFileSync(ledgerFile, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l))
    .filter(r => r.type === 'DECISION' && (r.valid || r.attempt >= 2)).map(r => r.decisionDate);
}

// Reine Bewertung (testbar): Frische je Quelle, Entscheidungsfenster, ausgefallene Monate seit der letzten Entscheidung.
function assess({ today, maxAgeDays = 5, data, decided }) {
  const fresh = {};
  for (const [k, v] of Object.entries(data)) if (v.required) fresh[k] = { last: v.last, ageDays: ageDays(today, v.last), ok: ageDays(today, v.last) <= maxAgeDays };
  const ok = Object.values(fresh).every(x => x.ok);
  const month = today.slice(0, 7), decisionWindow = +today.slice(8, 10) <= 7;
  const decide = {}, missedMonths = {};
  for (const [depot, dates] of Object.entries(decided)) {
    const doneThisMonth = dates.some(d => d.slice(0, 7) === month);
    decide[depot] = ok && decisionWindow && !doneThisMonth;
    const last = dates.map(d => d.slice(0, 7)).sort().at(-1);
    const missed = [];
    if (last) for (let m = monthAdd(last, 1); m < month || (m === month && !decisionWindow && !doneThisMonth); m = monthAdd(m, 1)) missed.push(m);
    missedMonths[depot] = missed;
  }
  return { ok, today, maxAgeDays, data: fresh, decisionWindow, decide, missedMonths };
}

function run(a = {}, dataRoot = ROOT) {
  const today = a.today || new Date().toISOString().slice(0, 10);
  const europe = fs.existsSync(path.join(dataRoot, 'docs/research/edge2/ki/KI_ERGAENZUNG_3.json'));
  const data = {
    spySeries: { required: true, last: lastDate('quant/data/market/multi-asset/series/SPY.json', today, dataRoot) }, // Stichtag des Pakets
    publishedClose: { required: true, last: lastDate('quant/data/market/discover-series/ref_SPY.json', today, dataRoot) }, // Kursmarken
    ecb: { required: europe, last: lastDate('quant/data/market/fx/ecb-coverage.json', today, dataRoot) }, // Europa-Titel in USD
  };
  const decided = { A: decisions(path.join(dataRoot, 'docs/research/edge2/ki/ledger-A.jsonl')), B: decisions(path.join(dataRoot, 'docs/research/edge2/ki/ledger-B.jsonl')) };
  return assess({ today, maxAgeDays: a.maxAgeDays == null ? 5 : Number(a.maxAgeDays), data, decided });
}

if (require.main === module) {
  const a = {};
  for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].replace(/^--/, '').replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = process.argv[i + 1];
  const r = run(a);
  console.log(JSON.stringify(r));
  if (!r.ok) { console.error('STALE_DATA: Datenzweig einspielen (scripts/ci/seed-data-branch.sh alle) oder Datenlauf prüfen; keine Kursmarke, keine Entscheidung.'); process.exit(2); }
}
module.exports = { assess, run };
