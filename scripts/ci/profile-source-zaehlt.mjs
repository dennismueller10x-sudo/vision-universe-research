/* Zaehlt profile-source im Schritt "Veroeffentlicher seit dem Basis-Paket?" von pages-release.yml (Steuerung 30.11.2026).
   Anlass: Mo 30.11. 17:22 UTC endete profile-source mit failure; pages-release machte im Boersenfenster einen Voll-Release von 20 min
   (17:24-17:39), der Intraday-Waechter war um 17:30 rot (RUNBOOK §14).
   Regel: Ausserhalb des Boersenfensters zaehlt jeder fertige Lauf nach dem Basis-Paket (wie bisher, egal wie er endete).
   Im Fenster (Mo-Fr 13:30-21:30 UTC) zaehlt nur ein ERFOLGREICHER Lauf ohne eigenen Marker: scheiterte er oder wurde er abgebrochen,
   gibt es nichts auszuliefern (fail-closed: keine nicht verifizierte Generation per Voll-Release); ein erfolgreicher Lauf hinterlaesst einen
   Marker "Pages-Release-Marker (profile-source)" auf main, der im Diff als andere Datei bis 21:30 wartet. Fehlt der Marker (Marker-Lauf
   scheiterte), bleibt es beim Voll-Release wie bisher.
   Aufruf: node profile-source-zaehlt.mjs --runs=<datei> --marker=<datei> --base=<ISO> --fenster=ja|nein   (Dateien: Antwort von .../runs) */
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

export function zaehlt({runs, marker, baseAt, fenster}) {
  const fertig = (runs || []).filter((r) => r.status === 'completed' && r.updated_at > baseAt);
  if (!fenster) return fertig.length;
  const marken = (marker || []).filter((m) => m.status === 'completed' && m.conclusion === 'success' && /profile-source/.test(m.display_title || ''));
  return fertig.filter((r) => r.conclusion === 'success' && !marken.some((m) => m.updated_at >= r.created_at)).length;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (n) => (process.argv.find((a) => a.startsWith(`--${n}=`)) || '').slice(n.length + 3);
  const lies = (f) => (f ? JSON.parse(readFileSync(f, 'utf8')).workflow_runs : []);
  process.stdout.write(String(zaehlt({runs: lies(arg('runs')), marker: lies(arg('marker')), baseAt: arg('base'), fenster: arg('fenster') === 'ja'})) + '\n');
}
