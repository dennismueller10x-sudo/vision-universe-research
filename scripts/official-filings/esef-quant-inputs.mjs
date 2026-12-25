#!/usr/bin/env node
// Quant-Eingaben Europa aus amtlichen ESEF-Jahresfinanzberichten (23.12.2026, Owner: fehlende Geschaeftszahlen fuer
// wichtige europaeische Titel ohne Quant Score kostenlos aus den Pflichtveroeffentlichungen).
//
// WAS: je Titel die Jahreswerte, die quant/engines/fundamental-inputs.js#compute liest (Umsatz, Ergebnis, operatives
// Ergebnis, Vorsteuerergebnis, Steueraufwand, Bruttoergebnis, operativer Cashflow, Investitionen, freier Cashflow,
// Dividende, verwaessertes EPS, Bilanzsumme, Eigenkapital, Kasse, Finanzschulden), je Geschaeftsjahr mit Herkunft
// (Quelle, Paket-Hash, Geschaeftsjahr des Berichts, bekannt ab). Nur ifrs-full-Konzepte ohne Dimension mit der LEI des
// Emittenten (unveraenderter Leser scripts/marketstack/europe-fundamentals-mapping.mjs#packageContexts); Erweiterungen
// des Emittenten werden nicht gelesen. Nichts wird geschaetzt: fehlt ein Posten, fehlt der Wert.
//
// QUELLEN (keine Firecrawl-Credits, kein Konto):
//   1. ISSUER_SITE: Pakete von der Website des Emittenten, gelistet mit URL und SHA-256 in
//      scripts/official-filings/esef-quant-sources.json (Liste waechst von Hand, wenn ein Emittent Pakete veroeffentlicht).
//   2. FILINGS_XBRL_ORG: Sammlung von XBRL International (filings.xbrl.org, Nutzungsbedingungen: derzeit keine
//      Einschraenkung, core/rights/esef-official-filings.json). Abgefragt je LEI nur fuer Titel, denen im letzten
//      Quant-Europa-Stand der Quant Score fehlt oder Geschaeftszahlen fehlen (needList). Fuer deutsche Emittenten fuehrt
//      die Sammlung praktisch nichts (Stichprobe 08.11.2026: 1 von 311); sie deckt die uebrigen Laender ab.
// Pakete bleiben im Speicher des Laufs und werden nie geschrieben oder committet; veroeffentlicht werden nur Kennzahlen.
//
// NACHZIEHEN OHNE HANDARBEIT: jeder Lauf fragt die Titel der needList erneut ab; ein neues Paket (neue URL oder neuer
// Hash) wird gelesen, bekannte Pakete werden aus dem letzten Stand uebernommen (kein erneuter Download).
//
// Aufruf: node scripts/official-filings/esef-quant-inputs.mjs [--root=.] [--out=discover/data/europe-esef] [--offline] [--no-discovery]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { packageContexts } from '../marketstack/europe-fundamentals-mapping.mjs';
import { preparePackage, zipEntries, singleEntryZip } from './de-esef-facts.mjs';
import { readPackage } from './ixbrl-reader.mjs';

export const SCHEMA = 'vu-europe-esef-quant-1';
export const VERSION = 'europe-esef-quant-inputs-1.0.0';
export const FILE = 'quant-inputs.json';
export const XBRL_ORG = 'https://filings.xbrl.org';
const IFRS = /^\{https?:\/\/xbrl\.ifrs\.org\/taxonomy\/\d{4}-\d{2}-\d{2}\/ifrs-full\}/;

