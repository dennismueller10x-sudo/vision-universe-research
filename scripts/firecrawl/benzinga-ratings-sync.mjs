#!/usr/bin/env node
/* Abgleich der Benzinga-Analysten-Ratings (Firecrawl Alexandria) in die geschuetzte Ablage (Owner-Freigabe 22.12.2026).
 *
 * Benzinga Schedule C-1.1.0: Ratings nur im eingeloggten Produkt, keine Rohdaten sammeln oder weitergeben, kein
 * KI-Training. Repository, Logs und Artefakte sind oeffentlich. Deshalb gehen die Antworten NUR an den Konto-Worker
 * (POST /v1/internal/analysts/ingest -> Supabase analyst_ratings, gesperrt fuer Browser); ausgegeben werden nur Zahlen.
 *
 * Modi (je Abruf 30 Credits, hoechstens 1.000 Meldungen):
 *   delta  Meldungen mit updated >= Zeiger (juengster vollstaendiger Lauf, sonst jetzt - 7 Tage). Monatsdeckel hart
 *          180 Credits (analyst_sync_log, kind delta). Der Zeiger rueckt nur vor, wenn der Lauf vollstaendig war.
 *   fill   Einmalbefuellung: eine Abfrage date_from..date_to (Vorgabe 365 Tage), seitenweise ab --start-page.
 *          Deckel --budget (hoechstens 2.700 gesamt ueber alle Fill-Laeufe). Vollstaendig: Delta-Zeiger = Start des Laufs.
 *   coverage  ohne Credits: wie viele US-Titel des Universums (technical/data/screener-v1.json ohne rg=EU) haben in
 *          12 Monaten mindestens ein Rating; nur die Zahl.
 * Gespeichert werden nur Felder der Anzeige und nur US-Boersen.
 *
 *   FIRECRAWL_API_KEY=... VU_ANALYSTS_INGEST_KEY=... node scripts/firecrawl/benzinga-ratings-sync.mjs --mode=delta [--budget=60] [--dry-run]
 */
import { appendFileSync, readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const COST = 30;
export const DELTA_MONTHLY_CAP = 180;
export const FILL_TOTAL_CAP = 2700;
export const PAGE = 1000;
export const FULL_PAGE = 950; // Benzinga liefert volle Seiten mit knapp unter 1.000 (Lauf 51073750844: 998)
const FIRECRAWL = "https://api.firecrawl.dev/v2/scrape";
export const API_ORIGIN = "https://konto.visionuniverse.de";
const FIELDS = "id,date,time,ticker,exchange,currency,action_pt,action_company,rating_current,pt_current,rating_prior,pt_prior,analyst,firm_id,updated";
const FATAL = /THIRD_PARTY_DATA_TERMS_REQUIRED|paid_plan_required|unauthori[sz]ed|invalid.?api.?key|insufficient.?credits|payment.?required/i;
/* US-Plaetze aus dem Boersenregister (core/exchanges.js, Test EX-2); Benzinga schreibt NYSE Arca/American ohne Leerzeichen. */
const EX = createRequire(import.meta.url)("../../core/exchanges.js");
export const isUsExchange = (x) => { const v = String(x).replace(/^NYSE(?=ARCA$|AMERICAN$|MKT$)/, "NYSE "); return EX.isRegular(v) || EX.isOtc(v); };
const TICKER = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;
const s = (x, n) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : null);

/** Benzinga-Meldung -> Zeile der Ablage (nur Anzeige-Felder, nur US-Boersen). null = verwerfen. */
export function toRow(r) {
  const ticker = s(r?.ticker, 12)?.toUpperCase().replace(/\./g, "-");
  const ex = s(r?.exchange, 16)?.toUpperCase();
  if (!ticker || !TICKER.test(ticker) || !/^\d{4}-\d{2}-\d{2}$/.test(String(r?.date || "")) || !s(String(r?.id ?? ""), 64)) return null;
  if (ex && !isUsExchange(ex)) return null;
  const id = String(r.id).replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  if (!id) return null;
  return { id, ticker, exchange: ex, date: r.date, time: /^\d{2}:\d{2}(:\d{2})?$/.test(String(r.time || "")) ? r.time : null,
    firm: s(r.analyst, 120), firm_id: s(String(r.firm_id ?? ""), 64), action_company: s(r.action_company, 40), action_pt: s(r.action_pt, 40),
    rating_prior: s(r.rating_prior, 40), rating_current: s(r.rating_current, 40), pt_prior: s(String(r.pt_prior ?? ""), 20), pt_current: s(String(r.pt_current ?? ""), 20),
    currency: /^[A-Za-z]{3}$/.test(String(r.currency || "")) ? String(r.currency).toUpperCase() : null, updated: Number.isFinite(Number(r.updated)) ? Math.trunc(Number(r.updated)) : 0 };
}

