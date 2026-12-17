// Positivliste und Groessengrenze der Auslieferung (Owner 29.11.2026).
// Quelle: scripts/vu2/delivery-allowlist.json und core/registry/modules.json. Liest nur, schreibt nichts ausser --out.
//
// Aufruf (pages-release.yml, letzter Schritt vor dem Hochladen):
//   node scripts/vu2/delivery-allowlist.mjs --site=<Paket> [--out=<Paket>/release-package.json]
// Misst das fertige Paket, schreibt den Bericht und endet mit 1, wenn die Obergrenze ueberschritten ist (fail closed).
import {readFileSync, readdirSync, lstatSync, writeFileSync, existsSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
export const ALLOWLIST = read('./delivery-allowlist.json');
const MODULES = read('../../core/registry/modules.json');
/* Herkunft grosser Datenbaeume (core/registry/data-origin.json, Owner 30.11.2026). Nur mit enabled UND strip liegen die Baeume
   nicht mehr im Paket: dann gilt die engere Grenze sizeLimitWhenStripped, und ein Rest eines Baums im Paket ist ein Fehler. */
export const DATA_ORIGIN = read('../../core/registry/data-origin.json');
export const dataOriginStripped = (registry = DATA_ORIGIN) => !!registry && registry.enabled === true && registry.strip === true;
/* Pilot (16.12.2026): Solange Kandidaten offen sind (registry.candidates), liegt nur ein Teil der Baeume im Objektspeicher; die engere
   Grenze des Gesamtumzugs (1 GB am entpackten Paket) gilt erst ohne Kandidaten. Bis dahin bleibt sizeLimit, und die Groesse des
   komprimierten Pages-Artefakts misst scripts/ci/pages-artifact-size.mjs. */
export const dataOriginComplete = (registry = DATA_ORIGIN) => !Array.isArray(registry && registry.candidates) || registry.candidates.length === 0;
export function effectiveSizeLimit(registry = DATA_ORIGIN, limit = ALLOWLIST.sizeLimit) {
  return dataOriginStripped(registry) && dataOriginComplete(registry) ? {...limit, maxBytes: registry.sizeLimitWhenStripped.maxBytes, warnBytes: registry.sizeLimitWhenStripped.warnBytes} : limit;
}
function hasFile(dir) {
  if (!existsSync(dir)) return false;
  return readdirSync(dir, {withFileTypes: true}).some((e) => (e.isDirectory() ? hasFile(join(dir, e.name)) : true));
}

/** Oberste Verzeichnisse der Module (erste Stufe der Route) und der begruendeten Seiten. */
export function moduleDirectories(modules = MODULES) {
  const dirs = new Set();
  for (const m of modules.modules || []) { const top = String(m.route || '').split('/').filter(Boolean)[0]; if (top) dirs.add(top); }
  for (const p of modules.pages || []) if (p.dir) dirs.add(p.dir);
  return dirs;
}
const ROOT_FILES = new Set(ALLOWLIST.rootFiles.map((f) => f.path));
const DIRECTORIES = new Set([...moduleDirectories(), ...ALLOWLIST.sharedDirectories.map((d) => d.dir)]);
const INTERNAL = ALLOWLIST.internal.map((rule) => ({...rule, regex: new RegExp(rule.pattern)}));

export const allowedDirectories = () => new Set(DIRECTORIES);
export const allowedRootFiles = () => new Set(ROOT_FILES);

/** Entscheidung je Pfad: {allowed, reason}. reason nennt bei einer Ablehnung die Regel. */
export function deliveryDecision(path) {
  const slash = path.indexOf('/');
  if (slash === -1) return ROOT_FILES.has(path) ? {allowed: true, reason: 'rootFile'} : {allowed: false, reason: 'NOT_ON_ALLOWLIST'};
  if (!DIRECTORIES.has(path.slice(0, slash))) return {allowed: false, reason: 'NOT_ON_ALLOWLIST'};
  const rule = INTERNAL.find((r) => r.regex.test(path));
  return rule ? {allowed: false, reason: 'INTERNAL: ' + rule.pattern} : {allowed: true, reason: 'directory'};
}
export const onAllowlist = (path) => deliveryDecision(path).allowed;

/** Dateien und Bytes eines Verzeichnisses (ohne die Datei `except`, z. B. den Bericht selbst). */
export function measurePackage(dir, {except = null} = {}) {
  let files = 0, bytes = 0, largestFileBytes = 0;
  const skip = except ? resolve(except) : null;
  (function walk(path) {
    for (const entry of readdirSync(path, {withFileTypes: true})) {
      const p = join(path, entry.name);
      if (entry.isDirectory()) { walk(p); continue; }
      if (skip && resolve(p) === skip) continue;
      const s = lstatSync(p);
      if (!s.isFile()) throw Error('UNSAFE_PACKAGE_ENTRY');
      files++; bytes += s.size; if (s.size > largestFileBytes) largestFileBytes = s.size;
    }
  })(dir);
  return {files, bytes, largestFileBytes};
}

/** PASS, WARN (ueber warnBytes) oder FAIL (ueber maxBytes oder maxFiles). Unlesbare Messung ist FAIL. */
export function assessSize(measured, limit = ALLOWLIST.sizeLimit) {
  const ok = (n) => Number.isSafeInteger(n) && n >= 0;
  if (!measured || !ok(measured.bytes) || !ok(measured.files)) return {status: 'FAIL', reason: 'MEASUREMENT_INVALID'};
  if (!limit || !ok(limit.maxBytes) || !ok(limit.maxFiles) || !ok(limit.warnBytes) || limit.maxBytes === 0 || limit.warnBytes > limit.maxBytes) return {status: 'FAIL', reason: 'LIMIT_INVALID'};
  if (measured.bytes > limit.maxBytes) return {status: 'FAIL', reason: 'DELIVERY_SIZE_LIMIT_EXCEEDED', detail: measured.bytes + ' > ' + limit.maxBytes + ' Bytes'};
  if (measured.files > limit.maxFiles) return {status: 'FAIL', reason: 'DELIVERY_FILE_LIMIT_EXCEEDED', detail: measured.files + ' > ' + limit.maxFiles + ' Dateien'};
  if (measured.bytes > limit.warnBytes) return {status: 'WARN', reason: 'DELIVERY_SIZE_NEAR_LIMIT', detail: measured.bytes + ' > ' + limit.warnBytes + ' Bytes (Grenze ' + limit.maxBytes + ')'};
  return {status: 'PASS'};
}

/** Bericht des fertigen Pakets (release-package.json). Felder files, bytes, largestFileBytes, sourceCommit wie bisher. */
export function packageReport(site, {except = null, sourceCommit = null, dataOrigin = DATA_ORIGIN} = {}) {
  const measured = measurePackage(site, {except});
  const stripped = dataOriginStripped(dataOrigin), limit = effectiveSizeLimit(dataOrigin);
  let size = assessSize(measured, limit), extra = {};
  if (stripped) {
    const left = dataOrigin.trees.filter((t) => hasFile(join(site, t.prefix))).map((t) => t.prefix);
    if (left.length && size.status !== 'FAIL') size = {status: 'FAIL', reason: 'EXTERNALIZED_TREE_IN_PACKAGE', detail: left.join(', ')};
    extra = {dataOrigin: {stripped: true, treesLeftInPackage: left}};
  }
  return {schema: 2, scope: 'FINAL_PUBLIC_PACKAGE_EXCLUDING_THIS_REPORT', ...measured, sourceCommit,
    maxBytes: limit.maxBytes, warnBytes: limit.warnBytes, maxFiles: limit.maxFiles, pagesGuidelineBytes: limit.pagesGuidelineBytes,
    overPagesGuideline: measured.bytes > limit.pagesGuidelineBytes, size, ...extra};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => process.argv.find((a) => a.startsWith('--' + name + '='))?.slice(name.length + 3);
  const site = arg('site'), out = arg('out');
  if (!site) throw Error('SITE_REQUIRED');
  let sourceCommit = null;
  try { sourceCommit = JSON.parse(readFileSync(join(site, 'release-delivery.json'), 'utf8')).sourceCommit; } catch { /* Paket ohne Bauprotokoll: nur messen */ }
  const report = packageReport(site, {except: out, sourceCommit});
  if (out) writeFileSync(out, JSON.stringify(report) + '\n');
  console.log(JSON.stringify(report));
  if (report.overPagesGuideline) console.log('::warning title=Auslieferung ueber dem Richtwert von GitHub Pages::' + report.bytes + ' Bytes, Richtwert ' + report.pagesGuidelineBytes);
  if (report.size.status === 'WARN') console.log('::warning title=Auslieferung nahe der Obergrenze::' + report.size.detail);
  if (report.size.status === 'FAIL') { console.error('::error title=Auslieferung ueber der Obergrenze::' + report.size.reason + ' ' + (report.size.detail || '')); process.exit(1); }
}
