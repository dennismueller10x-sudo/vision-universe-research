/* Amtliche Jahresberichte auf die europaeischen Geschaeftszahlen anwenden (25.12.2026).
 *
 * Eingang: gespeicherter Faktenstand discover/data/europe-esef/official-facts.json (Erzeuger
 * scripts/official-filings/europe-official-facts.mjs, ohne Netz lesbar), Ausnahmen und Belege in
 * scripts/official-filings/europe-official-overrides.json. Vergleich: core/europe-official-check.js.
 *
 * Laeuft in scripts/firecrawl/europe-fundamentals.mjs beim Abruf und bei jedem Reindex:
 *   1. undo(p)      den Stand vor der letzten Korrektur wiederherstellen (p.official.undo), damit ein neuer Bericht oder eine
 *                   neue Regel immer gegen den Anbieterwert rechnet
 *   2. applyOfficial(p, entry)
 *        CORRECT/FILL  der amtliche Wert ersetzt den Anbieterwert des Geschaeftsjahres; Margen, Eigenkapitalrendite, freier
 *                      Cashflow, Saetze und Vergleiche rechnen dieselben Bausteine wie beim Abruf neu (Fundamentals,
 *                      Projection), nicht diese Datei
 *        Zwoelf Monate einer korrigierten Kennzahl: enden sie mit dem Geschaeftsjahr, gilt der amtliche Wert, sonst entfallen sie
 *                      (die Quartale des Anbieters stammen aus derselben beanstandeten Zaehlung) und das Geschaeftsjahr gilt
 *        aeltere Jahre entfallen, wenn beide amtlich belegten Jahre in dieselbe Richtung abweichen: die Reihe hat eine andere
 *                      Abgrenzung und waere mit dem amtlichen Wert nicht vergleichbar
 *        WITHHOLD      Anbieterwert zurueckhalten (core/europe-plausibility.js#withhold), nie ersetzen
 *   Ohne Bericht: Belegliste (grobe Abweichung laut Geschaeftsbericht, mit URL) haelt zurueck, solange der Anbieter den
 *   beanstandeten Wert noch fuehrt.
 *
 * Wie gerechnet wird: aus der Projektion entsteht das Lesemodell zweimal, mit Anbieter- und mit amtlichen Werten; nur was sich
 * dabei unterscheidet, wird in die Projektion uebernommen. Was die Projektion nicht nachrechnen kann (Wachstum der letzten zwoelf
 * Monate braucht acht Quartale), bleibt unveraendert, wenn die Korrektur es nicht beruehrt.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Check = require(join(ROOT, "core/europe-official-check.js"));
const Plausibility = require(join(ROOT, "core/europe-plausibility.js"));
const Fundamentals = require(join(ROOT, "discover/engines/fundamentals.js"));
const Projection = require(join(ROOT, "discover/engines/fundamental-projection.js"));
const Contract = require(join(ROOT, "discover/engines/contract.js"));

export const FACTS_REL = "discover/data/europe-esef/official-facts.json";
export const OVERRIDES_REL = "scripts/official-filings/europe-official-overrides.json";
/** Beide Jahre weichen in dieselbe Richtung um mehr als diesen Anteil ab: andere Abgrenzung der ganzen Reihe. */
export const SERIES_DEVIATION = 0.03;
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
const norm = (x) => { const s = JSON.stringify(x, (k, v) => Contract.shippedNumber(v)); return s === undefined ? undefined : JSON.parse(s); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Faktenstand laden: Map securityId -> Eintrag, Ausnahmen je Ticker, Belege je Ticker. Fehlt die Datei: leere Karten. */
export function loadOfficial(root) {
  const out = { facts: new Map(), exceptions: new Map(), evidence: new Map(), version: null };
  const f = join(root, FACTS_REL), o = join(root, OVERRIDES_REL);
  if (existsSync(f)) { const d = JSON.parse(readFileSync(f, "utf8")); out.version = d.version; for (const s of d.securities || []) out.facts.set(s.securityId, s); }
  if (existsSync(o)) {
    const d = JSON.parse(readFileSync(o, "utf8"));
    for (const x of d.otherStatements || []) out.exceptions.set(x.lei, x);
    for (const x of d.withhold || []) out.evidence.set(x.ticker, x);
  }
  return out;
}

/* ---------------------------------------------------------------- Rueckweg: gespeicherte Unterschiede */
const DEL = "\u0000";
function diff(from, to, path, out) {
  if (same(from, to)) return;
  if (isObj(from) && isObj(to)) { for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) if (!(path.length === 0 && k === "official")) diff(from[k], to[k], [...path, k], out); return; }
  if (Array.isArray(from) && Array.isArray(to) && from.length === to.length) { for (let i = 0; i < from.length; i++) diff(from[i], to[i], [...path, i], out); return; }
  out.push([path.join("/"), from === undefined ? DEL : from]);
}
/** Reihenfolge der Schluessel im Original, damit undo byte-gleich zurueckfuehrt. */
function reorder(target, like) { for (const k of like) if (k in target) { const v = target[k]; delete target[k]; target[k] = v; } }
export function undo(p) {
  const o = p && p.official;
  if (!o) return false;
  delete p.official;
  for (const [path, old, keys] of o.undo || []) {
    const k = path.split("/"), last = k.pop();
    let t = p; for (const x of k) t = t[x];
    if (old === DEL) delete t[last]; else { t[last] = structuredClone(old); if (keys) reorder(t, keys); }
  }
  return true;
}
/** Unterschiede so speichern, dass entfallene Schluessel an ihre alte Stelle zurueckkehren. */
function undoList(before, after) {
  const out = []; diff(before, after, [], out);
  return out.map(([path, old]) => {
    const k = path.split("/"), last = k.pop();
    let a = before, b = after; for (const x of k) { a = a && a[x]; b = b && b[x]; }
    return old !== DEL && isObj(b) && !(last in b) ? [path, old, Object.keys(a)] : [path, old];
  });
}

