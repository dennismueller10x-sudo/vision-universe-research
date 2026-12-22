#!/usr/bin/env node
/* =========================================================================
   Elliott-Großsuche (Forschung, nicht zertifiziert; Owner 22.12.2026). Schreibt nur mit --out.

   Frage: Gibt es eine Elliott-Regel, die „Palantir-artige“ Aktien früh findet und von Welle 1 bis 5 hält, und schlägt sie den
   jeweils eigenen Index (S&P 500 → SPY, Nasdaq-100 → QQQ, alle US-Aktien → SPY) auch außerhalb des Zeitraums, auf dem gesucht wurde?

   Universen (--universe):
     sp   S&P 500 zum jeweiligen Zeitpunkt (--pit) mit delisteten Titeln (--extra-dir)        Vergleich SPY
     ndx  heutige Nasdaq-100-Mitglieder (Überlebende-Verzerrung, daher auch Gleichgewicht derselben Aktien)   Vergleich QQQ
     all  alle US-Kursreihen (discover-series-long) plus delistete, Kurs ≥ 5 $                  Vergleich SPY
   Signale: an jedem --step-ten Wochenschluss rechnet die Engine (analyzeTopDown) je Aktie nur mit Kursen bis zu diesem Tag.
   Kauf zum Schluss der Folgewoche, Kosten --cost je Seite, gleich gewichtet, höchstens N Positionen, freies Geld unverzinst.

   Suchraum (vorab festgelegt, 46.656 Regeln):
     Wellenlage  S0 egal · S1 Plan aufwärts · S2 Impuls aufwärts in Welle 2 · S3 Welle 2 oder 4 · S4 Welle 1–3 · S5 Impuls aufwärts
                 jede Welle · S6 Korrektur abwärts, Plan aufwärts (Boden) · S7 = S2 oder S6 (Start einer großen Aufwärtsbewegung)
     Setup-Score ≥ 0/50/65 (S0 ohne Elliott-Anteil) · Relative Stärke ≥ 0/0,7/0,9 · Abstand vom Allzeithoch ≥ 0/30/60 %
     Großes Kursziel (Welle 5 auf log-Skala, sonst fernste Zone des Pfads) ≥ 0/1,5/2,5 × Kurs · Rangfolge Score/RS/Kursziel
     Ausstieg  inv = Ungültig-Marke beim Kauf · nach = Ungültig-Marke wandert mit der Zählung nach oben · ziel = nach + Verkauf am
               großen Kursziel · t35/t50 = 35 %/50 % unter dem Hoch seit Kauf (und Ungültig) · score = nach + Score unter 50
     Haltedauer höchstens 3 Jahre oder unbegrenzt · 10 oder 20 Positionen
   Zeiträume: Suche 2005–2016, Bestätigung 2017 bis 52 Wochen vor Ende, gesperrt die letzten 52 Wochen.
   Auswahl (vorab): höchste Überrendite gegen den eigenen Index im Suchzeitraum, größter Verlust ≥ −60 %, ≥ 40 Trades.
   Zufalls-Messlatte: dieselbe Suche --null mal mit vertauschten Aktien (je Signalwoche bekommt eine zufällige Aktie die Merkmale
   einer anderen; Kursziel und Ungültig-Marke als Anteil am Kurs). Bestanden, wenn (1) die beste echte Regel im Suchzeitraum über
   allen Zufalls-Besten liegt, (2) sie in der Bestätigung den eigenen Index schlägt, (3) im gesperrten Jahr nicht mehr als 5 Pp.
   darunter liegt, (4) bei ndx zusätzlich das Gleichgewicht derselben Aktien schlägt.
   Gewinner-Fingerabdruck: Anteil der Signale, nach denen sich die Aktie binnen 3 Jahren verdreifacht/verfünffacht, je Filter-
   kombination gegen die Grundquote aller Aktien (Suche und Bestätigung getrennt).

   Aufruf: node scripts/technical/elliott-topdown/grosssuche.mjs --out DIR --universe sp|ndx|all [--pit CSV] [--extra-dir DIR]
           [--from 2005-01-01] [--step 2] [--workers 4] [--null 8] [--cost 0.001] [--limit N] [--grid klein]
   Ausgabe: grosssuche.json (nur Kennzahlen, keine Kurse; Ticker nur für heute gelistete Beispiel-Titel)
   ========================================================================= */
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const req = createRequire(import.meta.url);
const D = join(ROOT, "quant/data/market/discover-series-long");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const RS = 10;   // Felder je Zeile: fi, st, plan, e, m, rs, dd, mult, invRel, farRel
const STATES = ["S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7"];
const stOk = (S, st, plan) => S === 0 ? true : S === 1 ? plan === 1 : S === 2 ? st === 12 : S === 3 ? st === 12 || st === 14
  : S === 4 ? st >= 11 && st <= 13 : S === 5 ? st >= 11 && st <= 15 : S === 6 ? st >= 41 && st <= 43 && plan === 1 : st === 12 || (st >= 41 && st <= 43 && plan === 1);
const EXITS = ["inv", "nach", "ziel", "t35", "t50", "score"], RANKS = ["score", "rs", "ziel"];

