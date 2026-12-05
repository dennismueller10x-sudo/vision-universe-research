#!/usr/bin/env node
/* Technical Ideen-Engine – Erzeuger (Owner 05.12.2026). Läuft im Job technical-world von pipeline-daily.yml nach dem Screener.
   Liest nur committete Daten: SEC-Fundamentaldaten (quant/data/sec/consumer), Wochenschlüsse (quant/data/market/discover-series-long),
   den Technical-Screener (technical/data/screener-v1.json) und SPY (quant/data/market/multi-asset/series/SPY.json).
   Schreibt technical/data/ideen-v1.json (täglich: Zonen und Technik-Check der Ideen des Monats) und je Monat einmal
   technical/data/ideen-archiv/<JJJJ-MM>.json (die Auswahl des Monats, danach nie mehr geändert: Grundlage des Vorwärtstests).
   Aufruf: node scripts/technical/ideen/build-ideen.mjs [--out DIR] [--archiv DIR] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import zlib from "node:zlib";
import { VERSION, RULE, fundamentals, momentum, select, zones, techCheck } from "./lib.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const require = createRequire(import.meta.url);
const PIT = require(path.join(ROOT, "quant/engines/pit-fundamental-history.js")), ID = require(path.join(ROOT, "core/identity.js"));
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const OUT = arg("out", path.join(ROOT, "technical/data")), ARCH = arg("archiv", path.join(ROOT, "technical/data/ideen-archiv"));
const DS = path.join(ROOT, "quant/data/market/discover-series-long"), DC = path.join(ROOT, "quant/data/sec/consumer");
const read = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const names = {}; for (const r of read(path.join(ROOT, "quant/data/market/security-master/company-names.json")).rows) names[r.ticker] = r.displayName || r.companyName;

/* Wochenreihen und Fundamentaldaten je Titel */
const series = new Map(); let asOf = "";
const rows = [];
for (const f of fs.readdirSync(DC).filter((x) => x.endsWith(".json")).sort()) {
  let b; try { b = read(path.join(DC, f)); } catch { continue; }
  for (const sid of b.securityIds || []) {
    const p = path.join(DS, sid + ".json"); if (!fs.existsSync(p)) continue;
    const s = read(p), P = s.points; if (!P || P.length < 60) continue;
    const last = P.at(-1); series.set(s.ticker, P); if (last[0] > asOf) asOf = last[0];
    rows.push({ t: s.ticker, P, b });
  }
}
const fresh = rows.filter((r) => (Date.parse(asOf) - Date.parse(r.P.at(-1)[0])) / 864e5 <= 10);
const cand = [];
for (const r of fresh) {
  const close = r.P.at(-1)[1], f = fundamentals(PIT, r.b, asOf, close); if (!f) continue;
  cand.push({ t: r.t, close, size: f.size, gpa: f.gpa, buyback: f.buyback, mom: momentum(r.P.map((x) => x[1])), src: f.src });
}

/* Auswahl: einmal je Monat, danach eingefroren */
const monat = asOf.slice(0, 7);
fs.mkdirSync(ARCH, { recursive: true });
const archives = fs.readdirSync(ARCH).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort();
let sel;
if (archives.includes(monat + ".json")) sel = read(path.join(ARCH, monat + ".json"));
else {
  const prevF = archives.filter((f) => f < monat + ".json").at(-1), prev = new Set(prevF ? read(path.join(ARCH, prevF)).picks.map((p) => p.t) : []);
  const s = select(cand, prev), r3 = (x) => (x == null ? null : +x.toFixed(4));
  sel = { schemaVersion: "vu-technical-ideen-archiv-1", version: VERSION, monat, asOf, regel: RULE, universum: s.universum, bewertbar: s.bewertbar,
    picks: s.picks.map((p) => ({ t: p.t, rang: p.rang, score: r3(p.score), pm: r3(p.pm), pg: r3(p.pg), pb: r3(p.pb), mom: r3(p.mom), gpa: r3(p.gpa), buyback: r3(p.buyback), close: p.close, ersatz: p.src })) };
  fs.writeFileSync(path.join(ARCH, monat + ".json"), JSON.stringify(sel, null, 1) + "\n");
}

