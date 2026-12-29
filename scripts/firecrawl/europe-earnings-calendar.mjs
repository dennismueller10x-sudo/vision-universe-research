#!/usr/bin/env node
/* Quartalstermine Europa - Erzeuger der Datenart europeEarningsCalendar (core/registry/domains.json),
 * Ausgabe discover/data/europe/termine.json (eine Datei, je Titel des Europa-Katalogs der naechste Termin).
 *
 * Zwei Quellen, beide nur als abgeleiteter Wert (Datum, Art, Status, Quelle):
 *   1. Schaetzung ohne Abruf (0 Credits): aus den Geschaeftszahlen, die der Fiscal-Lauf schon geholt hat
 *      (discover/data/europe/fundamentals/<id>.json): Jahresbericht = Meldedatum des Vorjahres + 1 Jahr; ein
 *      Zwischenbericht = Ende des naechsten Quartals + 45 Tage, wenn der Titel Quartale meldet. Status ESTIMATE.
 *   2. Fiscal-Terminkalender (Firecrawl Alexandria, events/calendar, 15 Credits je Seite mit bis zu 250 Terminen,
 *      nach Land und Zeitraum gefiltert). Status CONFIRMED (bestaetigt) oder PROVIDER_ESTIMATE (vom Anbieter erwartet).
 *      Ein Termin des Anbieters geht vor die eigene Schaetzung.
 *
 * LIZENZ (core/rights/fiscal-display.json, dataPaths EARNINGS_CALENDAR; Schedule D nennt den Terminkalender ausdruecklich,
 * Anzeige auch oeffentlich erlaubt): Rohantworten bleiben im Speicher dieses Prozesses; geschrieben werden nur
 * Datum, Art (Periode), Status und Quelle je Titel. Bericht und Log enthalten nur Zaehlungen.
 *
 * Guthaben (Owner 21.12.2026, Steuerung 22.12.2026): vor dem ersten Credit wird das Firecrawl-Guthaben gelesen
 * (scripts/firecrawl/credit-balance.mjs, 0 Credits); vor JEDEM Abruf muss es nach Abzug des bisher Verbrauchten noch
 * mindestens FLOOR (1.000) Credits betragen. Dazu Laufbudget (--budget) und Monatsdeckel (--monthly-cap, creditsByMonth).
 * Keine Nachbuchung, kein Ueberziehen.
 *
 * Aufruf:
 *   node scripts/firecrawl/europe-earnings-calendar.mjs --mode=schaetzung                (0 Credits, nur Schaetzung)
 *   node scripts/firecrawl/europe-earnings-calendar.mjs --mode=abruf --dry-run           (nur Plan)
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-earnings-calendar.mjs --mode=abruf --budget=450 [--countries=DE,GB] [--days=100]
 * Optionen: --out=DATEI (Standard discover/data/europe/termine.json), --root=DIR, --today=YYYY-MM-DD, --report=DATEI
 */
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRights, companyKeyOf, KEYS_REL } from "./europe-fundamentals.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SCHEMA = "vu-europe-earnings-calendar-1";
export const OUT_REL = "discover/data/europe/termine.json";
export const FUND_REL = "discover/data/europe/fundamentals";
export const CAPABILITY = "events/calendar";
export const RULES = Object.freeze({ pageCredits: 15, pageSize: 250, floor: 1000, budgetHardCap: 600, monthlyCap: 90, days: 100, interimLagDays: 45 });
/* Land des Titels: Sitzland aus dem Katalog (logo.issuerCountry), sonst Laendercode der ISIN. */
export const ALPHA3 = Object.freeze({ DE: "DEU", GB: "GBR", FR: "FRA", IT: "ITA", ES: "ESP", NL: "NLD", SE: "SWE", DK: "DNK", FI: "FIN", CH: "CHE", AT: "AUT",
  NO: "NOR", BE: "BEL", PT: "PRT", LU: "LUX", JE: "JEY", IE: "IRL" });

