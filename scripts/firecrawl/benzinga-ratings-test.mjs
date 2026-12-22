#!/usr/bin/env node
/* Einmaliger Test: Benzinga-Analysten-Ratings ueber Firecrawl Alexandria (Owner-Freigabe 22.12.2026, alle Anbieter
 * im Firecrawl-Dashboard freigegeben). Frage: Wie vollstaendig, wie schnell, nur USA oder mehr, kommen Konsens-Kursziele?
 *
 * Bedingungen Benzinga Schedule C-1.1.0: Ratings nur im eingeloggten Produkt, kein KI-Training, keine Rohdaten sammeln
 * oder weitergeben. Repository, Logs und Artefakte sind oeffentlich. Deshalb bleiben die Antworten NUR im Speicher
 * dieses Laufs; ausgegeben werden ausschliesslich Zaehlungen und Kennzahlen (keine Kursziele, keine Namen von Banken
 * oder Analysten, keine Einzelmeldungen). Die Pruefung bekannter Aenderungen meldet nur ja/nein.
 *
 * Abrufe (je 30 Credits, Reihenfolge = Vorrang):
 *   A  calendar/ratings, tickers=NVDA,AAPL,TSLA, letzte 12 Monate (bei voller Seite eine Folgeseite)
 *   B  calendar/ratings, alle Titel, Meldungsdatum letzte 7 Tage (Breite)
 *   C  calendar/consensus-ratings, NVDA
 *   D  calendar/ratings, alle Titel, updated >= jetzt-7 Tage (Delta-Groesse fuer die Free-Tarif-Rechnung)
 *
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/benzinga-ratings-test.mjs --budget=120 [--dry-run]
 */
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const HARD_CAP = 150;
export const COST = 30;
const API = "https://api.firecrawl.dev/v2/scrape";
const FATAL = /THIRD_PARTY_DATA_TERMS_REQUIRED|paid_plan_required|unauthori[sz]ed|invalid.?api.?key|insufficient.?credits|payment.?required/i;
const FIELDS = "id,date,time,ticker,exchange,name,currency,action_pt,action_company,rating_current,pt_current,rating_prior,pt_prior,analyst,analyst_id,analyst_name,firm_id,importance,updated";
export const US_EXCHANGES = new Set(["NYSE", "NASDAQ", "AMEX", "NYSEARCA", "NYSEAMERICAN", "NYSEMKT", "ARCA", "BATS", "CBOE", "OTC", "OTCBB", "OTCMKTS", "PINK", "NMS", "NGS", "NCM", "NAS", "NYQ", "ASE"]);

/* Oeffentlich berichtete Rating-Aenderungen 2026 (Nachrichtenlage, Websuche 22.12.2026). Geprueft wird nur, ob eine
 * Meldung mit Ticker, Datum (+-4 Tage), Bank (Teilwort) und Aktionsart vorhanden ist. */
export const KNOWN = Object.freeze([
  { id: "K1", ticker: "AAPL", date: "2026-01-30", firm: /maxim/i, action: /upgrade/i, what: "Maxim Group stuft hoch auf Buy" },
  { id: "K2", ticker: "AAPL", date: "2026-04-17", firm: /bnp/i, action: /upgrade/i, what: "BNP Paribas stuft hoch auf Outperform" },
  { id: "K3", ticker: "AAPL", date: "2026-01-05", firm: /raymond/i, action: /downgrade/i, what: "Raymond James stuft ab auf Market Perform" },
  { id: "K4", ticker: "TSLA", date: "2026-04-14", firm: /ubs/i, action: /upgrade/i, what: "UBS stuft hoch von Sell auf Neutral" },
  { id: "K5", ticker: "TSLA", date: "2026-04-23", firm: /dz/i, action: /upgrade/i, what: "DZ Bank stuft hoch von Sell auf Hold" },
  { id: "K6", ticker: "NVDA", date: "2026-02-26", firm: /j\.?\s?p\.?\s?morgan/i, action: /raise|maintain/i, what: "JPMorgan hebt Kursziel (Overweight bleibt)" },
]);

