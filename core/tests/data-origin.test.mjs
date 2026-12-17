/* Herkunft grosser Datenbaeume (Owner 30.11.2026): Vertragstest DX.
   core/registry/data-origin.json entscheidet an EINER Stelle, ob ein Datenbaum aus dem Pages-Paket oder aus einem Objektspeicher kommt.
   Geprueft wird an Wegwerf-Verzeichnissen mit dem Dateisystem-Treiber: kein Netz, kein Bau, keine Produktionsdaten. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {REGISTRY, POINTER_PATH, S3_ENV, validateRegistry, treeOf, externalized, collect, plan, publish, strip, confirm, injectHtml, shimSource, driverFromEnv, prefixes} from '../../scripts/vu2/data-origin.mjs';
import {ALLOWLIST, DATA_ORIGIN, deliveryDecision, effectiveSizeLimit, packageReport} from '../../scripts/vu2/delivery-allowlist.mjs';
import {permitted} from '../../scripts/vu2/build-release.mjs';
import {isFastData, FAST_DIRS, FAST_EXCLUDE} from '../../scripts/ci/intraday-fastpath.mjs';
import {createFsDriver} from '../../scripts/market/storage/fs-driver.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(import.meta.url);
const Shim = require('../data-origin.js');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const TRACKED = execFileSync('git', ['ls-files', '-z'], {cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}).split('\0').filter(Boolean);
/* Gesamtumzug (alle zwoelf Baeume, keine Kandidaten offen): daran pruefen DX-3 bis DX-6 das Werkzeug. Die eingecheckte Registry
   ist der Pilot (nur technicalSignals, Steuerung 16.12.2026); DX-1, DX-2, DX-5b und DX-7 pruefen ihn. */
// Ausgangslage AUS: die Werkzeugpruefungen schalten selbst ein (on()); so bleiben die Fehlfaelle unabhaengig vom Stand der Registry.
const ALL = {...REGISTRY, enabled: false, strip: false, base: '', trees: [...REGISTRY.trees, ...(REGISTRY.candidates || [])], candidates: []};
const on = (extra = {}) => ({...ALL, enabled: true, base: 'https://daten.example.invalid', ...extra});

/* Kleines Paket mit zwei Baeumen der Registry und einer Seite. */
function paket() {
  const dir = mkdtempSync(join(tmpdir(), 'dx-'));
  const site = join(dir, 'site'), objects = join(dir, 'objects');
  const put = (p, body) => { mkdirSync(dirname(join(site, p)), {recursive: true}); writeFileSync(join(site, p), body); };
  for (const t of ALL.trees) put(t.prefix + 'a/eins.json', JSON.stringify({tree: t.id, n: 1}));
  put('discover/data/stocks/US_REAL/NVDA.json', '{"t":"NVDA"}');
  put('quant/data/product/technical-signals-v1/by-ticker/NVDA.json.gz', Buffer.from([31, 139, 8, 0, 1, 2, 3]));
  put('discover/data/bleibt.json', '{"bleibt":true}');
  put('index.html', '<!doctype html><html><head><meta charset="utf-8"><link rel="preload" as="fetch" crossorigin="anonymous" href="/quant/data/market/discover-series/ref_NVDA.json"><link rel="preload" as="fetch" href="/discover/data/bleibt.json"></head><body></body></html>');
  put('ohne-kopf.html', '<p>kein head</p>');
  put('release-delivery.json', JSON.stringify({sourceCommit: 'c'.repeat(40)}));
  return {dir, site, objects, put, driver: createFsDriver(objects)};
}
const snapshot = (site) => execFileSync('find', [site, '-type', 'f', '-exec', 'sha256sum', '{}', '+'], {encoding: 'utf8'}).split('\n').sort().join('\n');

