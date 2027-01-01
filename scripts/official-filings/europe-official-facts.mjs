#!/usr/bin/env node
// Amtlicher Faktenstand Europa (25.12.2026, Owner: alle Europa-Geschaeftszahlen gegen die amtlichen Jahresberichte pruefen).
//
// WAS: je Titel des Europa-Katalogs der juengste Konzernabschluss aus dem amtlichen Speichersystem seines Landes
// (official-registers.mjs), aus filings.xbrl.org oder von der Website des Emittenten (gelistete Pakete). Gespeichert werden
// nur die Fakten des Konzerns (Konzept, Wert, Waehrung, Zeitraum) fuer Berichtsjahr und Vorjahr, mit Register, Adresse,
// Eingang und SHA-256 des Pakets. Keine Dokumente, keine Texte.
//
// WOFUER: core/europe-official-check.js vergleicht damit die Anbieterzahlen (scripts/firecrawl/europe-fundamentals.mjs, beim
// Abruf und beim Reindex, ohne Netz) und esef-quant-inputs.mjs nutzt die Pakete fuer Titel ohne Geschaeftszahlen.
//
// AUSFALL EINER QUELLE LOESCHT NICHTS: findet ein Lauf fuer einen Titel nichts Neues oder antwortet das Register nicht, bleibt
// das bisherige Paket stehen (Grund in `lookup`). Ein Host wird nach drei Netzfehlern in Folge fuer diesen Lauf nicht mehr
// gefragt. Bekannte Pakete werden nicht erneut geladen.
//
// Aufruf: node scripts/official-filings/europe-official-facts.mjs [--root=.] [--out=DATEI] [--only=GYC.DE,MC.PA] [--max-minutes=60] [--report=DATEI.md]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPackage } from './ixbrl-reader.mjs';
import { TRANSIENT, createClient, gleifEntities, registersFor, REGISTERS } from './official-registers.mjs';
import { DURATION, INSTANT, PARTS, parsedFromStored } from './esef-quant-inputs.mjs';

export const SCHEMA = 'vu-europe-official-facts-1';
export const VERSION = 'europe-official-facts-1.2.0';
export const FILE = 'official-facts.json';
export const LOOKBACK_DAYS = 560;
/** Zeitraum- und Stichtagskonzepte: die Kennzahlen der Quant-Eingaben und die Lesarten des Abgleichs. */
export const CONCEPTS = Object.freeze({
  duration: Object.freeze([...new Set([...Object.values(DURATION).flat(), PARTS.capexCombined, PARTS.capexPpe, PARTS.capexIntangibles,
    'ProfitLossAttributableToOwnersOfParent', 'ProfitLossAttributableToNoncontrollingInterests', 'ProfitLossAttributableToOrdinaryEquityHoldersOfParentEntity',
    'ProfitLossFromContinuingOperations', 'ProfitLossFromContinuingOperationsAttributableToOwnersOfParent', 'ProfitLossFromDiscontinuedOperations',
    'OtherIncome', 'OtherOperatingIncome', 'OtherRevenue', 'RevenueAndOperatingIncome', 'CapitalisedDevelopmentExpenditure', 'RentalIncomeFromInvestmentProperty', 'RentalIncome', 'InsuranceRevenue',
    'IncreaseDecreaseInInventoriesOfFinishedGoodsAndWorkInProgress', 'ChangesInInventoriesOfFinishedGoodsAndWorkInProgress', 'WorkPerformedByEntityAndCapitalised', 'OtherWorkPerformedByEntityAndCapitalised',
    'GainsLossesOnFairValueAdjustmentInvestmentProperty', 'InterestRevenueCalculatedUsingEffectiveInterestMethod',
    'CashFlowsFromUsedInOperatingActivitiesContinuingOperations', 'CashFlowsFromUsedInOperations',
    'BasicEarningsLossPerShare', 'BasicAndDilutedEarningsLossPerShare', 'DilutedEarningsLossPerShareFromContinuingOperations', 'BasicEarningsLossPerShareFromContinuingOperations'])]),
  instant: Object.freeze([...new Set([...Object.values(INSTANT).flat(), PARTS.borrowings, ...PARTS.debtNoncurrent, ...PARTS.debtCurrent, PARTS.debtCurrentPortion, PARTS.equity, PARTS.minority, PARTS.equityAndLiabilities])]),
});
/** Zeilen der Gewinnrechnung und des Eigenkapitals, die als andere Lesart in Frage kommen. */
const OTHER_LINES = /Revenue|Sales|Turnover|Income|Profit|Result|Ebit|Operat|Earning|Excise|Equity|Hybrid|Perpetual|Subordinated|CapitalNotes|Preference|Preferred/i;
const NOT_LINES = /ComprehensiveIncome|IncomeTax|Adjustments|Dividends|Increase|Decrease|Transactions|Receivable|Payable|CostOf|EquityAndLiab|EquityMethod|Deferred|InvestingActivit|FinancingActivit|Issue|HeldForSale/i;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
/** Gewinn je Aktie auf ganze Zehntel gerundet (0,3) taugt nicht als Vergleichswert: Rundung hoechstens zwei Nachkommastellen oder 1 % des Werts. */
const fine = (n, f) => !/PerShare/.test(n) || f.decimals === null || f.decimals === undefined || f.decimals >= 2 || 10 ** -f.decimals <= 0.01 * Math.abs(f.value);
const local = (c) => c.replace(/^\{[^}]+\}/, '');

