/* Messwerte aus dem Vergleich zweier Jahresberichte einer Firma, ohne KI (Forschung). Protokoll: BACKTEST.md. Reine Funktionen. */
import { abschnitte, neueSaetze, saetze } from "./text.mjs";

/* Eigene kurze Liste belastender Woerter (kein fremdes Woerterbuch), festgelegt vor dem ersten Lauf. */
export const LAST = new Set(`loss losses decline declines declined declining decrease decreased decreases adverse adversely impairment impairments impaired
litigation lawsuit lawsuits default defaults defaulted breach breaches terminated termination weak weakness weaknesses weaker failure failures failed fail
restructuring bankruptcy insolvency delay delays delayed shortage shortages disruption disruptions penalty penalties violation violations investigation
investigations restatement restated deficiency deficiencies deteriorate deteriorated deterioration unable unfavorable unfavorably negative negatively
downturn severe severely harm harmed doubt challenging difficult difficulties volatility recall recalls layoffs closure closures writedown writeoff
delinquent delinquencies foreclosure uncertain uncertainty uncertainties cancel cancelled canceled cancellation`.split(/\s+/));
const worte = (s) => s.toLowerCase().match(/[a-z]{2,}/g) || [];
function zaehlen(w) { const m = new Map(); for (const x of w) m.set(x, (m.get(x) || 0) + 1); return m; }
/* Gewicht 1 + ln(Anzahl), damit nicht "the" und "of" den Vergleich bestimmen. */
export function kosinus(a, b) {
  let p = 0, qa = 0, qb = 0; const g = (n) => 1 + Math.log(n);
  for (const [k, n] of a) { qa += g(n) ** 2; const o = b.get(k); if (o) p += g(n) * g(o); }
  for (const n of b.values()) qb += g(n) ** 2;
  return qa && qb ? p / Math.sqrt(qa * qb) : null;
}
const r5 = (x) => (Number.isFinite(x) ? Math.round(x * 1e5) / 1e5 : null);
/** Einmal je Bericht. null, wenn der Text fuer einen Vergleich zu kurz ist (Hauptteil nur in Anlagen). */
export function bericht(text) {
  const w = worte(text);
  if (w.length < 3000) return null;
  const a = abschnitte(text), teil = (k, min) => (a[k] && a[k].length >= min ? a[k] : null), last = (z) => { let n = 0; for (const x of z) if (LAST.has(x)) n++; return n / z.length; };
  const mda = teil("7", 5000), risiko = teil("1A", 5000);
  return { n: w.length, z: zaehlen(w), last: last(w), mda: mda && zaehlen(worte(mda)), risikoText: risiko, risiko: risiko && zaehlen(worte(risiko)),
    zweifel: /substantial doubt (?:about|as to|regarding|exists)[^.]{0,80}going concern/i.test(text),
    schwaeche: /(?:identified|existence of|following|there (?:was|were)|had|have) (?:a |the |certain |two |three |several )?material weakness(?:es)?/i.test(a["9A"] || "") };
}
/** Neu gegen Vorjahr. Kosinus je Teil; Anteil neuer Risikosaetze; Aenderung der Laenge und der belastenden Woerter. */
export function vergleich(neu, alt) {
  const satzzahl = neu.risikoText ? saetze(neu.risikoText).length : 0;
  return { aehnlich: r5(kosinus(neu.z, alt.z)), aehnlichMda: neu.mda && alt.mda ? r5(kosinus(neu.mda, alt.mda)) : null, aehnlichRisiko: neu.risiko && alt.risiko ? r5(kosinus(neu.risiko, alt.risiko)) : null,
    neueRisiken: neu.risikoText && alt.risikoText && satzzahl >= 20 ? r5(neueSaetze(neu.risikoText, alt.risikoText).length / satzzahl) : null,
    laenge: r5(Math.log(neu.n / alt.n)), last: r5(neu.last - alt.last) };
}
