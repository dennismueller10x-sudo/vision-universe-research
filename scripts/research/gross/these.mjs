#!/usr/bin/env node
/* Grosssuche Berichte, Teil 7: "Aktien folgen den Geschaeftszahlen, frueher oder spaeter." Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md.
   A  Mit dem Wissen von morgen: Wie liefen Aktien, deren Geschaeft in den naechsten 12/24 Monaten am staerksten (schwaechsten) wuchs? Nicht handelbar.
   B  Nur mit dem Wissen von heute: dieselbe Frage nach dem zuletzt gemeldeten Wachstum, und wie oft starkes Wachstum stark bleibt.
   C  Vorhersage: aus allen Merkmalen das kuenftige Wachstum schaetzen (nur mit Daten vor dem Pruefjahr gelernt) und die Aktien mit der besten Schaetzung halten.
   D  Folgetest (--folge=1): statt des Wachstums selbst die Veraenderung schaetzen (ZIELE wechsel, neu), weil der Markt bekanntes Wachstum schon bezahlt.
   Aufruf: these.mjs --tafel=<ordner> --out=<datei> [--folge=1] */
import fs from "node:fs";
import path from "node:path";
import { lesen } from "./tafel.mjs";
import { ridge, satz } from "./ki.mjs";
import { tWert, blockP } from "./suche.mjs";
import { fitGBM, predict } from "../../technical/ki-engine/gbm.mjs";
/* z = Spalte mit dem Wachstum ueber genau den Haltezeitraum, abgelesen am Ende des Haltezeitraums. */
export const FRAGEN = Object.freeze([{ id: "Umsatz, 12 Monate", z: "ttmUmsatz1", h: 12 }, { id: "Betriebsgewinn, 12 Monate", z: "ttmOp1", h: 12 }, { id: "Umsatz, 24 Monate", z: "ttmUmsatz2", h: 24 }]);
/* wechsel = Rang des Wachstums in h Monaten minus Rang heute; neu = heute nicht im obersten Fuenftel, dann schon. */
export const ZIELE = Object.freeze({ dann: (x) => x.dann, wechsel: (x) => x.dann - x.heute, neu: (x) => (x.dann >= 0.8 && x.heute < 0.8 ? 1 : 0) });
const ok = (x) => x === x && x !== undefined, av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const reihe = (r, h) => { const n = r.map((x) => x[1]), x = tWert(n, h), k = r.filter((q) => q[0] < "2018"), s = r.filter((q) => q[0] >= "2018"); return { mittel: x.mittel, t: x.t, p: blockP(n, h), monate: n.length, bis2017: av(k.map((q) => q[1])), ab2018: av(s.map((q) => q[1])) }; };
export function these(t, f, { rang = 1000, baeume = 150, ab = 2015, name = "alles", ziel = "dann" } = {}) {
  const { K, monate, horizonte, spalten } = t.meta, H = horizonte.length, jh = horizonte.indexOf(f.h), jz = spalten.indexOf(f.z), F = satz(t.meta, name), start = []; let o = 0;
  for (const m of monate) { start.push(o); o += m.n; }
  const zeile = monate.map((m, e) => { const q = new Map(); for (let r = start[e]; r < start[e] + m.n; r++) q.set(t.S[r], r); return q; }), M = [];
  for (let e = 0; e + f.h < monate.length; e++) {
    const L = []; for (let r = start[e]; r < start[e] + monate[e].n; r++) if (t.rang[r] <= rang && ok(t.R[r * H + jh])) { const q = zeile[e + f.h].get(t.S[r]); L.push({ r, v: t.R[r * H + jh], heute: t.P[r * K + jz], dann: q === undefined ? NaN : t.P[q * K + jz] }); }
    const m = av(L.map((x) => x.v)); for (const x of L) x.v -= m; M.push(L);
  }
  const fuenftel = (wert) => { const j = Array.from({ length: 5 }, () => []); M.forEach((L, e) => { const g = L.filter((x) => ok(wert(x))).sort((a, b) => wert(a) - wert(b)); if (g.length >= 100) for (let k = 0; k < 5; k++) j[k].push([monate[e].date, av(g.slice(Math.floor(k * g.length / 5), Math.floor((k + 1) * g.length / 5)).map((x) => x.v))]); }); return j.map((r) => reihe(r, f.h)); };
  const da = M.flat().filter((x) => ok(x.heute) && ok(x.dann)), oben = da.filter((x) => x.heute >= 0.8), unten = da.filter((x) => x.heute < 0.8);
  const quer = (l) => ({ titelMonate: l.length, vorsprung: av(l.map((x) => x.v)) });
  const aus = { frage: f.id, h: f.h, mitWissenVonMorgen: fuenftel((x) => x.dann), veraenderung: fuenftel((x) => x.dann - x.heute), wissenVonHeute: fuenftel((x) => x.heute),
    bleibtStark: av(oben.map((x) => (x.dann >= 0.8 ? 1 : 0))), wirdStark: av(unten.map((x) => (x.dann >= 0.8 ? 1 : 0))), starkBleibtStark: quer(oben.filter((x) => x.dann >= 0.8)), starkLaesstNach: quer(oben.filter((x) => x.dann < 0.8)), wirdNeuStark: quer(unten.filter((x) => x.dann >= 0.8)) };
  const jahr = (e) => +monate[e].date.slice(0, 4), X = (x) => (x.X ||= Float32Array.from(F, ([, j]) => t.P[x.r * K + j])), trefferq = [], basis = [], G = { Zehntel: [], "25 Titel": [] };
  for (const y of [...new Set(monate.map((_, e) => jahr(e)))].filter((q) => q >= ab)) {
    const erster = monate.findIndex((_, e) => jahr(e) === y), lern = M.slice(0, Math.max(0, erster - f.h + 1)).flat().filter((x) => ok(x.dann) && (ziel === "dann" || ok(x.heute))); if (lern.length < 5000 && baeume === 150) continue;
    const LX = lern.map(X), LY = lern.map(ZIELE[ziel]), a = ridge(LX, LY), b = fitGBM(LX, LY, { trees: baeume, depth: 4, lr: 0.05, seed: y });
    M.forEach((L, e) => { if (jahr(e) !== y || L.length < 100) return; const g = L.filter((x) => ziel === "dann" || ok(x.heute)).map((x) => [a.sage(X(x)) + predict(b, X(x)), x]).sort((u, w) => w[0] - u[0]).map((q) => q[1]);
      for (const [w, n] of [["Zehntel", Math.round(g.length / 10)], ["25 Titel", 25]]) G[w].push([monate[e].date, av(g.slice(0, n).map((x) => x.v - 2 * t.bps[x.r] / 1e4))]);
      const top = g.slice(0, Math.round(g.length / 10)).filter((x) => ok(x.dann)); trefferq.push(av(top.map((x) => (ziel === "dann" ? +(x.dann >= 0.8) : ZIELE.neu(x)))));  basis.push(av(L.filter((x) => ok(x.dann)).map((x) => (ziel === "dann" ? +(x.dann >= 0.8) : ZIELE.neu(x))))); });
  }
  aus.vorhersage = { ziel, trefferquote: av(trefferq), zufall: av(basis), ...Object.fromEntries(Object.entries(G).map(([w, r]) => [w, r.length ? reihe(r, f.h) : null])) };
  return aus;
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), t = lesen(arg("tafel")), r = arg("folge") ? FRAGEN.flatMap((f) => ["wechsel", "neu"].map((ziel) => ({ frage: f.id, h: f.h, vorhersage: these(t, f, { ziel, ab: 2013 }).vorhersage }))) : FRAGEN.map((f) => these(t, f));
  fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-grosssuche-these-1", label: "Forschung, nicht zertifiziert", fragen: r }, null, 1));
  for (const x of r) console.log("THESE " + JSON.stringify(x));
}