function grid(small) {
  const G = [], V = small ? { sc: [0, 65], rs: [0, 0.9], dd: [0, 0.6], mu: [0, 2.5], rk: [0], ex: [1, 2], ho: [1e6], mx: [20] }
    : { sc: [0, 50, 65], rs: [0, 0.7, 0.9], dd: [0, 0.3, 0.6], mu: [0, 1.5, 2.5], rk: [0, 1, 2], ex: [0, 1, 2, 3, 4, 5], ho: [156, 1e6], mx: [10, 20] };
  for (let S = 0; S < 8; S++) for (const sc of V.sc) for (const rs of V.rs) for (const dd of V.dd) for (const mu of V.mu)
    for (const rk of V.rk) for (const ex of V.ex) for (const ho of V.ho) for (const mx of V.mx) G.push({ S, sc, rs, dd, mu, rk, ex, ho, mx });
  return G;
}
const cfgName = (c) => `${STATES[c.S]} score≥${c.sc} rs≥${c.rs} abstandATH≥${c.dd} ziel≥${c.mu}× rang=${RANKS[c.rk]} aus=${EXITS[c.ex]} halten=${c.ho > 1e5 ? "unbegrenzt" : c.ho + "W"} pos=${c.mx}`;

/* ---------------------------------------------------------- Depot einer Regel (Haupt- und Arbeitsthread) */
function makeSim(X) {
  const { N, M, PR, END, REC, SIGW, ROFF, ROWS, SIGNO, COST } = X;
  return function sim(c, FI, ROWOF, log) {
    let cash = 1, pos = [], pend = null, trades = 0;
    const curve = new Float64Array(N), price = (f, w) => PR[f * N + w];
    for (let w = 0; w < N; w++) {
      const val = () => { let v = cash; for (const p of pos) v += p.n * p.last; return v; };
      if (pend) {
        for (const o of pend) {
          if (pos.length >= c.mx) break;
          if (pos.some((p) => p.f === o.f)) continue;
          const pr = price(o.f, w); if (!(pr > 0)) continue;
          const amt = Math.min(cash, val() / c.mx); if (amt < 1e-6) break;
          cash -= amt;
          pos.push({ f: o.f, n: (amt * (1 - COST)) / pr, in: pr, last: pr, peak: pr, w0: w, stop: o.inv > 0 ? pr * o.inv : pr * 0.5, tgt: o.far > 0 ? pr * o.far : 0 });
        }
        pend = null;
      }
      const s = SIGNO[w];
      pos = pos.filter((p) => {
        const pr = price(p.f, w);
        if (!(pr > 0)) {
          if (w > END[p.f]) { const r = REC[p.f]; cash += p.n * p.last * r * (1 - COST); trades++; if (log) log.push({ f: p.f, w0: p.w0, w, r: (p.last * r) / p.in - 1, why: "ende" }); return false; }
          return true;
        }
        p.last = pr; if (pr > p.peak) p.peak = pr;
        let why = null;
        if (s >= 0 && (c.ex === 1 || c.ex === 2 || c.ex === 5)) {
          const r = ROWOF[s * M + p.f];
          if (r >= 0) {
            const o = r * RS, st = ROWS[o + 1], iv = ROWS[o + 8];
            if (st >= 11 && st <= 15 && iv > 0 && iv < 1 && pr * iv > p.stop) p.stop = pr * iv;
            if (c.ex === 5 && ROWS[o + 3] < 50) why = "score";
          }
        }
        if (!why && pr <= p.stop) why = "ungueltig";
        else if (!why && c.ex === 2 && p.tgt > 0 && pr >= p.tgt) why = "ziel";
        else if (!why && c.ex === 3 && pr <= p.peak * 0.65) why = "t35";
        else if (!why && c.ex === 4 && pr <= p.peak * 0.5) why = "t50";
        else if (!why && w - p.w0 >= c.ho) why = "zeit";
        if (!why) return true;
        cash += p.n * pr * (1 - COST); trades++; if (log) log.push({ f: p.f, w0: p.w0, w, r: pr / p.in - 1, why });
        return false;
      });
      if (s >= 0) {
        const cand = [];
        for (let r = ROFF[s]; r < ROFF[s + 1]; r++) {
          const o = r * RS, st = ROWS[o + 1], plan = ROWS[o + 2];
          if (!stOk(c.S, st, plan)) continue;
          const sc = c.S === 0 ? ROWS[o + 4] : ROWS[o + 3];
          if (sc < c.sc || ROWS[o + 5] < c.rs || ROWS[o + 6] < c.dd || (c.mu > 0 && !(ROWS[o + 7] >= c.mu))) continue;
          cand.push(r);
        }
        if (cand.length) {
          const key = (r) => c.rk === 0 ? (c.S === 0 ? ROWS[r * RS + 4] : ROWS[r * RS + 3]) : c.rk === 1 ? ROWS[r * RS + 5] : ROWS[r * RS + 7] || 0;
          cand.sort((a, b) => key(b) - key(a) || FI[a] - FI[b]);
          pend = [];
          for (const r of cand) { if (pend.length >= c.mx) break; const f = FI[r]; if (pos.some((p) => p.f === f)) continue; pend.push({ f, inv: ROWS[r * RS + 8], far: ROWS[r * RS + 9] }); }
        }
      }
      let v = cash; for (const p of pos) v += p.n * p.last; curve[w] = v;
    }
    return { curve, trades };
  };
}
function cagr(curve, a, b, cal) {
  const v0 = curve[a], v1 = curve[b]; if (!(v0 > 0) || !(v1 > 0)) return null;
  const yrs = (Date.parse(cal[b]) - Date.parse(cal[a])) / 3.156e10; return Math.pow(v1 / v0, 1 / yrs) - 1;
}
function maxDD(curve, a, b) { let pk = 0, dd = 0; for (let i = a; i <= b; i++) { const v = curve[i]; if (!(v > 0)) continue; if (v > pk) pk = v; dd = Math.min(dd, v / pk - 1); } return dd; }

