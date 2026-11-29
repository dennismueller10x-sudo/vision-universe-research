/**
 * Supertrader – Branchentrend für den Tageslauf (Owner 29.11.2026: Weinsteins Gruppenregel WEIN-SF-GROUP automatisieren).
 *
 * Gruppe = SEC-SIC, dreistellig (VU-Annäherung an Weinsteins Gruppenliste, wie die Forschung SIC3-EW-MIN5); Index =
 * gleichgewichtete Wochenrendite aller Mitglieder mit Wochenschluss in beiden Wochen, mindestens 5 je Woche; Lage =
 * letzter abgeschlossener Wochenschluss vor der Entscheidungswoche gegen die 30-Wochen-Linie und deren Richtung
 * (dieselbe Lesart wie research/industry-strength.mjs#maRelation). Eine Woche mit zu wenigen Mitgliedern unterbricht die
 * Reihe; ohne 31 lückenlose Wochen gibt es keine Lage (fail closed). Rein: keine Datei, kein Netz.
 */
import { isoWeekKey } from '../../engine/indicators.mjs';

export const GROUP_TREND_VERSION = 'sf8-group-trend-1.0.0';
export const GROUP_TREND_RULES = Object.freeze({ level: 'SIC3', minMembers: 5, maWeeks: 30, rule: 'WEIN-SF-GROUP', pass: 'ABOVE_RISING_MA30W' });
const fin = (x) => typeof x === 'number' && Number.isFinite(x);

/**
 * securities: [{ id, meta: { sic4 } }]; weeklyOf(id) -> [{ date, close }] | null; decisionWeek = ISO-Woche der Sitzung, in
 * der eine Order gelten würde (nextSession). Rückgabe Map id -> { group, label, members, week } (nur Titel mit Gruppe).
 */
export function groupTrendIndex(securities, weeklyOf, { decisionWeek, minMembers = GROUP_TREND_RULES.minMembers, maWeeks = GROUP_TREND_RULES.maWeeks } = {}) {
  const members = new Map(), weeks = new Set();
  const series = new Map();
  for (const s of securities) {
    const sic = String(s.meta?.sic4 ?? '');
    if (!/^\d{3,4}$/.test(sic)) continue;
    const g = 'SIC3:' + sic.padStart(4, '0').slice(0, 3);
    const pts = weeklyOf(s.id) || [];
    const byWeek = new Map();
    for (const p of pts) { if (!fin(p.close) || p.close <= 0) continue; const k = isoWeekKey(p.date); if (decisionWeek && k >= decisionWeek) continue; byWeek.set(k, p.close); weeks.add(k); }
    series.set(s.id, byWeek);
    (members.get(g) || members.set(g, []).get(g)).push(s.id);
  }
  const order = [...weeks].sort();
  const labels = new Map();
  for (const [g, ids] of members) {
    const level = [];
    let lvl = 100;
    for (let w = 1; w < order.length; w++) {
      let sum = 0, n = 0;
      for (const id of ids) { const m = series.get(id), a = m.get(order[w - 1]), b = m.get(order[w]); if (fin(a) && fin(b)) { sum += b / a - 1; n++; } }
      if (n >= minMembers) { lvl *= 1 + sum / n; level.push({ week: order[w], close: lvl, n }); } else level.push({ week: order[w], close: null, n });
    }
    labels.set(g, relation(level, maWeeks));
  }
  const out = new Map();
  for (const [g, ids] of members) for (const id of ids) out.set(id, { group: g, members: ids.length, ...labels.get(g) });
  return out;
}

function relation(level, maWeeks) {
  const k = level.length - 1;
  if (k < maWeeks) return { label: 'INSUFFICIENT_HISTORY', week: level.at(-1)?.week ?? null };
  const tail = level.slice(k - maWeeks, k + 1);
  if (tail.some((x) => !fin(x.close))) return { label: 'INSUFFICIENT_HISTORY', week: level[k].week };
  const ma = (end) => { let s = 0; for (let i = end - maWeeks + 1; i <= end; i++) s += level[i].close; return s / maWeeks; };
  const m = ma(k), m0 = ma(k - 1), c = level[k].close;
  const dir = m > m0 ? 'RISING' : m < m0 ? 'FALLING' : 'FLAT';
  return { label: `${c > m ? 'ABOVE' : 'BELOW'}_${dir}_MA30W`, week: level[k].week, closeVsMa30w: c / m - 1 };
}
