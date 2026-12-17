// Herkunft grosser Datenbaeume (Owner 30.11.2026): Veroeffentlichung in einen Objektspeicher, Zeiger, Umleiter in den Seiten, Herausnahme aus dem Paket.
// Quelle der Entscheidung: core/registry/data-origin.json (Schalter `enabled`, Standard AUS). Browser: core/data-origin.js. Vertragstest DX.
//
// Die Daten bleiben im Repository und bei ihren Erzeugern. Umgezogen wird nur die AUSLIEFERUNG: der Release baut wie bisher,
// dieses Werkzeug nimmt die Baeume aus dem FERTIGEN Paket (mit Ausschnitten je Ticker, Datenzweig und allem, was der Bau ableitet).
//
// Reihenfolge im Release (verdrahtet in pages-release.yml seit 16.12.2026, wirkt nur mit enabled; RUNBOOK §14):
//   1. publish  nach Bau, Datenzweig und Company Intelligence, VOR der Zugangssperre: laedt geaenderte Dateien in die Ablage, die
//               nicht live ist, prueft sie, schreibt core/data-origin-pointer.json ins Paket und setzt den Umleiter in die Seiten.
//   2. (Smoke, Browser-QA und Zugangssperre laufen wie bisher am vollstaendigen Paket.)
//   3. strip    letzter Schritt vor der Groessenmessung: nimmt die Baeume aus dem Paket, aber nur Dateien, die nachweislich hochgeladen sind.
//   4. confirm  nach dem erfolgreichen Deployment: merkt im Speicher, welche Ablage live ist (der naechste Lauf schreibt in die andere).
// Schlaegt irgendetwas vor dem Deployment fehl, bleibt der Zeiger der Seite beim alten Stand: nichts ist halb veroeffentlicht.
//
// Aufrufe (alle ohne Netz pruefbar ueber --objects=<Verzeichnis>, Dateisystem-Treiber):
//   node scripts/vu2/data-origin.mjs plan    --site=<Paket> [--out=<Bericht>]
//   node scripts/vu2/data-origin.mjs publish --site=<Paket> (--objects=<Verzeichnis> | --worker | --s3) --state=<Datei> [--live-pointer=<Datei>] [--dry-run] [--out=<Bericht>]
//   node scripts/vu2/data-origin.mjs strip   --site=<Paket> --state=<Datei> [--out=<Bericht>]
//   node scripts/vu2/data-origin.mjs confirm --site=<Paket> (--objects=<Verzeichnis> | --s3)
//   --registry=<Datei> liest eine andere Registry (Probelauf mit eingeschaltetem Schalter, ohne die eingecheckte zu aendern).
import {createHash} from 'node:crypto';
import {existsSync, lstatSync, readdirSync, readFileSync, rmSync, rmdirSync, writeFileSync, mkdirSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createFsDriver} from '../market/storage/fs-driver.mjs';
import {createS3Driver} from '../market/storage/s3-driver.mjs';
import {createWorkerDriver, uploadKey} from './data-origin-worker-driver.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const REGISTRY_PATH = 'core/registry/data-origin.json';
export const POINTER_PATH = 'core/data-origin-pointer.json';
export const SCHEMA = 'vu-data-origin-1';
export const MANIFEST_SCHEMA = 'vu-data-origin-manifest-1';
export const S3_ENV = Object.freeze(['VU_DATA_ORIGIN_S3_ENDPOINT', 'VU_DATA_ORIGIN_S3_BUCKET', 'VU_DATA_ORIGIN_S3_ACCESS_KEY_ID', 'VU_DATA_ORIGIN_S3_SECRET_ACCESS_KEY']);
export const REGISTRY = JSON.parse(readFileSync(join(HERE, '../..', REGISTRY_PATH), 'utf8'));
const SHIM_PATH = join(HERE, '../../core/data-origin.js');

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const PREFIX = /^[a-z0-9][A-Za-z0-9._/-]*\/$/;
// https-Herkunft; http nur fuer den lokalen Probelauf (127.0.0.1, localhost).
const BASE = /^(https:\/\/[a-z0-9.-]+(:\d+)?|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)$/;

