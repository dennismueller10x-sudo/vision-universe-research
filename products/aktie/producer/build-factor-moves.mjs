#!/usr/bin/env node
/* =========================================================================
   Stufenwechsel der Quant-Eigenschaften je Aktie (Datenart factorMoves): nur im Release-Bau, nie committet.

     node products/aktie/producer/build-factor-moves.mjs --out=<Verzeichnis>

   Quelle: die eingefrorenen Tagesstände der Faktorwerte (quant/data/product/factor-evidence-history/<Methodik>/<Tag>.json.gz,
   Erzeuger scripts/quant/build-factor-evidence.mjs). Die Stufe eines Tages entsteht genau wie auf der Live-Seite:
   Position unter allen bewerteten Titeln desselben Faktors und Tages (FactorEvidence.positionOf), Stufe aus der Position
   (FactorEvidence.bandForPosition). Gemessen 05.12.2026: 21.871 von 21.871 Stufen des Tagesstands gleich der Live-Datei.
   Nur innerhalb EINER Methodikversion (keine Reihe über einen Methodikwechsel hinweg). Kein neues Modell, keine Wertung.

   Zwei Lesarten:
     seit      Stufe des letzten Tages und der erste Tag, seit dem sie ununterbrochen gilt (wie auf der Seite sichtbar).
     Wechsel   bestätigte Wechsel: Erst wenn eine Aktie CONFIRM Tagesstände in Folge auf derselben Seite der bisher
               bestätigten Stufe liegt (alle höher oder alle tiefer), gilt der Wechsel - zur nächstgelegenen dieser Stufen,
               datiert auf den ersten der Tage. So erzeugt ein Pendeln an der Grenze (Momentum: ~60 Titel je Tag) kein Ereignis.

   Ausgabe (<out> = core/data/factor-moves-v1/):
     meta.json            Stand, Methodik, Regel, Zählungen
     <shardKey>.json      {asOf, firstDay, rows: {Kürzel: {f: {Eigenschaft: {b, s, p}}, ev: [[Tag, Eigenschaft, von, nach], …]}}}
     feed.json            bestätigte Wechsel der letzten FEED_SESSIONS Tagesstände, die die Spitzengruppe (Stark/Sehr stark) betreffen
   ========================================================================= */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const FE = require("../../../quant/engines/factor-evidence.js");
const Identity = require("../../../core/identity.js");

export const SCHEMA = "factor-moves-1.0.0";
export const MOVES_DIR = "core/data/factor-moves-v1/";
export const HISTORY_DIR = "quant/data/product/factor-evidence-history";
export const CONFIRM = 3;
export const FEED_SESSIONS = 10;
export const MAX_EVENTS = 8;
/* Die sechs Eigenschaften der Aktienseite (assets/vu-stock-sheet.js#PROFILE_KEYS); Revisionen tragen keine Werte. */
export const FACTORS = ["profitability", "growth", "quality", "momentum", "value", "risk"];
const ORDER = FE.BANDS.map((b) => b.id).reverse(); /* VERY_WEAK … VERY_STRONG */
const rank = (id) => ORDER.indexOf(id);
const TOP = new Set(["STRONG", "VERY_STRONG"]);

/** Stufen eines Tagesstands: {Kürzel: {Eigenschaft: Stufen-ID}} */
export function bandsOf(snap) {
  const ids = snap.fields.map((f) => String(f).split(".").pop());
  const out = {};
  ids.forEach((id, i) => {
    if (!FACTORS.includes(id)) return;
    const sorted = Object.values(snap.rows).map((r) => r[i]).filter((v) => typeof v === "number" && Number.isFinite(v)).sort((a, b) => a - b);
    for (const [t, r] of Object.entries(snap.rows)) {
      const p = FE.positionOf(sorted, r[i]);
      if (p === null) continue;
      (out[t] ||= {})[id] = FE.bandForPosition(p).id;
    }
  });
  return out;
}

/**
 * Verlauf einer Eigenschaft einer Aktie -> {b, s, p, events}.
 * days: [[Tag, Stufe|null], …] aufsteigend. null (kein Wert) unterbricht die Folge, ist aber kein Wechsel.
 */
export function track(days) {
  const seen = days.filter((d) => d[1]);
  if (!seen.length) return null;
  /* seit: letzte ununterbrochene Folge der letzten Stufe */
  const last = seen[seen.length - 1];
  let s = last[0], p = null;
  for (let i = seen.length - 2; i >= 0; i--) { if (seen[i][1] === last[1]) s = seen[i][0]; else { p = seen[i][1]; break; } }
  /* bestätigte Wechsel */
  const events = [];
  let confirmed = null, run = [];
  for (const [day, b] of seen) {
    if (confirmed === null) {
      run = run.length && run[run.length - 1][1] === b ? [...run, [day, b]] : [[day, b]];
      if (run.length >= CONFIRM) { confirmed = b; run = []; }
      continue;
    }
    if (b === confirmed) { run = []; continue; }
    const side = Math.sign(rank(b) - rank(confirmed));
    run = run.length && Math.sign(rank(run[0][1]) - rank(confirmed)) === side ? [...run, [day, b]] : [[day, b]];
    if (run.length >= CONFIRM) {
      const to = run.map((r) => r[1]).sort((x, y) => Math.abs(rank(x) - rank(confirmed)) - Math.abs(rank(y) - rank(confirmed)))[0];
      events.push([run[0][0], confirmed, to]);
      confirmed = to;
      run = run.filter((r) => r[1] !== to && Math.sign(rank(r[1]) - rank(to)) === side);
    }
  }
  return { b: last[1], s, p, events };
}

