/* Toleranz der Browser-QA (Steuerung 26.11.2026, Option A): ein 404 auf
   /supertrader/data/sf-candidates/ticker/<SHARD>.json ist nur dann KEIN Befund, wenn <SHARD> nicht in
   supertrader/data/sf-candidates/summary.json -> tickerShards steht (der Erzeuger hat fuer den Titel keinen Shard geschrieben, die
   Seite verlinkt ihn aber noch). Steht der Shard dort und fehlt trotzdem, bleibt es ein Fehler. Keine pauschale 404-Ausnahme. */
const MUSTER = /\/supertrader\/data\/sf-candidates\/ticker\/([^/?#]+)\.json(?:[?#].*)?$/;

/** @param {{status:number,url:string}} antwort @param {Iterable<string>} tickerShards @returns {boolean} true = kein Befund */
export function istErlaubter404(antwort, tickerShards) {
  if (!antwort || antwort.status !== 404) return false;
  const m = MUSTER.exec(String(antwort.url || ''));
  if (!m) return false;
  const shards = tickerShards instanceof Set ? tickerShards : new Set(tickerShards || []);
  return !shards.has(decodeURIComponent(m[1]));
}

/** Liest tickerShards aus summary.json; ohne lesbare Liste gibt es keine Toleranz (leere Menge waere "alles erlaubt" - daher null). */
export function lies(summary) {
  return Array.isArray(summary && summary.tickerShards) ? new Set(summary.tickerShards) : null;
}

/** Laedt tickerShards aus dem Arbeitsbaum (Datei unter dem Verzeichnis der Supertrader-Kandidaten); null, wenn nicht lesbar. */
export async function ladeShards(readFile, basis) {
  try { return lies(JSON.parse(await readFile(new URL("../../supertrader/data/sf-candidates/summary.json", basis), "utf8"))); } catch (e) { return null; }
}

/* Datenzweig vor dem ersten Lauf (Steuerung 06.12.2026): Eine Datenart, die core/registry/data-branch.json als BRANCH_ONLY und
   pendingFirstRun fuehrt, liegt noch nicht im Arbeitsbaum der QA und ist auf der Seite als "Abschnitt fehlt" beschrieben (shortData:
   die Aktienseite zeigt den Abschnitt dann nicht). Ein 404 unter einem solchen Praefix ist kein Befund; jeder andere 404 bleibt einer.
   Sobald der erste Lauf die Datenart liefert, entfaellt pendingFirstRun, und die Toleranz endet mit ihm. */
export function datenzweigPraefixe(registry) {
  const domains = Array.isArray(registry && registry.domains) ? registry.domains : [];
  return domains.filter((d) => d && d.phase === "BRANCH_ONLY" && d.pendingFirstRun === true)
    .flatMap((d) => (Array.isArray(d.prefixes) ? d.prefixes : []))
    .filter((p) => typeof p === "string" && p.length > 0 && p.endsWith("/"));
}

/** @param {{status:number,url:string}} antwort @param {string[]} praefixe @returns {boolean} true = kein Befund */
export function istErlaubterDatenzweig404(antwort, praefixe) {
  if (!antwort || antwort.status !== 404 || !Array.isArray(praefixe) || !praefixe.length) return false;
  let pfad;
  try { pfad = new URL(String(antwort.url || "")).pathname; } catch (e) { return false; }
  return praefixe.some((p) => pfad.startsWith("/" + p));
}

/** Laedt die Praefixe aus der Registry im Arbeitsbaum; leere Liste, wenn nicht lesbar (dann keine Toleranz). */
export async function ladeDatenzweigPraefixe(readFile, basis) {
  try { return datenzweigPraefixe(JSON.parse(await readFile(new URL("../../core/registry/data-branch.json", basis), "utf8"))); } catch (e) { return []; }
}