/* ---------------------------------------------------------------- Lesemodell aus der Projektion */
const TRACK = { cash: "cash_and_equivalents", debt: "total_debt", shares: "diluted_weighted_average_shares" };
const MARGIN = { gross: "gross_profit", operating: "operating_income" };
export function modelOf(p) {
  const f = p.fundamentals, l = f.latest || {}, tracks = (f.journey && f.journey.tracks) || {}, fy = l.fiscalYear ?? f.latestFiscalYear, annual = {};
  const put = (m, r) => { if (!r || !isNum(r.v)) return; const list = annual[m] ||= []; if (!list.some((x) => x.fy === r.fy)) list.push({ fy: r.fy, end: r.end, v: r.v, filed: r.filed || null, accn: r.accn || null }); };
  for (const [m, r] of Object.entries(l.annual || {})) put(m, { ...r, fy });
  for (const [k, list] of Object.entries(tracks)) if (Array.isArray(list)) for (const r of list) put(TRACK[k] || k, r);
  const rev = new Map((tracks.revenue || []).map((r) => [r.fy, r.v]));
  for (const [k, m] of Object.entries(MARGIN)) for (const r of (tracks.margins || {})[k] || []) if (isNum(r.v) && isNum(rev.get(r.fy))) put(m, { ...r, v: r.v * rev.get(r.fy) });
  for (const list of Object.values(annual)) list.sort((a, b) => a.fy - b.fy);
  return { version: f.version, cik: f.cik ?? null, name: p.name, tickers: [], asOf: f.asOf, units: f.units || {}, annual, quarterly: {},
    ttm: Object.fromEntries(Object.entries(l.ttm || {}).map(([m, r]) => [m, { ...r }])), years: (annual.revenue || []).map((r) => r.fy), coverage: { ttmThrough: f.ttmThrough || null }, source: f.source };
}
const FINANZ = new Set(["Financials", "Insurance", "Bank", "Banks"]);
/** Alles, was die Projektion aus dem Modell rechnet. opts: Kursangaben wie beim Abruf. */
function computed(p, model, opts) {
  const out = { fundamentals: Projection.detail(model, { capabilities: p.fundamentals.capabilities, context: null, valuation: null,
    priceRange: p.fundamentals.priceVsFundamentals && p.fundamentals.priceVsFundamentals.price ? { start: { date: p.fundamentals.priceVsFundamentals.price.from, close: 1 }, end: { date: p.fundamentals.priceVsFundamentals.price.to, close: 1 + p.fundamentals.priceVsFundamentals.price.change } } : null }) };
  delete out.fundamentals.valuation; delete out.fundamentals.capabilities; delete out.fundamentals.source;
  if (out.fundamentals.priceVsFundamentals) delete out.fundamentals.priceVsFundamentals.price;
  if (!p.fundamentalStale) {
    const q = Projection.project(model, { ...opts, sector: opts.finanz ? "Financials" : null, avgDollarVolume: null, splits: [], foreignCheck: false, quelle: "FISCAL_AI" });
    if (!q.stale) {
      const m = {}, st = {};
      for (const [k, v] of Object.entries(q.metrics)) { m[k] = isNum(v) ? Contract.shippedNumber(v) : null; st[k] = isNum(m[k]) ? "CALCULATED" : "SOURCE_MISSING"; }
      out.metrics = m; out.metricStatus = st; out.fundamentalOmitted = q.omitted; out.signals = { fundamentals: true, ...q.signals };
      out.valuation = q.valuation; out.geschaeftszahlen = q.kompakt; out.hook = Projection.fundamentalHook(model, q.sig);
    }
  }
  return norm(out);
}

