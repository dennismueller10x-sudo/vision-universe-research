#!/usr/bin/env node
/* Grosssuche Berichte, Teil 8 (Folgetest E): Lassen sich die Regeln, die spaetere Verdreifacher haeufiger treffen, auch als Depot nutzen?
   Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md. Regeln: gewinner-regeln.json (je Runde 100, nur aus den Jahren davor gelernt).
   Je Pruefmonat zaehlt jede Regel eine Stimme; gehalten werden die 25, 50 oder 100 Aktien mit den meisten Stimmen, 12 oder 24 Monate, nach Kosten.
   Vergleich mit allen Aktien und mit gleich stark schwankenden Aktien (unterstes Fuenftel lowVol), dazu Anteil verdreifacht, halbiert, Median.
   Aufruf: gewinnerpool.mjs --tafel=<ordner> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import { lesen } from "./tafel.mjs";
import { RUNDEN, tWert, blockP, trifft } from "./suche.mjs";
const WORT = { "oberstes Fünftel": [">=", 0.8], "obere Hälfte": [">=", 0.5], "unterstes Fünftel": ["<=", 0.2], "untere Hälfte": ["<=", 0.5] };
const ok = (x) => x === x && x !== undefined, av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export function bedingung(text, spalten) {
  const m = /^(.+): (.+)$/.exec(text), n = m ? m[1] : text.replace(/^nicht /, ""), j = spalten.indexOf(n);
  if (j < 0 || (m && !WORT[m[2]])) throw new Error("Bedingung unbekannt: " + text);
  const [op, x] = m ? WORT[m[2]] : [text.startsWith("nicht ") ? "<=" : ">=", 0.5];
  return { j, op, x };
}
export function pool(t, runden, { rang = 1000, groessen = [25, 50, 100], horizonte = [12, 24] } = {}) {
  const { K, monate, spalten } = t.meta, H = t.meta.horizonte.length, jv = spalten.indexOf("lowVol"), start = []; let o = 0;
  for (const m of monate) { start.push(o); o += m.n; }
  const R = runden.map((r) => ({ test: RUNDEN[r.runde].test, regeln: r.regeln.map((q) => q.map((x) => bedingung(x, spalten))) })), aus = [];
  const tage = monate.map((m, e) => { const y = +m.date.slice(0, 4), r = R.find((x) => y >= x.test[0] && y <= x.test[1]); if (!r) return null;
    const L = []; for (let i = start[e]; i < start[e] + m.n; i++) if (t.rang[i] <= rang) { const v = (b) => trifft(t.P[i * K + b.j], b); L.push({ i, n: r.regeln.reduce((s, q) => s + (q.every(v) ? 1 : 0), 0), wild: t.P[i * K + jv] <= 0.2 }); }
    return L.sort((a, b) => b.n - a.n || a.i - b.i); });
  for (const h of horizonte) for (const g of groessen) {
    const jh = t.meta.horizonte.indexOf(h), alle = [], wild = [], je = [], X = [], U = [], W = [];
    tage.forEach((L, e) => { if (!L) return; const x = (q) => t.R[q.i * H + jh], D = L.filter((q) => ok(x(q))); if (D.length < 100) return;
      const T = D.slice(0, g), u = av(D.map(x)), w = av(D.filter((q) => q.wild).map(x)), r = av(T.map((q) => x(q) - 2 * t.bps[q.i] / 1e4));
      alle.push(r - u); wild.push(r - w); je.push({ monat: monate[e].date, depot: r, alle: u, schwankend: w, spy: monate[e].spy[jh] }); X.push(...T.map(x)); U.push(...D.map(x)); W.push(...D.filter((q) => q.wild).map(x)); });
    const s = (v) => { const a = [...v].sort((p, q) => p - q), z = (f) => v.filter(f).length / v.length; return { mittel: av(v), median: a[a.length >> 1], verdreifacht: z((q) => q >= 2), verdoppelt: z((q) => q >= 1), halbiert: z((q) => q <= -0.5) }; };
    const jahre = [...new Set(je.map((q) => q.monat.slice(0, 4)))], jj = (v) => Object.fromEntries(jahre.map((y) => [y, av(v.filter((_, k) => je[k].monat.startsWith(y)))])), A = jj(alle), B = jj(wild);
    aus.push({ h, titel: g, monate: je.length, vorAllen: { ...tWert(alle, h), p: blockP(alle, h), jahreVorn: Object.values(A).filter((q) => q > 0).length, jahre: jahre.length, jeJahr: A }, vorSchwankenden: { ...tWert(wild, h), p: blockP(wild, h), jahreVorn: Object.values(B).filter((q) => q > 0).length, jeJahr: B }, spy: av(je.map((q) => q.spy)), depot: s(X), alle: s(U), schwankend: s(W) });
  }
  return aus;
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), r = pool(lesen(arg("tafel")), JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "gewinner-regeln.json"), "utf8")).runden);
  fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-gewinnerpool-1", label: "Forschung, nicht zertifiziert", ergebnis: r }, null, 1));
  for (const x of r) console.log("POOL " + JSON.stringify(x));
}
