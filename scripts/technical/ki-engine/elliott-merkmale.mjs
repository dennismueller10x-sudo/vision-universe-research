#!/usr/bin/env node
/* Technical KI-Engine – Elliott-Merkmale (Owner 21.12.2026; Forschung, nicht zertifiziert).
   Rechnet für jede Aktie des Universums jede --step-te Woche die Zählung von oben (elliott-topdown.js, kausal: nur Wochenschlüsse
   bis zu dieser Woche) und legt die Geometrie als Zahlen ab, damit das lernende Modell (research.mjs --elliott-dir) sie als
   Merkmale nutzen kann. Schreibt je Reihe eine Datei <Reihe>.json nach --out: { k: [Wochenschlüssel], x: [[Merkmale…]] }.
   Merkmale (ELLIOTT_FEAT, Reihenfolge fest):
     eDir    Richtung der Hauptzählung (+1 auf, −1 ab, 0 ohne)
     eKind   Art: 1 Impuls, 2 Diagonale, 3 Zigzag, 4 Flat, 5 Dreieck, 6 Kombination, 0 sonst
     eLab    laufende Welle: 1–5, A=6, B=7, C=8, W=9, X=10, Y=11, sonst 0
     eDev    laufende Welle noch in Entwicklung (1/0)
     eScore  Güte der Hauptzählung (0–1)
     ePlan   Richtung des Pfads (planDir: +1 auf, −1 ab, 0 ohne)
     eInvB   log(Kurs / Ungültig-Marke), wenn die Marke darunter liegt
     eInvA   log(Ungültig-Marke / Kurs), wenn die Marke darüber liegt
     eP0     Richtung des nächsten Schritts im Pfad
     eZlo    log(untere Kante der Basiszone des nächsten Schritts / Kurs)
     eZhi    log(obere Kante der Basiszone des nächsten Schritts / Kurs)
     eTgt    log(erste nicht erreichte Zielkante des ersten Aufwärtsschritts / Kurs)
     eAlt    Alternativzählung: +1 gleiche Richtung, −1 andere Richtung, 0 keine
     eW1     log-Faktor der ersten Welle der Hauptzählung
     eAge    Wochen seit Beginn der laufenden Welle
     eFit    Richtlinien-Übereinstimmung der Hauptzählung
   Aufruf: node scripts/technical/ki-engine/elliott-merkmale.mjs --out DIR [--pit CSV] [--extra-dir DIR] [--index SP500,NDX]
           [--from 2005-01-01] [--step 2] [--workers N] [--limit N] */
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

export const ELLIOTT_FEAT = ["eDir", "eKind", "eLab", "eDev", "eScore", "ePlan", "eInvB", "eInvA", "eP0", "eZlo", "eZhi", "eTgt", "eAlt", "eW1", "eAge", "eFit"];
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const req = createRequire(import.meta.url);
const D = join(ROOT, "quant/data/market/discover-series-long");
const KIND = { IMPULSE: 1, DIAGONAL: 2, ENDING_DIAGONAL: 2, LEADING_DIAGONAL: 2, ZIGZAG: 3, FLAT: 4, TRIANGLE: 5, COMBINATION: 6, DOUBLE_THREE: 6, WXY: 6 };
const LAB = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, A: 6, B: 7, C: 8, W: 9, X: 10, Y: 11 };
export function weekKey(d) { const t = Date.parse(d + "T00:00:00Z"), day = (new Date(t).getUTCDay() + 2) % 7; return new Date(t - day * 864e5).toISOString().slice(0, 10); }   // wie research.mjs

/** Merkmale aus einem Ergebnis von analyzeTopDown (r) beim Kurs c; Wochenzeiten t für das Alter der Welle. */
export function featuresOf(r, c, t, a, planDir) {
  const x = new Array(ELLIOTT_FEAT.length).fill(NaN), set = (n, v) => { x[ELLIOTT_FEAT.indexOf(n)] = typeof v === "number" && isFinite(v) ? v : NaN; };
  if (!r || r.status !== "OK" || !r.primary) { set("eDir", 0); set("ePlan", 0); set("eAlt", 0); return x; }
  const p = r.primary, P = r.path || [], lg = (v) => (v > 0 && c > 0 ? Math.log(v / c) : NaN);
  set("eDir", p.direction === "UP" ? 1 : p.direction === "DOWN" ? -1 : 0);
  set("eKind", KIND[p.kind] ?? 0);
  set("eLab", p.current ? LAB[p.current.label] ?? 0 : 0);
  set("eDev", p.current && p.current.status === "DEVELOPING" ? 1 : 0);
  set("eScore", p.score);
  set("ePlan", P.length ? (planDir(P) === "UP" ? 1 : planDir(P) === "DOWN" ? -1 : 0) : 0);
  const inv = p.invalidation;
  if (inv && inv.price > 0) { if (inv.direction === "below") set("eInvB", Math.log(c / inv.price)); else set("eInvA", Math.log(inv.price / c)); }
  const s0 = P[0];
  if (s0) {
    set("eP0", s0.direction === "UP" ? 1 : -1);
    const zb = s0.zone && s0.zone.tiers && s0.zone.tiers.find((z) => z.tier === "BASE");
    if (zb) { set("eZlo", lg(zb.low)); set("eZhi", lg(zb.high)); }
  }
  const up1 = P.find((s) => s.direction === "UP" && !s.exhausted), z1 = up1 && up1.zone && up1.zone.tiers.find((z) => !z.passed);
  if (z1) set("eTgt", lg(z1.low));
  const alt = r.alternative;
  set("eAlt", alt && alt.direction ? (alt.direction === p.direction ? 1 : -1) : 0);
  const W = p.waves || [];
  if (W[0] && W[0].fromPrice > 0 && W[0].toPrice > 0) set("eW1", Math.log(W[0].toPrice / W[0].fromPrice));
  const cw = p.current && W.find((w) => w.label === p.current.label);
  if (cw && cw.fromTime) { let k = a; while (k > 0 && t[k] > cw.fromTime) k--; set("eAge", a - k); }
  if (typeof p.guidelineFit === "number") set("eFit", p.guidelineFit); else if (p.guidelineFit && typeof p.guidelineFit.score === "number") set("eFit", p.guidelineFit.score);
  return x;
}

