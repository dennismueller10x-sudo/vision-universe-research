#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — scripts/market/trim-restored-window.mjs

   Holt der Marktdaten-Refresh nach einem Cache-Fehltreffer die Arbeitsablage
   aus der dauerhaften Ablage (sync-history-store.mjs --pull, #3373), kommen
   die Reihen in voller Laenge zurueck (bis 1990). Am 30.12.2026 (Lauf
   52686743544) sperrte der Faktorlauf danach 386 statt 6 Titel mit
   unexplained_adjustment_step: der lange Vorlauf der Ablage stammt aus einem
   frueheren Abruf mit anderer Bereinigung, an der Naht springt der Faktor.
   361 Aktienseiten fielen aus Discover, golden-preview NVDA wuchs von 3.014
   auf 5.000 Bars.

   Dieses Skript stellt den Zustand her, den der Import selbst gehabt haette:
   je Titel im Umfang nur Kerzen ab dem Abruffenster des Imports
   (fullHistory ab tiingo-universe.json fetch.initialFrom, alle anderen ab
   development-preview.json discoverSeries.historyFrom; dieselbe Regel wie
   ingest-tiingo.mjs#initialFromFor). Keine Kerze wird veraendert, nur der
   Vorlauf vor dem Fenster faellt aus der runner-privaten Arbeitsablage; die
   dauerhafte Ablage bleibt unberuehrt. Titel ausserhalb des Umfangs bleiben
   wie sie sind. Einer zurueckgeholten Reihe ohne Herkunft (kein fetchedAt)
   faellt die letzte Kerze weg, damit der Import sie mit Herkunft neu holt.

   node scripts/market/trim-restored-window.mjs [--root <dir>] [--work-dir <dir>]
   ========================================================================= */
import { readFileSync, writeFileSync, readdirSync, existsSync, renameSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadPreviewConfig, resolveScope } from "./preview-scope.mjs";

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Fensterbeginn je Ticker, wie ingest-tiingo.mjs#initialFromFor mit --scope-from-preview. */
export function windowFor(root) {
  const config = loadPreviewConfig(root);
  const scope = resolveScope(root, config);
  const initialFrom = JSON.parse(readFileSync(join(root, "quant", "config", "tiingo-universe.json"), "utf8")).fetch.initialFrom;
  const historyFrom = (config.discoverSeries || {}).historyFrom || null;
  const from = new Map();
  for (const s of scope.securities) {
    from.set(s.securityId, !historyFrom || scope.fullHistory.has(String(s.ticker).toUpperCase()) ? initialFrom : historyFrom);
  }
  return from;
}

/** Kuerzt die Dateien der Arbeitsablage auf das Fenster. Gibt Zaehlung zurueck. */
export function trimWorkDir(root, workDir, from = windowFor(root)) {
  const dir = join(workDir, "tiingo", "daily");
  const tally = { files: 0, trimmed: 0, barsDropped: 0, outOfScope: 0, provenanceRefetch: 0 };
  if (!existsSync(dir)) return tally;
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith(".json")) continue;
    tally.files++;
    const id = name.replace(/\.json$/, "");
    const start = from.get(id);
    if (!start) { tally.outOfScope++; continue; }
    const file = join(dir, name);
    const payload = JSON.parse(readFileSync(file, "utf8"));
    const bars = Array.isArray(payload.bars) ? payload.bars : [];
    let kept = bars.filter((b) => String(b.date).slice(0, 10) >= start);
    /* Herkunft (30.12.2026, Lauf 52725440814): die Ablage haelt nur Kurse. Eine zurueckgeholte Reihe ohne fetchedAt
       traegt weder Boerse, MIC, Waehrung noch Bereinigungsdeklaration; ist ihr letzter Tag schon der juengste, ueberspringt
       der Import sie als aktuell und schreibt die Herkunft nie (golden-preview updatedAt null, INVALID_SIGNAL_PROVENANCE).
       Deshalb faellt die LETZTE Kerze einer solchen Reihe aus der Arbeitsablage: der Import holt sie mit dem ueblichen
       Anschluss neu, prueft sie und schreibt die Herkunft aus einem echten Abruf. Nichts wird erfunden. */
    /* Nur EINMAL je Reihe (Marke provenanceRefetchFrom): holt der Import den Titel nicht (Fehler, Ablehnung, Sperre,
       leere Antwort), bliebe fetchedAt leer, und jeder weitere Lauf naehme sonst die naechste echte Kerze (Durchsicht CY). */
    const ohneHerkunft = payload.restoredFrom === "history-store" && !payload.fetchedAt && !payload.provenanceRefetchFrom && kept.length > 1;
    let marke = null;
    if (ohneHerkunft) { marke = kept.at(-1).date; kept = kept.slice(0, -1); tally.provenanceRefetch++; }
    if (kept.length === bars.length) continue;
    tally.trimmed++; tally.barsDropped += bars.length - kept.length;
    const out = { ...payload, bars: kept, barCount: kept.length,
                  first: kept[0]?.date ?? null, last: kept.at(-1)?.date ?? null, restoredWindowFrom: start,
                  ...(marke ? { provenanceRefetchFrom: marke } : {}) };
    writeFileSync(file + ".tmp", JSON.stringify(out));
    renameSync(file + ".tmp", file);
  }
  return tally;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2);
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const root = arg("--root") || DEFAULT_ROOT;
  const workDir = arg("--work-dir") || join(root, ".market-cache");
  const t = trimWorkDir(root, workDir);
  console.log(`Arbeitsablage auf das Abruffenster gekuerzt: ${t.trimmed} von ${t.files} Dateien, ` +
              `${t.barsDropped} Kerzen vor dem Fenster entfernt, ${t.outOfScope} ausserhalb des Umfangs unveraendert, ` +
              `${t.provenanceRefetch} ohne Herkunft: letzte Kerze holt der Import neu.`);
}
