/**
 * Geprüfter Börsenwert für die Stufe 20 (PROTOKOLL §4af, Berichtigung 01.01.2027). Nur Angaben, die zum Stichtag eingereicht waren.
 * Grund: einzelne Meldungen nennen die Aktienzahl tausendfach falsch; bei Auslandsfirmen zählt die Meldung Stammaktien, der Kurs aber
 * Hinterlegungsscheine (ein Schein = bis zu 2.000 Aktien). Beides macht kleine Firmen scheinbar zu den größten.
 *   1. Auslandsfirma (meldet nur jährlich, 20-F/40-F) → kein Börsenwert, zählt nicht zu den US-Firmen. Indexmitglieder bleiben über ihr Gewicht.
 *   2. Aktienzahl gegen Gewinn ÷ Gewinn je Aktie (sonst gegen das Vorjahr): Abweichung nahe 10^±3, 10^±6, 10^±9 → berichtigt; sonst über Faktor 30 → kein Wert.
 *   3. Tagesumsatz unter 0,02 % des Börsenwerts ab 2 Mrd. $ → unglaubwürdig, kein Wert.
 */
import { createRequire } from 'node:module';
import { marketCap } from './zwanzig.mjs';

const PIT = createRequire(import.meta.url)('../../../quant/engines/pit-fundamental-history.js'), LIMIT = Math.log10(30);
const seen = new WeakMap();

/** true = meldet auch unterjährig (10-Q), false = nur jährlich. Ohne Quartalsblock unbekannt → true. */
export function domestic(bundle) {
  if (!seen.has(bundle)) seen.set(bundle, !bundle.quarterly || Object.values(bundle.quarterly).some((v) => v.some((r) => r[1] === 'Q1' || r[1] === 'Q2' || r[1] === 'Q3')));
  return seen.get(bundle);
}
/** Teiler für die zuletzt sichtbare Aktienzahl: 1 = glaubwürdig, 1000 = tausendfach zu hoch, null = widersprüchlich. */
export function shareScale(bundle, asOf) {
  const S = PIT.visibleAnnual(bundle, 'shares_outstanding', asOf), r = S[0]; if (!r || !(r[3] > 0)) return null;
  const same = (k, end) => PIT.visibleAnnual(bundle, k, asOf).find((x) => x[2] === end)?.[3], judge = (ref) => { const g = Math.log10(r[3] / ref), z = Math.round(g / 3) * 3; return Math.abs(g) < LIMIT ? 1 : z && Math.abs(g - z) < 0.2 ? 10 ** z : null; };
  for (const end of [r[2], ...PIT.visibleAnnual(bundle, 'net_income', asOf).slice(0, 2).map((x) => x[2])]) { const ni = same('net_income', end), eps = same('eps_diluted', end); if (ni && eps && ni / eps > 0) return judge(ni / eps); }
  return S[1]?.[3] > 0 ? judge(S[1][3]) : 1;
}
/** { cap, grund }: cap null mit Grund AUSLAND, AKTIENZAHL, UMSATZ oder FEHLT; grund BERICHTIGT, wenn die Skalierung korrigiert wurde. */
export function checkedCap(m, s, t, bundle) {
  const raw = marketCap(m, s, t, bundle); if (!(raw > 0)) return { cap: null, grund: 'FEHLT' };
  if (!domestic(bundle)) return { cap: null, grund: 'AUSLAND' };
  const k = shareScale(bundle, new Date(Date.parse(m.dates[t]) - 864e5).toISOString().slice(0, 10)); if (k === null) return { cap: null, grund: 'AKTIENZAHL' };
  const cap = raw / k, adv = m.adv[s * m.T + t]; if (cap > 2e9 && adv > 0 && adv < cap * 2e-4) return { cap: null, grund: 'UMSATZ' };
  return { cap, grund: k === 1 ? null : 'BERICHTIGT' };
}