if (!isMainThread) {
  const { files, dirs, from, step, out } = workerData;
  const TD = req(join(ROOT, "quant/engines/technical/elliott/elliott-topdown.js")), SS = req(join(ROOT, "quant/engines/technical/elliott/setup-score.js"));
  let n = 0;
  for (const f of files) {
    let j; try { j = JSON.parse(readFileSync(join(dirs[f] || D, f), "utf8")); } catch { continue; }
    const pts = (j.points || []).filter((p) => p[1] > 0); if (pts.length < 110) continue;
    const c = pts.map((p) => p[1]), t = pts.map((p) => p[0]), k = [], x = [];
    for (let a = 104; a < pts.length; a++) {
      if (t[a] < from || (a - 104) % step !== 0) continue;
      let r = null; try { r = TD.analyzeTopDown({ close: c, times: t, asOfIndex: a }); } catch { r = null; }
      k.push(weekKey(t[a])); x.push(featuresOf(r, c[a], t, a, SS.planDir).map((v) => (Number.isNaN(v) ? null : +v.toFixed(5))));
    }
    writeFileSync(join(out, f), JSON.stringify({ k, x })); n++;
  }
  parentPort.postMessage(n);
  process.exit(0);
}

const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
if (import.meta.url === `file://${process.argv[1]}`) {
  const OUT = arg("out", null); if (!OUT) { console.error("--out fehlt"); process.exit(2); }
  const PIT = arg("pit", null), EXTRA = arg("extra-dir", null), FROM = arg("from", "2005-01-01"), STEP = Number(arg("step", 2));
  const WORKERS = Number(arg("workers", 4)), LIMIT = Number(arg("limit", 0)), INDEX = arg("index", "SP500,NDX").split(",");
  const ID = req(join(ROOT, "core/identity.js"));   // ADR-001
  const fileOf = (tk, s = "") => { try { return ID.securityIdForTicker(tk) + s + ".json"; } catch { return null; } };
  const dirs = {}; if (EXTRA && existsSync(EXTRA)) readdirSync(EXTRA).filter((f) => f.endsWith("__d.json")).forEach((f) => (dirs[f] = EXTRA));
  const files = new Set();
  if (PIT) {
    for (const ln of readFileSync(PIT, "utf8").trim().split(/\r?\n/).slice(1)) {
      const [tk, , b] = ln.split(","); if ((b || "9999-12-31") < FROM) continue;
      for (const x of [tk, tk.replace(".", "")].flatMap((y) => [fileOf(y), fileOf(y, "__d")])) if (x && (dirs[x] || existsSync(join(D, x)))) files.add(x);
    }
  } else {
    for (const id of INDEX) { const p = join(ROOT, "quant/data/market/index-membership", id + ".json"); if (!existsSync(p)) continue; for (const m of JSON.parse(readFileSync(p, "utf8")).members) { const f = fileOf(m.symbol); if (f && existsSync(join(D, f))) files.add(f); } }
  }
  let list = [...files].sort(); if (LIMIT > 0) list = list.slice(0, LIMIT);
  mkdirSync(OUT, { recursive: true });
  const t0 = Date.now(), chunks = Array.from({ length: WORKERS }, () => []); list.forEach((f, i) => chunks[i % WORKERS].push(f));
  const done = await Promise.all(chunks.map((fs) => new Promise((res, rej) => { const w = new Worker(fileURLToPath(import.meta.url), { workerData: { files: fs, dirs, from: FROM, step: STEP, out: OUT }, argv: [] }); w.on("message", res); w.on("error", rej); })));
  console.log("ELLIOTT_MERKMALE " + JSON.stringify({ reihen: list.length, geschrieben: done.reduce((a, b) => a + b, 0), schritt: STEP, ab: FROM, sekunden: Math.round((Date.now() - t0) / 1000) }));
}