const dayMs = 864e5;
const isStr = (x) => typeof x === "string" && x.trim() !== "";
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Liste der Ratings aus einer Alexandria-Antwort (verschiedene Huellen). */
export function ratingsOf(json) {
  const d = json?.data?.alexandria?.[0]?.data ?? json?.alexandria?.[0]?.data ?? json?.data ?? json;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.ratings)) return d.ratings;
  return [];
}

/** Abstand New York zu UTC in Minuten fuer einen Kalendertag (Sommerzeit beachtet). */
export function nyOffsetMinutes(dateStr) {
  const t = Date.parse(dateStr + "T12:00:00Z");
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((local - t) / 60000);
}

/** Verzoegerung in Stunden: updated (Unix) minus Meldungszeit (date+time, New York). null, wenn nicht bestimmbar. */
export function lagHours(r) {
  if (!isStr(r?.date) || !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return null;
  const upd = Number(r.updated); if (!(upd > 0)) return null;
  const time = isStr(r.time) && /^\d{2}:\d{2}(:\d{2})?$/.test(r.time) ? (r.time.length === 5 ? r.time + ":00" : r.time) : "00:00:00";
  const utc = Date.parse(`${r.date}T${time}Z`) - nyOffsetMinutes(r.date) * 60000;
  return (upd * 1000 - utc) / 3600000;
}

function quantiles(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return { n: s.length, p10: q(0.1), median: q(0.5), p90: q(0.9), max: s.at(-1) };
}
const tally = (xs) => Object.fromEntries([...xs.reduce((m, x) => m.set(x, (m.get(x) || 0) + 1), new Map())].sort((a, b) => b[1] - a[1]));

/** Kennzahlen einer Ratingliste, ohne Einzelwerte, Namen oder Kursziele. */
export function summarize(list) {
  const rows = Array.isArray(list) ? list : [];
  const dates = rows.map((r) => r.date).filter(isStr).sort();
  const firms = new Set(rows.map((r) => r.firm_id || r.analyst).filter(isStr));
  const analysts = new Set(rows.map((r) => r.analyst_id || r.analyst_name).filter(isStr));
  const tickers = new Set(rows.map((r) => r.ticker).filter(isStr));
  const ex = rows.map((r) => (isStr(r.exchange) ? r.exchange.trim().toUpperCase() : "(leer)"));
  const nonUs = ex.filter((e) => e !== "(leer)" && !US_EXCHANGES.has(e)).length;
  const lags = rows.map(lagHours).filter((x) => x !== null && Number.isFinite(x));
  const withPt = rows.filter((r) => isStr(String(r.pt_current ?? "")) && Number.isFinite(Number(r.pt_current)) && Number(r.pt_current) > 0).length;
  return {
    count: rows.length, tickers: tickers.size, firstDate: dates[0] || null, lastDate: dates.at(-1) || null,
    firms: firms.size, analysts: analysts.size, shareWithTarget: rows.length ? withPt / rows.length : null,
    actionCompany: tally(rows.map((r) => (isStr(r.action_company) ? r.action_company : "(leer)"))),
    actionPt: tally(rows.map((r) => (isStr(r.action_pt) ? r.action_pt : "(leer)"))),
    exchanges: tally(ex), shareNonUs: rows.length ? nonUs / rows.length : null,
    currencies: tally(rows.map((r) => (isStr(r.currency) ? r.currency : "(leer)"))),
    lagHours: quantiles(lags), lagOver24h: lags.filter((x) => x > 24).length, lagNegative: lags.filter((x) => x < -1).length,
    fields: [...new Set(rows.flatMap((r) => Object.keys(r || {})))].sort(),
  };
}

/** Zaehlung je Ticker (Meldungen, Banken, Analysten, Anteil mit Kursziel). */
export function perTicker(list, tickers) {
  return Object.fromEntries(tickers.map((t) => { const s = summarize(list.filter((r) => r.ticker === t)); return [t, { count: s.count, firstDate: s.firstDate, lastDate: s.lastDate, firms: s.firms, analysts: s.analysts, shareWithTarget: s.shareWithTarget }]; }));
}

/** Bekannte Aenderungen: nur ja/nein je Eintrag. */
export function checkKnown(list, known = KNOWN) {
  return known.map((k) => {
    const t0 = Date.parse(k.date + "T00:00:00Z");
    const hit = list.some((r) => r.ticker === k.ticker && isStr(r.date) && Math.abs(Date.parse(r.date + "T00:00:00Z") - t0) <= 4 * dayMs
      && k.firm.test(String(r.analyst ?? "")) && k.action.test(`${r.action_company ?? ""} ${r.action_pt ?? ""}`));
    return { id: k.id, ticker: k.ticker, date: k.date, what: k.what, found: hit };
  });
}

/** Konsens-Antwort beschreiben: Feldnamen, ob ein Kursziel dabei ist, Zahl der Einstufungen (Summe). */
export function describeConsensus(json) {
  const d = json?.data?.alexandria?.[0]?.data ?? json?.alexandria?.[0]?.data ?? json?.data ?? json ?? {};
  const agg = d?.aggregate_ratings ?? d?.consensus ?? (Array.isArray(d) ? d[0] : d) ?? {};
  const keys = [...new Set([...Object.keys(d || {}), ...Object.keys(agg || {})])].sort();
  const ptKeys = keys.filter((k) => /price_target|pt_|target/i.test(k));
  const ptPresent = ptKeys.some((k) => { const v = agg?.[k] ?? d?.[k]; return v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)); });
  const buckets = ["strong_buy", "buy", "hold", "sell", "strong-sell", "strong_sell"];
  const total = buckets.reduce((s, k) => s + (Number.isFinite(Number(agg?.[k])) ? Number(agg[k]) : 0), 0);
  return { keys, priceTargetKeys: ptKeys, priceTargetPresent: ptPresent, ratingsTotal: total, sourceUrlPresent: isStr(d?.source_url) };
}

