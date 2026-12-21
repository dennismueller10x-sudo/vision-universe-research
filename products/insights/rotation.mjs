// Insights: Europa-Rotation, ohne Nebenwirkung importierbar (Aufruf über products/insights/themen.mjs --rotation [--json]).
// Europa-Rotation (Auftrag 21.12.2026: europäische und deutsche Werte regelmäßig, etwa jeder dritte Artikel). Grundlage sind die
// Artikeldateien (products/insights/artikel/*.json) in der Reihenfolge Datum und Uhrzeit: Hatte keiner der letzten zwei Artikel eine
// Europa-Aktie (Kürzel mit Börsensuffix ohne US-Aktiendatei, wie snapshot.mjs), ist dieser Lauf ein Europa-Lauf. Ausgabe nur mit --rotation.
export function rotation(liste, istEuropa) {
  const sortiert = [...liste].sort((a, b) => `${a.datum} ${a.zeit || ''}`.localeCompare(`${b.datum} ${b.zeit || ''}`));
  const eu = (a) => (a.ticker || []).some(istEuropa), letzte = sortiert.slice(-2), zuletzt = [...sortiert].reverse().find(eu) || null;
  const europaLauf = letzte.length === 2 && !letzte.some(eu);
  return { europaLauf, grund: europaLauf ? 'die letzten zwei Artikel hatten keine europäische Aktie' : 'einer der letzten zwei Artikel hatte eine europäische Aktie (oder zu wenige Artikel)',
    letzteEuropa: zuletzt ? { datum: zuletzt.datum, zeit: zuletzt.zeit || null, slug: zuletzt.slug, ticker: zuletzt.ticker } : null, letzte: letzte.map((a) => ({ datum: a.datum, zeit: a.zeit || null, ticker: a.ticker })) };
}