/** Ein Wert aus mehreren Nennungen: die genaueste gilt; weichen andere staerker ab als ihre Rundung, ist er widerspruechlich. */
export function settle(list) {
  if (!list.length) return null;
  const best = list.slice().sort((a, b) => (b.decimals ?? -99) - (a.decimals ?? -99))[0];
  for (const f of list) {
    const d = f.decimals === null || f.decimals === undefined || f.decimals >= 99 ? 0 : 10 ** -f.decimals;
    if (Math.abs(f.value - best.value) > d * 1.0001) return { conflict: true };
  }
  return { v: best.value };
}

/** Fakten eines Berichts fuer eine LEI: { status, currency, years: { end: { start, facts: { Konzept: Wert }, conflicts: [] } } }. */
export function factsOf(parsed, lei) {
  if (!parsed) return { status: 'NO_READABLE_REPORT', currency: null, years: {} };
  const { contexts, rawFacts } = parsed;
  const own = rawFacts.map((f) => ({ ...f, c: contexts.get(f.contextId), name: local(f.concept) })).filter((f) => f.c && f.c.lei === lei);
  if (!own.length) return { status: 'OTHER_ISSUER_OR_EMPTY', currency: null, years: {} };
  /* Berichtswaehrung: die Waehrung der Bilanzsumme; zwei Waehrungen (Zusatzspalten) sind nicht eindeutig. */
  const cur = [...new Set(own.filter((f) => ['Assets', 'EquityAndLiabilities'].includes(f.name)).map((f) => f.unit))];
  const any = [...new Set(own.filter((f) => /^[A-Z]{3}$/.test(f.unit)).map((f) => f.unit))];
  const currency = cur.length === 1 ? cur[0] : !cur.length && any.length === 1 ? any[0] : null;
  if (!currency) return { status: 'MIXED_CURRENCY', currency: null, years: {} };
  const periods = new Map();
  for (const f of own) if (f.c.kind === 'duration') { const d = days(f.c.start, f.c.end); if (d >= 349 && d <= 380) { const s = periods.get(f.c.end) || new Map(); s.set(f.c.start, (s.get(f.c.start) || 0) + 1); periods.set(f.c.end, s); } }
  const years = {};
  for (const [end, starts] of [...periods].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 2)) {
    /* Zwei Anfaenge zu einem Ende (Umstellung, Schreibfehler): der des ganz ueberwiegenden Teils der Fakten, sonst nicht eindeutig. */
    const ranked = [...starts].sort((a, b) => b[1] - a[1]), total = ranked.reduce((s, x) => s + x[1], 0);
    if (ranked[0][1] < total * 0.9) continue;
    const start = ranked[0][0], facts = {}, conflicts = [];
    const put = (names, test, units) => { for (const n of names) { const r = settle(own.filter((f) => f.name === n && units(n).includes(f.unit) && test(f.c) && fine(n, f))); if (!r) continue; if (r.conflict) conflicts.push(n); else facts[n] = r.v; } };
    put(CONCEPTS.duration, (c) => c.kind === 'duration' && c.start === start && c.end === end, (n) => [/PerShare/.test(n) ? currency + '/shares' : currency]);
    put(CONCEPTS.instant, (c) => c.kind === 'instant' && c.end === end, () => [currency]);
    /* Weitere Konzernsummen derselben Periode (auch emittenteneigene Zeilen wie "Net revenue" nach Verbrauchsteuer oder "Recurring
       operating profit"): nur als Beleg, dass ein abweichender Anbieterwert eine andere ausgewiesene Zeile ist, nie als Ersatzwert. */
    const other = {}, names = [...new Set(own.map((f) => f.name))].filter((n) => !(n in facts) && !conflicts.includes(n) && OTHER_LINES.test(n) && !NOT_LINES.test(n));
    for (const n of names) { const r = settle(own.filter((f) => f.name === n && f.unit === currency && f.c.end === end && (f.c.kind === 'instant' || f.c.start === start))); if (r && !r.conflict && r.v) other[n] = r.v; }
    if (Object.keys(facts).length >= 3) years[end] = { start, facts, ...(Object.keys(other).length ? { other } : {}), ...(conflicts.length ? { conflicts } : {}) };
  }
  return { status: Object.keys(years).length ? 'FACTS' : 'NO_ANNUAL_FACTS', currency, years };
}