test('DX-1: Registry ist gueltig, Stufe 1 (an, ohne strip), und jeder Baum ist ein ausgelieferter, reiner Datenbaum', () => {
  assert.deepEqual(validateRegistry(REGISTRY), []);
  // Stufe 1 (Steuerung 17.12.2026, Owner-Freigabe vu-daten nur fuer die Chart-Signale): eingeschaltet, Pages-Rueckfall bleibt.
  assert.equal(REGISTRY.enabled, true, 'Stufe 1: Schalter an');
  assert.equal(REGISTRY.strip, false, 'Stufe 2 (strip) bleibt gesperrt (Kontingent-Bedingung, RUNBOOK §14)');
  assert.equal(REGISTRY.base, 'https://daten.visionuniverse.de', 'Pilot-Domain des Workers vu-daten');
  assert.equal(DATA_ORIGIN.enabled, REGISTRY.enabled);
  for (const t of REGISTRY.trees) {
    const files = TRACKED.filter((p) => p.startsWith(t.prefix));
    // technical-signals-v1/by-ticker schreibt erst der Bau; die Scherben daneben sind eingecheckt.
    assert.ok(files.length > 0, t.id + ': Baum gibt es im Repository nicht');
    assert.deepEqual(files.filter((p) => !/\.json(\.gz)?$/.test(p)), [], t.id + ': nur JSON, das Seiten per fetch laden (Bilder, Skripte und Stile leitet der Umleiter nicht um)');
    assert.equal(permitted(files[0]), true, t.id + ': Baum wird heute ausgeliefert');
    assert.equal(deliveryDecision(files[0]).allowed, true);
    assert.ok(typeof t.why === 'string' && t.why.length >= 8 && Number.isSafeInteger(t.bytes) && Number.isSafeInteger(t.files));
  }
  for (const n of REGISTRY.neverMove) assert.ok(typeof n.why === 'string' && n.why.length >= 8 && !REGISTRY.trees.some((t) => t.prefix.startsWith(n.prefix) || n.prefix.startsWith(t.prefix)));
  // Die Rechnung der Registry: Pilotbaum und Kandidaten zusammen wiegen mehr, als ueber dem Richtwert liegt, mit Reserve.
  // Pilot (Steuerung 16.12.2026): nur technical-signals-v1 zieht um; die anderen elf stehen unter candidates, gleiche Form.
  assert.deepEqual(REGISTRY.trees.map((t) => t.id), ['technicalSignals']);
  const candidates = REGISTRY.candidates || [];
  assert.equal(candidates.length, 11);
  assert.deepEqual(validateRegistry({...REGISTRY, trees: [...REGISTRY.trees, ...candidates]}), [], 'Kandidaten sind gueltige Baeume');
  const moved = [...REGISTRY.trees, ...candidates].reduce((n, t) => n + t.bytes, 0);
  assert.ok(REGISTRY.measured.livePackageBytes - moved <= 0.9 * ALLOWLIST.sizeLimit.pagesGuidelineBytes, 'unter 1 GB mit mindestens 10 % Reserve');
  for (const bad of [{...ALL, strip: true}, {...ALL, enabled: true}, {...ALL, enabled: true, base: 'http://daten.example.invalid'}, {...ALL, enabled: true, base: 'https://daten.example.invalid/'},
    {...ALL, slots: 1}, {...ALL, cacheControl: 'no-store'}, {...ALL, mode: 'same-origin', base: 'https://x.example'}, {...ALL, trees: [{id: 'x', prefix: 'quant/', why: 'zu breit'}]},
    {...ALL, trees: [...ALL.trees, {id: 'doppelt', prefix: 'discover/data/stocks/US_REAL/'}]}, {...ALL, trees: [{id: 'intraday', prefix: 'quant/data/market/intraday/'}]},
    {...ALL, sizeLimitWhenStripped: {maxBytes: 2000000000, warnBytes: 1}}]) assert.notDeepEqual(validateRegistry(bad), [], JSON.stringify(bad).slice(0, 80));
  assert.deepEqual(validateRegistry(on()), []);
  assert.deepEqual(validateRegistry({...REGISTRY, enabled: true, mode: 'same-origin', base: ''}), []);
});