/** Zeitraumwerte: Kennzahl der Konsumschicht -> IFRS-Konzepte in Vorrangreihenfolge (das erste gemeldete gilt). */
export const DURATION = Object.freeze({
  revenue: ['Revenue', 'RevenueFromContractsWithCustomers'],
  net_income: ['ProfitLoss'],
  operating_income: ['ProfitLossFromOperatingActivities'],
  pretax_income: ['ProfitLossBeforeTax'],
  income_tax_expense: ['IncomeTaxExpenseContinuingOperations'],
  gross_profit: ['GrossProfit'],
  operating_cash_flow: ['CashFlowsFromUsedInOperatingActivities'],
  dividends_paid: ['DividendsPaidClassifiedAsFinancingActivities', 'DividendsPaidToEquityHoldersOfParentClassifiedAsFinancingActivities', 'DividendsPaid'],
  eps_diluted: ['DilutedEarningsLossPerShare'],
});
/** Stichtagswerte zum Geschaeftsjahresende. Eigenkapital: Anteil der Eigentuemer des Mutterunternehmens; die Summe
 *  "Equity" nur, wenn keine Minderheitsanteile gemeldet sind (dann ist sie dasselbe). */
export const INSTANT = Object.freeze({
  total_assets: ['Assets'],
  cash_and_equivalents: ['CashAndCashEquivalents'],
  stockholders_equity: ['EquityAttributableToOwnersOfParent'],
});
/** Bausteine abgeleiteter Werte (wie scripts/quant/sec/consumer.py: Summe der gemeldeten Teile, freier Cashflow =
 *  operativer Cashflow minus Investitionen). */
export const PARTS = Object.freeze({
  capexCombined: 'PurchaseOfPropertyPlantAndEquipmentIntangibleAssetsOtherThanGoodwillInvestmentPropertyAndOtherNoncurrentAssets',
  capexPpe: 'PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities',
  capexIntangibles: 'PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities',
  borrowings: 'Borrowings',
  debtNoncurrent: ['NoncurrentPortionOfNoncurrentBorrowings', 'LongtermBorrowings'],
  debtCurrent: ['CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings', 'ShorttermBorrowings'],
  debtCurrentPortion: 'CurrentPortionOfLongtermBorrowings',
  equity: 'Equity',
  minority: 'NoncontrollingInterests',
  equityAndLiabilities: 'EquityAndLiabilities',
});
/** Plausibilitaet: Geschaeftsjahr 350-380 Tage; Bilanzsumme = Summe Passiva (0,5 %); Umsatz positiv; Ergebnis hoechstens
 *  das 1,5-fache des Umsatzes; Umsatz zum Vorjahr zwischen x0,25 und x4; eine Waehrung je Paket. */
export const RULE = Object.freeze({ minDays: 350, maxDays: 380, balanceTolerance: 0.005, maxProfitToRevenue: 1.5, minRatio: 0.25, maxRatio: 4,
  maxPackageBytes: 32 * 1024 * 1024, maxFilingsPerIssuer: 4, timeoutMs: 60000, filedMinDays: 14, annualLagDays: 120 });

const sha = (b) => createHash('sha256').update(b).digest('hex');
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 86400000;
const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const plusDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const local = (concept) => concept.replace(/^\{[^}]+\}/, '');

/** Bekannt ab (wie quant/engines/europe-fundamental-doc.js#knownAnnualFrom): Veroeffentlichung, wenn plausibel
 *  (>= Geschaeftsjahresende + 14 Tage), sonst Geschaeftsjahresende des Berichts + 120 Tage. */
export function knownFrom(reportFye, filed) {
  return isDate(filed) && filed >= plusDays(reportFye, RULE.filedMinDays) ? filed : plusDays(reportFye, RULE.annualLagDays);
}

/** Lesbaren Bericht eines Pakets finden: erst wie der bestehende Leser, sonst jeden Bericht einzeln und den mit den
 *  meisten Fakten der LEI. */
function parse(bytes, lei, reportFile = null) {
  const direct = packageContexts(preparePackage(bytes, reportFile));
  const score = (p) => p ? p.rawFacts.filter((f) => p.contexts.get(f.contextId)?.lei === lei).length : -1;
  if (direct && score(direct) > 0) return direct;
  let best = null;
  const walk = (b, depth) => {
    const entries = zipEntries(b); if (!entries) return;
    for (const e of entries) {
      if (/\.(zip|xbri)$/i.test(e.name) && depth < 2) { try { walk(e.read(), depth + 1); } catch { /* defektes inneres Paket */ } continue; }
      if (!/(^|\/)reports\/[^/]+\.x?html?$/i.test(e.name)) continue;
      let p = null; try { p = packageContexts(singleEntryZip(e.name.includes('reports/') ? e.name : 'reports/' + e.name, e.read())); } catch { p = null; }
      if (score(p) > score(best)) best = p;
    }
  };
  try { walk(Buffer.from(bytes), 0); } catch { /* kein ZIP */ }
  return best && score(best) > 0 ? best : null;
}

