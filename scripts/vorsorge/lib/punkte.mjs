/* Vorsorge · taegliche Kurse aus einzelnen Anteilswerten (27.12.2026).

   Manche Anbieter nennen den Anteilswert jeder Klasse taeglich, aber keine Reihe: iShares zeigt fuer Fonds unter einem Jahr
   keinen Verlauf, Global X, Janus Henderson und Deka nur den letzten Wert, Goldman Sachs nur Monatswerte. Der Tageslauf
   (etf-nav-tag.mjs) sammelt diese Werte; hier setzen sie die Kursreihe der LS Exchange fort. Beides ist ohne Ausschuettungen.

   Kein Sprung durch den Wechsel: ab dem ersten gesammelten Anteilswert besteht die Reihe nur noch aus Anteilswerten, davor
   nur aus LS-Kursen, einmal verbunden ueber das mittlere Verhaeltnis der gemeinsamen Tage. Beide Kurse gehoeren zum selben
   Anteil, in Euro liegt das Verhaeltnis also nahe 1. Weicht es ab (falsche Waehrung, Split, andere Klasse) oder schwankt es
   stark, wird nicht fortgesetzt; der ETF bleibt dann bei der LS Exchange. */
import { cleanSeries, toEur } from "./performance.mjs";
import { alter, ehrlichesEnde } from "./frische.mjs";

/** Anbieter mit taeglichem Anteilswert ohne Reihe. */
export const PUNKT_ANBIETER = new Set(["ishares", "globalx", "janus", "goldman", "deka"]);
export const MIN_GEMEINSAM = 5, MAX_NIVEAU = 0.03, MAX_STREUUNG = 0.015, MAX_LUECKE = 3, MAX_PUNKTE = 260;

/** Zwei Staende eines Fonds zusammenfuehren (der spaetere gewinnt je Tag). Wechselt die Waehrung, zaehlt nur der spaetere. */
export function mischePunkte(a, b) {
  if (!a?.punkte?.length || a.waehrung !== b?.waehrung) return b?.punkte?.length ? b : a || null;
  return { waehrung: b.waehrung, punkte: cleanSeries([...a.punkte, ...b.punkte]).slice(-MAX_PUNKTE) };
}

/** Letzter zusammenhaengender Abschnitt: nach einer Luecke von mehr als drei Handelstagen beginnt die Sammlung neu. */
export function abschnitt(punkte) {
  let i = punkte.length - 1;
  while (i > 0 && alter(punkte[i - 1][0], punkte[i][0]) <= MAX_LUECKE) i--;
  return punkte.slice(Math.max(0, i));
}

/** Passen Anteilswerte und LS-Reihe zusammen? -> { tage, p (Anteilswerte in Euro), k (Verhaeltnis), bis (letzter Anteilswert) } oder null. */
export function anschluss(lx, eintrag, { ecb = null, heute }) {
  const tage = cleanSeries(lx?.tage), cur = eintrag?.waehrung;
  if (tage.length < 2 || !cur) return null;
  let p = abschnitt(ehrlichesEnde(cleanSeries(eintrag.punkte), heute));
  if (cur !== "EUR") {
    const kurse = cleanSeries(ecb?.get?.(cur));
    if (!kurse.length || !p.length || alter(kurse.at(-1)[0], p.at(-1)[0]) > MAX_LUECKE) return null;
    p = toEur(p, kurse);
  }
  if (!p.length) return null;
  for (let i = 1; i < p.length; i++) if (!(p[i][1] / p[i - 1][1] > 0.8 && p[i][1] / p[i - 1][1] < 1.25)) return null;
  const ls = new Map(tage), v = p.filter(([d]) => ls.has(d)).map(([d, w]) => ls.get(d) / w).sort((a, b) => a - b);
  if (v.length < MIN_GEMEINSAM) return null;
  const k = v.length % 2 ? v[v.length >> 1] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
  // Einzelne Tage weichen ab (Schluss 23 Uhr gegen Bewertung am Nachmittag), deshalb zaehlt der mittlere Abstand.
  const streuung = v.map((x) => Math.abs(x / k - 1)).sort((a, b) => a - b)[v.length >> 1];
  if (Math.abs(k - 1) > MAX_NIVEAU || streuung > MAX_STREUUNG) return null;
  return { tage, p, k, bis: p.at(-1)[0] };
}

/** LS-Eintrag (mit Tageswerten tage) fortsetzen. a: Ergebnis von anschluss. -> { reihe (Tageswerte in Euro), ab } oder null. */
export function fortschreiben(a) {
  if (!a || a.bis <= a.tage.at(-1)[0]) return null; // LS-Reihe ist mindestens so jung
  const { tage, p, k } = a, ab = p[0][0];
  return { reihe: [...tage.filter(([d]) => d < ab), ...p.map(([d, w]) => [d, +(w * k).toFixed(6)])], ab };
}
