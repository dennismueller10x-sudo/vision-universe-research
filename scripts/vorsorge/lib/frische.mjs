/* Vorsorge · Alter der ETF-Kurse in Handelstagen (Owner 25.12.2026: die ETF-Kurse muessen immer aktuell sein).

   Massstab ist die Boerse, nicht der Kalendertag: ein Freitagskurs ist am Montagmorgen null Handelstage alt.
   Handelstage: XETR aus core/europe-exchange-calendar.js (die LS Exchange hatte am 24.12.2026 ebenfalls keinen Kurs).
   Handelsschluss der LS Exchange: 23 Uhr Berliner Zeit. */
import { createRequire } from "node:module";
const Kalender = createRequire(import.meta.url)("../../../core/europe-exchange-calendar.js");

/** Hoechstens so viele Handelstage alt gilt ein Kurs als aktuell: NAV erscheinen ein bis zwei Handelstage spaeter,
    die Kursreihen der LS Exchange laufen in hoechstens drei Tagen einmal um (lsx-prices.mjs). */
export const AKTUELL_TAGE = 3;
/** Ab hier gewinnt eine juengere Boersenreihe gegen den NAV des Anbieters (Monatswerte, eingestellte Veroeffentlichung). */
export const NAV_ALT_TAGE = 10;
/** Monatswerte (Goldman Sachs): im Mittel mehr als zehn Kalendertage zwischen den letzten Punkten. Solche Reihen weichen
    immer einer juengeren Boersenreihe, auch in den ersten Tagen des Monats. */
export const istDuenn = (reihe) => { const s = (reihe || []).slice(-13); return s.length > 1 && (Date.parse(s.at(-1)[0]) - Date.parse(s[0][0])) / 864e5 / (s.length - 1) > 10; };
/** Ab hier (rund drei Monate) gibt es keine Wertentwicklung mehr: "1 Jahr" bis 2016 waere keine Aussage ueber heute. */
export const ERLOSCHEN_TAGE = 60;
/** Alarm, wenn weniger als dieser Anteil der sichtbaren ETFs mit Kurs aktuell ist (Begruendung: ETF-WELT.md, Abschnitt 5). */
export const MIN_ANTEIL = 0.95;

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const berlin = (jetzt) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(jetzt).map((x) => [x.type, x.value]));
  return { tag: `${p.year}-${p.month}-${p.day}`, stunde: Number(p.hour) };
};
const cache = new Map();
const jahr = (y) => { if (!cache.has(y)) cache.set(y, (Kalender.sessions("XETR", y + "-01-01", y + "-12-31")).map((s) => (typeof s === "string" ? s : s.date || s.sessionDate))); return cache.get(y); };
const tage = (von, bis) => { const out = []; for (let y = +von.slice(0, 4); y <= +bis.slice(0, 4); y++) out.push(...jahr(y)); return out.filter((d) => d >= von && d <= bis); };

/** Letzter Handelstag, dessen Schluss an der LS Exchange zu diesem Zeitpunkt vorbei ist. */
export function letzterSchluss(jetzt = new Date()) {
  const b = berlin(jetzt), bis = b.stunde >= 23 ? b.tag : iso(Date.parse(b.tag) - 864e5);
  return tage(iso(Date.parse(bis) - 15 * 864e5), bis).at(-1);
}
/** Alter eines Kursdatums in Handelstagen gegen den Stichtag; 0 = Kurs vom Stichtag (oder juenger), null = kein Datum. */
export function alter(datum, stichtag) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(datum || ""))) return null;
  return datum >= stichtag ? 0 : tage(iso(Date.parse(datum) + 864e5), stichtag).length;
}
/** Aeltestes Kursdatum, das noch als aktuell gilt. */
export const grenze = (stichtag, n = AKTUELL_TAGE) => tage(iso(Date.parse(stichtag) - (n * 2 + 15) * 864e5), stichtag).at(-1 - n);

/** Reihe ehrlich beenden: keine Punkte nach heute (Franklin schreibt den Wert bis zum naechsten Werktag fort) und am
    Ende keine Punkte an Tagen ohne Handel (Wochenende, Feiertag), wenn sie nur den letzten Wert wiederholen. */
export function ehrlichesEnde(reihe, heute) {
  const s = (reihe || []).filter((p) => p && p[0] <= heute).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  while (s.length > 1 && s.at(-1)[1] === s.at(-2)[1] && !tage(s.at(-1)[0], s.at(-1)[0]).length) s.pop();
  return s;
}

/** Kennzahl ueber die Listenzeilen (Felder ps, st, vz): wie viele ETFs haben einen Kurs, der hoechstens AKTUELL_TAGE alt ist? */
export function kennzahl(rows, stichtag, n = AKTUELL_TAGE) {
  const zaehle = (list) => {
    const a = list.map((r) => alter(r.st, stichtag)).filter((x) => x != null).sort((x, y) => x - y);
    const frisch = a.filter((x) => x <= n).length;
    return { mitKurs: a.length, frisch, anteil: a.length ? Math.round((frisch / a.length) * 1000) / 1000 : null, median: a.length ? a[a.length >> 1] : null, aeltester: a.length ? a.at(-1) : null };
  };
  const sicht = rows.filter((r) => r.vz && r.ps);
  const verteilung = {};
  for (const r of sicht) { const x = alter(r.st, stichtag); const k = x == null ? "ohne" : x > 10 ? "ueber10" : String(x); verteilung[k] = (verteilung[k] || 0) + 1; }
  return { stichtag, handelstageMax: n, grenze: grenze(stichtag, n), ...zaehle(sicht), nav: zaehle(sicht.filter((r) => r.ps === "nav")), kurs: zaehle(sicht.filter((r) => r.ps === "kurs")), alle: zaehle(rows.filter((r) => r.ps)), verteilung };
}