/** Fehlerliste der Registry (leer = gueltig). Ein eingeschalteter Schalter braucht alles, was die Auslieferung braucht. */
export function validateRegistry(reg) {
  const e = [];
  if (!reg || reg.schema !== SCHEMA) return ['SCHEMA'];
  if (typeof reg.enabled !== 'boolean' || typeof reg.strip !== 'boolean') e.push('SWITCH_TYPE');
  if (reg.strip && !reg.enabled) e.push('STRIP_WITHOUT_ENABLED');
  if (!['cross-origin', 'same-origin'].includes(reg.mode)) e.push('MODE');
  if (reg.slots !== 2) e.push('SLOTS');
  if (typeof reg.keyPrefix !== 'string' || !PREFIX.test(reg.keyPrefix)) e.push('KEY_PREFIX');
  if (typeof reg.cacheControl !== 'string' || !/max-age=\d+/.test(reg.cacheControl) || /no-store|private/.test(reg.cacheControl)) e.push('CACHE_CONTROL');
  if (reg.mode === 'same-origin' && reg.base !== '') e.push('BASE_MUST_BE_EMPTY_SAME_ORIGIN');
  if (reg.mode === 'cross-origin' && reg.enabled && !BASE.test(String(reg.base))) e.push('BASE_REQUIRED');
  if (reg.mode === 'cross-origin' && !reg.enabled && reg.base !== '' && !BASE.test(String(reg.base))) e.push('BASE_INVALID');
  const limit = reg.sizeLimitWhenStripped;
  if (!limit || !Number.isSafeInteger(limit.maxBytes) || !Number.isSafeInteger(limit.warnBytes) || limit.warnBytes >= limit.maxBytes || limit.maxBytes > 1000000000) e.push('SIZE_LIMIT');
  if (!Array.isArray(reg.trees) || !reg.trees.length) e.push('TREES');
  const seen = [];
  for (const t of reg.trees || []) {
    if (!t || typeof t.id !== 'string' || typeof t.prefix !== 'string' || !PREFIX.test(t.prefix) || t.prefix.includes('..') || t.prefix.split('/').length < 3) { e.push('TREE:' + (t && t.id)); continue; }
    if (seen.some((p) => p.startsWith(t.prefix) || t.prefix.startsWith(p))) e.push('TREE_OVERLAP:' + t.id);
    for (const n of reg.neverMove || []) if (t.prefix.startsWith(n.prefix) || n.prefix.startsWith(t.prefix)) e.push('TREE_NEVER_MOVE:' + t.id);
    seen.push(t.prefix);
  }
  return e;
}
export const prefixes = (reg = REGISTRY) => reg.trees.map((t) => t.prefix);
/** Baum, zu dem ein Pfad gehoert (unabhaengig vom Schalter), sonst null. */
export function treeOf(path, reg = REGISTRY) { const t = reg.trees.find((x) => path.startsWith(x.prefix)); return t ? t.id : null; }
/** true nur, wenn der Schalter an ist UND der Pfad zu einem Baum gehoert: dann liefert nicht mehr das Pages-Paket, sondern der Objektspeicher. */
export function externalized(path, reg = REGISTRY) { return reg.enabled === true && treeOf(path, reg) !== null; }

/** Alle Dateien der Baeume im Paket: [{path, bytes, sha256, tree}], sortiert. Liest nur. */
export function collect(site, reg = REGISTRY) {
  const out = [];
  for (const tree of reg.trees) {
    const base = join(site, tree.prefix);
    if (!existsSync(base)) continue;
    (function walk(dir, rel) {
      for (const entry of readdirSync(dir, {withFileTypes: true})) {
        const p = join(dir, entry.name), r = rel + entry.name;
        if (entry.isDirectory()) { walk(p, r + '/'); continue; }
        if (!lstatSync(p).isFile()) throw Error('DATA_ORIGIN_UNSAFE_ENTRY:' + r);
        const bytes = readFileSync(p);
        out.push({path: r, bytes: bytes.length, sha256: sha256(bytes), tree: tree.id});
      }
    })(base, tree.prefix);
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
function measure(site) {
  let files = 0, bytes = 0;
  (function walk(dir) { for (const e of readdirSync(dir, {withFileTypes: true})) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else { files++; bytes += lstatSync(p).size; } } })(site);
  return {files, bytes};
}
/** Rechnung am Paket: was die Baeume wiegen und was ohne sie bleibt. Aendert nichts, laeuft auch bei ausgeschaltetem Schalter. */
export function plan(site, reg = REGISTRY) {
  const all = measure(site), files = collect(site, reg), trees = {};
  for (const t of reg.trees) trees[t.id] = {prefix: t.prefix, files: 0, bytes: 0};
  for (const f of files) { trees[f.tree].files++; trees[f.tree].bytes += f.bytes; }
  const moved = {files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0)};
  return {schema: SCHEMA, enabled: reg.enabled, strip: reg.strip, mode: reg.mode, package: all, moved,
    remaining: {files: all.files - moved.files, bytes: all.bytes - moved.bytes}, limitWhenStripped: reg.sizeLimitWhenStripped.maxBytes,
    underLimit: all.bytes - moved.bytes <= reg.sizeLimitWhenStripped.maxBytes, trees};
}

