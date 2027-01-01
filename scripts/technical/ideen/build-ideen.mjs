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
import { VERSION, RULE, fundamentals, momentum, select, zones, techCheck, pctRank, lage } from "./lib.mjs";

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
const cand = [], allF = new Map();
for (const r of fresh) {
  const close = r.P.at(-1)[1], f = fundamentals(PIT, r.b, asOf, close); if (!f) continue;
  const c = { t: r.t, close, size: f.size, gpa: f.gpa, buyback: f.buyback, mom: momentum(r.P.map((x) => x[1])), src: f.src };
  cand.push(c); allF.set(r.t, c);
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
  ideas.push({ t: p.t, name: names[p.t] || p.t, close: P.at(-1)[1], asOf: P.at(-1)[0], regel: p, ...z, tpl: lage({ ...z, close: P.at(-1)[1] }), tech, ev: chartbild(p.t) });
}

/* Vorwärtstest: Ideen je Archiv-Monat vom Auswahlkurs bis heute bzw. bis zur nächsten Auswahl, gegen SPY */
/* SPY: lange Reihe (multi-asset) und die täglich frische Discover-Reihe; je Tag gilt der frischere Wert (die lange Reihe stand ab 11/2026 still) */
const spy = (() => { const m = new Map(read(path.join(ROOT, "quant/data/market/multi-asset/series/SPY.json")).points);
  try { for (const [d, v] of read(path.join(ROOT, "quant/data/market/discover-series", ID.securityIdForTicker("SPY") + ".json")).points) m.set(d, v); } catch {}
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)); })();
const at = (P, d) => { let v = null; for (const [x, y] of P) { if (x <= d) v = y; else break; } return v; };
const all = fs.readdirSync(ARCH).filter((f) => /^\d{4}-\d{2}\.json$/.test(f)).sort().map((f) => read(path.join(ARCH, f)));
const vorwaerts = all.map((a, i) => {
  const end = all[i + 1]?.asOf || asOf, r = [];
  for (const p of a.picks) { const P = series.get(p.t); const e = P ? at(P, end) : null; if (e > 0 && p.close > 0) r.push(e / p.close - 1); }
  const s0 = at(spy, a.asOf), s1 = at(spy, end);
  return { monat: a.monat, von: a.asOf, bis: end, ideen: a.picks.length, gemessen: r.length, rendite: r.length ? +(r.reduce((x, y) => x + y, 0) / r.length).toFixed(4) : null, spy: s0 > 0 && s1 > 0 ? +(s1 / s0 - 1).toFixed(4) : null, offen: i === all.length - 1 };
});

/* Musterdepot (Owner 01.01.2027): die Ideen des Monats als Rechenmodell ohne echtes Geld. Gleich gewichtet zum Auswahlkurs, gehalten bis
   zur nächsten Auswahl, dann neu gleich gewichtet; ohne Kosten. Kurve wöchentlich ab der ersten gespeicherten Auswahl (Live-Start), gegen SPY.
   „Aufgenommen“ = erster Monat einer ununterbrochenen Folge in der Auswahl, „Abgegeben“ = Monat, in dem ein Wert die Auswahl verlässt.
   Je gehaltenem Wert die Elliott-Lage von oben (quant/engines/technical/elliott/elliott-topdown.js): Ungültig-Marke und nächstes Kursziel. */
