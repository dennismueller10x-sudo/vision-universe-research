// Weiterfuehrung einer Multi-Asset-Reihe bei einem Abrufausfall (Erzeuger: scripts/market/ingest-multi-asset.mjs). Reine Funktion.
/* Entscheidung 19.12.2026 (FRED antwortete auf NIKKEI225 mit HTTP 403, das Gate INDEX_SEMANTICS
   stoppte den ganzen Lauf und damit Market Pulse): Faellt der Abruf EINES Instruments aus
   (HTTP-Fehler, Zeitueberschreitung, Netz), wird die zuletzt veroeffentlichte, im damaligen Lauf
   geprueft ausgelieferte Reihe unveraendert weitergefuehrt - hoechstens MAX_AGE_DAYS nach ihrem
   Abruf. Sie behaelt ihr altes asOf und fetchedAt; die Frische (AssetFreshness) bewertet sie daher
   ehrlich als alt, sobald Handelstage fehlen. Keine Weiterfuehrung bei inhaltlichen Befunden
   (Lizenzklasse abweichend, Gegenpruefung, Wertebereich): dort bleibt SOURCE_MISSING und das Gate. */
export const MAX_AGE_DAYS = 7;
const TRANSPORT = /^(HTTP \d{3}\b|fetch failed|This operation was aborted|.*\b(ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|UND_ERR_\w+)\b)/;

export function isTransportFailure(message) {
  return TRANSPORT.test(String(message || ""));
}

/* previous: veroeffentlichte Reihendatei (Kopf + points) oder null. */
export function carryForward({ symbol, error, previous, now, maxAgeDays = MAX_AGE_DAYS }) {
  const reason = String(error && error.message !== undefined ? error.message : error || "");
  if (!isTransportFailure(reason)) return { ok: false, why: "keine Transportstoerung" };
  if (!previous || !Array.isArray(previous.points) || !previous.points.length) return { ok: false, why: "keine veroeffentlichte Reihe" };
  if (previous.symbol && previous.symbol !== symbol) return { ok: false, why: "Reihe gehoert zu einem anderen Symbol" };
  /* Stufenreihen (Leitzinsen) tragen ihren Stand im Lauf (latest), nicht in den Punkten. */
  if ((previous.representation || "OBSERVATIONS") !== "OBSERVATIONS") return { ok: false, why: "nur Beobachtungsreihen" };
  const fetched = Date.parse(previous.fetchedAt || "");
  if (!isFinite(fetched)) return { ok: false, why: "Abrufzeit der Reihe unbekannt" };
  const ageDays = (now.getTime() - fetched) / 86400000;
  if (ageDays > maxAgeDays) return { ok: false, why: `Reihe aelter als ${maxAgeDays} Tage` };
  return {
    ok: true,
    carriedForward: { reason, previousFetchedAt: previous.fetchedAt, attemptedAt: now.toISOString(),
                      lastObservation: previous.points[previous.points.length - 1][0] },
    series: {
      points: previous.points, frequency: previous.frequency || "DAILY",
      fetchedAt: previous.fetchedAt, licenseClass: previous.licenseClass || null, seriesTitle: previous.seriesTitle || null,
      crossCheck: previous.crossCheck || null
    }
  };
}