const isDay = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
const readJSON = (f) => JSON.parse(readFileSync(f, "utf8"));
export const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export function addMonths(d, n) {
  const t = new Date(d + "T00:00:00Z"), day = t.getUTCDate();
  const x = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + n + 1, 0)); // Monatsende des Zielmonats
  /* Quartals- und Jahresenden sind Monatsenden: Ende bleibt Ende (30.09. + 3 Monate = 31.12.). */
  const lastOfSource = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate() === day;
  if (!lastOfSource) x.setUTCDate(Math.min(day, x.getUTCDate()));
  return x.toISOString().slice(0, 10);
}
export function countryOf(sec) {
  const c = sec && sec.logo && sec.logo.issuerCountry;
  if (typeof c === "string" && /^[A-Z]{2}$/.test(c)) return c;
  const i = sec && typeof sec.isin === "string" ? sec.isin.slice(0, 2) : null;
  return i && /^[A-Z]{2}$/.test(i) ? i : null;
}

/* -------------------------------------------------------------- Schaetzung ohne Abruf */
function annualFiled(rec) {
  const a = rec && rec.fundamentals && rec.fundamentals.latest && rec.fundamentals.latest.annual;
  if (!a) return null;
  const end = rec.fetch && rec.fetch.latestAnnual;
  for (const k of ["revenue", "net_income", "total_assets", "operating_cash_flow"]) {
    const x = a[k];
    if (x && isDay(x.filed) && (!end || x.end === end)) return x.filed;
  }
  for (const x of Object.values(a)) if (x && isDay(x.filed) && (!end || x.end === end)) return x.filed;
  return null;
}
/**
 * Naechster Termin aus der Projektion eines Titels (keine Rohdaten, kein Abruf).
 * Jahresbericht: Meldedatum des letzten Jahresberichts + 1 Jahr (so oft, bis es nach today liegt).
 * Zwischenbericht: nur wenn der Titel Quartale meldet (latestQuarter nach latestAnnual) und das naechste Quartal nicht
 * das Geschaeftsjahresende ist: Quartalsende + 45 Tage. Es gilt der fruehere Termin nach today.
 */
export function estimate(rec, today) {
  const f = rec && rec.fetch;
  if (!f || !isDay(f.latestAnnual)) return null;
  const la = f.latestAnnual, lq = isDay(f.latestQuarter) ? f.latestQuarter : null, filed = annualFiled(rec);
  const out = [];
  if (filed && filed >= la) {
    let d = filed, fyEnd = la, n = 0;
    do { d = addMonths(d, 12); fyEnd = addMonths(fyEnd, 12); n++; } while (d <= today && n < 4);
    if (d > today) out.push({ date: d, period: "GJ " + fyEnd.slice(0, 4), kind: "ANNUAL" });
  }
  if (lq && lq >= la) {
    /* Quartalsmelder: naechstes Quartalsende nach dem letzten gemeldeten (Wochen-Kalender wie 27.09. oder 03.07. zaehlen als
       Monatsende, Toleranz 10 Tage). Faellt es auf das Geschaeftsjahresende, gilt der Jahrestermin oben. */
    const near = (x, y) => Math.abs(Date.parse(x) - Date.parse(y)) <= 10 * 864e5;
    let q = addMonths(lq, 3), n = 0;
    while (addDays(q, RULES.interimLagDays) <= today && n < 4) { q = addMonths(q, 3); n++; }
    let fyEnd = la;
    while (fyEnd < q && !near(fyEnd, q)) fyEnd = addMonths(fyEnd, 12);
    if (!near(fyEnd, q)) {
      const nq = Math.min(3, Math.max(1, Math.round((Date.parse(q) - Date.parse(addMonths(fyEnd, -12))) / (864e5 * 91.3))));
      out.push({ date: addDays(q, RULES.interimLagDays), period: "Q" + nq + " " + fyEnd.slice(0, 4), kind: "INTERIM" });
    }
  }
  if (!out.length) return null;
  out.sort((a, b) => a.date.localeCompare(b.date));
  return { date: out[0].date, period: out[0].period, status: "ESTIMATE", source: "ESTIMATE_FROM_REPORTS" };
}