/* Technik-Check aus dem Screener */
const SC = read(path.join(ROOT, "technical/data/screener-v1.json")), SI = new Map(SC.cols.s.map((t, i) => [t, i]));
const colOf = (t) => (k) => { const i = SI.get(t); return i === undefined || !SC.cols[k] ? null : SC.cols[k][i] ?? null; };
/* Chartbild: Prüfliste der Technical-Engine (quant/data/technical-intelligence/v3, Shard je Aktie über core/identity.js) */
const shards = {};
function chartbild(t) {
  let k; try { k = ID.shardKey(t); } catch { return []; }   // Shards der Technical-Engine sind nach Ticker geschlüsselt
  if (!(k in shards)) { try { shards[k] = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, "quant/data/technical-intelligence/v3/shards", k + ".json.gz")))).instruments || {}; } catch { shards[k] = {}; } }
  const x = shards[k][t]; return x ? (x.evidence?.checklist || []).filter((q) => q.status !== "UNAVAILABLE").map((q) => ({ s: q.status, t: q.statement })).slice(0, 6) : [];
}
const ideas = [];
for (const p of sel.picks) {
  const P = series.get(p.t); if (!P) { ideas.push({ t: p.t, name: names[p.t] || p.t, regel: p, fehlt: "keine aktuelle Kursreihe" }); continue; }
  const z = zones(P), tech = techCheck(colOf(p.t), z); delete z.wochen;
  ideas.push({ t: p.t, name: names[p.t] || p.t, close: P.at(-1)[1], asOf: P.at(-1)[0], regel: p, ...z, tpl: z.inZone ? "in der Einstiegszone" : "über der Zone · Rücksetzer abwarten", tech, ev: chartbild(p.t) });
}

/* Vorwärtstest: Ideen je Archiv-Monat vom Auswahlkurs bis heute bzw. bis zur nächsten Auswahl, gegen SPY */
const spy = read(path.join(ROOT, "quant/data/market/multi-asset/series/SPY.json")).points;
const at = (P, d) => { let v = null; for (const [x, y] of P) { if (x <= d) v = y; else break; } return v; };
const all = fs.readdirSync(ARCH).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort().map((f) => read(path.join(ARCH, f)));
const vorwaerts = all.map((a, i) => {
  const end = all[i + 1]?.asOf || asOf, r = [];
  for (const p of a.picks) { const P = series.get(p.t); const e = P ? at(P, end) : null; if (e > 0 && p.close > 0) r.push(e / p.close - 1); }
  const s0 = at(spy, a.asOf), s1 = at(spy, end);
  return { monat: a.monat, von: a.asOf, bis: end, ideen: a.picks.length, gemessen: r.length, rendite: r.length ? +(r.reduce((x, y) => x + y, 0) / r.length).toFixed(4) : null, spy: s0 > 0 && s1 > 0 ? +(s1 / s0 - 1).toFixed(4) : null, offen: i === all.length - 1 };
});

const out = { schemaVersion: "vu-technical-ideen-1", version: VERSION, generatedAt: new Date().toISOString(), asOf, monat, label: "Forschung, nicht zertifiziert",
  regel: { ...RULE, text: "Unter den 1.000 größten US-Werten (Schluss ≥ 5 $) die 20 mit dem besten Mittel aus Kurstrend (12 Monate ohne den letzten), Profitabilität (Bruttogewinn je Bilanzsumme) und Rückkäufen; gehaltene Werte bleiben, solange sie unter den besten 40 liegen." },
  universum: sel.universum, bewertbar: sel.bewertbar, auswahlAm: sel.asOf, ideas, vorwaerts };
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, "ideen-v1.json"), JSON.stringify(out));
console.log(JSON.stringify({ asOf, monat, universum: sel.universum, bewertbar: sel.bewertbar, ideen: ideas.map((i) => i.t).join(","), vorwaerts: vorwaerts.length }));
