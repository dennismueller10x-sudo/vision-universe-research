#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — probe-tiingo-24x5.mjs

   Interner Messlauf (Steuerung 08.12.2026, Live-Kurse rund um die Uhr): Liefert der Tiingo-Feed
   "24x5 Consolidated Real-time" (REST /tiingo/equity/intraday, WebSocket wss://api.tiingo.com/equity/intraday)
   ausserhalb der Hauptsitzung frische Kurse - vorboerslich, nachboerslich und im Nachthandel (20:00-03:59 ET)?
   Zum Vergleich der bisherige IEX-Feed (/iex).

   Je Runde und Ticker:
     rest24     GET /tiingo/equity/intraday/<t>     Felder, Zeitstempel, Alter
     restIex    GET /iex/<t>                         Zeitstempel, Alter (Vergleich)
     bars       GET /tiingo/equity/intraday/<t>/prices?startDate&resampleFreq=1min (einmal, nicht je Runde):
                1-Min-Kerzen der letzten Tage nach Phase (Nacht/Vorboerse/Haupt/Nachboerse) gezaehlt
     ws         wss://api.tiingo.com/equity/intraday, thresholdLevel 6, --ws-seconds lang:
                Nachrichten je Ticker, Nachrichtenformen, Abstaende, erste Beispiele

   Nur Diagnose. Schreibt nichts ins Repository (Bericht nur nach --out, im Workflow ein privates Artefakt).
   Kurse stehen nur im Artefakt, nie in der Zusammenfassung (nur Alter, Zaehlungen, Felder).

   Ausfuehren (Schluessel nur aus der Umgebung):
     TIINGO_API_KEY=... TICKERS="NVDA,AAPL,SOFI" node scripts/market/probe-tiingo-24x5.mjs \
       [--rounds 1] [--every-minutes 15] [--ws-seconds 60] [--bars-days 3] [--out bericht.json] [--summary datei.md]
   ========================================================================= */
import { writeFileSync, appendFileSync } from "node:fs";

const TICKER = /^[A-Z][A-Z0-9.\-]{0,9}$/;
export const MAX_TICKERS = 10;
const BASE = "https://api.tiingo.com";
const WS_URL = "wss://api.tiingo.com/equity/intraday";

export function parseTickers(text) {
  const list = [...new Set(String(text || "").split(/[\s,]+/).map((t) => t.trim().toUpperCase()).filter(Boolean))];
  const bad = list.filter((t) => !TICKER.test(t));
  if (bad.length) throw new Error("UNGUELTIGE_TICKER: " + bad.join(", "));
  if (!list.length) throw new Error("KEINE_TICKER");
  if (list.length > MAX_TICKERS) throw new Error("ZU_VIELE_TICKER: " + list.length + " > " + MAX_TICKERS);
  return list;
}

/** Uhrzeit in New York als Minuten seit Mitternacht und Wochentag (0 = So). */
export function nyClock(iso) {
  const d = new Date(iso);
  if (!isFinite(d)) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour12: false,
    weekday: "short", hour: "2-digit", minute: "2-digit", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(d).map((p) => [p.type, p.value]));
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  const h = Number(parts.hour) % 24, m = Number(parts.minute);
  return { minutes: h * 60 + m, weekday: wd, date: parts.year + "-" + parts.month + "-" + parts.day };
}

/** Phase nach US-Ostzeit (ohne Feiertage; nur fuer die Messung). */
export function phaseOf(iso) {
  const c = nyClock(iso);
  if (!c) return "unbekannt";
  const m = c.minutes;
  if (m >= 570 && m < 960) return "haupt";        // 09:30-16:00
  if (m >= 240 && m < 570) return "vorboerse";    // 04:00-09:30
  if (m >= 960 && m < 1200) return "nachboerse";  // 16:00-20:00
  if (m >= 1260 || m < 240) return "nacht";       // 21:00-03:59 (20-21 Pause)
  return "pause";                                 // 20:00-21:00
}

