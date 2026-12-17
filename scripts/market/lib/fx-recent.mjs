// Kurze Startreihe der EZB-Kurse (<base><quote>.recent.json, Erzeuger scripts/market/build-fx-history-ecb.mjs). Reine Funktionen.
// Ladezeit 11.12.2026: Die Discover-Startseite rechnet hoechstens ein Jahr zurueck, laedt EURUSD aber im selben Fenster wie ihre
// Startbuendel (ganze Historie seit 1999, ~34 KB uebertragen). quant/engines/fx/bootstrap.js laedt mit boot({recent:true}) zuerst
// diese Reihe und die ganze im Leerlauf nach.
/** Fenster: 731 Kalendertage, gut zwei Jahre. */
export const RECENT_DAYS = 731;
/** Erster Tag des Fensters fuer den letzten Beobachtungstag last (ISO). */
export function recentFrom(last, days = RECENT_DAYS) {
  const d = new Date(last + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}
/** Kopf und Punkte der kurzen Reihe aus Kopf und Punkten der ganzen; fullFile ist der Dateiname der ganzen Reihe. */
export function recentSeries(kopf, points, fullFile, days = RECENT_DAYS) {
  const from = recentFrom(kopf.last, days), kurz = points.filter((p) => p[0] >= from);
  return { kopf: Object.assign({}, kopf, { feed: "RECENT_" + days + "D", first: kurz.length ? kurz[0][0] : null, observations: kurz.length,
                                           window: { days, from, full: fullFile } }), points: kurz };
}