export { parsedFromStored };
const latestEnd = (p) => Object.keys(p?.years || {}).sort().at(-1) || null;

/** Einen Titel nachsehen. prev: bisheriger Eintrag. Rueckgabe: Eintrag (nie ohne das bisherige Paket, wenn nichts Neues lesbar ist). */
export async function lookup(target, { prev = null, reread = false, client, since, registers = REGISTERS }) {
  const kept = prev?.package || null, tried = [], seen = new Map(Object.entries(prev?.rejected || {}));
  const listed = (target.issuer || []).slice().sort((a, b) => b.fiscalYearEnd.localeCompare(a.fiscalYearEnd)).slice(0, 1)
    .map((s) => ({ source: 'ISSUER_SITE', key: s.zipUrl, url: s.zipUrl, page: s.pageUrl || null, end: s.fiscalYearEnd, filed: s.filed || null, sha256: s.sha256, reportFile: s.reportFile || null }));
  let best = null;
  for (const source of [...(listed.length ? ['ISSUER_SITE'] : []), ...target.registers]) {
    let list = [];
    try { list = source === 'ISSUER_SITE' ? listed : (await registers[source](target, client, since)).map((x) => ({ source, ...x })); }
    catch (e) { tried.push({ source, reason: String(e.message || e).slice(0, 40) }); continue; }
    list.sort((a, b) => String(b.end || b.filed || b.year || '').localeCompare(String(a.end || a.filed || a.year || '')));
    if (!list.length) { tried.push({ source, reason: 'NO_PACKAGE' }); continue; }
    let reason = 'NO_READABLE_REPORT';
    for (const x of list.slice(0, 5)) {
      if (!reread && kept && kept.source === source && kept.key === x.key) { best = kept; reason = 'KNOWN'; break; }
      if (seen.has(x.key)) { reason = seen.get(x.key); continue; }
      let bytes; try { bytes = await client.bytes(x.url); } catch (e) { reason = String(e.message || e).slice(0, 40); continue; }
      const h = sha(bytes);
      if (x.sha256 && x.sha256 !== h) { reason = 'PACKAGE_HASH_MISMATCH'; continue; }
      const r = factsOf(readPackage(bytes, { lei: target.lei, reportFile: x.reportFile || null }), target.lei);
      if (r.status !== 'FACTS') { reason = r.status; seen.set(x.key, r.status); continue; }
      best = { source, key: x.key, url: x.url, page: x.page || null, filed: x.filed || null, sha256: h, currency: r.currency, years: r.years }; reason = 'FACTS'; break;
    }
    tried.push({ source, reason });
    if (best) break;
  }
  /* Nie auf einen aelteren Abschluss zurueckfallen. */
  const pkg = best && (!kept || latestEnd(best) >= latestEnd(kept)) ? best : kept;
  const rejected = Object.fromEntries([...seen].slice(-8));
  return { securityId: target.securityId, ticker: target.ticker, lei: target.lei, country: target.country, lookup: tried, ...(Object.keys(rejected).length ? { rejected } : {}), package: pkg };
}