export function summarizeBars(rows) {
  const out = { total: 0, byPhase: {}, lastByPhase: {}, byHourEt: {}, byWeekdayHourEt: {}, firstTs: null, lastTs: null, fields: [] };
  if (!Array.isArray(rows)) return out;
  out.total = rows.length;
  out.fields = rows.length ? Object.keys(rows[0]).sort() : [];
  for (const r of rows) {
    const ts = String(r.date || "");
    const ph = phaseOf(ts);
    out.byPhase[ph] = (out.byPhase[ph] || 0) + 1;
    const c = nyClock(ts);
    if (c) {
      const h = String(Math.floor(c.minutes / 60)).padStart(2, "0");
      out.byHourEt[h] = (out.byHourEt[h] || 0) + 1;
      const k = c.date + " " + h; out.byWeekdayHourEt[k] = (out.byWeekdayHourEt[k] || 0) + 1;
    }
    if (!out.lastByPhase[ph] || ts > out.lastByPhase[ph]) out.lastByPhase[ph] = ts;
    if (!out.firstTs || ts < out.firstTs) out.firstTs = ts;
    if (!out.lastTs || ts > out.lastTs) out.lastTs = ts;
  }
  return out;
}

function ageSeconds(ts, now) {
  const t = Date.parse(ts);
  return isFinite(t) ? Math.round((now - t) / 1000) : null;
}

async function get(url, key) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { headers: { Authorization: "Token " + key, "Content-Type": "application/json" }, signal: AbortSignal.timeout(30000) });
    const text = await r.text();
    let body = null; try { body = JSON.parse(text); } catch (e) { body = text.slice(0, 300); }
    return { status: r.status, ms: Date.now() - t0, body };
  } catch (e) { return { status: 0, ms: Date.now() - t0, error: String(e && e.message || e) }; }
}

function firstObj(body) { return Array.isArray(body) ? body[0] || null : (body && typeof body === "object" ? body : null); }

async function restRound(tickers, key) {
  const now = Date.now(), res = {};
  for (const t of tickers) {
    const sym = encodeURIComponent(t.toLowerCase());
    const a = await get(`${BASE}/tiingo/equity/intraday/${sym}`, key);
    const b = await get(`${BASE}/iex/${sym}`, key);
    const oa = firstObj(a.body), ob = firstObj(b.body);
    const tsA = oa && (oa.timestamp || oa.lastSaleTimestamp || oa.quoteTimestamp) || null;
    const tsB = ob && (ob.timestamp || ob.lastSaleTimestamp) || null;
    res[t] = {
      rest24: { status: a.status, ms: a.ms, error: a.error || null, fields: oa ? Object.keys(oa).sort() : [],
        timestamp: tsA, lastSaleTimestamp: oa && oa.lastSaleTimestamp || null, quoteTimestamp: oa && oa.quoteTimestamp || null,
        ageSeconds: tsA ? ageSeconds(tsA, now) : null, raw: oa || (typeof a.body === "string" ? a.body : null) },
      restIex: { status: b.status, ms: b.ms, error: b.error || null, timestamp: tsB,
        ageSeconds: tsB ? ageSeconds(tsB, now) : null, raw: ob || (typeof b.body === "string" ? b.body : null) }
    };
  }
  return res;
}