const TD = require(path.join(ROOT, "quant/engines/technical/elliott/elliott-topdown.js"));
function elliott(P) {
  try {
    const r = TD.analyzeTopDown({ close: P.map((x) => x[1]), times: P.map((x) => x[0]), asOfIndex: P.length - 1 }), pr = r && r.primary; if (!pr) return null;
    const up = (r.path || []).filter((sg) => sg.direction === "UP" && sg.zone && sg.zone.tiers && sg.zone.tiers.length);
    const close = P.at(-1)[1]; let base = null, bw = null;   // nächstes Kursziel: erste Stufe eines Aufwärts-Abschnitts, die ganz über dem Kurs liegt (mehr als 2 %)
    for (const sg of up) { const z = sg.zone.tiers.find((q) => q.low > close * 1.02); if (z) { base = z; bw = sg.label; break; } }
    const far = up.reduce((m, sg) => Math.max(m, ...sg.zone.tiers.map((z) => z.high || 0)), 0);
    const r2 = (x) => (x > 0 ? +x.toFixed(2) : null);
    const cd = pr.current?.direction || pr.direction;   // Richtung der laufenden Welle (eine Welle C in einem Aufwärts-Antrieb läuft abwärts)
    return { version: TD.VERSION, art: pr.kind === "IMPULSE" ? "Antrieb" : "Korrektur", richtung: cd === "UP" ? "aufwärts" : "abwärts", welle: pr.current?.label ?? null,
      ungueltig: r2(pr.invalidation?.price), ungueltigSeite: pr.invalidation?.direction === "above" ? "über" : "unter", ungueltigText: pr.invalidation?.text || null, ziel: base ? { lo: r2(base.low), hi: r2(base.high), welle: bw } : null, fernziel: r2(far) };
  } catch { return null; }
}
const musterdepot = (() => {
  if (!all.length) return null;
  const spyW = []; { let key = null; for (const [d, v] of spy) { if (d < all[0].asOf) continue; const t = Date.parse(d + "T00:00:00Z"), k = new Date(t - ((new Date(t).getUTCDay() + 2) % 7) * 864e5).toISOString().slice(0, 10);
    if (k === key) spyW[spyW.length - 1] = [d, v]; else { spyW.push([d, v]); key = k; } } }
  const days = [all[0].asOf, ...spyW.map((x) => x[0]).filter((d) => d > all[0].asOf && d <= asOf)];
  if (days.at(-1) !== asOf && asOf > all[0].asOf) days.push(asOf);
  const s0 = at(spy, all[0].asOf), kurve = []; let V = 1;
  for (let i = 0; i < all.length; i++) {
    const a = all[i], end = all[i + 1]?.asOf || asOf, V0 = V, rel = (d) => { let s = 0, n = 0; for (const p of a.picks) { const P = series.get(p.t), e = P ? at(P, d) : null; s += e > 0 && p.close > 0 ? e / p.close : 1; n++; } return n ? s / n : 1; };
    for (const d of days) if (d >= a.asOf && d <= end && (i === 0 || d > a.asOf)) { V = V0 * rel(d); const sp = at(spy, d); kurve.push([d, +(V * 100).toFixed(2), s0 > 0 && sp > 0 ? +((sp / s0) * 100).toFixed(2) : null]); }
  }
  const seit = (t, i) => { let j = i; while (j > 0 && all[j - 1].picks.some((p) => p.t === t)) j--; return all[j]; };
  const kurs = (t, d) => { const P = series.get(t); return P ? at(P, d) : null; };
  const cur = all.at(-1), r4 = (x) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(4));
  const positionen = cur.picks.map((p) => { const a = seit(p.t, all.length - 1), e = a.picks.find((q) => q.t === p.t).close, k = kurs(p.t, asOf), P = series.get(p.t);
    return { t: p.t, name: names[p.t] || p.t, aufgenommen: a.asOf, einstieg: e, kurs: k, rendite: e > 0 && k > 0 ? r4(k / e - 1) : null, gewicht: r4(1 / cur.picks.length), elliott: P ? elliott(P) : null }; });
  const abgegeben = [];
  for (let i = 1; i < all.length; i++) for (const p of all[i - 1].picks) if (!all[i].picks.some((q) => q.t === p.t)) {
    const a = seit(p.t, i - 1), e = a.picks.find((q) => q.t === p.t).close, x = kurs(p.t, all[i].asOf);
    abgegeben.push({ t: p.t, name: names[p.t] || p.t, aufgenommen: a.asOf, abgegeben: all[i].asOf, einstieg: e, ausstieg: x, rendite: e > 0 && x > 0 ? r4(x / e - 1) : null });
  }
  abgegeben.sort((a, b) => (a.abgegeben < b.abgegeben ? 1 : -1));
  const last = kurve.at(-1) || [all[0].asOf, 100, 100];
  return { label: "Rechenmodell, kein echtes Geld", liveStart: all[0].asOf, stand: last[0], regel: "Die 20 Ideen des Monats gleich gewichtet zum Auswahlkurs, gehalten bis zur nächsten Auswahl, dann neu gleich gewichtet; ohne Kosten, Steuern und Dividenden. Vergleich: SPY (Kurs).",
    wert: r4(last[1] / 100 - 1), spy: last[2] == null ? null : r4(last[2] / 100 - 1), kurve, positionen, abgegeben };
})();