test('DX-2: Schalter AUS aendert nichts - kein Hochladen, kein Zeiger, keine Seite, dieselbe Groessengrenze, derselbe Schnellweg', async () => {
  const p = paket();
  // Der Rueckweg (enabled false) bleibt jederzeit moeglich und wird hier mit einer ausgeschalteten Kopie geprueft.
  const OFF = {...REGISTRY, enabled: false, strip: false, base: ''};
  const offFile = join(p.dir, 'data-origin-off.json'); writeFileSync(offFile, JSON.stringify(OFF));
  try {
    const before = snapshot(p.site);
    assert.deepEqual(await publish({site: p.site, driver: p.driver, registry: OFF}), {status: 'DISABLED'});
    assert.deepEqual(strip({site: p.site, registry: OFF}), {status: 'SKIPPED', reason: 'DISABLED'});
    assert.deepEqual(await confirm({site: p.site, driver: p.driver, registry: OFF}), {status: 'DISABLED'});
    for (const command of ['publish', 'strip', 'confirm']) {
      const out = execFileSync(process.execPath, [join(ROOT, 'scripts/vu2/data-origin.mjs'), command, '--site=' + p.site, '--objects=' + p.objects, '--registry=' + offFile], {encoding: 'utf8'});
      assert.match(out, /"status":"(DISABLED|SKIPPED)"/, command);
    }
    assert.equal(snapshot(p.site), before, 'Paket byte-gleich');
    assert.equal(existsSync(p.objects), false, 'nichts hochgeladen');
    assert.equal(externalized('discover/data/stocks/US_REAL/NVDA.json'), false);
    assert.equal(treeOf('discover/data/stocks/US_REAL/NVDA.json'), null, 'Pilot: Discover bleibt im Paket');
    assert.equal(treeOf('discover/data/stocks/US_REAL/NVDA.json', ALL), 'discoverStocks');
    assert.equal(treeOf('quant/data/product/technical-signals-v1/by-ticker/NVDA.json.gz'), 'technicalSignals');
    assert.equal(externalized('quant/data/product/technical-signals-v1/by-ticker/NVDA.json.gz', OFF), false, 'Schalter aus');
    assert.equal(externalized('quant/data/product/technical-signals-v1/by-ticker/NVDA.json.gz'), true, 'Stufe 1: Schalter an');
    assert.deepEqual(effectiveSizeLimit(OFF), ALLOWLIST.sizeLimit);
    assert.deepEqual(effectiveSizeLimit(), ALLOWLIST.sizeLimit, 'ohne strip gilt die heutige Groessengrenze');
    const report = packageReport(p.site, {dataOrigin: OFF});
    assert.equal(report.maxBytes, ALLOWLIST.sizeLimit.maxBytes); assert.equal('dataOrigin' in report, false);
    // Der Umleiter ohne Zeiger: fetch bleibt die Funktion, die sie war.
    const root = {fetch: () => 'original'}; const f = root.fetch;
    assert.equal(Shim.install(root, undefined), false); assert.equal(Shim.install(root, {enabled: false}), false); assert.equal(root.fetch, f);
    // Keine Seite und kein Skript laedt den Umleiter: nur der Bau setzt ihn (bei eingeschaltetem Schalter) in die Seite.
    const users = TRACKED.filter((x) => /\.(html|js)$/.test(x) && permitted(x) && x !== 'core/data-origin.js' && /data-origin\.js|__VU_DATA_ORIGIN__|VUCore\.DataOrigin/.test(read(x)));
    assert.deepEqual(users, []);
  } finally { rmSync(p.dir, {recursive: true, force: true}); }
});