async function barsCheck(tickers, key, days) {
  const start = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const heute = new Date().toISOString().slice(0, 10);
  const gestern = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const res = {};
  for (const t of tickers) {
    const sym = encodeURIComponent(t.toLowerCase());
    const varianten = {
      standard: `/tiingo/equity/intraday/${sym}/prices?startDate=${start}&resampleFreq=1min&columns=open,high,low,close,volume`,
      afterHours: `/tiingo/equity/intraday/${sym}/prices?startDate=${start}&resampleFreq=1min&afterHours=true&columns=open,high,low,close,volume`,
      heute: `/tiingo/equity/intraday/${sym}/prices?startDate=${heute}&endDate=${heute}&resampleFreq=1min&afterHours=true`,
      gesternBisHeute: `/tiingo/equity/intraday/${sym}/prices?startDate=${gestern}&endDate=${heute}&resampleFreq=5min&afterHours=true`,
      iexAfterHours: `/iex/${sym}/prices?startDate=${start}&resampleFreq=1min&afterHours=true`
    };
    res[t] = { startDate: start };
    for (const [name, pfad] of Object.entries(varianten)) {
      const r = await get(BASE + pfad, key);
      const rows = Array.isArray(r.body) ? r.body : null;
      res[t][name] = { status: r.status, error: r.error || (rows ? null : (typeof r.body === "string" ? r.body : JSON.stringify(r.body || null)).slice(0, 300)),
        summary: summarizeBars(rows), sampleNight: rows ? rows.filter((x) => phaseOf(x.date) === "nacht").slice(-3) : [] };
    }
    const liste = await get(`${BASE}/tiingo/equity/intraday?tickers=${sym}`, key);
    res[t].listEndpoint = { status: liste.status, raw: firstObj(liste.body) || (typeof liste.body === "string" ? liste.body : null) };
  }
  return res;
}

/** REST in kurzen Abstaenden: bewegt sich der Zeitstempel? */
async function restPoll(tickers, key, seconds, stepSeconds) {
  const out = {}; const ende = Date.now() + seconds * 1000;
  while (Date.now() < ende) {
    for (const t of tickers) {
      const a = await get(`${BASE}/tiingo/equity/intraday/${encodeURIComponent(t.toLowerCase())}`, key);
      const o = firstObj(a.body);
      const x = out[t] || (out[t] = { polls: 0, distinctTimestamps: [], distinctLast: 0, _last: new Set() });
      x.polls++;
      if (o && o.timestamp && !x.distinctTimestamps.includes(o.timestamp)) x.distinctTimestamps.push(o.timestamp);
      if (o) x._last.add(String(o.tngoLast) + "/" + String(o.lqBidPrice) + "/" + String(o.lqAskPrice));
    }
    await new Promise((r) => setTimeout(r, stepSeconds * 1000));
  }
  for (const t of Object.keys(out)) { out[t].distinctLast = out[t]._last.size; delete out[t]._last; out[t].distinctTimestamps = out[t].distinctTimestamps.slice(-10); }
  return out;
}

