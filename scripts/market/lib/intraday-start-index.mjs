// Startverzeichnis des Intraday-Index (Erzeuger: scripts/market/ingest-intraday.mjs#writeIndex). Reine Funktion, ohne Seiteneffekte.
/* Startverzeichnis (Ladezeit 10.12.2026, Schema intraday-index-start-1.0.0): Die Discover-Startseite wartet vor den Postern auf das
   Verzeichnis, und es teilt sich die 1,6-Mbit/s-Leitung mit den Startbuendeln (Live: ~44 KB uebertragen, 613 KB dekodiert). Sie braucht
   nur die Eintraege des Discover-Umfangs. Hier fehlen available (alle Kuerzel des Universums) und was sich ableiten laesst: securityId
   (idPattern, idExceptions), path (pathPattern) und sessionDate, wenn es defaultSession ist. discover/ui/live-hub.js#expandStart setzt
   die Eintraege wieder zusammen; braucht eine Seite einen Titel ausserhalb des Umfangs, laedt sie das volle Verzeichnis (index.json). */
export function startIndex(index, intradayDir = "quant/data/market/intraday") {
  const defaultSession = index.dataSession ? index.dataSession.sessionDate : null;
  const entries = {}, idExceptions = {};
  for (const [sym, e] of Object.entries(index.entries)) {
    const c = { asOf: e.asOf, asOfLocal: e.asOfLocal, points: e.points, regularComplete: e.regularComplete,
                fetchedAfterClose: e.fetchedAfterClose, lastRegularLocal: e.lastRegularLocal, freshnessState: e.freshnessState };
    if (e.sessionDate !== defaultSession) c.sessionDate = e.sessionDate;
    entries[sym] = c;
    if (index.idExceptions[sym]) idExceptions[sym] = index.idExceptions[sym];
  }
  return {
    schemaVersion: "intraday-index-start-1.0.0",
    generatedAt: index.generatedAt, provider: index.provider, venue: index.venue, interval: index.interval,
    refreshMinutes: index.refreshMinutes, marketStateAtRun: index.marketStateAtRun, localTimeAtRun: index.localTimeAtRun,
    displaySession: index.displaySession, lastCompletedSession: index.lastCompletedSession, dataSession: index.dataSession,
    universeSessions: index.universeSessions, freshness: { contractVersion: index.freshness.contractVersion, checkedAt: index.freshness.checkedAt, byState: index.freshness.byState },
    sessions: index.sessions, pathPattern: index.pathPattern, idPattern: index.idPattern, idExceptions,
    defaultSession, full: "/" + intradayDir + "/index.json", entryCount: index.entryCount, entries
  };
}