test('DX-3: Veroeffentlichung - erst hochladen und pruefen, dann der Zeiger; nur Geaendertes; zwei Ablagen im Wechsel', async () => {
  const p = paket(), reg = on();
  try {
    const dry = await publish({site: p.site, driver: p.driver, registry: reg, dryRun: true});
    assert.equal(dry.status, 'DRY_RUN'); assert.equal(existsSync(p.objects), false); assert.equal(existsSync(join(p.site, POINTER_PATH)), false);
    const total = collect(p.site, reg).length;
    assert.equal(total, ALL.trees.length + 2);
    const first = await publish({site: p.site, driver: p.driver, registry: reg, sourceCommit: 'c'.repeat(40)});
    assert.equal(first.status, 'PUBLISHED'); assert.equal(first.slot, 0); assert.equal(first.uploaded, total); assert.equal(first.verified, total);
    assert.equal(first.pointer.base, 'https://daten.example.invalid/site/slot-0');
    assert.deepEqual(first.pointer.prefixes, prefixes(reg));
    assert.deepEqual(JSON.parse(readFileSync(join(p.site, POINTER_PATH), 'utf8')), first.pointer);
    assert.equal(readFileSync(join(p.objects, 'site/slot-0/discover/data/stocks/US_REAL/NVDA.json'), 'utf8'), '{"t":"NVDA"}');
    assert.equal(existsSync(join(p.objects, 'site/slot-0/discover/data/bleibt.json')), false, 'nur die Baeume der Registry');
    assert.equal(existsSync(join(p.objects, 'site/live.json')), false, 'live erst nach dem Deployment (confirm)');
    // Ohne confirm (Deployment gescheitert) schreibt der naechste Lauf wieder in dieselbe, nicht live gegangene Ablage: nur Geaendertes.
    p.put('discover/data/stocks/US_REAL/NVDA.json', '{"t":"NVDA","neu":1}');
    const again = await publish({site: p.site, driver: p.driver, registry: reg});
    assert.equal(again.slot, 0); assert.equal(again.uploaded, 1); assert.equal(again.unchanged, total - 1);
    assert.notEqual(again.generation, first.generation);
    assert.deepEqual(await confirm({site: p.site, driver: p.driver, registry: reg}), {status: 'CONFIRMED', slot: 0, generation: again.generation});
    // Nach confirm ist Ablage 0 live: der naechste Lauf fasst sie nicht an und fuellt Ablage 1.
    p.put('discover/data/stocks/US_REAL/NVDA.json', '{"t":"NVDA","neu":2}');
    const liveBefore = snapshot(join(p.objects, 'site/slot-0'));
    const next = await publish({site: p.site, driver: p.driver, registry: reg});
    assert.equal(next.slot, 1); assert.equal(next.uploaded, total); assert.equal(next.pointer.base, 'https://daten.example.invalid/site/slot-1');
    assert.equal(snapshot(join(p.objects, 'site/slot-0')), liveBefore, 'die Ablage, die live ist, bleibt unveraendert');
    // Eine entfernte Datei bleibt als Waise liegen (der Treiber loescht nicht) und steht nicht mehr im Inhaltsverzeichnis.
    rmSync(join(p.site, 'discover/data/stocks/a/eins.json'));
    const less = await publish({site: p.site, driver: p.driver, registry: reg});
    assert.equal(less.orphaned, 1); assert.equal(less.files, total - 1);
  } finally { rmSync(p.dir, {recursive: true, force: true}); }
});

test('DX-4: fail closed - ein Speicher, der nicht haelt, was er annimmt, veroeffentlicht keinen Zeiger; ein leerer Baum auch nicht', async () => {
  const p = paket(), reg = on();
  try {
    const before = snapshot(p.site);
    const lossy = {...p.driver, async put(key, buffer, opts) { return p.driver.put(key, /NVDA\.json$/.test(key) ? buffer.subarray(0, 3) : buffer, opts); }};
    await assert.rejects(publish({site: p.site, driver: lossy, registry: reg}), /DATA_ORIGIN_VERIFY_FAILED/);
    const corrupt = {...p.driver, async get(key) { const b = await p.driver.get(key); return b && /eins\.json$/.test(key) ? Buffer.from('x'.repeat(b.length)) : b; }};
    await assert.rejects(publish({site: p.site, driver: corrupt, registry: reg}), /DATA_ORIGIN_VERIFY_FAILED/);
    assert.equal(snapshot(p.site), before, 'Paket unveraendert, kein Zeiger, kein Umleiter');
    rmSync(join(p.site, 'vorsorge/data/etf'), {recursive: true});
    await assert.rejects(publish({site: p.site, driver: p.driver, registry: reg}), /DATA_ORIGIN_TREE_EMPTY:vorsorgeEtf/);
    mkdirSync(join(p.site, '__research'));
    await assert.rejects(publish({site: p.site, driver: p.driver, registry: reg}), /DATA_ORIGIN_AFTER_ACCESS_GATE/);
    await assert.rejects(publish({site: p.site, driver: p.driver, registry: {...reg, base: ''}}), /DATA_ORIGIN_REGISTRY_INVALID:BASE_REQUIRED/);
    assert.throws(() => driverFromEnv({}), /DATA_ORIGIN_S3_NOT_CONFIGURED/);
    assert.ok(S3_ENV.every((n) => /^VU_DATA_ORIGIN_S3_/.test(n)), 'eigener Bucket: die dauerhafte Ablage (VU_HISTORY_S3_*) wird nie oeffentlich');
  } finally { rmSync(p.dir, {recursive: true, force: true}); }
});