/* ---------------------------------------------------------------- Nur Unterschiede uebernehmen */
const keyOf = (list) => ["fy", "id"].find((k) => list.length && list.every((x) => isObj(x) && k in x));
export function carry(stored, a, b) {
  if (same(a, b)) return stored;
  if (isObj(a) && isObj(b) && isObj(stored)) {
    const out = {};
    for (const k of Object.keys(stored)) { const v = carry(stored[k], a[k], b[k]); if (v !== undefined) out[k] = v; }
    for (const k of Object.keys(b)) if (!(k in stored) && !same(a[k], b[k])) out[k] = b[k];
    return out;
  }
  if (Array.isArray(a) && Array.isArray(b) && Array.isArray(stored)) {
    const k = keyOf(b.length ? b : a) || keyOf(stored);
    if (k) {
      const A = new Map(a.map((x) => [x[k], x])), S = new Map(stored.map((x) => [x[k], x])), out = [];
      for (const x of b) { const old = A.get(x[k]), s = S.get(x[k]); if (old && same(old, x)) { if (s) out.push(s); } else out.push(old && s ? carry(s, old, x) : x); }
      return out;
    }
  }
  return b;
}

/* ---------------------------------------------------------------- Anwenden */
const DEP = { revenue: ["gross_profit", "cost_of_revenue"], total_assets: ["total_liabilities"] };
function withValue(model, m, fy, end, v) {
  const list = model.annual[m] ||= [], r = list.find((x) => x.fy === fy);
  if (r) r.v = v; else { list.push({ fy, end, v, filed: null, accn: null }); list.sort((a, b) => a.fy - b.fy); }
  if (m === "revenue" && !model.years.includes(fy)) model.years = list.map((x) => x.fy);
}
const at = (model, m, fy) => { const r = (model.annual[m] || []).find((x) => x.fy === fy); return r ? r.v : null; };
const remove = (model, m, test) => { if (model.annual[m]) model.annual[m] = model.annual[m].filter((r) => !test(r)); if (m === "revenue") model.years = (model.annual.revenue || []).map((r) => r.fy); };