/**
 * Jahreswerte eines Pakets fuer eine LEI: { status, currency, years: {end: {start, metrics: {m: {v, concept}}}}, held: [] }.
 * Jedes Geschaeftsjahr, das das Paket mit Zeitraum 350-380 Tage fuehrt (Berichtsjahr und Vorjahr).
 */
export function extractYears(bytes, { lei, reportFile = null }) {
  return yearsOf(parse(bytes, lei, reportFile) || readPackage(bytes, { lei, reportFile }), lei);
}

/** Gespeicherter Faktenstand (official-facts.json, ein Paket) zurueck in die Form des Lesers. */
export function parsedFromStored(pkg, lei) {
  const contexts = new Map(), rawFacts = [], ns = '{https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full}';
  const instants = new Set([...Object.values(INSTANT).flat(), PARTS.borrowings, ...PARTS.debtNoncurrent, ...PARTS.debtCurrent, PARTS.debtCurrentPortion, PARTS.equity, PARTS.minority, PARTS.equityAndLiabilities]);
  for (const [end, y] of Object.entries(pkg.years || {})) {
    contexts.set('d' + end, { lei, kind: 'duration', start: y.start, end }); contexts.set('i' + end, { lei, kind: 'instant', start: null, end });
    for (const [n, v] of Object.entries(y.facts)) rawFacts.push({ contextId: (instants.has(n) ? 'i' : 'd') + end, concept: ns + n, value: v, unit: /PerShare/.test(n) ? pkg.currency + '/shares' : pkg.currency });
  }
  return { contexts, rawFacts };
}