test('DX-5: Herausnahme aus dem Paket nur mit strip, nur nachweislich Hochgeladenes, dann gilt die Grenze 1 GB', async () => {
  const p = paket(), probe = on(), reg = on({strip: true});
  try {
    const published = await publish({site: p.site, driver: p.driver, registry: reg});
    // Probebetrieb (strip aus): der Zeiger ist gesetzt, die Baeume bleiben im Paket.
    assert.deepEqual(strip({site: p.site, state: published.manifest, registry: probe}), {status: 'SKIPPED', reason: 'STRIP_OFF'});
    assert.equal(existsSync(join(p.site, 'discover/data/stocks/US_REAL/NVDA.json')), true);
    assert.equal(packageReport(p.site, {dataOrigin: probe}).maxBytes, ALLOWLIST.sizeLimit.maxBytes);
    // Eine Datei, die nach dem Hochladen noch geaendert wurde, ist nicht veroeffentlicht: nichts wird geloescht.
    p.put('supertrader/data/stock/a/eins.json', '{"spaeter":true}');
    assert.throws(() => strip({site: p.site, state: published.manifest, registry: reg}), /DATA_ORIGIN_STRIP_UNPUBLISHED:supertrader\/data\/stock\/a\/eins\.json/);
    assert.equal(existsSync(join(p.site, 'discover/data/stocks/US_REAL/NVDA.json')), true);
    assert.throws(() => strip({site: p.site, registry: reg}), /DATA_ORIGIN_STATE_REQUIRED/);
    assert.throws(() => strip({site: p.site, state: {...published.manifest, generation: 'x'}, registry: reg}), /DATA_ORIGIN_POINTER_MISMATCH/);
    // Mit Rest eines Baums im Paket ist die Messung rot.
    const half = packageReport(p.site, {dataOrigin: reg});
    assert.equal(half.size.reason, 'EXTERNALIZED_TREE_IN_PACKAGE'); assert.equal(half.maxBytes, 1000000000);
    const fresh = await publish({site: p.site, driver: p.driver, registry: reg});
    const result = strip({site: p.site, state: fresh.manifest, registry: reg});
    assert.equal(result.status, 'STRIPPED'); assert.equal(result.files, ALL.trees.length + 2);
    for (const t of ALL.trees) assert.equal(existsSync(join(p.site, t.prefix)), false, t.prefix);
    assert.equal(readFileSync(join(p.site, 'discover/data/bleibt.json'), 'utf8'), '{"bleibt":true}', 'was nicht in der Registry steht, bleibt');
    assert.equal(existsSync(join(p.site, POINTER_PATH)), true);
    const report = packageReport(p.site, {dataOrigin: reg});
    assert.equal(report.size.status, 'PASS'); assert.deepEqual(report.dataOrigin, {stripped: true, treesLeftInPackage: []});
    assert.equal(report.warnBytes, 900000000);
    assert.equal(plan(p.site, reg).moved.files, 0);
  } finally { rmSync(p.dir, {recursive: true, force: true}); }
});