const slotPrefix = (reg, slot) => reg.keyPrefix + 'slot-' + slot + '/';
const contentType = (path) => (/\.json$/.test(path) ? 'application/json; charset=utf-8' : /\.gz$/.test(path) ? 'application/gzip' : 'application/octet-stream');
const generationOf = (files) => sha256(files.map((f) => f.path + '\0' + f.sha256 + '\n').join(''));
async function pool(items, size, work) {
  let next = 0;
  await Promise.all(Array.from({length: Math.min(size, items.length)}, async () => { while (next < items.length) await work(items[next++]); }));
}
async function readJson(driver, key) {
  const bytes = await driver.get(key);
  if (!bytes) return null;
  try { return JSON.parse(Buffer.from(bytes).toString('utf8')); } catch { return null; }
}
/** Zeiger, den die Seite traegt. base zeigt auf die Ablage; der Browser haengt den unveraenderten Pfad an. */
export function pointerFor(reg, {slot, generation, files, bytes, sourceCommit = null}) {
  return {schema: SCHEMA, enabled: true, mode: reg.mode, strip: reg.strip === true,
    base: reg.mode === 'cross-origin' ? reg.base + '/' + slotPrefix(reg, slot).replace(/\/$/, '') : '',
    slot, generation, prefixes: prefixes(reg), files, bytes, sourceCommit};
}

