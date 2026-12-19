/* Vorsorge · Wertentwicklung aus einer Tagesreihe (NAV oder Schlusskurs).

   Methode (eine fuer alle Fonds, Anbieter und Quellen):
   - Endwert = letzter Wert der Reihe (Stichtag).
   - Startwert = letzter Wert an oder vor (Stichtag minus Zeitraum). Liegt der
     Reihenbeginn nach diesem Datum, gibt es fuer den Zeitraum keinen Wert (null):
     keine Verlaengerung mit Index- oder Ersatzdaten.
   - Ab einem Jahr zusaetzlich die Rendite pro Jahr (geometrisch).
   - Fehlende Tage werden nicht aufgefuellt; der Startwert ist der letzte
     bekannte Wert davor. Die groesste Luecke steht im Ergebnis.
   - Waehrung: Reihe in Fondswaehrung, mit EZB-Referenzkursen in Euro umgerechnet
     (Kurs am selben Tag, sonst der letzte davor). */

export const ZEITRAEUME = [
  ["1T", { tage: 1 }], ["1W", { tage: 7 }], ["1M", { monate: 1 }], ["6M", { monate: 6 }],
  ["1J", { jahre: 1 }], ["3J", { jahre: 3 }], ["5J", { jahre: 5 }], ["10J", { jahre: 10 }], ["30J", { jahre: 30 }],
];

function minus(iso, { tage = 0, monate = 0, jahre = 0 }) {
  const d = new Date(iso + "T00:00:00Z");
  if (tage) d.setUTCDate(d.getUTCDate() - tage);
  if (monate || jahre) {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - monate - 12 * jahre);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d.toISOString().slice(0, 10);
}

/** Index des letzten Eintrags mit Datum <= iso (binaere Suche), sonst -1. */
function atOrBefore(series, iso) {
  let lo = 0, hi = series.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid][0] <= iso) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

/** [[datum, wert]] bereinigen und sortieren. */
export function cleanSeries(points) {
  const m = new Map();
  for (const [d, v] of points || []) if (/^\d{4}-\d{2}-\d{2}$/.test(String(d)) && Number.isFinite(v) && v > 0) m.set(d, v);
  return [...m.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

/** Aktiensplits in reinen NAV-Reihen ausgleichen: ein Tagessprung um mehr als Faktor 2,5
    ist bei einem ETF kein Marktereignis; alle Werte davor werden auf das neue Niveau skaliert. */
export function splitAdjust(series) {
  const out = series.map((p) => [p[0], p[1]]);
  let factor = 1;
  for (let i = out.length - 1; i > 0; i--) {
    out[i][1] *= factor;
    const r = series[i][1] / series[i - 1][1];
    if (r > 2.5 || r < 0.4) factor *= r;
  }
  if (out.length) out[0][1] *= factor;
  return out;
}

/** Reihe in Fremdwaehrung -> Euro. fx: [[datum, Einheiten Fremdwaehrung je 1 EUR]] (EZB-Schreibweise). */
export function toEur(series, fx) {
  if (!fx) return series;
  const rates = cleanSeries(fx);
  const out = [];
  for (const [d, v] of series) {
    const i = atOrBefore(rates, d);
    if (i >= 0) out.push([d, v / rates[i][1]]);
  }
  return out;
}

/** Wertentwicklung je Zeitraum in Prozent; ab 1 Jahr zusaetzlich p. a. */
export function performance(points, { stichtag } = {}) {
  const s = cleanSeries(points);
  if (s.length < 2) return { stichtag: s.at(-1)?.[0] ?? null, beginn: s[0]?.[0] ?? null, punkte: s.length, zeitraeume: {} };
  const end = stichtag ? atOrBefore(s, stichtag) : s.length - 1;
  if (end < 1) return { stichtag: null, beginn: s[0][0], punkte: s.length, zeitraeume: {} };
  const [endDate, endValue] = s[end];
  const zeitraeume = {};
  for (const [key, delta] of ZEITRAEUME) {
    const target = minus(endDate, delta);
    const i = atOrBefore(s, target);
    if (i < 0 || target < s[0][0]) { zeitraeume[key] = null; continue; }
    // Duenne Reihen (z. B. Monatswerte): Startpunkt muss nah am Zieldatum liegen, sonst kein Wert.
    const spanDays = (Date.parse(endDate) - Date.parse(target)) / 864e5;
    if ((Date.parse(target) - Date.parse(s[i][0])) / 864e5 > Math.max(5, spanDays * 0.1)) { zeitraeume[key] = null; continue; }
    const total = (endValue / s[i][1] - 1) * 100;
    const jahre = delta.jahre || 0;
    zeitraeume[key] = { von: s[i][0], prozent: round(total), ...(jahre >= 1 ? { proJahr: round((Math.pow(endValue / s[i][1], 1 / jahre) - 1) * 100) } : {}) };
  }
  const years = (Date.parse(endDate) - Date.parse(s[0][0])) / (365.25 * 864e5);
  const total = (endValue / s[0][1] - 1) * 100;
  zeitraeume.seitBeginn = { von: s[0][0], prozent: round(total), ...(years >= 1 ? { proJahr: round((Math.pow(endValue / s[0][1], 1 / years) - 1) * 100) } : {}) };
  let gap = 0;
  for (let i = 1; i <= end; i++) gap = Math.max(gap, (Date.parse(s[i][0]) - Date.parse(s[i - 1][0])) / 864e5);
  return { stichtag: endDate, beginn: s[0][0], punkte: end + 1, groessteLueckeTage: gap, zeitraeume };
}
const round = (x) => Math.round(x * 100) / 100;

/** EZB-Referenzkurse (eurofxref-hist.xml) -> Map Waehrung -> [[datum, kurs]]. */
export function parseEcbHist(xml) {
  const out = new Map();
  const re = /<Cube time="(\d{4}-\d{2}-\d{2})">([\s\S]*?)<\/Cube>/g;
  let m;
  while ((m = re.exec(xml))) {
    for (const c of m[2].matchAll(/currency="([A-Z]{3})" rate="([0-9.]+)"/g)) {
      if (!out.has(c[1])) out.set(c[1], []);
      out.get(c[1]).push([m[1], Number(c[2])]);
    }
  }
  return out;
}