/* ---------------------------------------------------------- Arbeiter */
if (!isMainThread && workerData.job === "signale") {
  const { files, engine, cutsOf, dirs } = workerData;
  const TD = req(engine), SS = req(join(ROOT, "quant/engines/technical/elliott/setup-score.js"));
  const out = {};
  for (const f of files) {
    let j; try { j = JSON.parse(readFileSync(join(dirs[f] || D, f), "utf8")); } catch { continue; }
    const pts = j.points || [], c = pts.map((p) => p[1]), t = pts.map((p) => p[0]), idx = new Map(t.map((d, i) => [d, i]));
    const sig = {};
    for (const d of cutsOf[f] || []) {
      const a = idx.get(d); if (a === undefined || a < 104) continue;
      let r; try { r = TD.analyzeTopDown({ close: c, times: t, asOfIndex: a }); } catch { continue; }
      if (!r || r.status !== "OK" || !r.primary) { sig[d] = [0, 0, 0, 0]; continue; }
      const P = r.path || [], plan = SS.planDir(P), pr = r.primary, cl = c[a];
      const base = pr.kind === "IMPULSE" ? (pr.direction === "UP" ? 10 : 20) : pr.kind === "CORRECTION" ? (pr.direction === "UP" ? 30 : 40) : 50;
      const L = String(pr.current && pr.current.label || ""), lab = /^[1-5]$/.test(L) ? Number(L) : L === "A" ? 1 : L === "B" ? 2 : L === "C" ? 3 : 0;
      const st = base === 50 || !lab ? 50 : base + lab;
      const inv = pr.invalidation && pr.invalidation.direction === "below" && pr.invalidation.price < cl ? pr.invalidation.price / cl : 0;
      /* großes Kursziel: im Aufwärtsimpuls Ende Welle 5 auf log-Skala (W3 = 1,618 × W1, W4 = 38,2 % von W3, W5 = W1 → ab Ende
         Welle 2 zusammen 2 × W1 als Faktor), sonst fernste Aufwärtszone des Pfads */
      let far = 0; const W = pr.waves || [];
      if (pr.kind === "IMPULSE" && pr.direction === "UP" && W.length && W[0].status !== "DEVELOPING") {
        const f1 = W[0].toPrice / W[0].fromPrice, by = Object.fromEntries(W.map((w) => [w.label, w]));
        if (f1 > 1) {
          if (L === "2") far = cl * f1 * f1; else if (L === "3" && by["2"]) far = by["2"].toPrice * f1 * f1;
          else if (L === "4") far = cl * f1; else if (L === "5" && by["4"]) far = by["4"].toPrice * f1;
        }
      }
      if (!(far > cl * 1.05)) { far = 0; for (const s of P) if ((s.dir || s.direction) === "UP" && s.zone) for (const z of s.zone.tiers || []) if (z.high > far) far = z.high; }
      sig[d] = [plan === "UP" ? 1 : plan === "DOWN" ? -1 : 0, st, inv, far > cl * 1.05 ? far / cl : 0];
    }
    out[f] = sig;
  }
  parentPort.postMessage(out);
  process.exit(0);
}
if (!isMainThread && workerData.job === "gitter") {
  const X = workerData.X, { N, M, ROFF, ROWS, SIGW } = X, S = SIGW.length;
  const sim = makeSim(X), G = grid(workerData.small), { a0, a1, c0, c1, l0, l1, bench } = workerData.per, cal = workerData.cal;
  const nR = ROWS.length / RS;
  const FI0 = new Int32Array(nR); for (let r = 0; r < nR; r++) FI0[r] = ROWS[r * RS];
  const mkRowOf = (FI) => { const R = new Int32Array(S * M).fill(-1); for (let s = 0; s < S; s++) for (let r = ROFF[s]; r < ROFF[s + 1]; r++) R[s * M + FI[r]] = r; return R; };
  const evalAll = (FI, ROWOF, from, to) => {
    const res = new Float32Array((to - from) * 8);
    for (let i = from; i < to; i++) {
      const { curve, trades } = sim(G[i], FI, ROWOF), o = (i - from) * 8;
      res[o] = cagr(curve, a0, a1, cal) ?? NaN; res[o + 1] = maxDD(curve, a0, a1); res[o + 2] = cagr(curve, c0, c1, cal) ?? NaN; res[o + 3] = maxDD(curve, c0, c1);
      res[o + 4] = cagr(curve, l0, l1, cal) ?? NaN; res[o + 5] = maxDD(curve, l0, l1); res[o + 6] = trades; res[o + 7] = cagr(curve, a0, l1, cal) ?? NaN;
    }
    return res;
  };
  if (workerData.seed == null) {
    parentPort.postMessage({ from: workerData.from, res: evalAll(FI0, mkRowOf(FI0), workerData.from, workerData.to) });
  } else {
    /* Zufalls-Messlatte: je Signalwoche Aktien vertauschen */
    let x = workerData.seed * 2654435761 >>> 0; const rnd = () => ((x = (x ^ (x << 13)) >>> 0, x = (x ^ (x >>> 17)) >>> 0, x = (x ^ (x << 5)) >>> 0) / 4294967296);
    const FI = FI0.slice();
    for (let s = 0; s < S; s++) for (let r = ROFF[s + 1] - 1; r > ROFF[s]; r--) { const k = ROFF[s] + Math.floor(rnd() * (r - ROFF[s] + 1)); const t = FI[r]; FI[r] = FI[k]; FI[k] = t; }
    const res = evalAll(FI, mkRowOf(FI), 0, G.length);
    parentPort.postMessage({ seed: workerData.seed, res });
  }
  process.exit(0);
}