/* Engine für alle Aktien (Owner 06.12.2026): je Aktie Perzentile der drei Bausteine (über alle bewertbaren Werte ≥ 5 $), Rang heute
   unter den 1.000 größten, ob sie Idee des Monats ist, Technik-Check und Kurzfassung der Zonen; die Zonenbühne rechnet die Seite aus
   der Kursreihe mit demselben Rechenkern (technical/engine/ideen.js). Je Shard (core/identity.js#shardKey des Tickers). */
const SH = path.join(OUT, "ideen"); fs.mkdirSync(SH, { recursive: true });
const ok5 = cand.filter((c) => c.close >= RULE.minPrice), qm = pctRank(ok5.map((c) => c.mom)), qg = pctRank(ok5.map((c) => c.gpa)), qb = pctRank(ok5.map((c) => c.buyback));
const pAll = new Map(ok5.map((c, i) => [c.t, { pm: qm[i], pg: qg[i], pb: qb[i] }]));
const U1000 = new Set(cand.filter((r) => r.size > 0 && r.close >= RULE.minPrice).sort((a, b) => b.size - a.size).slice(0, RULE.universe).map((r) => r.t));
const rankAll = (() => { const m = new Map(); const U = cand.filter((r) => U1000.has(r.t)); const pm = pctRank(U.map((r) => r.mom)), pg = pctRank(U.map((r) => r.gpa)), pb = pctRank(U.map((r) => r.buyback));
  U.map((r, i) => [r.t, pm[i] != null && pg[i] != null && pb[i] != null ? (pm[i] + pg[i] + pb[i]) / 3 : null]).filter((x) => x[1] != null).sort((a, b) => b[1] - a[1]).forEach(([t], i) => m.set(t, i + 1)); return m; })();
const ideenSet = new Set(sel.picks.map((p) => p.t)), byShard = {}, r3 = (x) => (x == null || !Number.isFinite(x) ? null : +x.toFixed(4));
for (const r of fresh) {
  let k; try { k = ID.shardKey(r.t); } catch { continue; }
  const z = zones(r.P), tech = techCheck(colOf(r.t), z), c = allF.get(r.t), q = pAll.get(r.t) || {};
  (byShard[k] = byShard[k] || {})[r.t] = { n: names[r.t] || r.t, close: r.P.at(-1)[1], asOf: r.P.at(-1)[0],
    regel: { pm: r3(q.pm), pg: r3(q.pg), pb: r3(q.pb), mom: r3(c?.mom), gpa: r3(c?.gpa), buyback: r3(c?.buyback), ersatz: c?.src || {}, imUniversum: U1000.has(r.t), rangHeute: rankAll.get(r.t) || null, idee: ideenSet.has(r.t), bewertbar: !!c && c.gpa != null && c.buyback != null && c.mom != null },
    zone: { entry: z.entry, inZone: z.inZone, inv: z.inv, tg: z.tg, hits: z.hits }, tech };
}
for (const f of fs.readdirSync(SH)) if (f.endsWith(".json")) fs.unlinkSync(path.join(SH, f));
for (const [k, v] of Object.entries(byShard)) fs.writeFileSync(path.join(SH, k + ".json"), JSON.stringify({ schemaVersion: "vu-technical-ideen-aktie-1", version: VERSION, asOf, auswahlMonat: monat, aktien: v }));
const out = { schemaVersion: "vu-technical-ideen-1", version: VERSION, generatedAt: new Date().toISOString(), asOf, monat, label: "Forschung, nicht zertifiziert",
  regel: { ...RULE, text: "Unter den 1.000 größten US-Werten (Schluss ≥ 5 $) die 20 mit dem besten Mittel aus Kurstrend (12 Monate ohne den letzten), Profitabilität (Bruttogewinn je Bilanzsumme) und Rückkäufen; gehaltene Werte bleiben, solange sie unter den besten 40 liegen." },
  universum: sel.universum, bewertbar: sel.bewertbar, auswahlAm: sel.asOf, ideas, vorwaerts, musterdepot };
fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, "ideen-v1.json"), JSON.stringify(out));
console.log(JSON.stringify({ aktien: Object.values(byShard).reduce((a, v) => a + Object.keys(v).length, 0), shards: Object.keys(byShard).length, asOf, monat, universum: sel.universum, bewertbar: sel.bewertbar, ideen: ideas.map((i) => i.t).join(","), vorwaerts: vorwaerts.length }));