/** Jahreswerte aus gelesenen Kontexten und Fakten (auch aus dem gespeicherten Faktenstand, europe-official-facts.mjs). */
export function yearsOf(parsed, lei) {
  if (!parsed) return { status: 'PACKAGE_UNSUPPORTED', currency: null, years: {}, held: [{ metric: '*', reason: 'PACKAGE_UNSUPPORTED' }] };
  const { contexts, rawFacts } = parsed;
  const facts = rawFacts.filter((f) => IFRS.test(f.concept) && contexts.get(f.contextId)?.lei === lei);
  const monetary = facts.filter((f) => /^[A-Z]{3}$/.test(f.unit));
  const currencies = [...new Set(monetary.map((f) => f.unit))];
  if (currencies.length !== 1) return { status: currencies.length ? 'MIXED_CURRENCY' : 'NO_MONETARY_FACTS', currency: null, years: {}, held: [{ metric: '*', reason: currencies.length ? 'MIXED_CURRENCY' : 'NO_MONETARY_FACTS' }] };
  const currency = currencies[0];
  const annual = new Map();
  for (const c of contexts.values()) {
    if (c.lei !== lei || c.kind !== 'duration') continue;
    const d = days(c.start, c.end);
    if (d >= RULE.minDays - 1 && d <= RULE.maxDays) { const s = annual.get(c.end) || new Set(); s.add(c.start); annual.set(c.end, s); }
  }
  const held = [], years = {};
  const pick = (name, end, kind) => {
    const unitOk = kind === 'eps' ? (u) => u === currency + '/shares' : (u) => u === currency;
    const vals = facts.filter((f) => local(f.concept) === name && unitOk(f.unit)).filter((f) => {
      const c = contexts.get(f.contextId);
      if (kind === 'instant') return c.kind === 'instant' && c.end === end;
      const d = days(c.start, c.end); return c.kind === 'duration' && c.end === end && d >= RULE.minDays - 1 && d <= RULE.maxDays;
    });
    if (!vals.length) return null;
    const distinct = [...new Set(vals.map((v) => v.value))];
    return distinct.length === 1 ? { v: distinct[0], concept: 'ifrs-full:' + name } : { conflict: true };
  };
  for (const [end, starts] of [...annual].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (starts.size !== 1) { held.push({ end, metric: '*', reason: 'AMBIGUOUS_PERIOD' }); continue; }
    const metrics = {};
    const take = (metric, names, kind) => {
      for (const name of names) {
        const r = pick(name, end, kind);
        if (!r) continue;
        if (r.conflict) { held.push({ end, metric, reason: 'CONFLICTING_VALUES' }); return; }
        metrics[metric] = r; return;
      }
    };
    for (const [m, names] of Object.entries(DURATION)) take(m, names, m === 'eps_diluted' ? 'eps' : 'duration');
    for (const [m, names] of Object.entries(INSTANT)) take(m, names, 'instant');
    /* Eigenkapital-Summe nur ohne Minderheitsanteile. */
    if (!metrics.stockholders_equity) {
      const eq = pick(PARTS.equity, end, 'instant'), nci = pick(PARTS.minority, end, 'instant');
      if (eq && !eq.conflict && (!nci || (!nci.conflict && nci.v === 0))) metrics.stockholders_equity = { v: eq.v, concept: 'ifrs-full:' + PARTS.equity };
    }
    /* Investitionen und freier Cashflow. Abfluesse sind als Betrag gemeldet; das Vorzeichen zaehlt nicht. */
    const combined = pick(PARTS.capexCombined, end, 'duration');
    const ppe = pick(PARTS.capexPpe, end, 'duration'), intang = pick(PARTS.capexIntangibles, end, 'duration');
    let capex = null;
    if (combined && !combined.conflict) capex = { v: Math.abs(combined.v), concept: 'ifrs-full:' + PARTS.capexCombined };
    else if (ppe && !ppe.conflict && !(intang && intang.conflict)) capex = { v: Math.abs(ppe.v) + (intang ? Math.abs(intang.v) : 0), concept: 'derived:' + [PARTS.capexPpe, intang ? PARTS.capexIntangibles : null].filter(Boolean).join('+') };
    if (capex) metrics.capital_expenditures = capex;
    if (capex && metrics.operating_cash_flow) metrics.free_cash_flow = { v: metrics.operating_cash_flow.v - capex.v, concept: 'derived:operating_cash_flow-capital_expenditures' };
    if (metrics.dividends_paid) metrics.dividends_paid = { ...metrics.dividends_paid, v: Math.abs(metrics.dividends_paid.v) };
    /* Finanzschulden: Gesamtposten, sonst Summe der gemeldeten Teile (langfristig Pflicht). */
    const total = pick(PARTS.borrowings, end, 'instant');
    if (total && !total.conflict) metrics.total_debt = { v: total.v, concept: 'ifrs-full:' + PARTS.borrowings };
    else {
      const first = (names) => { for (const n of names) { const r = pick(n, end, 'instant'); if (r) return r.conflict ? { conflict: true } : { ...r, name: n }; } return null; };
      const nc = first(PARTS.debtNoncurrent), cur = first(PARTS.debtCurrent), portion = cur ? null : pick(PARTS.debtCurrentPortion, end, 'instant');
      if (nc && !nc.conflict && !(cur && cur.conflict) && !(portion && portion.conflict)) {
        const parts = [nc, cur, portion].filter(Boolean);
        metrics.total_debt = { v: parts.reduce((s, p) => s + p.v, 0), concept: 'derived:' + [nc.name, cur && cur.name, portion && PARTS.debtCurrentPortion].filter(Boolean).join('+') };
      }
    }
    /* Plausibilitaet je Jahr. */
    const eal = pick(PARTS.equityAndLiabilities, end, 'instant');
    if (metrics.total_assets && eal && !eal.conflict && Math.abs(metrics.total_assets.v - eal.v) > Math.abs(eal.v) * RULE.balanceTolerance) {
      for (const m of ['total_assets', 'stockholders_equity', 'cash_and_equivalents', 'total_debt']) delete metrics[m];
      held.push({ end, metric: 'total_assets', reason: 'BALANCE_SHEET_MISMATCH' });
    }
    if (metrics.total_assets && !(metrics.total_assets.v > 0)) { delete metrics.total_assets; held.push({ end, metric: 'total_assets', reason: 'NON_POSITIVE_ASSETS' }); }
    if (metrics.revenue && !(metrics.revenue.v > 0)) { delete metrics.revenue; held.push({ end, metric: 'revenue', reason: 'NON_POSITIVE_REVENUE' }); }
    if (metrics.revenue && metrics.net_income && Math.abs(metrics.net_income.v) > metrics.revenue.v * RULE.maxProfitToRevenue) {
      delete metrics.net_income; held.push({ end, metric: 'net_income', reason: 'PROFIT_EXCEEDS_REVENUE' });
    }
    if (Object.keys(metrics).length) years[end] = { start: [...starts][0], metrics };
  }
  /* Umsatz zum Vorjahr im selben Paket. */
  const ends = Object.keys(years).sort();
  for (let i = 1; i < ends.length; i++) {
    const a = years[ends[i - 1]].metrics.revenue, b = years[ends[i]].metrics.revenue;
    if (a && b && (b.v / a.v < RULE.minRatio || b.v / a.v > RULE.maxRatio)) { delete years[ends[i]].metrics.revenue; delete years[ends[i - 1]].metrics.revenue; held.push({ end: ends[i], metric: 'revenue', reason: 'YEAR_OVER_YEAR_IMPLAUSIBLE' }); }
  }
  return { status: Object.keys(years).length ? 'PLAUSIBLE' : 'NO_PLAUSIBLE_FACTS', currency, years, held };
}

