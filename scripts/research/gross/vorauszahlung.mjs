#!/usr/bin/env node
/* Grosssuche Berichte, Teil 9 (Folgetest G): Haerteprobe fuer "Vorauszahlungen der Kunden wachsen schneller als der Umsatz".
   Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md. Gemessen je Kalendermonat statt ueber ueberlappende Zeitraeume: gehalten wird jede Aktie,
   deren Merkmal in einem der letzten 12 Monate erfuellt war (gewichtet nach der Zahl dieser Monate). Vergleich nur mit Firmen, die ueberhaupt
   Vorauszahlungen ausweisen (gleiches Geschaeftsmodell), dieselbe Haltedauer. Kosten anteilig je Monat.
   Aufruf: vorauszahlung.mjs --tafel=<ordner> --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import { lesen } from "./tafel.mjs";
import { tWert, blockP, branchen } from "./suche.mjs";
const ok = (x) => x === x && x !== undefined, av = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
export const HALTEN = 12, MERKMAL = "vorauszahlungVorUmsatz";
/** wahl(p, rang, vol) entscheidet je Titel-Monat; rueckgabe je Monat gewichtetes Mittel der Monatsrenditen. */
export function kalender(t, wahl, { halten = HALTEN, merkmal = MERKMAL } = {}) {
  const { K, monate, spalten } = t.meta, H = t.meta.horizonte.length, j = spalten.indexOf(merkmal), v = spalten.indexOf("lowVol"), h1 = t.meta.horizonte.indexOf(1), letzte = new Map(), aus = []; let o = 0;
  if (j < 0 || v < 0) throw new Error("Merkmal fehlt");
  monate.forEach((m, e) => {
    for (let i = o; i < o + m.n; i++) if (wahl(t.P[i * K + j], t.rang[i], t.P[i * K + v])) (letzte.get(t.S[i]) || letzte.set(t.S[i], []).get(t.S[i])).push(e);
    let s = 0, w = 0, n = 0, k = 0;
    for (let i = o; i < o + m.n; i++) { const L = letzte.get(t.S[i]); if (!L) continue; while (L.length && L[0] <= e - halten) L.shift(); const x = t.R[i * H + h1]; if (!L.length || !ok(x)) continue; const g = L.length; s += g * x; k += g * 2 * t.bps[i] / 1e4 / halten; w += g; n++; }
    aus.push(n >= 10 ? { monat: m.date, brutto: s / w, netto: (s - k) / w, titel: n } : null); o += m.n;
  });
  return aus;
}
export function vergleich(a, b) {
  const r = a.map((x, i) => (x && b[i] ? [x.monat.slice(0, 4), x.netto - b[i].brutto, x.titel] : null)).filter(Boolean), d = r.map((x) => x[1]), T = (f) => { const q = tWert(r.filter((x) => f(x[0])).map((x) => x[1]), 1); return { jahr: q.mittel === null ? null : q.mittel * 12, t: q.t, monate: q.monate }; };
  const J = [...new Set(r.map((x) => x[0]))], jj = Object.fromEntries(J.map((y) => [y, av(r.filter((x) => x[0] === y).map((x) => x[1])) * 12]));
  return { ...T(() => true), p: blockP(d, 6), bis2017: T((y) => y <= "2017"), ab2018: T((y) => y >= "2018"), jahre: J.length, jahreVorn: Object.values(jj).filter((x) => x > 0).length, jeJahr: jj, titelImMittel: av(r.map((x) => x[2])) };
}
export const BEREICHE = Object.freeze({ "Rang 1.001 bis 2.000": [1001, 2000], "Rang 1 bis 1.000": [1, 1000], "alle bis 2.000": [1, 2000] });
export function pruefen(t) {
  const aus = [];
  for (const [bereich, [von, bis]] of Object.entries(BEREICHE)) for (const wild of [true, false]) {
    const in_ = (r, v) => r >= von && r <= bis && (!wild || v <= 0.2), gegen = kalender(t, (p, r, v) => ok(p) && in_(r, v)), jede = kalender(t, (p, r, v) => in_(r, v));
    const stufe = (lo, hi) => kalender(t, (p, r, v) => p > lo && p <= hi && in_(r, v)), oben = kalender(t, (p, r, v) => p >= 0.5 && in_(r, v));
    aus.push({ bereich, gruppe: wild ? "stark schwankend" : "alle Schwankungen", gegenGleichesModell: vergleich(oben, gegen), gegenJede: vergleich(oben, jede), modellGegenJede: vergleich(gegen, jede), fuenftel: [0, 1, 2, 3, 4].map((q) => { const x = vergleich(stufe(q === 0 ? -1 : q / 5, (q + 1) / 5), gegen); return { q: q + 1, jahr: x.jahr, t: x.t }; }) });
  }
  return aus;
}
/** Folgetest J: mit branche statt der Felder dieselbe SIC-Hauptgruppe und Groesse. Folgetest H: Firmen mit Vorauszahlungen gegen Firmen ohne, nur unter Firmen mit Forderungen und Rohertrag (keine Banken, REITs, Firmen ohne Umsatz),
    im selben Feld aus Bruttomarge (Fuenftel), Groesse (Rang bis 1.000 oder darueber) und Schwankung (Haelfte). Monatlich neu, Kosten nur fuer Wechsel. */