function correctModel(model, results, entry, fy) {
  const fixes = results.filter((r) => r.status === "CORRECT" || r.status === "FILL"), history = [];
  for (const r of fixes) {
    const old = at(model, r.metric, r.fy);
    withValue(model, r.metric, r.fy, r.end, r.official);
    if (r.metric === "revenue") { const gp = at(model, "gross_profit", r.fy), c = at(model, "cost_of_revenue", r.fy); if (gp !== null && !(c !== null && Math.abs(gp + c - r.official) <= 0.01 * Math.abs(r.official))) for (const m of DEP.revenue) remove(model, m, (x) => x.fy === r.fy); }
    if (r.metric === "total_assets") remove(model, "total_liabilities", (x) => x.fy === r.fy);
    if (r.metric === "operating_cash_flow") { const cx = at(model, "capital_expenditures", r.fy) ?? (old !== null && at(model, "free_cash_flow", r.fy) !== null ? old - at(model, "free_cash_flow", r.fy) : null); if (cx !== null) withValue(model, "free_cash_flow", r.fy, r.end, r.official - cx); else remove(model, "free_cash_flow", (x) => x.fy === r.fy); }
    if (r.metric === "operating_income") { const da = at(model, "depreciation_and_amortization", r.fy); if (da !== null) withValue(model, "ebitda", r.fy, r.end, r.official + da); else remove(model, "ebitda", (x) => x.fy === r.fy); }
    if (!r.prior) {
      /* Ergebnis vor Steuern und Steuern derselben Rechnung gehoeren zum korrigierten Gewinn. */
      if (r.metric === "net_income") { const y = Object.entries(entry.package.years).find(([e]) => Math.abs(Date.parse(e) - Date.parse(r.end)) <= Check.TOLERANCE.periodDays * 864e5)[1].facts; if (isNum(y.ProfitLossBeforeTax)) withValue(model, "pretax_income", fy, r.end, y.ProfitLossBeforeTax); if (isNum(y.IncomeTaxExpenseContinuingOperations)) withValue(model, "income_tax_expense", fy, r.end, y.IncomeTaxExpenseContinuingOperations); }
      if (r.status === "CORRECT") {
        const drop = { revenue: ["revenue", "gross_profit"], operating_income: ["operating_income", "ebitda"], net_income: ["net_income", "eps_diluted", "pretax_income", "income_tax_expense"], operating_cash_flow: ["operating_cash_flow", "free_cash_flow"], eps_diluted: [], total_assets: ["total_assets"], stockholders_equity: ["stockholders_equity"] }[r.metric];
        for (const m of drop) { const t = model.ttm[m]; if (!t) continue; if (t.end === r.end && at(model, m, fy) !== null) t.v = at(model, m, fy); else delete model.ttm[m]; }
      }
      const prior = fixes.find((x) => x.metric === r.metric && x.prior && x.status === "CORRECT");
      if (prior && r.status === "CORRECT" && [r, prior].every((x) => Math.abs(x.provider - x.official) > SERIES_DEVIATION * Math.abs(x.official)) && Math.sign(r.provider - r.official) === Math.sign(prior.provider - prior.official)) {
        const older = (x) => x.fy < prior.fy, n = (model.annual[r.metric] || []).filter(older).length;
        if (n) { remove(model, r.metric, older); if (r.metric === "operating_cash_flow") remove(model, "free_cash_flow", older); if (r.metric === "revenue") for (const m of ["gross_profit", "operating_income"]) remove(model, m, older); history.push(r.metric); }
      }
    }
  }
  return { fixes, history };
}

const isLatest = (r) => !r.prior;
const round = (v) => (isNum(v) ? Contract.shippedNumber(v) : null);
/**
 * Bericht oder Beleg auf eine Projektion anwenden (veraendert p). opts: { price, priceCurrency, priceDate, fx } wie beim Abruf.
 * Rueckgabe: Kurzstand fuer den Index { status, corrected, filled, withheld, definition }.
 */