export function ratingsOf(json) {
  const d = json?.data?.alexandria?.[0]?.data ?? json?.alexandria?.[0]?.data ?? json?.data ?? json;
  return Array.isArray(d) ? d : Array.isArray(d?.ratings) ? d.ratings : [];
}

/** Budget eines Laufs aus Deckeln und Zustand. */
export function allowance(mode, budget, state) {
  if (mode === "delta") return Math.max(0, Math.min(budget, DELTA_MONTHLY_CAP - Number(state?.monthDelta || 0)));
  if (mode === "fill") return Math.max(0, Math.min(budget, FILL_TOTAL_CAP - Number(state?.fillTotal || 0)));
  return 0;
}

export function deltaSince(state, now = Date.now()) {
  const max = Number(state?.maxUpdated);
  return Number.isFinite(max) && max > 0 ? max - 3600 : Math.floor(now / 1000) - 7 * 86400; // eine Stunde Ueberlappung
}

function errorOf(status, json) {
  const r = json?.data?.alexandria?.[0] ?? json?.alexandria?.[0];
  const e = r?.error ?? json?.error ?? (json?.success === false ? json?.message ?? "success=false" : null);
  if (status >= 400 || e) return { status, code: r?.code ?? json?.code ?? null, message: String(typeof e === "object" ? e?.message ?? "" : e ?? `HTTP ${status}`).slice(0, 160) };
  return null;
}