/* -------------------------------------------------------------- Fiscal-Kalender: Abbildung ohne Rohdaten */
const STATUS = Object.freeze({ confirmed: "CONFIRMED", estimated: "PROVIDER_ESTIMATE", projected: "PROVIDER_ESTIMATE" });
/** Eine Kalenderzeile -> {companyKey, isin, date, period, status} oder null (vergangen, gemeldet, ohne Datum). */
export function eventOf(row, today) {
  if (!row || typeof row !== "object") return null;
  const date = String(row.eventDate || row.reportDate || "").slice(0, 10);
  if (!isDay(date) || date < today) return null;
  const st = STATUS[String(row.eventStatus || "").toLowerCase()];
  if (!st) return null; // reported oder unbekannt
  const fy = Number(row.fiscalYear), fq = Number(row.fiscalQuarter);
  const pt = String(row.periodType || "").toLowerCase();
  /* Art: viertes Quartal oder Jahreszeitraum = Jahreszahlen (GJ), Halbjahr H1/H2, sonst Quartal. */
  const period = !(Number.isInteger(fy) && fy > 1990) ? null
    : /annual|year/.test(pt) || fq === 4 ? "GJ " + fy
    : /semi|half/.test(pt) ? "H" + (fq >= 3 ? 2 : 1) + " " + fy
    : fq >= 1 && fq <= 3 ? "Q" + fq + " " + fy : "GJ " + fy;
  const pl = row.primaryListing && typeof row.primaryListing === "object" ? row.primaryListing : {};
  return { companyKey: typeof row.companyKey === "string" ? row.companyKey : null, isin: typeof pl.isin === "string" ? pl.isin : null, date, period, status: st };
}

/** Katalog -> Nachschlagetabellen (companyKey, ISIN) -> securityId. */
export function catalogIndex(catalog, overrides) {
  const byKey = new Map(), byIsin = new Map(), meta = new Map();
  for (const sec of catalog.securities || []) {
    const k = companyKeyOf(sec, overrides);
    if (k) byKey.set(k, sec.securityId);
    /* Der Kalender fuehrt Madrid unter dem MIC (XMAD_SAN), die Abschluesse unter BME_SAN (Lauf 51099213190: 1 von 34
       spanischen Titeln zugeordnet). Darum zusaetzlich der Schluessel mit dem MIC des Katalogs. */
    const mic = sec.listings && sec.listings[0] && sec.listings[0].mic;
    if (k && /^[A-Z]{4}$/.test(String(mic)) && !k.startsWith(mic + "_")) byKey.set(mic + k.slice(k.indexOf("_")), sec.securityId);
    if (typeof sec.isin === "string") byIsin.set(sec.isin, sec.securityId);
    meta.set(sec.securityId, { country: countryOf(sec), ticker: sec.ticker });
  }
  return { byKey, byIsin, meta };
}
export function matchEvent(ev, idx) {
  if (!ev) return null;
  return (ev.companyKey && idx.byKey.get(ev.companyKey)) || (ev.isin && idx.byIsin.get(ev.isin)) || null;
}
const RANK = { CONFIRMED: 0, PROVIDER_ESTIMATE: 1, ESTIMATE: 2 };
/** Frueherer Termin gewinnt; am selben Tag der bestaetigte. */
function better(a, b) { if (!a) return b; if (!b) return a; return a.date < b.date ? a : b.date < a.date ? b : (RANK[a.status] <= RANK[b.status] ? a : b); }

/* -------------------------------------------------------------- Zusammenfuehren */
function loadFundamentals(root) {
  const dir = join(root, FUND_REL), map = new Map();
  if (!existsSync(dir)) return map;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".json") || f === "index.json") continue;
    try { const d = readJSON(join(dir, f)); if (d && d.securityId) map.set(d.securityId, d); } catch { /* defekt: keine Schaetzung */ }
  }
  return map;
}
export function loadPrevious(out) {
  if (!existsSync(out)) return null;
  try { const d = readJSON(out); return d && d.schema === SCHEMA ? d : null; } catch { return null; }
}

/**
 * Neuer Stand: je Katalog-Titel der fruehere von (Anbieter-Termin, bisheriger Anbieter-Termin, eigene Schaetzung),
 * Anbieter-Termine nur, wenn sie nach today liegen. providerEvents: Map securityId -> {date, period, status}.
 */