test('DX-5b: Pilot - nur technical-signals-v1 zieht um; die Grenze 1 GB am entpackten Paket gilt erst ohne offene Kandidaten', async () => {
  const p = paket(), reg = {...REGISTRY, enabled: true, strip: true, base: 'https://daten.example.invalid'};
  try {
    const published = await publish({site: p.site, driver: p.driver, registry: reg});
    assert.deepEqual(published.pointer.prefixes, ['quant/data/product/technical-signals-v1/']);
    assert.equal(published.files, 2, 'Scherbe a/eins.json und by-ticker/NVDA.json.gz');
    assert.equal(existsSync(join(p.objects, 'site/slot-0/discover/data/stocks/US_REAL/NVDA.json')), false, 'Discover bleibt im Paket');
    // Ausgelieferter Zeiger: er bestimmt die Ablage, auch wenn live.json (confirm gescheitert) noch auf der alten steht.
    const again = await publish({site: p.site, driver: p.driver, registry: {...reg, strip: false}, livePointer: {...published.pointer}});
    assert.equal(again.slot, 1, 'die ausgelieferte Ablage 0 bleibt unberuehrt');
    const third = await publish({site: p.site, driver: p.driver, registry: {...reg, strip: false}, livePointer: {schema: 'x', enabled: true, slot: 1}});
    assert.equal(third.slot, 0, 'unbrauchbarer Zeiger: Rueckfall auf live.json (fehlt: Ablage 0)');
    const result = strip({site: p.site, state: third.manifest, registry: reg});
    assert.equal(result.status, 'STRIPPED'); assert.equal(result.files, 2);
    assert.equal(existsSync(join(p.site, 'quant/data/product/technical-signals-v1')), false);
    assert.equal(existsSync(join(p.site, 'discover/data/stocks/US_REAL/NVDA.json')), true);
    const report = packageReport(p.site, {dataOrigin: reg});
    assert.equal(report.maxBytes, ALLOWLIST.sizeLimit.maxBytes, 'Pilot: Grenze des Pakets wie bisher');
    assert.deepEqual(report.dataOrigin, {stripped: true, treesLeftInPackage: []});
    assert.deepEqual(effectiveSizeLimit(reg), ALLOWLIST.sizeLimit);
    assert.equal(effectiveSizeLimit({...reg, candidates: []}).maxBytes, 1000000000);
  } finally { rmSync(p.dir, {recursive: true, force: true}); }
});

