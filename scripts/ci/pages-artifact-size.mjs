// Groesse des hochgeladenen Pages-Artefakts pruefen (16.12.2026).
//
// deploy-pages misst die 1 GB von GitHub Pages am komprimierten Artefakt, nicht am Baum. Am 15.12.2026 lag es bei 1,088 GB:
// Basis-Downloads des Intraday-Schnellwegs liefen ins Zeitlimit, Deploys hingen in syncing_files, ein Deployment blockierte
// den naechsten ("in progress deployment"); die Auslieferung lag viermal 15-25 min hinter dem Repository. Diese Pruefung
// warnt ab sizeLimit.pagesArtifactWarnBytes (950 MB), bevor der Richtwert wieder erreicht ist. Sie liest nur und
// laesst den Lauf nie scheitern: eine Warnung im Lauf und in der Zusammenfassung.
//
// Aufruf (pages-release.yml, nach actions/upload-pages-artifact):
//   GITHUB_TOKEN=… GITHUB_REPOSITORY=… node scripts/ci/pages-artifact-size.mjs --artifact-id=<id>
import {readFileSync, appendFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const LIMIT = JSON.parse(readFileSync(new URL('../vu2/delivery-allowlist.json', import.meta.url), 'utf8')).sizeLimit;

/** {status: PASS|WARN|OVER|UNKNOWN, text}. OVER = ueber dem Richtwert von GitHub Pages (1 GB). */
export function beurteile(bytes, limit = LIMIT) {
  const mb = (b) => (b / 1e6).toFixed(0) + ' MB';
  if (!Number.isFinite(bytes) || bytes <= 0) return {status: 'UNKNOWN', text: 'Groesse des Pages-Artefakts nicht messbar.'};
  if (bytes > limit.pagesGuidelineBytes) return {status: 'OVER', text: 'Pages-Artefakt ' + mb(bytes) + ' ueber dem Richtwert von GitHub Pages (' + mb(limit.pagesGuidelineBytes) + '): Deploy-Haenger und Rueckstand der Auslieferung zu erwarten.'};
  if (bytes > limit.pagesArtifactWarnBytes) return {status: 'WARN', text: 'Pages-Artefakt ' + mb(bytes) + ' ueber der Warnschwelle ' + mb(limit.pagesArtifactWarnBytes) + ' (Richtwert ' + mb(limit.pagesGuidelineBytes) + ').'};
  return {status: 'PASS', text: 'Pages-Artefakt ' + mb(bytes) + ' (Warnschwelle ' + mb(limit.pagesArtifactWarnBytes) + ').'};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const id = (process.argv.find((a) => a.startsWith('--artifact-id=')) || '').slice(14);
  let bytes = NaN;
  try {
    if (!/^\d+$/.test(id)) throw Error('artifact-id fehlt');
    const r = await fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + '/actions/artifacts/' + id, {
      headers: {authorization: 'Bearer ' + process.env.GITHUB_TOKEN, accept: 'application/vnd.github+json'}, signal: AbortSignal.timeout(30000)});
    if (r.ok) bytes = (await r.json()).size_in_bytes;
    else console.log('Artefakt nicht lesbar: HTTP ' + r.status);
  } catch (e) { console.log('Artefakt nicht lesbar: ' + String(e && e.message || e).slice(0, 120)); }
  const u = beurteile(bytes);
  console.log(u.status + ' ' + u.text);
  if (u.status === 'WARN' || u.status === 'OVER') console.log('::warning title=Pages-Artefakt zu gross::' + u.text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Pages-Artefakt\n\n' + u.status + ': ' + u.text + '\n');
}