export function build({ catalog, fundamentals, previous, providerEvents = new Map(), today, generatedAt, run = null, fetchedCountries = [] }) {
  const securities = {}, counts = { securities: 0, withNext: 0, CONFIRMED: 0, PROVIDER_ESTIMATE: 0, ESTIMATE: 0, byCountry: {} };
  const prevSec = (previous && previous.securities) || {};
  for (const sec of catalog.securities || []) {
    const id = sec.securityId, country = countryOf(sec) || "XX";
    counts.securities++;
    const bc = counts.byCountry[country] || (counts.byCountry[country] = { securities: 0, withNext: 0, provider: 0, estimate: 0 });
    bc.securities++;
    let next = null;
    const fresh = providerEvents.get(id);
    if (fresh) next = { date: fresh.date, period: fresh.period, status: fresh.status, source: "FISCAL_AI", asOf: today };
    else {
      const p = prevSec[id];
      /* Alter Anbieter-Termin bleibt, solange er nicht vorbei ist - ausser das Land wurde gerade neu abgefragt und der Titel fehlte. */
      if (p && p.source === "FISCAL_AI" && isDay(p.date) && p.date >= today && !fetchedCountries.includes(country)) next = p;
    }
    const est = estimate(fundamentals.get(id), today);
    if (est && !next) next = est;
    if (!next) continue;
    securities[id] = Object.assign({ date: next.date, period: next.period || null, status: next.status, source: next.source }, next.asOf ? { asOf: next.asOf } : {});
    counts.withNext++; counts[next.status]++; bc.withNext++;
    if (next.source === "FISCAL_AI") bc.provider++; else bc.estimate++;
  }
  const months = Object.assign({}, (previous && previous.creditsByMonth) || {});
  if (run && run.credits) { const m = today.slice(0, 7); months[m] = (months[m] || 0) + run.credits; }
  return {
    schema: SCHEMA, generatedAt, asOf: today,
    source: { provider: "FISCAL_AI", via: "FIRECRAWL_ALEXANDRIA", capability: CAPABILITY, rightsRef: "core/rights/fiscal-display.json", producer: "scripts/firecrawl/europe-earnings-calendar.mjs" },
    note: "Naechster Termin fuer Geschaeftszahlen je europaeischem Titel: CONFIRMED (vom Anbieter bestaetigt), PROVIDER_ESTIMATE (vom Anbieter erwartet), ESTIMATE (eigene Schaetzung: Meldedatum des Vorjahres + 1 Jahr bzw. Quartalsende + 45 Tage). Nur Datum, Periode, Status und Quelle; keine Rohdaten des Anbieters.",
    counts, creditsByMonth: months, lastRun: run || (previous && previous.lastRun) || null,
    securities
  };
}