export function applyOfficial(p, data, optsFor) {
  undo(p);
  const f = p.fundamentals, entry = data.facts.get(p.securityId) || null;
  if (!f || f.available === false || !f.latest) return { status: "NO_PROVIDER_DATA" };
  const check = Check.checkRecord(p, entry, entry && data.exceptions.get(entry.lei)), before = structuredClone(p);
  const official = { version: Check.VERSION, status: check.status };
  if (check.source) Object.assign(official, { source: check.source, url: check.url, ...(check.page ? { page: check.page } : {}), filed: check.filed, sha256: check.sha256 });
  if (check.reason) official.reason = check.reason;
  const results = check.results || [], fy = f.latest.fiscalYear ?? f.latestFiscalYear;
  const fixes = results.filter((r) => r.status === "CORRECT" || r.status === "FILL");
  if (fixes.length) {
    const opts = optsFor(p), m0 = modelOf(p), a = computed(p, m0, opts), m1 = modelOf(p), r = correctModel(m1, results, entry, fy), b = computed(p, m1, opts);
    for (const k of ["metrics", "metricStatus", "fundamentalOmitted", "signals", "geschaeftszahlen", "hook"]) if (k in b || k in a) p[k] = carry(p[k], a[k], b[k]);
    const v = f.valuation, nf = carry(f, a.fundamentals, b.fundamentals);
    if (a.valuation && b.valuation) nf.valuation = carry(v, a.valuation, b.valuation);
    p.fundamentals = nf;
    /* Ein zurueckgehaltener Wert, den der Bericht liefert, ist nicht mehr zurueckgehalten. */
    const filled = new Set(fixes.filter(isLatest).map((x) => x.metric)), w = p.plausibility && p.plausibility.withheld;
    if (w) {
      const left = w.map((x) => ({ ...x, metrics: x.metrics.filter((m) => !(filled.has(m) || (m === "eps_annual" && filled.has("eps_diluted")) || (m === "result" && filled.has("net_income"))) || (x.fy && !x.fy.includes(fy))) })).filter((x) => x.metrics.length);
      if (left.length) p.plausibility = { ...p.plausibility, withheld: left }; else delete p.plausibility;
    }
    official.corrections = fixes.map((x) => ({ metric: x.metric, fy: x.fy, value: x.official, provider: round(x.provider), tag: x.tag }));
    if (r.history.length) official.historyWithheld = r.history;
  }
  const definitions = results.filter((r) => r.status === "DEFINITION" && isLatest(r));
  if (definitions.length) official.definitions = definitions.map((x) => ({ metric: x.metric, fy: x.fy, reading: x.reading, ...(x.line ? { line: x.line } : {}), official: x.official, tag: x.tag }));
  const matched = results.filter((r) => r.status === "MATCH" && isLatest(r)).map((r) => r.metric);
  if (matched.length) official.matched = matched;
  /* Zurueckhalten: Bericht widerspricht ohne eindeutigen Ersatz, oder belegte grobe Abweichung ohne lesbaren Bericht. */
  const held = results.filter((r) => r.status === "WITHHOLD" && isLatest(r)).map((r) => ({ rule: "OFFICIAL_UNCLEAR", metrics: [r.metric], fy: [fy] }));
  const e = data.evidence.get(p.ticker);
  /* Der Beleg gilt auch neben einem Bericht, wenn dieser die Kennzahl nicht fuehrt (Umsatz eines Versicherers). */
  const judged = new Set(results.map((r) => r.metric));
  if (e) {
    for (const x of e.items) {
      if (judged.has(x.metric)) continue;
      const row = x.metric === "eps_diluted" || x.metric === "revenue" || x.metric === "net_income" || x.metric === "operating_income" ? f.latest.annual[x.metric] : null;
      /* Der Eintrag gilt genau dem beanstandeten Anbieterwert; liefert der Anbieter einen anderen, ist er erledigt. */
      if (x.fy === fy && row && isNum(row.v) && Math.abs(row.v - x.provider) <= 0.005 * Math.max(1, Math.abs(x.provider))) held.push({ rule: "REPORT_DEVIATION", metrics: [x.metric], fy: [fy], url: e.url });
    }
    if (held.length) official.evidence = { url: e.url, title: e.title, checked: e.checked };
  }
  if (held.length) { Plausibility.withhold(p, held); official.withheld = [...new Set(held.flatMap((x) => x.metrics))]; }
  if (fixes.length || held.length) Plausibility.apply(p);
  const list = undoList(before, p);
  if (list.length) official.undo = list;
  if (check.status !== "NO_REPORT" || list.length) p.official = official;
  return { status: check.status, corrected: fixes.filter((x) => x.status === "CORRECT").length, filled: fixes.filter((x) => x.status === "FILL").length, withheld: held.length, definition: definitions.length, compared: results.filter(isLatest).length };
}