export async function buildOfficialFacts({ root = process.cwd(), previous = null, client = createClient(), only = null, now = new Date().toISOString(), maxMinutes = 60, parallel = 3, passes = 4, pauseMs = 90000, registers = REGISTERS, log = () => {} } = {}) {
  const read = async (f) => JSON.parse(await readFile(join(root, f), 'utf8'));
  const catalog = await read('discover/data/europe/catalog.json');
  const lists = [];
  for (const f of ['scripts/official-filings/europe-official-sources.json', 'scripts/official-filings/esef-quant-sources.json', 'scripts/official-filings/de-esef-sources.json']) if (existsSync(join(root, f))) lists.push(...((await read(f)).sources || []));
  /* Neue Fassung des Lesers: abgelehnte Pakete neu versuchen, bekannte neu lesen (bis dahin gilt der gespeicherte Stand). */
  const reread = !!previous && previous.version !== VERSION;
  const prevBy = new Map((previous?.securities || []).map((s) => { if (!reread) return [s.securityId, s]; const { rejected, ...x } = s; return [s.securityId, x]; })); // eslint-disable-line no-unused-vars
  const since = new Date(Date.parse(now) - LOOKBACK_DAYS * 864e5).toISOString().slice(0, 10);
  const targets = catalog.securities.filter((s) => /^LEI:[A-Z0-9]{20}$/.test(String(s.companyId))).map((s) => {
    const l = s.listings?.[0] || {}, country = l.identityAdmission?.issuerCountry || String(s.isin || '').slice(0, 2), lei = s.companyId.slice(4);
    return { securityId: s.securityId, ticker: s.ticker, isin: s.isin, lei, country, names: [s.name], registers: registersFor(country, l.mic), issuer: lists.filter((x) => x.lei === lei) };
  }).filter((t) => !only || only.includes(t.ticker));
  /* Registernummern nur, wo ein Register sie braucht; aus dem letzten Stand uebernommen. */
  const ids = new Map(Object.entries(previous?.registerIds || {}));
  const idFile = 'scripts/official-filings/register-ids.json';
  if (existsSync(join(root, idFile))) for (const [k, v] of Object.entries((await read(idFile)).ids || {})) ids.set(k, v);
  const need = [...new Set(targets.filter((t) => t.registers.some((r) => ['ES_CNMV', 'SE_FI', 'NASDAQ_NORDIC', 'NL_AFM'].includes(r)) && !ids.has(t.lei)).map((t) => t.lei))];
  if (need.length) { try { for (const [k, v] of await gleifEntities(need, client)) ids.set(k, v); } catch (e) { log('GLEIF: ' + e.message); } }
  for (const t of targets) { const e = ids.get(t.lei); if (e) { t.registeredAs = e.registeredAs; if (e.legalName) t.names.unshift(e.legalName); } }
  const done = new Map(), stop = Date.now() + maxMinutes * 60000, queue = targets.slice(), stats = { targets: targets.length, checked: 0, notReached: 0 };
  /* Ein Emittent mit zwei Gattungen (VOW/VOW3) wird einmal nachgesehen. */
  let byLei = new Map();
  const work = () => Promise.all(Array.from({ length: parallel }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const prev = done.get(t.securityId) || prevBy.get(t.securityId) || null;
      if (Date.now() > stop) { if (!done.has(t.securityId)) stats.notReached++; if (prev) done.set(t.securityId, prev); continue; }
      if (!byLei.has(t.lei)) byLei.set(t.lei, lookup(t, { prev, reread, client, since, registers }));
      const e = await byLei.get(t.lei);
      if (!done.has(t.securityId)) stats.checked++;
      done.set(t.securityId, { ...e, securityId: t.securityId, ticker: t.ticker });
      log(`${t.ticker}: ${e.package ? e.package.source + ' ' + latestEnd(e.package) : 'kein Paket'} (${e.lookup.map((x) => x.source + ' ' + x.reason).join(', ')})`);
    }
  }));
  await work();
  /* Weitere Durchgaenge fuer Titel, deren Quelle voruebergehend ausfiel (filings.xbrl.org antwortet zeitweise nicht). */
  for (let n = 1; n < passes; n++) {
    const open = targets.filter((t) => { const e = done.get(t.securityId); return e && e.lookup.some((x) => TRANSIENT.test(x.reason)); });
    if (!open.length || Date.now() + pauseMs > stop) break;
    await new Promise((ok) => setTimeout(ok, pauseMs));
    client.reset?.(); byLei = new Map(); queue.push(...open); log(`Durchgang ${n + 1}: ${open.length} Titel mit ausgefallener Quelle`);
    await work();
  }
  /* Titel ausserhalb dieses Laufs (--only) behalten ihren Stand; Titel ausserhalb des Katalogs entfallen. */
  const inCatalog = new Set(catalog.securities.map((s) => s.securityId));
  for (const [id, e] of prevBy) if (!done.has(id) && inCatalog.has(id)) done.set(id, e);
  const securities = [...done.values()].sort((a, b) => a.securityId.localeCompare(b.securityId));
  const count = (list, f) => list.reduce((m, x) => { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; return m; }, {});
  const lookups = {};
  for (const s of securities) for (const x of s.lookup) { const m = lookups[x.source] ||= {}; m[x.reason] = (m[x.reason] || 0) + 1; }
  return { schema: SCHEMA, version: VERSION, scope: 'CONSOLIDATED_ANNUAL_FACTS_ONLY', rights: 'core/rights/esef-official-filings.json',
    counts: { securities: securities.length, withFacts: securities.filter((s) => s.package).length, bySource: count(securities.filter((s) => s.package), (s) => s.package.source),
      withoutFactsByCountry: count(securities.filter((s) => !s.package), (s) => s.country), lookups },
    run: { ...stats, hosts: client.stats }, registerIds: Object.fromEntries([...ids].sort((a, b) => a[0].localeCompare(b[0]))), securities };
}