/* -------------------------------------------------------------- Abruf */
/** Laenderliste in Abrufreihenfolge (meiste Titel zuerst). */
export function countriesOf(catalog, only = null) {
  const n = new Map();
  for (const sec of catalog.securities || []) { const c = countryOf(sec); if (c) n.set(c, (n.get(c) || 0) + 1); }
  let list = [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map((x) => x[0]);
  if (only && only.length) list = list.filter((c) => only.includes(c));
  return list;
}

/**
 * call(options) -> Promise<{ body } | { error } | { skipped }>; ledger {used, budget, fatal, balance}.
 * Je Land Seite 1, 2, ... bis hasMore false. Landescode: zuerst ISO-2; liefert das erste Land 0 Treffer, einmal ISO-3.
 */
export async function fetchCalendar({ call, ledger, countries, from, to, idx, today, log = () => {} }) {
  const events = new Map(), perCountry = {}, fetched = [];
  let codeStyle = "alpha2";
  const canSpend = () => {
    if (ledger.fatal) return false;
    if (ledger.used + RULES.pageCredits > ledger.budget) return false;
    if (!(Number.isFinite(ledger.balance) && ledger.balance - ledger.used - RULES.pageCredits >= RULES.floor)) { ledger.floorStop = true; return false; }
    return true;
  };
  for (const c of countries) {
    const pc = perCountry[c] = { pages: 0, rows: 0, upcoming: 0, matched: 0, complete: false };
    let page = 1;
    for (;;) {
      if (!canSpend()) break;
      const code = codeStyle === "alpha3" ? (ALPHA3[c] || c) : c;
      const r = await call({ country: code, startDate: from, endDate: to, page, pageSize: RULES.pageSize });
      if (r.skipped) break;
      if (r.error) { pc.error = r.error.code || r.error.status || "ERROR"; break; }
      pc.pages++;
      const body = r.body || {}, rows = Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
      const meta = body.meta || {};
      if (page === 1 && rows.length === 0 && codeStyle === "alpha2" && fetched.length === 0 && ALPHA3[c]) { codeStyle = "alpha3"; pc.pages = 0; log(`${c}: 0 Zeilen mit ISO-2, versuche ISO-3`); continue; }
      pc.rows += rows.length;
      for (const row of rows) {
        const ev = eventOf(row, today);
        if (!ev) continue;
        pc.upcoming++;
        const id = matchEvent(ev, idx);
        if (!id) continue;
        pc.matched++;
        events.set(id, better(events.get(id), ev));
      }
      const more = meta.hasMore === true || (meta.hasMore === undefined && rows.length >= RULES.pageSize);
      if (!more) { pc.complete = true; break; }
      page++;
    }
    if (pc.pages > 0) fetched.push(c);
    log(`${c}: ${pc.pages} Seiten, ${pc.rows} Zeilen, ${pc.upcoming} kommend, ${pc.matched} im Katalog${pc.complete ? "" : " (unvollstaendig)"}, Credits ${ledger.used}`);
    if (ledger.fatal || ledger.floorStop) break;
  }
  return { events, perCountry, fetched: fetched.filter((c) => perCountry[c].complete), codeStyle };
}

/* -------------------------------------------------------------- Bericht (nur Zaehlungen) */
export function markdown(doc, res, ledger) {
  const L = ["# Quartalstermine Europa", ""];
  if (ledger) L.push(`Credits: ${ledger.used} von ${ledger.budget}; Guthaben vor dem Lauf ${Number.isFinite(ledger.balance) ? ledger.balance : "unbekannt"}, Untergrenze ${RULES.floor}${ledger.floorStop ? " (erreicht, Lauf beendet)" : ""}${ledger.fatal ? `, Abbruch ${ledger.fatal.code || ledger.fatal.status}` : ""}.`, "");
  if (res && res.perCountry) {
    L.push("| Land | Seiten | Zeilen | kommend | im Katalog | vollstaendig | Fehler |", "|---|---:|---:|---:|---:|---|---|");
    for (const [c, p] of Object.entries(res.perCountry)) L.push(`| ${c} | ${p.pages} | ${p.rows} | ${p.upcoming} | ${p.matched} | ${p.complete ? "ja" : "nein"} | ${p.error || "–"} |`);
    L.push("");
  }
  const k = doc.counts;
  L.push(`Titel ${k.securities}, mit naechstem Termin ${k.withNext} (${k.securities ? Math.round(k.withNext / k.securities * 100) : 0} %): bestaetigt ${k.CONFIRMED}, vom Anbieter erwartet ${k.PROVIDER_ESTIMATE}, eigene Schaetzung ${k.ESTIMATE}.`, "",
    "| Land | Titel | mit Termin | Anbieter | Schaetzung |", "|---|---:|---:|---:|---:|");
  for (const [c, b] of Object.entries(k.byCountry).sort((a, b) => b[1].securities - a[1].securities)) L.push(`| ${c} | ${b.securities} | ${b.withNext} | ${b.provider} | ${b.estimate} |`);
  return L.join("\n") + "\n";
}

/* -------------------------------------------------------------- Lauf */
function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }
const stable = (doc) => JSON.stringify(Object.assign({}, doc, { generatedAt: null, lastRun: null }));