/**
 * Mehrere Pakete eines Emittenten zu einer Jahresreihe. Je Geschaeftsjahr gilt das Paket dieses Geschaeftsjahres
 * (Originalbericht); fehlende Posten kommen aus dem naechstjuengeren Paket (Vorjahresspalte), bekannt ab dessen
 * Veroeffentlichung. packages: [{source: {kind,url,sha256,fiscalYearEnd,filed}, result: extractYears(...)}].
 */
export function mergeYears(packages) {
  const usable = packages.filter((p) => p.result && p.result.status === 'PLAUSIBLE');
  const currencies = [...new Set(usable.map((p) => p.result.currency))];
  if (currencies.length > 1) return { currency: null, years: [], conflict: 'MIXED_CURRENCY_ACROSS_PACKAGES' };
  const order = usable.slice().sort((a, b) => a.source.fiscalYearEnd.localeCompare(b.source.fiscalYearEnd));
  const allEnds = [...new Set(usable.flatMap((p) => Object.keys(p.result.years)))].sort();
  const years = [];
  for (const end of allEnds) {
    const own = order.filter((p) => p.source.fiscalYearEnd === end && p.result.years[end]);
    const later = order.filter((p) => p.source.fiscalYearEnd > end && p.result.years[end]);
    const chain = [...own, ...later];
    if (!chain.length) continue;
    const metrics = {}, concepts = {}, from = {};
    for (const p of chain) {
      for (const [m, r] of Object.entries(p.result.years[end].metrics)) {
        if (m in metrics) continue;
        metrics[m] = r.v; concepts[m] = r.concept; from[m] = p.source.sha256;
      }
    }
    const used = chain.filter((p) => Object.values(from).includes(p.source.sha256));
    years.push({ end, start: chain[0].result.years[end].start, metrics, concepts,
      sources: used.map((p) => ({ sha256: p.source.sha256, fiscalYearEnd: p.source.fiscalYearEnd, knownFrom: knownFrom(p.source.fiscalYearEnd, p.source.filed),
        metrics: Object.keys(from).filter((m) => from[m] === p.source.sha256).sort() })) });
  }
  return { currency: currencies[0] || null, years, conflict: null };
}