/** Plan der Abrufe (ohne Netz). */
export function plan(now = new Date(), only = null) {
  const today = ymd(now.getTime());
  // B2: Folgeseite von B (nach Lauf 51073750844 war B mit 998 Meldungen fast voll) - misst, ob eine Woche mehr als eine Seite braucht.
  if (only === "B2") return [{ id: "B2", label: "alle Titel · Meldungsdatum 7 Tage · Seite 2", capability: "calendar/ratings", options: { fields: FIELDS, pagesize: 1000, page: 1, "parameters[date_from]": ymd(now.getTime() - 7 * dayMs), "parameters[date_to]": today } }];
  return [
    { id: "A", label: "NVDA, AAPL, TSLA · 12 Monate", capability: "calendar/ratings", options: { fields: FIELDS, pagesize: 1000, page: 0, "parameters[tickers]": "NVDA,AAPL,TSLA", "parameters[date_from]": ymd(now.getTime() - 365 * dayMs), "parameters[date_to]": today } },
    { id: "B", label: "alle Titel · Meldungsdatum 7 Tage", capability: "calendar/ratings", options: { fields: FIELDS, pagesize: 1000, page: 0, "parameters[date_from]": ymd(now.getTime() - 7 * dayMs), "parameters[date_to]": today } },
    { id: "C", label: "Konsens NVDA", capability: "calendar/consensus-ratings", options: { "parameters[tickers]": "NVDA", aggregate_type: "number" } },
    { id: "D", label: "alle Titel · updated letzte 7 Tage (Delta)", capability: "calendar/ratings", options: { fields: FIELDS, pagesize: 1000, page: 0, "parameters[updated]": Math.floor((now.getTime() - 7 * dayMs) / 1000) } },
  ];
}

function errorOf(status, json) {
  const r = json?.data?.alexandria?.[0] ?? json?.alexandria?.[0];
  const e = r?.error ?? json?.error ?? (json?.success === false ? json?.message ?? "success=false" : null);
  const code = r?.code ?? json?.code ?? (typeof e === "object" ? e?.code : null);
  if (status >= 400 || e) return { status, code: code ?? null, message: String(typeof e === "object" ? e?.message ?? "" : e ?? `HTTP ${status}`).slice(0, 160) };
  return null;
}

