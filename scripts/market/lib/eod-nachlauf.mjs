/* =========================================================================
   NACHLAUF FUER TITEL OHNE NEUEN HANDELSTAG (Steuerung 02.12.2026)

   Am 01.12.2026 lieferte Tiingo die Tagesschluesse rund 35 Minuten spaeter
   als sonst: Von 22:31 bis 23:05 UTC kam fuer fast jeden Titel "keine neuen
   Handelstage", danach war der Tag da. 3.636 von 5.790 Titeln blieben auf
   dem 30.11. stehen (sonst um 1 Prozent, 23.-30.11.: 33 bis 56).

   Die Regel: Fehlt nach dem Abruf mehr als SCHWELLE der Titel die zuletzt
   geschlossene Sitzung (Kalender XNYS), wird nach WARTEZEIT genau diese
   Teilmenge einmal neu gefragt. Nicht, wenn der Nachlauf nach dem
   spaetesten Start begaenne: der Nachlauf darf nie in den Morgen laufen
   (SEC-Lauf 06:15, Eignungslauf ab 06:20 UTC). Ein Feiertag zaehlt nicht
   als Luecke, weil die zuletzt geschlossene Sitzung dann der Vortag ist.

   Reine Entscheidung, kein Abruf: ingest-tiingo.mjs fuehrt sie aus.
   ========================================================================= */

export const STANDARD = Object.freeze({
  schwelle: 0.05,            // Anteil fehlender Titel, ab dem nachgefragt wird
  warteMinuten: 30,          // Abstand zwischen Ende des Abrufs und Nachlauf
  spaetesterStartUtc: "00:15", // am Tag nach der Sitzung: danach kein Nachlauf
  laufzeitMinuten: 60        // harte Grenze des Nachlaufs ab seinem Start
});

/**
 * @param {object} p
 * @param {Array<{securityId:string}>} p.securities  Umfang des Laufs
 * @param {object} p.perSecurity   Ergebnis je securityId aus dem ersten Durchgang
 * @param {(id:string)=>string|null} p.lastStoredDate  gespeichert bis (nach dem Abruf)
 * @param {{state:string,date?:string}} p.session  EodGate.latestClosedSession
 * @param {Date} p.now
 * @param {object} [p.optionen]  Abweichungen von STANDARD
 */
export function entscheideNachlauf({ securities, perSecurity, lastStoredDate, session, now, optionen = {} }) {
  const o = { ...STANDARD, ...optionen };
  const nein = (grund, extra = {}) => ({ nachlauf: false, grund, ids: [], ...extra });
  if (!session || session.state !== "AVAILABLE" || !session.date) return nein("KEINE_GESCHLOSSENE_SITZUNG");

  const gefragt = securities.filter((s) => perSecurity[s.securityId]);
  const ids = gefragt
    .filter((s) => perSecurity[s.securityId].reason === "keineNeuenTage")
    .filter((s) => { const d = lastStoredDate(s.securityId); return !d || d < session.date; })
    .map((s) => s.securityId);
  const anteil = gefragt.length ? ids.length / gefragt.length : 0;
  const basis = { sitzung: session.date, fehlend: ids.length, gefragt: gefragt.length, anteil };
  if (!ids.length || anteil <= o.schwelle) return nein("UNTER_SCHWELLE", basis);

  const start = new Date(now.getTime() + o.warteMinuten * 60000);
  const folgetag = new Date(session.date + "T00:00:00Z");
  folgetag.setUTCDate(folgetag.getUTCDate() + 1);
  const spaetester = new Date(folgetag.toISOString().slice(0, 10) + "T" + o.spaetesterStartUtc + ":00Z");
  if (start > spaetester) return nein("ZU_SPAET", { ...basis, spaetesterStart: spaetester.toISOString() });

  return { nachlauf: true, grund: "UEBER_SCHWELLE", ids, ...basis,
           startAt: start.toISOString(),
           endeAt: new Date(start.getTime() + o.laufzeitMinuten * 60000).toISOString() };
}