/* ---------------------------------------------------------- Hauptprozess */
const OUT = arg("out", null); if (!OUT) { console.error("--out fehlt"); process.exit(2); }
const UNI = arg("universe", "sp"), FROM = arg("from", "2005-01-01"), STEP = Number(arg("step", 2)), WORKERS = Number(arg("workers", 4));
const NULLK = Number(arg("null", 8)), COST = Number(arg("cost", UNI === "all" ? 0.002 : 0.001)), LIMIT = Number(arg("limit", 0)), SMALL = arg("grid", "") === "klein";
const SEARCH_END = "2016-12-31", LOCKW = 52;
const ENGINE = join(ROOT, "quant/engines/technical/elliott/elliott-topdown.js");
const TD = req(ENGINE), SS = req(join(ROOT, "quant/engines/technical/elliott/setup-score.js")), ID = req(join(ROOT, "core/identity.js"));
const fileOf = (tk, suffix = "") => { try { return ID.securityIdForTicker(tk) + suffix + ".json"; } catch { return null; } };   // ADR-001
function weekKey(d) { const t = Date.parse(d + "T00:00:00Z"), day = (new Date(t).getUTCDay() + 2) % 7; return new Date(t - day * 864e5).toISOString().slice(0, 10); }
const T0 = Date.now(), sec = () => Math.round((Date.now() - T0) / 1000);

const EXTRA = arg("extra-dir", null), dirOf = {};
const extraFiles = EXTRA && existsSync(EXTRA) ? readdirSync(EXTRA).filter((f) => f.endsWith("__d.json")) : [];
extraFiles.forEach((f) => (dirOf[f] = EXTRA));
const allFiles = readdirSync(D).filter((f) => f.startsWith("ref_") && f.endsWith(".json")).concat(extraFiles);

/* Kurse aller Reihen (für RS-Querschnitt und Universum) */
const ser = {};
for (const f of allFiles) {
  let j; try { j = JSON.parse(readFileSync(join(dirOf[f] || D, f), "utf8")); } catch { continue; }
  const pts = j.points || []; if (pts.length < 30) continue;
  ser[f] = { t: pts.map((p) => p[0]), c: pts.map((p) => p[1]), term: j.terminal || null };
}
const bser = (s) => JSON.parse(readFileSync(join(ROOT, "quant/data/market/multi-asset/series", s + ".json"), "utf8")).points;
const wmap = (pts) => { const m = new Map(); for (const [d, v] of pts) m.set(weekKey(d), v); return m; };
const SPY = wmap(bser("SPY")), QQQ = wmap(bser("QQQ"));
const cal = [...SPY.keys()].filter((k) => k >= weekKey(FROM)).sort();
const N = cal.length, wOf = new Map(cal.map((k, i) => [k, i]));

/* Universum und Mitgliedschaft */
let uni = [], memberAt = () => true, pitInfo = null;
if (UNI === "sp") {
  const PIT = arg("pit", null); if (!PIT) { console.error("--pit fehlt"); process.exit(2); }
  const iv = {}; let n = 0, ok = 0;
  for (const ln of readFileSync(PIT, "utf8").trim().split(/\r?\n/).slice(1)) {
    const [tk, a, b] = ln.split(","); const end = b || "9999-12-31"; if (end < FROM) continue; n++;
    const cands = [...new Set([tk, tk.replace(".", "")].flatMap((x) => [fileOf(x), fileOf(x, "__d")]))].filter((x) => x && ser[x]);
    const lo = a > FROM ? a : FROM; let fn = null, best = 0;
    for (const x of cands) { const s = ser[x], s0 = s.t[0], s1 = s.t[s.t.length - 1]; const ov = Date.parse(s1 < end ? s1 : end) - Date.parse(s0 > lo ? s0 : lo); if (ov > best) { best = ov; fn = x; } }
    if (!fn) continue; ok++; (iv[fn] = iv[fn] || []).push([weekKey(a), end]);
  }
  uni = Object.keys(iv); memberAt = (f, k) => iv[f].some(([a, b]) => k >= a && k <= b); pitInfo = { intervalle: n, mitKursreihe: ok };
} else if (UNI === "ndx") {
  uni = JSON.parse(readFileSync(join(ROOT, "quant/data/market/index-membership/NDX.json"), "utf8")).members.map((m) => fileOf(m.symbol)).filter((f) => f && ser[f]);
} else {
  uni = Object.keys(ser);
}
uni.sort(); if (LIMIT) uni = uni.slice(0, LIMIT);
const M = uni.length, fIdx = new Map(uni.map((f, i) => [f, i]));
const BENCH = UNI === "ndx" ? QQQ : SPY, benchName = UNI === "ndx" ? "QQQ" : "SPY";
console.error(`[grosssuche] ${UNI}: ${M} Aktien, ${N} Wochen, ab ${cal[0]} (${sec()} s)`);

/* Kursmatrix (Wochenschluss je Kalenderwoche), Ende und Erlös bei Delisting */
const PR = new Float64Array(new SharedArrayBuffer(8 * M * N)).fill(NaN), END = new Int32Array(new SharedArrayBuffer(4 * M)).fill(-1), REC = new Float64Array(new SharedArrayBuffer(8 * M)).fill(1);
uni.forEach((f, i) => { const s = ser[f]; for (let j = 0; j < s.t.length; j++) { const w = wOf.get(weekKey(s.t[j])); if (w !== undefined) { PR[i * N + w] = s.c[j]; END[i] = Math.max(END[i], w); } } if (s.term) REC[i] = s.term.recovery; });