export async function callBenzinga(key, capability, options, ledger, fetchImpl = fetch) {
  if (ledger.used + COST > ledger.budget) return { skipped: "BUDGET" };
  ledger.used += COST; ledger.calls++;
  if (ledger.pauseMs) await new Promise((r) => setTimeout(r, ledger.pauseMs));
  let res, json;
  try {
    res = await fetchImpl(API, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ alexandria: { provider: "benzinga", capability, options } }), signal: AbortSignal.timeout(90000) });
    json = await res.json().catch(() => null);
  } catch (e) { return { error: { status: 0, code: "NETWORK", message: String(e?.message || e).slice(0, 120) } }; }
  const reported = Number(json?.creditsCost ?? json?.data?.creditsCost ?? json?.data?.alexandria?.[0]?.creditsCost);
  if (Number.isFinite(reported)) ledger.reported = (ledger.reported || 0) + reported;
  const err = errorOf(res.status, json);
  if (err) { if (FATAL.test(`${err.code} ${err.message}`) || res.status === 401 || res.status === 402) ledger.fatal = err; return { error: err }; }
  return { json };
}

const pct = (x) => (x === null || x === undefined ? "–" : (x * 100).toFixed(0) + " %");
const h = (x) => (x === null || x === undefined ? "–" : x.toFixed(1) + " h");
const top = (o, n = 8) => Object.entries(o || {}).slice(0, n).map(([k, v]) => `${k} ${v}`).join(", ") || "–";

export function markdown(r) {
  const L = [`# Benzinga-Ratings-Test (Firecrawl Alexandria), ${r.now}`, "",
    `Credits: ${r.ledger.used} von ${r.ledger.budget} (Listenpreis 30 je Abruf, ${r.ledger.calls} Abrufe${r.ledger.reported !== undefined ? `, laut Antwort ${r.ledger.reported}` : ""}).`,
    r.ledger.fatal ? `**Abbruch:** ${r.ledger.fatal.code || ""} ${r.ledger.fatal.message}` : "",
    "Nur Zaehlungen und Kennzahlen. Keine Rohdaten, keine Kursziele, keine Namen (Benzinga Schedule C-1.1.0, oeffentliches Repository).", ""];
  for (const s of r.steps) {
    L.push(`## ${s.id} · ${s.label}`);
    if (s.skipped) { L.push(`uebersprungen (${s.skipped})`, ""); continue; }
    if (s.error) { L.push(`Fehler ${s.error.status} ${s.error.code || ""} ${s.error.message}`, ""); continue; }
    if (s.consensus) {
      const c = s.consensus;
      L.push(`Felder: ${c.keys.join(", ") || "–"}`, `Konsens-Kursziel geliefert: ${c.priceTargetPresent ? "ja" : "nein"} (Felder: ${c.priceTargetKeys.join(", ") || "keine"})`, `Einstufungen gesamt: ${c.ratingsTotal} · Quellen-Link vorhanden: ${c.sourceUrlPresent ? "ja" : "nein"}`, "");
      continue;
    }
    const m = s.summary;
    L.push(`Meldungen ${m.count}${s.pages > 1 ? ` (${s.pages} Seiten)` : ""}${s.saturated ? " · SEITE VOLL (weitere Meldungen nicht abgerufen)" : ""} · Titel ${m.tickers} · Zeitraum ${m.firstDate ?? "–"} bis ${m.lastDate ?? "–"}`,
      `Banken ${m.firms} · Analysten ${m.analysts} · mit Kursziel ${pct(m.shareWithTarget)}`,
      `Aktionsart (action_company): ${top(m.actionCompany, 12)}`, `Kursziel-Aktion (action_pt): ${top(m.actionPt, 8)}`,
      `Boersen: ${top(m.exchanges, 10)} · ausserhalb US-Boersen ${pct(m.shareNonUs)} · Waehrungen: ${top(m.currencies, 6)}`,
      `Verzoegerung updated minus Meldungszeit: Median ${h(m.lagHours?.median)}, 10 % ${h(m.lagHours?.p10)}, 90 % ${h(m.lagHours?.p90)}, max ${h(m.lagHours?.max)} · ueber 24 h ${m.lagOver24h} · negativ ${m.lagNegative}`,
      `Felder: ${m.fields.join(", ")}`);
    if (s.perTicker) { L.push("", "| Titel | Meldungen | von | bis | Banken | Analysten | mit Kursziel |", "|---|---:|---|---|---:|---:|---:|");
      for (const [t, x] of Object.entries(s.perTicker)) L.push(`| ${t} | ${x.count} | ${x.firstDate ?? "–"} | ${x.lastDate ?? "–"} | ${x.firms} | ${x.analysts} | ${pct(x.shareWithTarget)} |`); }
    if (s.known) { L.push("", "| Bekannte Aenderung | Titel | Datum | vorhanden |", "|---|---|---|---|"); for (const k of s.known) L.push(`| ${k.id} ${k.what} | ${k.ticker} | ${k.date} | ${k.found ? "ja" : "nein"} |`);
      L.push("", `Gefunden: ${s.known.filter((k) => k.found).length} von ${s.known.length}.`); }
    if (s.revisions !== undefined) L.push(`Davon Meldungsdatum aelter als 7 Tage (nachtraeglich geaendert): ${s.revisions}`);
    L.push("");
  }
  return L.filter((x) => x !== null).join("\n") + "\n";
}