/** Hochladen, pruefen, Zeiger schreiben, Umleiter setzen. Schalter aus: {status:'DISABLED'}, nichts wird gelesen oder geschrieben. */
export async function publish({site, driver, registry = REGISTRY, dryRun = false, verifySample = 200, concurrency = 16, sourceCommit = null, livePointer = null}) {
  if (registry.enabled !== true) return {status: 'DISABLED'};
  const errors = validateRegistry(registry);
  if (errors.length) throw Error('DATA_ORIGIN_REGISTRY_INVALID:' + errors.join(','));
  if (existsSync(join(site, '__research'))) throw Error('DATA_ORIGIN_AFTER_ACCESS_GATE');
  const files = collect(site, registry);
  for (const t of registry.trees) if (!files.some((f) => f.tree === t.id)) throw Error('DATA_ORIGIN_TREE_EMPTY:' + t.id);
  /* Welche Ablage ist live? Massgeblich ist, worauf die AUSGELIEFERTE Seite zeigt (livePointer, vom Workflow vor dem Bau von
     research.visionuniverse.de geholt): scheiterte nach einem Deployment das confirm, stuende live.json noch auf der alten Ablage,
     und der naechste Lauf ueberschriebe die Ablage, die offene Tabs gerade lesen (16.12.2026). live.json bleibt der Rueckfall. */
  const deployed = livePointer && livePointer.schema === SCHEMA && livePointer.enabled === true && (livePointer.slot === 0 || livePointer.slot === 1) ? livePointer : null;
  const live = deployed || await readJson(driver, registry.keyPrefix + 'live.json');
  const slot = live && (live.slot === 0 || live.slot === 1) ? 1 - live.slot : 0;
  const prefix = slotPrefix(registry, slot);
  const previous = await readJson(driver, prefix + 'manifest.json');
  const had = previous && previous.schema === MANIFEST_SCHEMA && previous.files && typeof previous.files === 'object' ? previous.files : {};
  const upload = files.filter((f) => !Array.isArray(had[f.path]) || had[f.path][0] !== f.bytes || had[f.path][1] !== f.sha256);
  const current = new Set(files.map((f) => f.path));
  const generation = generationOf(files), bytes = files.reduce((n, f) => n + f.bytes, 0);
  const report = {status: dryRun ? 'DRY_RUN' : 'PUBLISHED', slot, generation, files: files.length, bytes, uploaded: upload.length,
    uploadedBytes: upload.reduce((n, f) => n + f.bytes, 0), unchanged: files.length - upload.length,
    orphaned: Object.keys(had).filter((p) => !current.has(p)).length, verified: 0, htmlInjected: 0, preloadsRewritten: 0};
  if (dryRun) return report;
  if (typeof driver.putMany === 'function') {
    /* Worker-Treiber (daten.visionuniverse.de): gebuendelt hochladen; die Groesse meldet R2 selbst zurueck (kein HEAD je Datei,
       jede Anfrage waere ein Worker-Aufruf). */
    const stored = await driver.putMany(upload.map((f) => ({key: prefix + f.path, bytes: readFileSync(join(site, f.path)), contentType: contentType(f.path), cacheControl: registry.cacheControl})));
    for (const f of upload) if (stored[prefix + f.path] !== f.bytes) throw Error('DATA_ORIGIN_VERIFY_FAILED:' + f.path);
  } else await pool(upload, concurrency, async (f) => {
    await driver.put(prefix + f.path, readFileSync(join(site, f.path)), {contentType: contentType(f.path), cacheControl: registry.cacheControl});
    const head = await driver.head(prefix + f.path);
    if (!head || head.size !== f.bytes) throw Error('DATA_ORIGIN_VERIFY_FAILED:' + f.path);
  });
  // Stichprobe ueber die GANZE Ablage (nicht nur das eben Hochgeladene): Inhalt zurueckholen und Pruefsumme vergleichen.
  const sample = [...files].sort((a, b) => (a.sha256 < b.sha256 ? -1 : 1)).slice(0, Math.max(0, verifySample));
  await pool(sample, concurrency, async (f) => {
    const back = await driver.get(prefix + f.path);
    if (!back || sha256(back) !== f.sha256) throw Error('DATA_ORIGIN_VERIFY_FAILED:' + f.path);
    report.verified++;
  });
  // Das Inhaltsverzeichnis der Ablage zuletzt: es beschreibt nur, was nachweislich dort liegt.
  const manifest = {schema: MANIFEST_SCHEMA, slot, generation, sourceCommit, files: Object.fromEntries(files.map((f) => [f.path, [f.bytes, f.sha256]]))};
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  await driver.put(prefix + 'manifest.json', manifestBytes, {contentType: 'application/json; charset=utf-8', cacheControl: 'no-store'});
  const back = await driver.get(prefix + 'manifest.json');
  if (!back || sha256(back) !== sha256(manifestBytes)) throw Error('DATA_ORIGIN_VERIFY_FAILED:manifest.json');
  // Erst jetzt der Zeiger im Paket. Er wird mit dem Pages-Deployment sichtbar, nicht vorher.
  const pointer = pointerFor(registry, {slot, generation, files: files.length, bytes, sourceCommit});
  mkdirSync(dirname(join(site, POINTER_PATH)), {recursive: true});
  writeFileSync(join(site, POINTER_PATH), JSON.stringify(pointer) + '\n');
  if (registry.mode === 'cross-origin') Object.assign(report, injectSite(site, pointer));
  return {...report, pointer, manifest};
}