test('DX-6: Umleiter in der Seite - nur eigene Herkunft, nur die Baeume, Rueckfall auf den heutigen Pfad', async () => {
  const p = paket(), reg = on();
  try {
    const published = await publish({site: p.site, driver: p.driver, registry: reg});
    assert.equal(published.htmlInjected, 1); assert.equal(published.preloadsRewritten, 1);
    const html = readFileSync(join(p.site, 'index.html'), 'utf8');
    assert.match(html, /<head><link rel="preconnect" href="https:\/\/daten\.example\.invalid" crossorigin><script data-vu-data-origin>window\.__VU_DATA_ORIGIN__=\{/);
    assert.match(html, /href="https:\/\/daten\.example\.invalid\/site\/slot-0\/quant\/data\/market\/discover-series\/ref_NVDA\.json"/);
    assert.match(html, /href="\/discover\/data\/bleibt\.json"/, 'ein Vorgriff ausserhalb der Baeume bleibt');
    assert.equal(readFileSync(join(p.site, 'ohne-kopf.html'), 'utf8'), '<p>kein head</p>');
    assert.equal(injectHtml(html, published.pointer).injected, false, 'idempotent');
    assert.equal(injectHtml('<html><head></head></html>', {...published.pointer, mode: 'same-origin', base: ''}).injected, false, 'gleiche Herkunft: keine Seite aendert sich');
    assert.doesNotMatch(shimSource(), /<\/script/i);
    // Das eingesetzte Skript laeuft: es legt den Umleiter um fetch.
    const script = /<script data-vu-data-origin>([\s\S]*?)<\/script>/.exec(html)[1];
    const calls = [];
    const win = {location: {href: 'https://research.visionuniverse.de/aktie/?t=NVDA'}, document: {baseURI: 'https://research.visionuniverse.de/aktie/?t=NVDA'},
      fetch: async (url, init) => { calls.push([String(url && url.url || url), init]); return {ok: !String(url).includes('FEHLT'), url: String(url)}; }};
    new Function('window', 'globalThis', 'self', script + '\n;return 0;').call(win, win, win, win);
    assert.equal(win.__vuDataOriginInstalled, true);
    const B = 'https://daten.example.invalid/site/slot-0';
    assert.equal((await win.fetch('/discover/data/stocks/US_REAL/NVDA.json')).url, B + '/discover/data/stocks/US_REAL/NVDA.json');
    assert.equal((await win.fetch('../quant/data/product/technical-signals-v1/by-ticker/NVDA.json.gz?v=abc', {cache: 'no-cache'})).url, B + '/quant/data/product/technical-signals-v1/by-ticker/NVDA.json.gz?v=abc');
    assert.deepEqual(calls.at(-1)[1], {cache: 'no-cache'});
    assert.equal((await win.fetch(new URL('https://research.visionuniverse.de/vorsorge/data/etf/x.json'))).url, B + '/vorsorge/data/etf/x.json');
    for (const same of ['/discover/data/bleibt.json', '/quant/data/market/intraday/index.json', 'https://konto.visionuniverse.de/discover/data/stocks/x.json', '/supertrader/data/sf-candidates/index.json']) {
      assert.equal((await win.fetch(same)).url, same, same);
    }
    calls.length = 0;
    await win.fetch('/discover/data/stocks/US_REAL/NVDA.json', {method: 'POST'}); await win.fetch('/discover/data/stocks/US_REAL/NVDA.json', {credentials: 'include'});
    assert.deepEqual(calls.map((c) => c[0]), ['/discover/data/stocks/US_REAL/NVDA.json', '/discover/data/stocks/US_REAL/NVDA.json'], 'nur GET ohne Anmeldung');
    // Rueckfall: Antwort nicht ok oder Netzfehler -> dieselbe Anfrage an den heutigen Pfad.
    calls.length = 0;
    assert.equal((await win.fetch('/discover/data/stocks/US_REAL/FEHLT.json')).url, '/discover/data/stocks/US_REAL/FEHLT.json');
    assert.deepEqual(calls.map((c) => c[0]), [B + '/discover/data/stocks/US_REAL/FEHLT.json', '/discover/data/stocks/US_REAL/FEHLT.json']);
    const net = {location: win.location, fetch: async (url) => { if (String(url).startsWith('https://daten')) throw new TypeError('Failed to fetch'); return {ok: true, url: String(url)}; }};
    Shim.install(net, {schema: 'vu-data-origin-1', enabled: true, base: B, prefixes: published.pointer.prefixes});
    assert.equal((await net.fetch('/hedgefonds/data/funds/x.json')).url, '/hedgefonds/data/funds/x.json');
    // Unvollstaendige oder fremde Zeiger wirken nicht.
    for (const bad of [{}, {schema: 'vu-data-origin-1', enabled: true, base: 'http://daten.example.invalid', prefixes: ['a/']}, {schema: 'vu-data-origin-1', enabled: true, base: B, prefixes: []},
      {schema: 'vu-data-origin-1', enabled: true, base: B + '/', prefixes: ['a/']}, {schema: 'vu-data-origin-1', enabled: true, base: B, prefixes: ['../a/']}, {schema: 'x', enabled: true, base: B, prefixes: ['a/']}]) assert.equal(Shim.active(bad), false, JSON.stringify(bad));
    assert.equal(Shim.resolve('/discover/data/stocks/../../x.json', published.pointer, 'https://research.visionuniverse.de/'), null);
  } finally { rmSync(p.dir, {recursive: true, force: true}); }
});

test('DX-7: Nachbarn - Schnellweg, Service Worker, Zugangssperre und feste Adressen passen zum Entwurf', () => {
  // Schnellweg: ein Baum, den der Schnellweg heute ueber das Paket legt, erzwingt bei eingeschaltetem Schalter den Voll-Release.
  const fastOf = (trees) => trees.filter((t) => FAST_DIRS.some((d) => t.prefix.startsWith(d)) && !FAST_EXCLUDE.some((d) => t.prefix.startsWith(d))).map((t) => t.id);
  assert.deepEqual(fastOf(REGISTRY.trees), [], 'Pilot: kein Baum im Schnellweg');
  assert.deepEqual(fastOf(REGISTRY.candidates || []), ['longSeries'], 'neuer Baum im Schnellweg: pruefen, ob der Voll-Release nach jeder Aenderung tragbar ist');
  assert.equal(isFastData('quant/data/market/discover-series-long/ref_AAPL.json'), true, 'Schalter aus: wie bisher');
  assert.match(read('scripts/ci/intraday-fastpath.mjs'), /if \(externalized\(path\)\) return false;/);
  // Service Worker: fremde Herkunft bleibt unangetastet (der Umleiter braucht dort nichts).
  assert.match(read('sw.js'), /url\.origin !== self\.location\.origin\) return;/);
  // Zugangssperre: eine Maske fuer HTML-Seiten, Daten laedt jeder Browser ohne Anmeldung - ein oeffentlicher Bucket aendert daran nichts.
  assert.match(read('scripts/access-gate/build.mjs'), /\\\.html\?\$/);
  // Feste Adresse ausserhalb des Browsers: der Konto-Worker liest den Kandidatenindex; der Baum bleibt im Paket.
  const fixed = /https:\/\/research\.visionuniverse\.de\/([a-z0-9/_.-]+\.json)/.exec(read('workers/vu-account/src/st-notices.mjs'))[1];
  assert.equal(treeOf(fixed), null, fixed);
  assert.ok(REGISTRY.neverMove.some((n) => fixed.startsWith(n.prefix)));
  // Der S3-Treiber gibt Cache-Control mit (signiert wie jeder Kopf).
  assert.match(read('scripts/market/storage/s3-driver.mjs'), /opts\.cacheControl\) extra\["cache-control"\] = opts\.cacheControl;/);
  // Verdrahtung (16.12.2026): nur pages-release.yml ruft das Werkzeug auf, nie im Pull Request, publish vor der Zugangssperre,
  // strip vor der Groessenmessung, confirm erst nach dem erfolgreichen Deployment und nur mit Zeiger.
  const callers = TRACKED.filter((x) => /^\.github\/workflows\/.*\.ya?ml$/.test(x) && /data-origin\.mjs/.test(read(x)));
  assert.deepEqual(callers, ['.github/workflows/pages-release.yml']);
  const wf = read('.github/workflows/pages-release.yml');
  const at = (s) => { const i = wf.indexOf(s); assert.ok(i > 0, s); return i; };
  assert.ok(at('data-origin.mjs publish') < at('- name: Add central client-side Research access gate'), 'publish vor der Zugangssperre');
  assert.ok(at('data-origin.mjs strip') < at('- name: Measure final public package'), 'strip vor der Messung');
  assert.ok(at('data-origin.mjs confirm') > at('\n  deploy:\n'), 'confirm nach dem Deployment');
  for (const name of ['Datenbaeume in den Objektspeicher (data-origin publish)', 'Datenbaeume aus dem Paket nehmen (data-origin strip)']) {
    const step = wf.slice(at('- name: ' + name), wf.indexOf('\n      - ', at('- name: ' + name) + 10));
    assert.match(step, /if: github\.event_name != 'pull_request'/, name);
  }
  const job = wf.slice(at('\n  data-origin-confirm:'));
  assert.match(job, /needs\.deploy\.result == 'success' && needs\.package\.outputs\.data_origin_pointer != ''/);
  assert.match(wf, /--live-pointer="\$L"/, 'die ausgelieferte Seite sagt, welche Ablage live ist');
});