async function main() {
  const root = resolve(arg("root", ROOT));
  const out = resolve(arg("out", join(root, OUT_REL)));
  const mode = arg("mode", "schaetzung");
  if (!["schaetzung", "abruf"].includes(mode)) throw new Error("--mode=schaetzung|abruf");
  checkRights(root);
  const rights = readJSON(join(root, "core/rights/fiscal-display.json"));
  if (mode === "abruf" && !(rights.dataPaths || []).includes("EARNINGS_CALENDAR")) throw new Error("RIGHTS_NOT_CONFIRMED: EARNINGS_CALENDAR fehlt in core/rights/fiscal-display.json");
  const today = arg("today", new Date().toISOString().slice(0, 10));
  const generatedAt = new Date().toISOString();
  const catalog = readJSON(join(root, "discover/data/europe/catalog.json"));
  const overrides = existsSync(join(root, KEYS_REL)) ? (readJSON(join(root, KEYS_REL)).keys || {}) : {};
  const previous = loadPrevious(out);
  const fundamentals = loadFundamentals(root);
  const only = arg("countries") ? arg("countries").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean) : null;
  const countries = countriesOf(catalog, only);
  const days = Number(arg("days", String(RULES.days)));
  const budget = Number(arg("budget", "450"));
  const monthlyCap = Number(arg("monthly-cap", String(RULES.monthlyCap)));
  if (mode === "abruf" && !(budget > 0 && budget <= RULES.budgetHardCap)) throw new Error(`--budget zwischen 1 und ${RULES.budgetHardCap}`);
  if (!(days >= 7 && days <= 200)) throw new Error("--days zwischen 7 und 200");
  const from = today, to = addDays(today, days);
  const spent = ((previous && previous.creditsByMonth) || {})[today.slice(0, 7)] || 0;
  const effBudget = Math.max(0, Math.min(budget, monthlyCap - spent));

  if (process.argv.includes("--dry-run")) {
    const doc = build({ catalog, fundamentals, previous, today, generatedAt });
    console.log(`Plan ${mode}: Laender ${countries.join(",")}; Fenster ${from} bis ${to}; Budget ${budget}, Monatsdeckel ${monthlyCap} (verbraucht ${spent}), wirksam ${mode === "abruf" ? effBudget : 0} Credits = hoechstens ${mode === "abruf" ? Math.floor(effBudget / RULES.pageCredits) : 0} Seiten; Guthaben-Untergrenze ${RULES.floor}.`);
    console.log(markdown(doc, null, null));
    return;
  }

  let res = null, ledger = null;
  if (mode === "abruf") {
    const key = process.env.FIRECRAWL_API_KEY;
    if (!key) throw new Error("FIRECRAWL_API_KEY fehlt");
    const { readBalance } = await import("./credit-balance.mjs");
    const bal = await fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) })
      .then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const balance = bal ? readBalance(bal).remaining : null;
    ledger = { budget: effBudget, used: 0, calls: 0, fatal: null, balance, floorStop: false, pauseMs: Number(process.env.FISCAL_PAUSE_MS || 1100) };
    if (!Number.isFinite(balance)) throw new Error("Guthaben nicht lesbar - kein Abruf");
    const { callFiscal } = await import("./fiscal-sample-test.mjs");
    const call = async (options) => {
      let r = await callFiscal(key, CAPABILITY, options, ledger);
      if (r.error && r.error.status === 429 && !ledger.fatal) { await new Promise((ok) => setTimeout(ok, 30000)); r = await callFiscal(key, CAPABILITY, options, ledger); }
      return r;
    };
    res = await fetchCalendar({ call, ledger, countries, from, to, idx: catalogIndex(catalog, overrides), today, log: (s) => console.log(s) });
  }
  const run = ledger ? { finishedAt: generatedAt, mode, countries: res.fetched, window: { from, to }, credits: ledger.used, pages: Object.values(res.perCountry).reduce((a, p) => a + p.pages, 0),
    fatal: ledger.fatal ? (ledger.fatal.code || ledger.fatal.status || "FATAL") : null, floorStop: ledger.floorStop } : null;
  const doc = build({ catalog, fundamentals, previous, providerEvents: res ? res.events : new Map(), today, generatedAt, run, fetchedCountries: res ? res.fetched : [] });
  if (!previous || stable(previous) !== stable(doc) || run) { mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, JSON.stringify(doc) + "\n"); }
  const md = markdown(doc, res, ledger);
  if (arg("report")) writeFileSync(resolve(arg("report")), md);
  console.log(md);
  if (ledger && ledger.fatal) process.exitCode = 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 300)); process.exit(1); });