/** Ein Lauf. io: {firecrawl(options) -> json, ops(method, path, body) -> json}. Gibt nur Zahlen zurueck. */
export async function run({ mode, budget, io, now = Date.now(), from = null, to = null, startPage = 0, pauseMs = 6500, log = () => {} }) {
  const state = await io.ops("GET", "/v1/internal/analysts/state");
  const allowed = allowance(mode, budget, state);
  const rep = { mode, budgetRequested: budget, allowed, monthDeltaBefore: Number(state?.monthDelta || 0), fillTotalBefore: Number(state?.fillTotal || 0),
    calls: 0, credits: 0, received: 0, stored: 0, dropped: 0, pages: 0, complete: false, fatal: null, maxUpdated: null };
  const today = new Date(now).toISOString().slice(0, 10);
  const base = mode === "delta"
    ? { "parameters[updated]": deltaSince(state, now) }
    : { "parameters[date_from]": from || new Date(now - 365 * 86400000).toISOString().slice(0, 10), "parameters[date_to]": to || today };
  if (mode === "delta") rep.since = base["parameters[updated]"];
  else { rep.from = base["parameters[date_from]"]; rep.to = base["parameters[date_to]"]; }
  let page = mode === "fill" ? startPage : 0, maxUpd = 0;
  while (rep.credits + COST <= allowed) {
    if (rep.calls && pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
    rep.calls++; rep.credits += COST;
    const { status, json } = await io.firecrawl({ fields: FIELDS, pagesize: PAGE, page, ...base });
    const err = errorOf(status, json);
    // Credits vor allem anderen verbuchen (auch bei Fehlern berechnet Firecrawl unter Umstaenden).
    if (err) {
      await io.ops("POST", "/v1/internal/analysts/record", { kind: mode, credits: COST, rows: 0, maxUpdated: null });
      rep.fatal = `${err.status} ${err.code || ""} ${FATAL.test(err.message) ? "(Abbruch)" : ""}`.trim(); break;
    }
    const list = ratingsOf(json);
    const rows = list.map(toRow).filter(Boolean);
    rep.received += list.length; rep.dropped += list.length - rows.length; rep.pages++;
    for (const r of rows) if (r.updated > maxUpd) maxUpd = r.updated;
    if (rows.length) { const st = await io.ops("POST", "/v1/internal/analysts/ingest", { rows }); rep.stored += Number(st?.stored || 0); }
    const last = list.length < FULL_PAGE;
    // Delta: Zeiger nur bei vollstaendigem Lauf (sonst fehlten beim naechsten Mal Meldungen dazwischen).
    await io.ops("POST", "/v1/internal/analysts/record", { kind: mode, credits: COST, rows: rows.length, maxUpdated: !last ? null : mode === "delta" ? (maxUpd || null) : Math.floor(now / 1000) });
    log(`Seite ${page}: ${list.length} Meldungen, ${rows.length} uebernommen`);
    if (last) { rep.complete = true; break; }
    page++;
  }
  rep.nextPage = mode === "fill" && !rep.complete ? page : null;
  if (mode === "delta" && rep.complete && maxUpd) rep.maxUpdated = maxUpd;
  return rep;
}

export function universeTickers(root = ROOT) {
  const d = JSON.parse(readFileSync(join(root, "technical/data/screener-v1.json"), "utf8"));
  const sy = d.cols.s, rg = d.cols.rg;
  return sy.filter((t, i) => rg[i] !== "EU" && TICKER.test(t));
}

export function markdown(rep) {
  const L = [`# Benzinga-Abgleich (${rep.mode})`, "",
    `Credits: ${rep.credits} (erlaubt ${rep.allowed}; Delta im Monat vorher ${rep.monthDeltaBefore} von ${DELTA_MONTHLY_CAP}, Fill gesamt vorher ${rep.fillTotalBefore} von ${FILL_TOTAL_CAP}).`,
    `Abrufe ${rep.calls} · Seiten ${rep.pages} · Meldungen ${rep.received} · gespeichert ${rep.stored} · verworfen (nicht US/ungueltig) ${rep.dropped}`,
    rep.since ? `Zeiger updated ab ${new Date(rep.since * 1000).toISOString()} · vollstaendig: ${rep.complete ? "ja" : "NEIN (Zeiger bleibt)"}` : `Zeitraum ${rep.from} bis ${rep.to} · vollstaendig: ${rep.complete ? "ja" : `nein, weiter mit Seite ${rep.nextPage}`}`,
    rep.fatal ? `**Fehler:** ${rep.fatal}` : "",
    "", "Nur Zahlen. Keine Rohdaten (Benzinga Schedule C-1.1.0, oeffentliches Repository)."];
  return L.filter((x) => x !== "").join("\n") + "\n";
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const mode = arg("mode", "delta"), dry = process.argv.includes("--dry-run");
  if (!["delta", "fill", "coverage"].includes(mode)) throw Error("--mode=delta|fill|coverage");
  const budget = Number(arg("budget", mode === "fill" ? "900" : "60"));
  if (mode !== "coverage" && !(budget >= COST && budget <= (mode === "fill" ? FILL_TOTAL_CAP : DELTA_MONTHLY_CAP))) throw Error("--budget ausserhalb der Deckel");
  const out = (t) => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, t + "\n"); };
  const universe = universeTickers();
  if (dry) {
    out([`# Benzinga-Abgleich: Plan (${mode}, kein Abruf)`, "", mode === "coverage" ? `US-Titel im Universum: ${universe.length}` :
      `Budget ${budget} Credits (Deckel: Delta ${DELTA_MONTHLY_CAP} im Monat, Fill ${FILL_TOTAL_CAP} gesamt). Hoechstens ${Math.floor(budget / COST)} Abrufe.`].join("\n"));
    return;
  }
  const rawKey = String(process.env.VU_ANALYSTS_INGEST_KEY || ""), opsKey = rawKey.trim(); if (!opsKey) throw Error("VU_ANALYSTS_INGEST_KEY fehlt");
  /* Nur ein Urteil, nie der Wert: ein Zeilenumbruch am Ende des Secrets machte Worker und Lauf ungleich (401, 23.12.2026). */
  if (rawKey !== opsKey) console.log("Hinweis: VU_ANALYSTS_INGEST_KEY hat Leerzeichen oder Zeilenumbruch am Rand (wird ignoriert)");
  const origin = process.env.VU_ACCOUNT_API_ORIGIN || API_ORIGIN;
  const io = {
    ops: async (method, path, body) => {
      const res = await fetch(origin + path, { method, headers: { Authorization: `Bearer ${opsKey}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60000) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw Error(`Konto-API ${path}: HTTP ${res.status} ${json?.state || ""}`);
      return json;
    },
    firecrawl: async (options) => {
      const res = await fetch(FIRECRAWL, { method: "POST", headers: { Authorization: `Bearer ${process.env.FIRECRAWL_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ alexandria: { provider: "benzinga", capability: "calendar/ratings", options } }), signal: AbortSignal.timeout(120000) });
      return { status: res.status, json: await res.json().catch(() => null) };
    },
  };
  if (mode === "coverage") {
    const r = await io.ops("POST", "/v1/internal/analysts/coverage", { tickers: universe });
    out(`US-Titel im Universum mit mindestens 1 Rating in 12 Monaten: ${r.covered} von ${r.requested}`);
    return;
  }
  if (!process.env.FIRECRAWL_API_KEY) throw Error("FIRECRAWL_API_KEY fehlt");
  const rep = await run({ mode, budget, io, from: arg("from", null), to: arg("to", null), startPage: Number(arg("start-page", "0")), log: (t) => console.log(t) });
  out(markdown(rep));
  if (mode === "fill" && rep.complete) {
    const r = await io.ops("POST", "/v1/internal/analysts/coverage", { tickers: universe });
    out(`US-Titel im Universum mit mindestens 1 Rating in 12 Monaten: ${r.covered} von ${r.requested}`);
  }
  if (rep.fatal) process.exit(2);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