/** Titel, fuer die Quant Europa Geschaeftszahlen braucht: kein Quant Score oder keine Geschaeftszahlen (letzter Stand). */
export function needList(quant, catalog) {
  const blocked = new Set(catalog.securities.filter((s) => s.listings?.[0]?.discoverPublication?.reasonClass === 'DELISTED').map((s) => s.securityId));
  return (quant?.rows || []).filter((r) => !blocked.has(r.securityId) && (!r.quantScore || !r.fundamentals)).map((r) => r.securityId).sort();
}

async function fetchBytes(url, fetchImpl, max = RULE.maxPackageBytes) {
  const r = await fetchImpl(url, { headers: { 'user-agent': 'research-client/1.0 (annual report facts)' }, redirect: 'follow', signal: AbortSignal.timeout(RULE.timeoutMs) });
  if (!r.ok) throw Error('HTTP_' + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > max) throw Error('PACKAGE_TOO_LARGE');
  return b;
}

/** Jahresberichte einer LEI bei filings.xbrl.org (JSON:API). Rueckgabe [{url, fiscalYearEnd, filed}], juengste zuerst. */
export async function xbrlOrgFilings(lei, fetchImpl) {
  const r = await fetchImpl(`${XBRL_ORG}/api/entities/${lei}/filings?page[size]=50`, { headers: { accept: 'application/vnd.api+json', 'user-agent': 'research-client/1.0 (annual report facts)' }, signal: AbortSignal.timeout(RULE.timeoutMs) });
  if (r.status === 404) return [];
  if (!r.ok) throw Error('HTTP_' + r.status);
  const body = await r.json();
  const rows = (Array.isArray(body?.data) ? body.data : []).map((d) => d?.attributes || {})
    .filter((a) => isDate(a.period_end) && typeof a.package_url === 'string' && a.package_url.startsWith('/') && !a.package_url.includes('..'))
    .map((a) => ({ url: XBRL_ORG + encodeURI(decodeURI(a.package_url)), fiscalYearEnd: a.period_end, filed: isDate(String(a.date_added || '').slice(0, 10)) ? String(a.date_added).slice(0, 10) : null }));
  /* Je Geschaeftsjahr ein Paket (das zuerst eingegangene: Originalbericht vor Korrekturen gleicher Periode bleibt
   * gleich bekannt; spaetere Fassungen derselben Periode aendern nichts am Stichtag). */
  const byEnd = new Map();
  for (const f of rows.sort((a, b) => String(a.filed).localeCompare(String(b.filed)))) if (!byEnd.has(f.fiscalYearEnd)) byEnd.set(f.fiscalYearEnd, f);
  return [...byEnd.values()].sort((a, b) => b.fiscalYearEnd.localeCompare(a.fiscalYearEnd)).slice(0, RULE.maxFilingsPerIssuer);
}

/**
 * Einen Stand bauen. previous: letzter Stand (gleiche Datei) fuer bekannte Pakete. offline: keine Abrufe, nur
 * bekannte Pakete und Quellenliste neu zusammenfuehren (Tests, Probelauf).
 */