export async function run({ key, budget, now = new Date(), fetchImpl = fetch, pauseMs = 6500, only = null }) {
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs };
  const steps = [];
  for (const p of plan(now, only)) {
    if (ledger.fatal) { steps.push({ ...p, skipped: "ABBRUCH" }); continue; }
    const r = await callBenzinga(key, p.capability, p.options, ledger, fetchImpl);
    if (r.skipped || r.error) { steps.push({ id: p.id, label: p.label, skipped: r.skipped, error: r.error }); continue; }
    if (p.capability === "calendar/consensus-ratings") { steps.push({ id: p.id, label: p.label, consensus: describeConsensus(r.json) }); continue; }
    let list = ratingsOf(r.json), pages = 1;
    // A: eine Folgeseite, wenn die erste voll ist und das Budget reicht (B und C behalten Vorrang nur bis zum Deckel).
    if (p.id === "A" && list.length >= 1000 && ledger.used + 4 * COST <= ledger.budget) {
      const r2 = await callBenzinga(key, p.capability, { ...p.options, page: 1 }, ledger, fetchImpl);
      if (r2.json) { list = list.concat(ratingsOf(r2.json)); pages = 2; }
    }
    const step = { id: p.id, label: p.label, pages, saturated: list.length >= 990 * pages, summary: summarize(list) };
    if (p.id === "A") { step.perTicker = perTicker(list, ["NVDA", "AAPL", "TSLA"]); step.known = checkKnown(list); }
    if (p.id === "D") { const cut = ymd(now.getTime() - 7 * dayMs); step.revisions = list.filter((x) => isStr(x.date) && x.date < cut).length; }
    steps.push(step);
    list = null; // Antwort verwerfen
  }
  return { now: now.toISOString(), ledger, steps };
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const budget = Number(arg("budget", "120"));
  if (!(budget >= COST && budget <= HARD_CAP)) throw Error(`--budget zwischen ${COST} und ${HARD_CAP}`);
  const only = arg("nur", null);
  const steps = plan(new Date(), only);
  if (process.argv.includes("--dry-run")) {
    const lines = ["# Benzinga-Ratings-Test: Plan (dry run, kein Abruf)", "", `Budget ${budget} Credits, harter Deckel ${HARD_CAP}.`, "",
      ...steps.map((s) => `- ${s.id} ${s.label}: ${s.capability}, 30 Credits${s.id === "A" ? " (+30, falls die erste Seite mit 1.000 Meldungen voll ist)" : ""}`),
      "", `Geplant: ${Math.min(budget, steps.length * COST)} Credits. Bekannte Aenderungen zur Pruefung: ${KNOWN.length}.`];
    console.log(lines.join("\n"));
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
    return;
  }
  const key = process.env.FIRECRAWL_API_KEY; if (!key) throw Error("FIRECRAWL_API_KEY fehlt");
  const report = await run({ key, budget, only, pauseMs: Number(arg("pause-ms", "6500")) });
  const md = markdown(report);
  console.log(md);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
  if (report.ledger.fatal) process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