/* Relative Stärke (26 Wochen) im Querschnitt aller Reihen */
const R26 = new Map();
for (const f in ser) { const s = ser[f]; for (let i = 26; i < s.c.length; i++) { const v = s.c[i] / s.c[i - 26] - 1; if (!isFinite(v)) continue; const k = weekKey(s.t[i]); if (!R26.has(k)) R26.set(k, []); R26.get(k).push(v); } }
for (const [, a] of R26) a.sort((x, y) => x - y);
const rsPct = (k, v) => { const a = R26.get(k); if (!a || a.length < 50) return null; let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < v) lo = m + 1; else hi = m; } return lo / a.length; };

/* Signalwochen und Schnittdaten je Aktie (nur als Mitglied, ≥ 104 Wochen Historie, Kurs ≥ 5 $ bei „all“) */
const SIGW = cal.map((_, i) => i).filter((i) => i % STEP === 0), S = SIGW.length, sigSet = new Set(SIGW.map((i) => cal[i]));
const cutsOf = {}, posOf = {};
for (const f of uni) {
  const s = ser[f], m = new Map(); const cuts = [];
  for (let j = 104; j < s.t.length; j++) { const k = weekKey(s.t[j]); if (!sigSet.has(k) || !memberAt(f, k)) continue; if (UNI === "all" && !(s.c[j] >= 5)) continue; cuts.push(s.t[j]); m.set(k, j); }
  cutsOf[f] = cuts; posOf[f] = m;
}
const chunks = Array.from({ length: WORKERS }, () => []); uni.forEach((f, i) => chunks[i % WORKERS].push(f));
const parts = await Promise.all(chunks.map((files) => new Promise((res, rej) => {
  const w = new Worker(fileURLToPath(import.meta.url), { workerData: { job: "signale", files, engine: ENGINE, cutsOf: Object.fromEntries(files.map((f) => [f, cutsOf[f]])), dirs: dirOf }, argv: [] });
  w.on("message", res); w.on("error", rej);
})));
const SIG = Object.assign({}, ...parts);
console.error(`[grosssuche] Signale fertig (${sec()} s)`);

/* Zeilen je Signalwoche */
const rows = [], ROFF = new Int32Array(new SharedArrayBuffer(4 * (S + 1)));
for (let s = 0; s < S; s++) {
  ROFF[s] = rows.length / RS; const k = cal[SIGW[s]];
  for (const f of uni) {
    const j = posOf[f].get(k); if (j === undefined) continue;
    const sg = SIG[f] && SIG[f][ser[f].t[j]]; if (!sg) continue;
    const c = ser[f].c, pp = SS.priceParts(c, j); if (!pp) continue;
    const rs = rsPct(k, c[j] / c[j - 26] - 1);
    const e = SS.score({ rs, trend: pp.trend, mom: pp.mom, elliott: sg[0] === 1 ? "UP" : sg[0] === -1 ? "DOWN" : null }), m = SS.score({ rs, trend: pp.trend, mom: pp.mom, elliott: null });
    let ath = 0; for (let i = 0; i <= j; i++) if (c[i] > ath) ath = c[i];
    rows.push(fIdx.get(f), sg[1], sg[0], e.v, m.v, rs ?? 0, 1 - c[j] / ath, sg[3], sg[2], sg[3]);
  }
}
ROFF[S] = rows.length / RS;
const ROWS = new Float64Array(new SharedArrayBuffer(8 * rows.length)); ROWS.set(rows);
const SIGW_A = new Int32Array(new SharedArrayBuffer(4 * S)); SIGW_A.set(SIGW);
const SIGNO = new Int32Array(new SharedArrayBuffer(4 * N)).fill(-1); SIGW.forEach((w, s) => (SIGNO[w] = s));
const X = { N, M, PR, END, REC, SIGW: SIGW_A, ROFF, ROWS, SIGNO, COST };
const nRows = rows.length / RS;
console.error(`[grosssuche] ${nRows} Signalzeilen (${sec()} s)`);

/* Zeiträume */
let a1 = 0; while (a1 + 1 < N && cal[a1 + 1] <= SEARCH_END) a1++;
const per = { a0: 0, a1, c0: a1, c1: N - 1 - LOCKW, l0: N - 1 - LOCKW, l1: N - 1 };
const benchCurve = Float64Array.from(cal.map((k) => BENCH.get(k) ?? NaN));
for (let i = 1; i < N; i++) if (!(benchCurve[i] > 0)) benchCurve[i] = benchCurve[i - 1];
/* Gleichgewicht aller Mitglieder (Signalzeilen), alle 4 Wochen neu gewichtet */
const ewCurve = new Float64Array(N); {
  let v = 1, held = null;
  for (let w = 0; w < N; w++) {
    if (held) { let s = 0, n = 0; for (const [f, p0] of held) { let p = PR[f * N + w]; if (!(p > 0)) p = w > END[f] ? PR[f * N + END[f]] * REC[f] : p0; s += p / p0; n++; } if (n) v = held.v * s / n; }
    const s = SIGNO[w];
    if (s >= 0 && (!held || s % 2 === 0)) { const h = []; for (let r = ROFF[s]; r < ROFF[s + 1]; r++) { const f = ROWS[r * RS], p = PR[f * N + w]; if (p > 0) h.push([f, p]); } if (h.length) { held = h; held.v = v; } }
    ewCurve[w] = v;
  }
}
const pstat = (curve) => ({ suche: cagr(curve, per.a0, per.a1, cal), bestaetigung: cagr(curve, per.c0, per.c1, cal), gesperrt: cagr(curve, per.l0, per.l1, cal), gesamt: cagr(curve, per.a0, per.l1, cal),
  maxVerlustSuche: maxDD(curve, per.a0, per.a1), maxVerlustBestaetigung: maxDD(curve, per.c0, per.c1) });