export async function buildEsefQuantInputs({ root = process.cwd(), sources = null, quant = null, previous = null, officialFacts = null, fetchImpl = globalThis.fetch, offline = false, discovery = true, log = () => {} } = {}) {
  const list = sources || JSON.parse(await readFile(join(root, 'scripts/official-filings/esef-quant-sources.json'), 'utf8'));
  const catalog = JSON.parse(await readFile(join(root, 'discover/data/europe/catalog.json'), 'utf8'));
  const q = quant || (existsSync(join(root, 'quant/data/product/europe-quant-v1.json')) ? JSON.parse(await readFile(join(root, 'quant/data/product/europe-quant-v1.json'), 'utf8')) : { rows: [] });
  const prev = previous || (existsSync(join(root, 'discover/data/europe-esef', FILE)) ? JSON.parse(await readFile(join(root, 'discover/data/europe-esef', FILE), 'utf8')) : null);
  const bySec = new Map(catalog.securities.map((s) => [s.securityId, s]));
  const leiOf = (s) => String(s?.companyId || '').startsWith('LEI:') ? s.companyId.slice(4) : null;
  /* Bereits gelesene Pakete (nach Hash) aus dem letzten Stand: deren Jahreswerte werden nicht erneut geladen. */
  const known = new Map();
  for (const t of prev?.securities || []) for (const p of t.packages || []) if (p.sha256 && p.result) known.set(t.securityId + '|' + p.url, p);
  const need = needList(q, catalog);
  const targets = new Map();
  for (const src of list.sources || []) {
    const sec = catalog.securities.find((s) => s.ticker === src.ticker && leiOf(s) === src.lei);
    if (!sec) { log(`ESEF: ${src.ticker} nicht im Katalog (LEI ${src.lei})`); continue; }
    const t = targets.get(sec.securityId) || { sec, lei: src.lei, issuer: [], discover: false };
    t.issuer.push(src); targets.set(sec.securityId, t);
  }
  /* Titel, die schon Jahreswerte aus filings.xbrl.org haben, bleiben in der Abfrage, auch wenn sie inzwischen einen
   * Quant Score haben (sonst fielen ihre Werte im naechsten Lauf weg und der Score mit ihnen). */
  const keep = (prev?.securities || []).filter((t) => (t.packages || []).some((p) => p.kind !== 'ISSUER_SITE')).map((t) => t.securityId);
  for (const id of [...new Set([...need, ...keep])]) {
    const sec = bySec.get(id), lei = leiOf(sec);
    if (!sec || !lei) continue;
    const t = targets.get(id) || { sec, lei, issuer: [], discover: false };
    t.discover = true; targets.set(id, t);
  }
  /* Ohne Abfrage oder bei ausgefallener Quelle: bekannte Pakete aus dem letzten Stand behalten (ein Ausfall loescht keine Zahl). */
  const keepKnown = (id, candidates) => { for (const p of prev?.securities?.find((x) => x.securityId === id)?.packages || []) if (p.kind !== 'ISSUER_SITE') candidates.push({ ...p, result: undefined }); };
  /* Faktenstand aller Titel (europe-official-facts.mjs, amtliche Register): dort schon gelesene Berichte nicht erneut laden. */
  const officialFile = join(root, 'discover/data/europe-esef/official-facts.json');
  const official = new Map((officialFacts || (existsSync(officialFile) ? JSON.parse(await readFile(officialFile, 'utf8')) : { securities: [] })).securities.filter((s) => s.package).map((s) => [s.securityId, s]));
  const out = [], stats = { targets: targets.size, need: need.length, downloads: 0, reused: 0, fromOfficialFacts: 0, discovered: 0, errors: 0 };
  for (const [id, t] of [...targets].sort((a, b) => a[0].localeCompare(b[0]))) {
    const packages = [], errors = [];
    const candidates = t.issuer.map((s) => ({ kind: 'ISSUER_SITE', url: s.zipUrl, page: s.pageUrl || null, sha256: s.sha256, fiscalYearEnd: s.fiscalYearEnd, filed: s.filed || null, reportFile: s.reportFile || null }));
    const stored = t.discover ? official.get(id) : null;
    if (stored && stored.lei === t.lei) {
      const p = stored.package, end = Object.keys(p.years).sort().at(-1);
      if (!candidates.some((c) => c.fiscalYearEnd === end)) candidates.push({ kind: p.source, url: p.url, page: p.page, sha256: p.sha256, fiscalYearEnd: end, filed: p.filed, stored: yearsOf(parsedFromStored(p, t.lei), t.lei) });
    }
    if (t.discover && !offline && discovery) {
      try { for (const f of await xbrlOrgFilings(t.lei, fetchImpl)) candidates.push({ kind: 'FILINGS_XBRL_ORG', url: f.url, page: `${XBRL_ORG}/entity/${t.lei}`, sha256: null, fiscalYearEnd: f.fiscalYearEnd, filed: f.filed }); stats.discovered++; }
      catch (e) { errors.push({ kind: 'FILINGS_XBRL_ORG', reason: String(e.message || e).slice(0, 60) }); stats.errors++; keepKnown(id, candidates); }
    } else if (t.discover) keepKnown(id, candidates);
    /* Gleiches Geschaeftsjahr von beiden Quellen: die Website des Emittenten gilt. */
    const seen = new Set();
    for (const c of candidates) {
      if (seen.has(c.fiscalYearEnd)) continue;
      if (c.stored) { const { stored: result, ...x } = c; packages.push({ ...x, result }); seen.add(c.fiscalYearEnd); stats.fromOfficialFacts++; continue; }
      const reuse = known.get(id + '|' + c.url);
      if (reuse && (!c.sha256 || reuse.sha256 === c.sha256)) { packages.push({ ...reuse, kind: c.kind, page: c.page, filed: c.filed ?? reuse.filed ?? null }); seen.add(c.fiscalYearEnd); stats.reused++; continue; }
      if (offline) continue;
      let bytes;
      try { bytes = await fetchBytes(c.url, fetchImpl); stats.downloads++; }
      catch (e) { errors.push({ kind: c.kind, fiscalYearEnd: c.fiscalYearEnd, reason: String(e.message || e).slice(0, 60) }); stats.errors++; continue; }
      const h = sha(bytes);
      if (c.sha256 && h !== c.sha256) { errors.push({ kind: c.kind, fiscalYearEnd: c.fiscalYearEnd, reason: 'PACKAGE_HASH_MISMATCH' }); stats.errors++; continue; }
      const r = extractYears(bytes, { lei: t.lei, reportFile: c.reportFile });
      packages.push({ kind: c.kind, url: c.url, page: c.page, sha256: h, fiscalYearEnd: c.fiscalYearEnd, filed: c.filed, result: r });
      seen.add(c.fiscalYearEnd);
    }
    const merged = mergeYears(packages.map((p) => ({ source: p, result: p.result })));
    out.push({ securityId: id, ticker: t.sec.ticker, name: t.sec.name, lei: t.lei, currency: merged.currency, conflict: merged.conflict,
      years: merged.years, packages: packages.map((p) => ({ kind: p.kind, url: p.url, page: p.page, sha256: p.sha256, fiscalYearEnd: p.fiscalYearEnd, filed: p.filed,
        result: { status: p.result.status, currency: p.result.currency, years: p.result.years, held: p.result.held } })).sort((a, b) => b.fiscalYearEnd.localeCompare(a.fiscalYearEnd)),
      errors });
  }
  /* Nur Titel mit gelesenen Paketen; Abruffehler stehen gezaehlt in counts.errorReasons (sie wechseln von Lauf zu Lauf). */
  const securities = out.filter((t) => t.packages.length);
  const errorReasons = {};
  for (const t of out) for (const e of t.errors) errorReasons[e.kind + ':' + e.reason] = (errorReasons[e.kind + ':' + e.reason] || 0) + 1;
  return { schema: SCHEMA, version: VERSION, scope: 'CONSOLIDATED_ANNUAL_FACTS_ONLY',
    source: 'ESEF-Jahresfinanzberichte (gesetzliche Pflichtveroeffentlichung): Website des Emittenten oder filings.xbrl.org; nur Kennzahlen, keine Dokumente',
    rights: 'core/rights/esef-official-filings.json', rule: RULE, concepts: { duration: DURATION, instant: INSTANT, parts: PARTS },
    counts: { securities: securities.length, withYears: securities.filter((t) => t.years.length).length, ...stats, errorReasons },
    securities };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
  const root = resolve(arg('root') || process.cwd()), out = resolve(arg('out') || join(root, 'discover/data/europe-esef'));
  const data = await buildEsefQuantInputs({ root, offline: process.argv.includes('--offline'), discovery: !process.argv.includes('--no-discovery'), log: (m) => console.error(m) });
  await mkdir(out, { recursive: true });
  const target = join(out, FILE), bytes = JSON.stringify(data, null, 1) + '\n';
  const before = existsSync(target) ? await readFile(target, 'utf8') : null;
  if (before !== bytes) await writeFile(target, bytes);
  console.log(JSON.stringify({ out: target, ...data.counts, unchanged: before === bytes,
    titles: data.securities.filter((t) => t.years.length).map((t) => `${t.ticker}:${t.years.map((y) => y.end.slice(0, 4)).join(',')}`) }));
}