function wsRound(tickers, key, seconds, thresholdLevel) {
  return new Promise((resolve) => {
    const out = { url: WS_URL, thresholdLevel, seconds, opened: false, error: null, closeCode: null, total: 0,
      byMessageType: {}, byTicker: {}, firstFrames: [], heartbeats: 0, subscribeReply: null };
    if (typeof WebSocket !== "function") { out.error = "KEIN_WEBSOCKET_IN_NODE"; return resolve(out); }
    let ws;
    try { ws = new WebSocket(WS_URL); } catch (e) { out.error = String(e.message || e); return resolve(out); }
    const done = () => { try { ws.close(); } catch (e) {} ; finish(); };
    let finished = false;
    const finish = () => {
      if (finished) return; finished = true;
      for (const t of Object.keys(out.byTicker)) {
        const x = out.byTicker[t], gaps = [];
        for (let i = 1; i < x._recv.length; i++) gaps.push(x._recv[i] - x._recv[i - 1]);
        gaps.sort((a, b) => a - b);
        x.medianGapMs = gaps.length ? gaps[Math.floor(gaps.length / 2)] : null;
        x.maxGapMs = gaps.length ? gaps[gaps.length - 1] : null;
        delete x._recv;
      }
      resolve(out);
    };
    const timer = setTimeout(done, seconds * 1000);
    ws.addEventListener("open", () => {
      out.opened = true;
      ws.send(JSON.stringify({ eventName: "subscribe", authorization: key, eventData: { thresholdLevel, tickers: tickers.map((t) => t.toLowerCase()) } }));
    });
    ws.addEventListener("message", (ev) => {
      let m; try { m = JSON.parse(String(ev.data)); } catch (e) { return; }
      const mt = m.messageType || "?";
      out.byMessageType[mt] = (out.byMessageType[mt] || 0) + 1;
      if (mt === "H") { out.heartbeats++; return; }
      if (mt === "I" || mt === "E") { out.subscribeReply = m; return; }
      if (out.firstFrames.length < 12) out.firstFrames.push(m);
      const d = Array.isArray(m.data) ? m.data : null;
      if (!d) return;
      const sym = String(d.find((v, i) => i <= 3 && typeof v === "string" && /^[a-z][a-z0-9.\-]{0,9}$/i.test(v) && v.length <= 10 && !/^\d{4}-/.test(v)) || "?").toUpperCase();
      const typ = typeof d[0] === "string" && /^[A-Z]$/.test(d[0]) ? d[0] : "ohneTyp";
      const x = out.byTicker[sym] || (out.byTicker[sym] = { count: 0, byType: {}, lastTs: null, _recv: [], lastAgeSeconds: null });
      x.count++; x.byType[typ] = (x.byType[typ] || 0) + 1; x._recv.push(Date.now());
      const ts = d.find((v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v));
      if (ts) { x.lastTs = ts; x.lastAgeSeconds = ageSeconds(ts, Date.now()); }
      out.total++;
    });
    ws.addEventListener("error", (e) => { out.error = String(e && (e.message || e.type) || "error"); });
    ws.addEventListener("close", (e) => { out.closeCode = e.code; clearTimeout(timer); finish(); });
  });
}

function summaryMd(report) {
  const L = [];
  L.push(`### Tiingo 24x5 – Messung ${report.startedAt}`);
  L.push(`Ticker: ${report.tickers.join(", ")}. Nur Alter, Zaehlungen, Felder; Kurse nur im Artefakt.`);
  for (const r of report.rounds) {
    const ph = phaseOf(r.at);
    L.push(`\n**Runde ${r.at} (Phase ${ph})**`);
    L.push("| Ticker | 24x5 HTTP | 24x5 Alter s | IEX HTTP | IEX Alter s | WS Nachr. | WS Typen | WS Median-Abstand ms |");
    L.push("|---|---|---|---|---|---|---|---|");
    for (const t of report.tickers) {
      const x = r.rest[t] || {}, w = (r.ws && r.ws.byTicker[t]) || {};
      L.push(`| ${t} | ${x.rest24?.status} | ${x.rest24?.ageSeconds ?? "–"} | ${x.restIex?.status} | ${x.restIex?.ageSeconds ?? "–"} | ${w.count || 0} | ${JSON.stringify(w.byType || {})} | ${w.medianGapMs ?? "–"} |`);
    }
    if (r.ws) L.push(`WS: offen=${r.ws.opened}, gesamt=${r.ws.total}, Typen=${JSON.stringify(r.ws.byMessageType)}, Fehler=${r.ws.error || "–"}, Antwort=${JSON.stringify(r.ws.subscribeReply && r.ws.subscribeReply.response || null)}`);
  }
  if (report.bars) {
    L.push("\n**Kerzen je Variante und Phase (ET)**");
    L.push("| Ticker | Variante | HTTP | gesamt | nacht | vorboerse | haupt | nachboerse | erste | letzte | Fehler |");
    L.push("|---|---|---|---|---|---|---|---|---|---|---|");
    for (const t of report.tickers) {
      const b = report.bars[t] || {};
      for (const v of ["standard", "afterHours", "heute", "gesternBisHeute", "iexAfterHours"]) {
        const x = b[v] || {}, s = x.summary || {};
        L.push(`| ${t} | ${v} | ${x.status} | ${s.total ?? 0} | ${s.byPhase?.nacht || 0} | ${s.byPhase?.vorboerse || 0} | ${s.byPhase?.haupt || 0} | ${s.byPhase?.nachboerse || 0} | ${s.firstTs || "–"} | ${s.lastTs || "–"} | ${x.error ? String(x.error).slice(0, 80) : "–"} |`);
      }
      L.push(`| ${t} | Liste ?tickers= | ${b.listEndpoint?.status} | ts ${b.listEndpoint?.raw?.timestamp || "–"} |||||||| `);
    }
  }
  for (const r of report.rounds) {
    if (r.poll) L.push(`\nREST-Abfrage alle 10 s (${r.at}): ` + report.tickers.map((t) => `${t}: ${r.poll[t]?.polls} Abfragen, ${r.poll[t]?.distinctTimestamps.length} Zeitstempel, ${r.poll[t]?.distinctLast} Kursstaende`).join("; "));
    if (r.ws5) L.push(`WS Stufe 5: offen=${r.ws5.opened}, gesamt=${r.ws5.total}, Typen=${JSON.stringify(r.ws5.byMessageType)}, Antwort=${JSON.stringify(r.ws5.subscribeReply && r.ws5.subscribeReply.response || null)}`);
  }
  const f = report.rounds[0] && report.tickers.map((t) => report.rounds[0].rest[t]?.rest24?.fields?.join(",")).find(Boolean);
  if (f) L.push(`Felder REST 24x5: ${f}`);
  return L.join("\n") + "\n";
}