/** Kurzform von core/data-origin.js fuer die Seite (ohne den Kopfkommentar). */
// Kommentare und Einrueckung fallen weg (die Seite traegt das Skript in jeder HTML-Datei); der Code bleibt Zeile fuer Zeile derselbe.
export function shimSource() {
  return readFileSync(SHIM_PATH, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
}
const MARK = 'data-vu-data-origin';
const attrEscape = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
/** Setzt Zeiger und Umleiter an den Anfang von <head> und schreibt feste Vorgriffe (<link rel="preload">) um. Idempotent. */
export function injectHtml(html, pointer, shim = shimSource()) {
  if (!pointer || pointer.enabled !== true || pointer.mode !== 'cross-origin' || html.includes(MARK)) return {html, injected: false, preloads: 0};
  const head = /<head(\s[^>]*)?>/i.exec(html);
  if (!head) return {html, injected: false, preloads: 0};
  if (/<\/script/i.test(shim)) throw Error('DATA_ORIGIN_SHIM_UNSAFE');
  const config = JSON.stringify({schema: pointer.schema, enabled: true, base: pointer.base, prefixes: pointer.prefixes}).replace(/</g, '\\u003c');
  const origin = new URL(pointer.base).origin;
  const tag = `<link rel="preconnect" href="${attrEscape(origin)}" crossorigin><script ${MARK}>window.__VU_DATA_ORIGIN__=${config};${shim}</script>`;
  let preloads = 0;
  const body = html.replace(/<link\b[^>]*>/gi, (link) => {
    if (!/\brel\s*=\s*["']?(preload|prefetch)\b/i.test(link)) return link;
    return link.replace(/(\bhref\s*=\s*)(["'])\/([^"']+)\2/i, (m, a, q, path) => {
      if (!pointer.prefixes.some((p) => path.startsWith(p))) return m;
      preloads++; return a + q + attrEscape(pointer.base + '/' + path) + q;
    });
  });
  const at = body.indexOf(head[0]) + head[0].length;
  return {html: body.slice(0, at) + tag + body.slice(at), injected: true, preloads};
}
export function injectSite(site, pointer) {
  const shim = shimSource(); let htmlInjected = 0, preloadsRewritten = 0;
  (function walk(dir) {
    for (const entry of readdirSync(dir, {withFileTypes: true})) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) { walk(p); continue; }
      if (!/\.html?$/i.test(entry.name)) continue;
      const r = injectHtml(readFileSync(p, 'utf8'), pointer, shim);
      if (r.injected) { writeFileSync(p, r.html); htmlInjected++; preloadsRewritten += r.preloads; }
    }
  })(site);
  return {htmlInjected, preloadsRewritten};
}

/** Nimmt die Baeume aus dem Paket. Zwei Durchgaenge: erst JEDE Datei gegen das Inhaltsverzeichnis der Ablage pruefen, dann loeschen. */
export function strip({site, state, registry = REGISTRY}) {
  if (registry.enabled !== true || registry.strip !== true) return {status: 'SKIPPED', reason: registry.enabled === true ? 'STRIP_OFF' : 'DISABLED'};
  if (!state || state.schema !== MANIFEST_SCHEMA || !state.files) throw Error('DATA_ORIGIN_STATE_REQUIRED');
  let pointer;
  try { pointer = JSON.parse(readFileSync(join(site, POINTER_PATH), 'utf8')); } catch { throw Error('DATA_ORIGIN_POINTER_MISSING'); }
  if (pointer.enabled !== true || pointer.generation !== state.generation || pointer.slot !== state.slot) throw Error('DATA_ORIGIN_POINTER_MISMATCH');
  const files = collect(site, registry);
  for (const f of files) { const s = state.files[f.path]; if (!Array.isArray(s) || s[0] !== f.bytes || s[1] !== f.sha256) throw Error('DATA_ORIGIN_STRIP_UNPUBLISHED:' + f.path); }
  if (files.length !== Object.keys(state.files).length) throw Error('DATA_ORIGIN_STRIP_INCOMPLETE');
  let bytes = 0;
  for (const f of files) { rmSync(join(site, f.path)); bytes += f.bytes; }
  for (const t of registry.trees) (function prune(dir) {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, {withFileTypes: true})) if (e.isDirectory()) prune(join(dir, e.name));
    if (!readdirSync(dir).length) rmdirSync(dir);
  })(join(site, t.prefix));
  return {status: 'STRIPPED', files: files.length, bytes};
}

/** Nach dem erfolgreichen Deployment: diese Ablage ist live, der naechste Lauf schreibt in die andere. */
export async function confirm({site, driver, registry = REGISTRY}) {
  if (registry.enabled !== true) return {status: 'DISABLED'};
  let pointer;
  try { pointer = JSON.parse(readFileSync(join(site, POINTER_PATH), 'utf8')); } catch { throw Error('DATA_ORIGIN_POINTER_MISSING'); }
  const manifest = await readJson(driver, slotPrefix(registry, pointer.slot) + 'manifest.json');
  if (!manifest || manifest.generation !== pointer.generation) throw Error('DATA_ORIGIN_POINTER_MISMATCH');
  await driver.put(registry.keyPrefix + 'live.json', Buffer.from(JSON.stringify({schema: SCHEMA, slot: pointer.slot, generation: pointer.generation, sourceCommit: pointer.sourceCommit})),
    {contentType: 'application/json; charset=utf-8', cacheControl: 'no-store'});
  return {status: 'CONFIRMED', slot: pointer.slot, generation: pointer.generation};
}