const BS = pstat(benchCurve), EW = pstat(ewCurve);

/* Vorab festgelegte Regeln ohne Suche (--regeln "S,sc,rs,dd,mu,rk,ex,ho,mx;…"): ehrlicher Einzeltest */
if (arg("regeln", null)) {
  const simF = makeSim(X), FIx = new Int32Array(nRows); for (let r = 0; r < nRows; r++) FIx[r] = ROWS[r * RS];
  const RO = new Int32Array(S * M).fill(-1); for (let s = 0; s < S; s++) for (let r = ROFF[s]; r < ROFF[s + 1]; r++) RO[s * M + FIx[r]] = r;
  const p1 = (x) => (x == null || !isFinite(x) ? null : Math.round(x * 1000) / 10);
  const rows = arg("regeln").split(";").filter(Boolean).map((t) => { const [S_, sc, rs, dd, mu, rk, ex, ho, mx] = t.split(",").map(Number); const c = { S: S_, sc, rs, dd, mu, rk, ex, ho, mx };
    const log = []; const { curve, trades } = simF(c, FIx, RO, log);
    return { regel: cfgName(c), suche: p1(cagr(curve, per.a0, per.a1, cal)), bestaetigung: p1(cagr(curve, per.c0, per.c1, cal)), gesperrt: p1(cagr(curve, per.l0, per.l1, cal)), gesamt: p1(cagr(curve, per.a0, per.l1, cal)),
      maxVerlust: p1(maxDD(curve, per.a0, per.l1)), trades, tradesUeber300: log.filter((x) => x.r >= 3).length, tradesUeber900: log.filter((x) => x.r >= 9).length, gewinnQuote: p1(log.filter((x) => x.r > 0).length / Math.max(1, log.length)) }; });
  const r1 = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, p1(v)]));
  const out = { universum: UNI, index: benchName, indexWerte: r1(BS), gleichgewicht: r1(EW), regeln: rows };
  mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, "regeln.json"), JSON.stringify(out, null, 1));
  console.log("REGELN " + JSON.stringify(out)); process.exit(0);
}
/* Gitter echt (verteilt) und Zufalls-Messlatte */
const G = grid(SMALL), NG = G.length;
const run = (wd) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: Object.assign({ job: "gitter", X, per, cal, small: SMALL }, wd), argv: [] }); w.on("message", res); w.on("error", rej); });
const REAL = new Float32Array(NG * 8);
{
  const sl = Math.ceil(NG / WORKERS), jobs = [];
  for (let i = 0; i < WORKERS; i++) { const from = i * sl, to = Math.min(NG, from + sl); if (from < to) jobs.push(run({ from, to })); }
  for (const r of await Promise.all(jobs)) REAL.set(r.res, r.from * 8);
}
console.error(`[grosssuche] Gitter ${NG} Regeln fertig (${sec()} s)`);
const NULLS = [];
for (let k = 0; k < NULLK; k += WORKERS) {
  const jobs = []; for (let j = k; j < Math.min(NULLK, k + WORKERS); j++) jobs.push(run({ seed: j + 1 }));
  for (const r of await Promise.all(jobs)) NULLS.push(r.res);
  console.error(`[grosssuche] Zufall ${NULLS.length}/${NULLK} (${sec()} s)`);
}

/* Auswahl und Auswertung */
const valid = (R, i) => isFinite(R[i * 8]) && R[i * 8 + 1] >= -0.6 && R[i * 8 + 6] >= 40;
const bestOf = (R) => { let b = -1; for (let i = 0; i < NG; i++) if (valid(R, i) && (b < 0 || R[i * 8] > R[b * 8])) b = i; return b; };
const rd = (x, d = 1) => x == null || !isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d, pc = (x) => rd(x * 100);
const row = (R, i) => ({ regel: cfgName(G[i]), suche: pc(R[i * 8]), maxVerlustSuche: pc(R[i * 8 + 1]), bestaetigung: pc(R[i * 8 + 2]), maxVerlustBestaetigung: pc(R[i * 8 + 3]), gesperrt: pc(R[i * 8 + 4]), gesamt: pc(R[i * 8 + 7]), trades: R[i * 8 + 6],
  ueberSuche: pc(R[i * 8] - BS.suche), ueberBestaetigung: pc(R[i * 8 + 2] - BS.bestaetigung), ueberGesperrt: pc(R[i * 8 + 4] - BS.gesperrt) });