async function main() {
  const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
  const key = process.env.TIINGO_API_KEY;
  if (!key) { console.log("Kein TIINGO_API_KEY - kein Abruf."); process.exitCode = 2; return; }
  const tickers = parseTickers(process.env.TICKERS || "NVDA,AAPL,SOFI,RKLB,HIMS");
  const rounds = Math.max(1, Math.min(40, Number(arg("--rounds", "1")) || 1));
  const every = Math.max(1, Math.min(120, Number(arg("--every-minutes", "15")) || 15));
  const wsSeconds = Math.max(0, Math.min(300, Number(arg("--ws-seconds", "60")) || 0));
  const barsDays = Math.max(0, Math.min(10, Number(arg("--bars-days", "3")) || 0));
  const out = arg("--out", null), summary = arg("--summary", null);
  const report = { schema: "tiingo-24x5-probe-1", startedAt: new Date().toISOString(), tickers, rounds: [], bars: null };
  const save = () => {
    if (out) writeFileSync(out, JSON.stringify(report, null, 2));
    if (summary) writeFileSync(summary, summaryMd(report));
  };
  if (barsDays > 0) report.bars = await barsCheck(tickers, key, barsDays);
  for (let i = 0; i < rounds; i++) {
    const at = new Date().toISOString();
    const rest = await restRound(tickers, key);
    const [ws, ws5, poll] = wsSeconds > 0 ? await Promise.all([wsRound(tickers, key, wsSeconds, 6), wsRound(tickers, key, Math.min(wsSeconds, 30), 5), restPoll(tickers, key, wsSeconds, 10)]) : [null, null, null];
    report.rounds.push({ at, phase: phaseOf(at), rest, ws, ws5, poll });
    const kurz = tickers.map((t) => `${t}:24x5=${rest[t].rest24.status}/${rest[t].rest24.ageSeconds}s iex=${rest[t].restIex.ageSeconds}s ws=${ws ? (ws.byTicker[t]?.count || 0) : "-"}`).join(" ");
    console.log(`[${at} ${phaseOf(at)}] ${kurz}`);
    save();
    if (i < rounds - 1) await new Promise((r) => setTimeout(r, every * 60000));
  }
  save();
  console.log(summaryMd(report));
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