/** Worker-Treiber (workers/vu-daten, Owner-Freigabe 17.12.2026): Adresse aus VU_DATA_ORIGIN_WORKER_URL, Schluessel aus
    VU_DATA_ORIGIN_UPLOAD_KEY oder abgeleitet aus CLOUDFLARE_API_TOKEN (HMAC, wie das Worker-Secret UPLOAD_KEY). Kein neues Secret. */
export function workerDriverFromEnv(env = process.env) {
  const base = String(env.VU_DATA_ORIGIN_WORKER_URL || '').trim();
  const key = String(env.VU_DATA_ORIGIN_UPLOAD_KEY || '').trim() || (env.CLOUDFLARE_API_TOKEN ? uploadKey(env.CLOUDFLARE_API_TOKEN) : '');
  if (!base || !key) throw Error('DATA_ORIGIN_WORKER_NOT_CONFIGURED');
  return createWorkerDriver({base, key});
}

/** S3-kompatibler Treiber aus der Umgebung. Eigener Bucket: die dauerhafte Ablage (VU_HISTORY_S3_*) bleibt privat. */
export function driverFromEnv(env = process.env) {
  if (!S3_ENV.every((name) => String(env[name] || '').trim())) throw Error('DATA_ORIGIN_S3_NOT_CONFIGURED');
  return createS3Driver({endpoint: env.VU_DATA_ORIGIN_S3_ENDPOINT, bucket: env.VU_DATA_ORIGIN_S3_BUCKET, region: env.VU_DATA_ORIGIN_S3_REGION || 'auto',
    accessKeyId: env.VU_DATA_ORIGIN_S3_ACCESS_KEY_ID, secretAccessKey: env.VU_DATA_ORIGIN_S3_SECRET_ACCESS_KEY});
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const command = process.argv[2], arg = (name) => process.argv.find((a) => a.startsWith('--' + name + '='))?.slice(name.length + 3), flag = (name) => process.argv.includes('--' + name);
  const site = arg('site'), out = arg('out'), statePath = arg('state');
  if (!site || !existsSync(site)) throw Error('SITE_REQUIRED');
  const registry = arg('registry') ? JSON.parse(readFileSync(arg('registry'), 'utf8')) : REGISTRY;
  const driver = () => (arg('objects') ? createFsDriver(resolve(arg('objects'))) : flag('worker') ? workerDriverFromEnv() : flag('s3') ? driverFromEnv() : (() => { throw Error('DRIVER_REQUIRED: --objects=<Verzeichnis>, --worker oder --s3'); })());
  let sourceCommit = null;
  try { sourceCommit = JSON.parse(readFileSync(join(site, 'release-delivery.json'), 'utf8')).sourceCommit || null; } catch { /* Paket ohne Bauprotokoll */ }
  let report;
  if (command === 'plan') report = plan(site, registry);
  else if (command === 'publish') {
    if (registry.enabled !== true) report = {status: 'DISABLED'};
    else {
      if (!statePath && !flag('dry-run')) throw Error('STATE_REQUIRED');
      let livePointer = null;
      try { if (arg('live-pointer')) livePointer = JSON.parse(readFileSync(arg('live-pointer'), 'utf8')); } catch { livePointer = null; }
      const result = await publish({site, driver: driver(), registry, dryRun: flag('dry-run'), sourceCommit, livePointer});
      if (result.manifest) writeFileSync(statePath, JSON.stringify(result.manifest));
      const {manifest, ...rest} = result; report = rest;
    }
  } else if (command === 'strip') {
    report = registry.enabled === true && registry.strip === true ? strip({site, registry, state: JSON.parse(readFileSync(statePath, 'utf8'))}) : strip({site, registry});
  } else if (command === 'confirm') report = registry.enabled === true ? await confirm({site, driver: driver(), registry}) : {status: 'DISABLED'};
  else throw Error('COMMAND_REQUIRED: plan | publish | strip | confirm');
  if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report));
}