function readSnapshot(root, series, day) {
  return JSON.parse(gunzipSync(readFileSync(join(root, HISTORY_DIR, series, day + ".json.gz"))));
}

/** Reihe der jüngsten Methodikversion (die mit dem spätesten Tag). */
export function latestSeries(index) {
  const s = Object.entries(index.series || {}).filter(([, d]) => Array.isArray(d) && d.length);
  if (!s.length) throw new Error("FACTOR_HISTORY_EMPTY");
  return s.sort((a, b) => String(a[1][a[1].length - 1]).localeCompare(String(b[1][b[1].length - 1])))[s.length - 1];
}

export function build({ root = ROOT, days: dayLimit = null } = {}) {
  const index = JSON.parse(readFileSync(join(root, HISTORY_DIR, "index.json"), "utf8"));
  const [series, allDays] = latestSeries(index);
  const days = dayLimit ? allDays.slice(-dayLimit) : allDays;
  const perDay = days.map((d) => bandsOf(readSnapshot(root, series, d)));
  const tickers = new Set(perDay.flatMap((b) => Object.keys(b)));
  const rows = {}, feed = [];
  const feedFrom = days[Math.max(0, days.length - FEED_SESSIONS)];
  for (const t of [...tickers].sort()) {
    const f = {}, ev = [];
    for (const id of FACTORS) {
      const tr = track(days.map((d, i) => [d, perDay[i][t] ? perDay[i][t][id] || null : null]));
      if (!tr) continue;
      f[id] = { b: tr.b, s: tr.s, p: tr.p };
      for (const [day, from, to] of tr.events) {
        ev.push([day, id, from, to]);
        if (day >= feedFrom && TOP.has(from) !== TOP.has(to)) feed.push([day, t, id, from, to]);
      }
    }
    if (!Object.keys(f).length) continue;
    ev.sort((a, b) => b[0].localeCompare(a[0]) || a[1].localeCompare(b[1]));
    rows[t] = ev.length ? { f, ev: ev.slice(0, MAX_EVENTS) } : { f };
  }
  feed.sort((a, b) => b[0].localeCompare(a[0]) || a[2].localeCompare(b[2]) || a[1].localeCompare(b[1]));
  return { series, days, rows, feed };
}

export function write({ root = ROOT, out, log = console.log } = {}) {
  if (!out) throw new Error("OUT_REQUIRED");
  const r = build({ root });
  const asOf = r.days[r.days.length - 1];
  mkdirSync(out, { recursive: true });
  const shards = {};
  for (const [t, row] of Object.entries(r.rows)) (shards[Identity.shardKey(t)] ||= {})[t] = row;
  for (const [k, part] of Object.entries(shards)) {
    if (!/^[A-Z0-9_]{1,2}$/.test(k)) throw new Error("SHARD_KEY_INVALID " + k);
    writeFileSync(join(out, k + ".json"), JSON.stringify({ schemaVersion: SCHEMA, asOf, firstDay: r.days[0], rows: part }));
  }
  const entering = r.feed.filter((x) => TOP.has(x[4])).length;
  writeFileSync(join(out, "feed.json"), JSON.stringify({ schemaVersion: SCHEMA, asOf, from: r.days[Math.max(0, r.days.length - FEED_SESSIONS)], fields: ["day", "ticker", "factor", "from", "to"], rows: r.feed }));
  const meta = {
    schemaVersion: SCHEMA, asOf, methodologyVersion: r.series, firstDay: r.days[0], sessions: r.days.length,
    source: HISTORY_DIR + "/" + r.series + "/<Tag>.json.gz",
    rule: { bands: "FactorEvidence.bandForPosition(FactorEvidence.positionOf(Tageswerte, Wert)) - wie die Live-Seite", confirm: CONFIRM,
      text: "Ein Wechsel gilt, wenn " + CONFIRM + " Tagesstände in Folge auf derselben Seite der bisherigen Stufe liegen; datiert auf den ersten dieser Tage." },
    factors: FACTORS, bands: ORDER, shardBy: "core/identity.js#shardKey",
    counts: { tickers: Object.keys(r.rows).length, shards: Object.keys(shards).length, feed: r.feed.length, feedEnteringTop: entering, feedLeavingTop: r.feed.length - entering },
    label: "Stufen der Quant-Eigenschaften im Zeitverlauf. Beschreibung, keine Empfehlung."
  };
  writeFileSync(join(out, "meta.json"), JSON.stringify(meta, null, 1) + "\n");
  log("FACTOR_MOVES " + JSON.stringify({ asOf, series: r.series, ...meta.counts }));
  return meta;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.find((x) => x.startsWith("--out="));
  if (!a) { console.error("Aufruf: build-factor-moves.mjs --out=<Verzeichnis>"); process.exit(2); }
  write({ out: resolve(a.slice(6)) });
}