export function modell(t, { felder = true, branche = null } = {}) {
  const { K, monate, spalten } = t.meta, H = t.meta.horizonte.length, h1 = t.meta.horizonte.indexOf(1), J = Object.fromEntries(["vorauszahlung", "forderungVorUmsatz", "grossMargin", "lowVol"].map((k) => [k, spalten.indexOf(k)])), a = [], b = []; let o = 0, alt = new Set();
  if (Object.values(J).some((x) => x < 0)) throw new Error("Merkmal fehlt");
  for (const m of monate) {
    const Z = new Map(), neu = new Set(); let kosten = 0;
    for (let i = o; i < o + m.n; i++) { const w = (k) => t.P[i * K + J[k]], x = t.R[i * H + h1]; if (!ok(x) || !ok(w("forderungVorUmsatz")) || !ok(w("grossMargin")) || !ok(w("lowVol"))) continue;
      if (branche && branche[t.S[i]] < 0) continue;
      const f = branche ? branche[t.S[i]] + "|" + (t.rang[i] <= 1000) : felder ? Math.min(4, Math.floor(w("grossMargin") * 5)) + "|" + (t.rang[i] <= 1000) + "|" + (w("lowVol") <= 0.5) : "", mit = ok(w("vorauszahlung")), z = Z.get(f) || Z.set(f, [[], []]).get(f); z[mit ? 0 : 1].push(x); if (mit) { neu.add(t.S[i]); if (!alt.has(t.S[i])) kosten += 2 * t.bps[i] / 1e4; } }
    o += m.n; alt = neu; let s = 0, g = 0, n = 0;
    for (const [mit, ohne] of Z.values()) if (mit.length && ohne.length >= 3) { s += mit.reduce((x, y) => x + y, 0); g += mit.length * av(ohne); n += mit.length; }
    a.push(n >= 30 ? { monat: m.date, brutto: s / n, netto: s / n - kosten / Math.max(1, neu.size), titel: n } : null); b.push(n >= 30 ? { brutto: g / n } : null);
  }
  return vergleich(a, b);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), t = lesen(arg("tafel")), H = { ...(t.meta.sic ? { inDerselbenBranche: modell(t, { branche: branchen(t) }) } : {}), imSelbenFeld: modell(t), ohneFelder: modell(t, { felder: false }) }, r = pruefen(t);
  console.log("MODELL " + JSON.stringify(H));
  fs.writeFileSync(arg("out"), JSON.stringify({ schema: "vu-vorauszahlung-1", label: "Forschung, nicht zertifiziert", ergebnis: r, modell: H }, null, 1));
  for (const x of r) console.log("VORAUS " + JSON.stringify(x));
}