export function markdown(d) {
  const L = ['### Amtlicher Faktenstand Europa', '', `${d.counts.withFacts} von ${d.counts.securities} Titeln mit amtlichem Konzernabschluss; in diesem Lauf nachgesehen ${d.run.checked}, wegen Zeitgrenze offen ${d.run.notReached}.`, '',
    '| Host | Abrufe | Fehler | Quote |', '|---|---:|---:|---:|'];
  for (const [h, s] of Object.entries(d.run.hosts).sort()) L.push(`| ${h} | ${s.requests} | ${s.errors} | ${s.requests ? Math.round(100 * s.errors / s.requests) : 0} % |`);
  L.push('', '| Register | Ergebnis je Titel |', '|---|---|');
  for (const [r, m] of Object.entries(d.counts.lookups).sort()) L.push(`| ${r} | ${Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')} |`);
  return L.join('\n') + '\n';
}

/** Ein Titel je Zeile: kleine Diffs, lesbar. `run` (Abrufzaehler) steht nur im Laufbericht, nicht in der Datei. */
export function serialize(d) {
  const { securities, registerIds, run, ...head } = d; // eslint-disable-line no-unused-vars
  const ids = Object.entries(registerIds).map(([k, v]) => ` ${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n');
  return JSON.stringify(head, null, 1).replace(/\n}$/, '') + `,\n "registerIds": {\n${ids}\n },\n "securities": [\n${securities.map((s) => ' ' + JSON.stringify(s)).join(',\n')}\n ]\n}\n`;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
  const root = resolve(arg('root') || process.cwd()), out = resolve(arg('out') || join(root, 'discover/data/europe-esef', FILE));
  const previous = existsSync(out) ? JSON.parse(await readFile(out, 'utf8')) : null;
  const data = await buildOfficialFacts({ root, previous, only: arg('only')?.split(',') || null, maxMinutes: Number(arg('max-minutes') || 60), log: (m) => console.log(m) });
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, serialize(data));
  const md = markdown(data); if (arg('report')) await writeFile(resolve(arg('report')), md);
  console.log(md);
}