const order = [...Array(NG).keys()].filter((i) => valid(REAL, i)).sort((a, b) => REAL[b * 8] - REAL[a * 8]);
const best = order[0];
const nullBest = NULLS.map((R) => { const b = bestOf(R); return b < 0 ? null : { suche: pc(R[b * 8]), bestaetigung: pc(R[b * 8 + 2]), regel: cfgName(G[b]) }; });
/* Rangkorrelation Suche ↔ Bestätigung über alle gültigen Regeln (ist eine gute Suche-Regel auch später gut?) */
const spear = (() => { const ids = order.filter((i) => isFinite(REAL[i * 8 + 2])); const n = ids.length; if (n < 10) return null;
  const rk = (arr) => { const o = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]); const r = new Array(n); o.forEach(([, i], j) => (r[i] = j)); return r; };
  const x = rk(ids.map((i) => REAL[i * 8])), y = rk(ids.map((i) => REAL[i * 8 + 2])); let d = 0; for (let i = 0; i < n; i++) d += (x[i] - y[i]) ** 2; return rd(1 - (6 * d) / (n * (n * n - 1)), 3); })();
const topPct = order.slice(0, Math.max(1, Math.floor(order.length / 100)));
const med = (a) => { const b = a.filter((v) => isFinite(v)).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
const nullTop = NULLS.map((R) => { const o = [...Array(NG).keys()].filter((i) => valid(R, i)).sort((a, b) => R[b * 8] - R[a * 8]).slice(0, Math.max(1, Math.floor(order.length / 100))); return med(o.map((i) => R[i * 8 + 2])); });
/* je Wellenlage die beste Regel (zeigt, was Elliott selbst beiträgt: S0 = ohne Elliott) */
const jeLage = Object.fromEntries(STATES.map((n, S) => { const i = order.find((j) => G[j].S === S); return [n, i === undefined ? null : row(REAL, i)]; }));
const jeAusstieg = Object.fromEntries(EXITS.map((n, e) => { const i = order.find((j) => G[j].ex === e); return [n, i === undefined ? null : row(REAL, i)]; }));

/* Beste Regel im Detail: Trades, große Gewinner, Beispiele heute gelisteter Titel */
const sim = makeSim(X), FI0 = new Int32Array(nRows); for (let r = 0; r < nRows; r++) FI0[r] = ROWS[r * RS];
const ROWOF = new Int32Array(S * M).fill(-1); for (let s = 0; s < S; s++) for (let r = ROFF[s]; r < ROFF[s + 1]; r++) ROWOF[s * M + FI0[r]] = r;
let detail = null;
if (best !== undefined) {
  const log = []; sim(G[best], FI0, ROWOF, log);
  const big = (x) => log.filter((t) => t.r >= x).length, prof = log.reduce((s, t) => s + Math.max(0, t.r), 0);
  const EX = ["PLTR", "NVDA", "TSLA", "AMD", "NFLX", "AAPL", "META", "AVGO", "SMCI", "AXON", "OSCR", "CELH", "ANET", "CRWD", "NET", "APP"];
  const beispiele = {};
  for (const tk of EX) { const f = fileOf(tk); if (!fIdx.has(f)) continue; const fi = fIdx.get(f); const L = log.filter((t) => t.f === fi);
    if (L.length) beispiele[tk] = L.map((t) => ({ kauf: cal[t.w0], verkauf: cal[t.w], rendite: pc(t.r), grund: t.why })); }
  detail = { trades: log.length, gewinnQuote: pc(log.filter((t) => t.r > 0).length / Math.max(1, log.length)), medianTrade: pc(med(log.map((t) => t.r))),
    mittlereHaltedauerWochen: Math.round(log.reduce((s, t) => s + t.w - t.w0, 0) / Math.max(1, log.length)),
    tradesUeber100: big(1), tradesUeber300: big(3), tradesUeber900: big(9), anteilGewinnAusTop10Prozent: rd(log.map((t) => Math.max(0, t.r)).sort((a, b) => b - a).slice(0, Math.ceil(log.length / 10)).reduce((s, x) => s + x, 0) / Math.max(1e-9, prof), 3),
    ausstieg: log.reduce((o, t) => ((o[t.why] = (o[t.why] || 0) + 1), o), {}), beispiele };
}

/* Gewinner-Fingerabdruck: Anteil der Signalzeilen mit ≥ 3× / ≥ 5× binnen 156 Wochen, je Filterkombination */
const Y3 = new Uint8Array(nRows), Y5 = new Uint8Array(nRows), OK = new Uint8Array(nRows);
for (let s = 0; s < S; s++) { const w0 = SIGW[s]; for (let r = ROFF[s]; r < ROFF[s + 1]; r++) {
  const f = ROWS[r * RS], p0 = PR[f * N + w0]; if (!(p0 > 0)) continue; const wEnd = Math.min(N - 1, w0 + 156);
  if (wEnd - w0 < 156 && END[f] >= N - 1) continue;   // noch keine 3 Jahre Zukunft
  let mx = 0; for (let w = w0 + 1; w <= wEnd; w++) { const p = PR[f * N + w]; if (p > mx) mx = p; }
  OK[r] = 1; Y3[r] = mx >= 3 * p0 ? 1 : 0; Y5[r] = mx >= 5 * p0 ? 1 : 0; } }
const FV = { sc: [0, 50, 65, 80], rs: [0, 0.7, 0.9], dd: [0, 0.3, 0.6], mu: [0, 1.5, 2.5, 4] };
const cell = {}, base = { suche: [0, 0, 0], bestaetigung: [0, 0, 0] };
for (let s = 0; s < S; s++) { const p = SIGW[s] <= per.a1 ? "suche" : SIGW[s] <= per.c1 ? "bestaetigung" : null; if (!p) continue;
  for (let r = ROFF[s]; r < ROFF[s + 1]; r++) { if (!OK[r]) continue; const o = r * RS; base[p][0]++; base[p][1] += Y3[r]; base[p][2] += Y5[r];
    for (let St = 0; St < 8; St++) { if (!stOk(St, ROWS[o + 1], ROWS[o + 2])) continue; const sc = St === 0 ? ROWS[o + 4] : ROWS[o + 3];
      for (const a of FV.sc) { if (sc < a) break; for (const b of FV.rs) { if (ROWS[o + 5] < b) break; for (const c of FV.dd) { if (ROWS[o + 6] < c) break; for (const d of FV.mu) { if (d > 0 && !(ROWS[o + 7] >= d)) break;
        const key = `${STATES[St]} score≥${a} rs≥${b} abstandATH≥${c} ziel≥${d}×`; const C = (cell[key] = cell[key] || { suche: [0, 0, 0], bestaetigung: [0, 0, 0] }); C[p][0]++; C[p][1] += Y3[r]; C[p][2] += Y5[r]; } } } } } } }
const rate = (a) => (a[0] ? a[2] / a[0] : null), rate3 = (a) => (a[0] ? a[1] / a[0] : null);
const fp = Object.entries(cell).filter(([, C]) => C.suche[0] >= 200 && C.bestaetigung[0] >= 100).map(([k, C]) => ({ filter: k, signaleSuche: C.suche[0], signaleBestaetigung: C.bestaetigung[0],
  verfuenffachtSuche: pc(rate(C.suche)), verfuenffachtBestaetigung: pc(rate(C.bestaetigung)), verdreifachtSuche: pc(rate3(C.suche)), verdreifachtBestaetigung: pc(rate3(C.bestaetigung)),
  faktorSuche: rd(rate(C.suche) / rate(base.suche), 2), faktorBestaetigung: rd(rate(C.bestaetigung) / rate(base.bestaetigung), 2) }));
const fingerabdruck = { grundquote: { suche: { signale: base.suche[0], verdreifacht: pc(rate3(base.suche)), verfuenffacht: pc(rate(base.suche)) }, bestaetigung: { signale: base.bestaetigung[0], verdreifacht: pc(rate3(base.bestaetigung)), verfuenffacht: pc(rate(base.bestaetigung)) } },
  besteNachSuche: fp.slice().sort((a, b) => b.faktorSuche - a.faktorSuche).slice(0, 25),
  ohneElliottBeste: fp.filter((x) => x.filter.startsWith("S0")).sort((a, b) => b.faktorSuche - a.faktorSuche).slice(0, 5) };

const nb = nullBest.filter(Boolean);
const urteil = best === undefined ? null : {
  besteSucheUeberAllenZufallsBesten: nb.every((n) => REAL[best * 8] * 100 > n.suche),
  zufallsBesteSuche: nb.map((n) => n.suche),
  bestaetigungSchlaegtIndex: REAL[best * 8 + 2] > BS.bestaetigung,
  bestaetigungSchlaegtGleichgewicht: REAL[best * 8 + 2] > EW.bestaetigung,
  gesperrtNichtMehrAls5PpUnterIndex: REAL[best * 8 + 4] > BS.gesperrt - 0.05,
};
/* ndx: heutige Mitglieder (Überlebende-Verzerrung) – dort muss die Regel zusätzlich das Gleichgewicht derselben Aktien schlagen */
if (urteil) urteil.bestanden = urteil.besteSucheUeberAllenZufallsBesten && urteil.bestaetigungSchlaegtIndex && urteil.gesperrtNichtMehrAls5PpUnterIndex && (UNI !== "ndx" || urteil.bestaetigungSchlaegtGleichgewicht);
const result = { schema: "vu-elliott-grosssuche-1", label: "Forschung, nicht zertifiziert", engine: TD.VERSION, generatedAt: new Date().toISOString(),
  params: { universum: UNI, index: benchName, aktien: M, wochen: N, ab: cal[0], bis: cal[N - 1], schritt: STEP, kosten: COST, signalzeilen: nRows, regeln: NG, zufallsLaeufe: NULLK, pit: pitInfo,
    suche: [cal[per.a0], cal[per.a1]], bestaetigung: [cal[per.c0], cal[per.c1]], gesperrt: [cal[per.l0], cal[per.l1]], sekunden: sec() },
  index: Object.fromEntries(Object.entries(BS).map(([k, v]) => [k, pc(v)])), gleichgewicht: Object.fromEntries(Object.entries(EW).map(([k, v]) => [k, pc(v)])),
  urteil, beste: best === undefined ? null : row(REAL, best), besteDetail: detail, top20: order.slice(0, 20).map((i) => row(REAL, i)),
  robustheit: { gueltigeRegeln: order.length, rangkorrelationSucheBestaetigung: spear, medianBestaetigungTop1Prozent: pc(med(topPct.map((i) => REAL[i * 8 + 2]))), medianBestaetigungAlle: pc(med(order.map((i) => REAL[i * 8 + 2]))),
    zufallMedianBestaetigungTop1Prozent: nullTop.map(pc), anteilTop1ProzentSchlaegtIndexInBestaetigung: pc(topPct.filter((i) => REAL[i * 8 + 2] > BS.bestaetigung).length / topPct.length) },
  zufallsBeste: nullBest, jeLage, jeAusstieg, fingerabdruck };
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "grosssuche.json"), JSON.stringify(result, null, 1));
console.log("GROSS " + JSON.stringify({ params: result.params, index: result.index, gleichgewicht: result.gleichgewicht, urteil, beste: result.beste, robustheit: result.robustheit }));
console.error(`[grosssuche] fertig (${sec()} s)`);
