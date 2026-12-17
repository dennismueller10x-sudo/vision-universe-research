/* Positivliste und Groessengrenze der Auslieferung (Owner 29.11.2026): Vertragstest DA.
   scripts/vu2/build-release.mjs#permitted liefert nur aus, was scripts/vu2/delivery-allowlist.json erlaubt.
   Geprueft wird am Repository (nur lesend) und an Wegwerf-Verzeichnissen; kein Bau, keine Produktionsdaten. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname, posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import {permitted} from '../../scripts/vu2/build-release.mjs';
import {ALLOWLIST, moduleDirectories, allowedDirectories, allowedRootFiles, deliveryDecision, measurePackage, assessSize, packageReport} from '../../scripts/vu2/delivery-allowlist.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const TRACKED = execFileSync('git', ['ls-files', '-z'], {cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024}).split('\0').filter(Boolean);
const TRACKED_SET = new Set(TRACKED);
const DELIVERED = TRACKED.filter((p) => permitted(p));

test('DA-1: jeder oberste Eintrag des Repositories ist entweder erlaubt oder begruendet nicht ausgeliefert', () => {
  const dirs = allowedDirectories(), files = allowedRootFiles(), not = new Map(ALLOWLIST.notDelivered.map((e) => [e.entry, e.why]));
  const top = new Set(TRACKED.map((p) => p.split('/')[0]));
  const undecided = [...top].filter((e) => !dirs.has(e) && !files.has(e) && !not.has(e));
  assert.deepEqual(undecided, [], 'neuer oberster Eintrag: in delivery-allowlist.json erlauben (Modul, sharedDirectories, rootFiles) oder unter notDelivered begruenden');
  assert.deepEqual([...not.keys()].filter((e) => dirs.has(e) || files.has(e)), [], 'kein Eintrag ist zugleich erlaubt und ausgeschlossen');
  assert.deepEqual([...not.keys()].filter((e) => !top.has(e)), [], 'notDelivered nennt nur Eintraege, die es gibt');
  for (const e of [...ALLOWLIST.rootFiles, ...ALLOWLIST.sharedDirectories, ...ALLOWLIST.internal, ...ALLOWLIST.notDelivered]) assert.ok(typeof e.why === 'string' && e.why.length >= 8, 'Begruendung fehlt: ' + JSON.stringify(e));
  for (const rule of ALLOWLIST.internal) assert.doesNotThrow(() => new RegExp(rule.pattern), rule.pattern);
});

test('DA-2: Module, Seiten und Pflichtdateien werden ausgeliefert', () => {
  const modules = JSON.parse(read('core/registry/modules.json'));
  const dirs = moduleDirectories(modules);
  assert.ok(dirs.size >= modules.pages.length + 20);
  for (const m of modules.modules) assert.equal(permitted(m.route.replace(/^\//, '') + 'index.html'), true, m.id);
  for (const p of modules.pages) assert.equal(permitted(p.dir + '/index.html'), true, p.dir);
  // Jede vorhandene Modulseite aus den Steckbriefen selbst (products/<id>/module.json), nicht nur aus dem erzeugten Index.
  for (const steckbrief of TRACKED.filter((p) => /^products\/[^/]+\/module\.json$/.test(p))) {
    const route = JSON.parse(read(steckbrief)).route;
    if (typeof route === 'string' && TRACKED_SET.has(route.replace(/^\//, '') + 'index.html')) assert.equal(permitted(route.replace(/^\//, '') + 'index.html'), true, steckbrief);
  }
  const key = TRACKED.filter((p) => /^[0-9a-f]{32}\.txt$/.test(p));
  assert.deepEqual(key, ['5e7f871746cd80002c3e5ee9a52204cd.txt'], 'Suchmaschinen-Schluesseldatei');
  for (const p of ['404.html', 'offline.html', 'robots.txt', 'manifest.webmanifest', 'sw.js', 'sw-kill.json', 'CNAME', '.nojekyll', 'index.html', ...key,
    'assets/legal-notices.json', 'assets/site-navigation.js', 'core/identity.js', 'core/registry/modules.json', 'core/registry/domains.json',
    'infos/index.html', 'insights/index.html', 'insights/sitemap.xml', 'insights/feed.xml', 'magazin/index.html', 'reports/xpeng/index.html',
    'quant/index.html', 'quant/app/app.js', 'discover/index.html']) {
    assert.ok(TRACKED_SET.has(p), 'erwartete Datei fehlt im Repository: ' + p);
    assert.equal(permitted(p), true, p);
  }
  // Datenzweig: jede registrierte Datenart liegt in einem erlaubten Verzeichnis (pages-release.yml legt sie ueber das Paket).
  const branch = JSON.parse(read('core/registry/data-branch.json'));
  for (const d of branch.domains.filter((x) => !x.repositoryOnly)) for (const p of [...(d.paths || []), ...(d.prefixes || []).map((x) => x + 'x.json')]) assert.equal(deliveryDecision(p).allowed, true, d.id + ': ' + p);
});

test('DA-3: interne Verzeichnisse und Projektdateien werden nicht ausgeliefert', () => {
  for (const p of ['docs/README.md', 'docs/operations/RUNBOOK.md', 'scripts/vu2/build-release.mjs', 'scripts/vu2/delivery-allowlist.json', 'core/tests/identity.test.mjs', 'core/tests/fixtures/a.json',
    'quant/tests/a.test.mjs', 'products/screener/tests/a.test.mjs', 'products/screener/producer/build-universe.mjs', 'products/quant/module.json', '.github/workflows/pages-release.yml',
    'supabase/migrations/a.sql', 'workers/vu-account/src/index.mjs', 'worker/index.js', 'worker-waker/src/index.js', 'server/a.cjs', 'authoring/requests/a/authoring-result.json',
    'evidence/a/b.json', 'providers/a/README.md', 'api/status.js', 'app/www/index.html', 'brand-media/a.png', 'content/morning/2026-09-04.md', 'studio/reels/README.md',
    'README.md', 'AGENTS.md', 'CLAUDE.md', 'VISION_UNIVERSE_QUANT_AI_PROJECT_MASTER.md', 'package.json', 'vercel.json', '.env.example', '.gitignore',
    'landing/package.json', 'landing/README.md', 'landing/legal-drafts/agb-app-abos.md', 'landing/legal-drafts/review/a.html', 'landing/server/newsletter.mjs', 'landing/scripts/a.py', 'landing/deployment/status.json', 'landing/review/redesign/index.html',
    'quant/ARCHITECTURE.md', 'quant/engines/research-portfolio.cjs', 'quant/frozen/security-master/a.json',
    'neu-und-unbekannt/index.html', 'unbekannt.json',
    // Company Intelligence abgeschaltet (Owner 17.12.2026): nicht mehr ausgeliefert
    'company-intelligence/config/rollout.js', 'company-intelligence/api/contract.js', 'company-intelligence/data/index.json']) assert.equal(permitted(p), false, p);
  // Jede interne Regel greift am echten Repository (eine Regel ohne Treffer ist veraltet und wird entfernt).
  for (const rule of ALLOWLIST.internal) {
    const hit = TRACKED.find((p) => new RegExp(rule.pattern).test(p) && allowedDirectories().has(p.split('/')[0]));
    assert.ok(hit, 'Regel ohne Treffer: ' + rule.pattern);
    assert.equal(permitted(hit), false, hit);
  }
  // Am echten Repository: keine Werkzeug- oder Dokumentendatei, kein Test und kein Erzeuger unter den ausgelieferten Dateien.
  assert.deepEqual(DELIVERED.filter((p) => /\.(md|py|sh|mjs|cjs|sql|toml|ya?ml)$/.test(p) || /(^|\/)(tests|fixtures|producer)\//.test(p) || /(^|\/)package(-lock)?\.json$/.test(p)), []);
  assert.deepEqual([...new Set(DELIVERED.map((p) => p.split('/')[0]))].filter((e) => !allowedDirectories().has(e) && !allowedRootFiles().has(e)), []);
});

test('DA-4: was eine ausgelieferte Seite oder ein ausgeliefertes Skript mit festem Pfad laedt, wird auch ausgeliefert', () => {
  // Feste, seitenweite Pfade ("/verzeichnis/datei.ext") in ausgelieferten HTML-, JS- und CSS-Dateien: zeigt einer auf eine Datei des
  // Repositories, die die Positivliste ausschliesst, wuerde die Seite ins Leere laden. Kommentare zaehlen mit (vorsichtig).
  // Ausnahme: die SEC-Projektionen schreibt der Bau selbst unter denselben Pfad (json() in build-release.mjs); die Quelle bleibt gesperrt.
  const projected = /^quant\/data\/sec\/(?:(?:inspector_index|quant-factor-inputs|coverage_matrix|pit_gates)\.json|inspector\/[^/]+\.json)$/;
  const missing = (p) => TRACKED_SET.has(p) && !permitted(p) && !projected.test(p);
  const broken = [];
  const local = /(?:["'`(=]|url\()\s*(\/[A-Za-z0-9_][A-Za-z0-9_./-]*\.[A-Za-z0-9]{2,11})(?=["'`)?#\s])/g;
  const relative = /\b(?:src|href)\s*=\s*["']([A-Za-z0-9_.][A-Za-z0-9_./-]*\.[A-Za-z0-9]{2,11})(?=["'?#])/g;
  // landing/index.html ersetzt der Bau durch eine Weiterleitung nach www (build-release.mjs, LANDING_WWW); die Quelle laedt www-Dateien.
  const rewritten = new Set(['landing/index.html']);
  for (const file of DELIVERED.filter((p) => /\.(html?|js|css)$/.test(p) && !rewritten.has(p))) {
    const text = read(file);
    for (const [, target] of text.matchAll(local)) {
      const p = target.slice(1);
      if (missing(p)) broken.push(file + ' -> ' + target);
    }
    if (!/\.html?$/.test(file)) continue;
    for (const [, target] of text.matchAll(relative)) {
      const p = posix.normalize(posix.join(posix.dirname(file), target));
      if (missing(p)) broken.push(file + ' -> ' + target);
    }
  }
  assert.deepEqual([...new Set(broken)], []);
});

test('DA-5: Groessengrenze - der Bau und die Auslieferung brechen ueber der Obergrenze ab (fail closed)', () => {
  const limit = ALLOWLIST.sizeLimit;
  assert.ok(Number.isSafeInteger(limit.maxBytes) && limit.maxBytes > 0 && limit.warnBytes > 0 && limit.warnBytes < limit.maxBytes && limit.maxFiles > 0);
  assert.equal(limit.pagesGuidelineBytes, 1000000000);
  assert.ok(limit.maxBytes <= 2.5e9, 'Obergrenze nicht stillschweigend anheben: Begruendung in sizeLimit.why und im RUNBOOK');
  assert.ok(typeof limit.why === 'string' && limit.why.length > 40);
  assert.deepEqual(assessSize({bytes: limit.warnBytes, files: 1}), {status: 'PASS'});
  assert.equal(assessSize({bytes: limit.warnBytes + 1, files: 1}).status, 'WARN');
  assert.equal(assessSize({bytes: limit.maxBytes, files: limit.maxFiles}).status, 'WARN');
  assert.equal(assessSize({bytes: limit.maxBytes + 1, files: 1}).reason, 'DELIVERY_SIZE_LIMIT_EXCEEDED');
  assert.equal(assessSize({bytes: 1, files: limit.maxFiles + 1}).reason, 'DELIVERY_FILE_LIMIT_EXCEEDED');
  for (const bad of [null, {}, {bytes: NaN, files: 1}, {bytes: -1, files: 1}, {bytes: 1}]) assert.equal(assessSize(bad).status, 'FAIL', JSON.stringify(bad));
  for (const bad of [null, {}, {maxBytes: 0, warnBytes: 0, maxFiles: 1}, {maxBytes: 10, warnBytes: 11, maxFiles: 1}, {maxBytes: 10, warnBytes: 5}]) assert.equal(assessSize({bytes: 1, files: 1}, bad).reason, 'LIMIT_INVALID', JSON.stringify(bad));
  const small = {maxBytes: 10, warnBytes: 8, maxFiles: 2};
  const dir = mkdtempSync(join(tmpdir(), 'da-paket-'));
  try {
    mkdirSync(join(dir, 'a/b'), {recursive: true});
    writeFileSync(join(dir, 'index.html'), '12345');
    writeFileSync(join(dir, 'a/b/x.json'), '1234');
    assert.deepEqual(measurePackage(dir), {files: 2, bytes: 9, largestFileBytes: 5});
    assert.equal(assessSize(measurePackage(dir), small).status, 'WARN');
    writeFileSync(join(dir, 'a/y.json'), '12');
    assert.equal(assessSize(measurePackage(dir), small).status, 'FAIL');
    assert.deepEqual(measurePackage(dir, {except: join(dir, 'a/y.json')}), {files: 2, bytes: 9, largestFileBytes: 5});
    // Der Aufruf aus pages-release.yml: misst, schreibt den Bericht (ohne sich selbst zu zaehlen) und endet bei PASS mit 0.
    writeFileSync(join(dir, 'release-delivery.json'), JSON.stringify({sourceCommit: 'c'.repeat(40)}));
    const out = join(dir, 'release-package.json');
    execFileSync(process.execPath, [join(ROOT, 'scripts/vu2/delivery-allowlist.mjs'), '--site=' + dir, '--out=' + out], {encoding: 'utf8'});
    const report = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(report.files, 4); assert.equal(report.size.status, 'PASS'); assert.equal(report.sourceCommit, 'c'.repeat(40));
    assert.equal(report.maxBytes, limit.maxBytes); assert.equal(report.overPagesGuideline, false);
    assert.deepEqual(packageReport(dir, {except: out}).files, 4);
  } finally { rmSync(dir, {recursive: true, force: true}); }
  // Verdrahtung: der Bau prueft vor dem Protokoll, die Auslieferung vor dem Hochladen.
  const build = read('scripts/vu2/build-release.mjs');
  assert.match(build, /return onAllowlist\(path\);/);
  assert.ok(build.indexOf("sizeCheck.status==='FAIL')throw") > 0 && build.indexOf("sizeCheck.status==='FAIL')throw") < build.indexOf("'release-delivery.json'),JSON.stringify(report"));
  const workflow = read('.github/workflows/pages-release.yml');
  const measure = workflow.indexOf('node scripts/vu2/delivery-allowlist.mjs --site="$SITE_ROOT" --out="$SITE_ROOT/release-package.json"');
  assert.ok(measure > workflow.indexOf("import {protectRelease} from './scripts/access-gate/build.mjs'"), 'Messung nach der Zugangssperre');
  assert.ok(measure < workflow.indexOf('actions/upload-pages-artifact@v3'), 'Messung vor dem Hochladen');
  assert.ok(existsSync(join(ROOT, 'scripts/access-gate/build.mjs')), 'Zugangssperre bleibt');
});

test('DA-PA: landing/ geht ueber Cloudflare (www) aus, nach research nur landing/partner/media/; das Pages-Artefakt wird nach dem Hochladen gemessen', async () => {
  for (const p of ['landing/web/site.css', 'landing/web/img/news/a.jpg', 'landing/marktbriefing/2026-12-15/index.html', 'landing/assets/share/a.jpg', 'landing/partner/index.html'])
    assert.equal(permitted(p), false, p);
  for (const p of ['landing/partner/media/quant.mp4', 'landing/partner/media/quant.jpg', 'landing/index.html']) assert.equal(permitted(p), true, p);
  const bau = read('scripts/vu2/build-release.mjs');
  assert.match(bau, /writeFile\(resolve\(output,'landing\/index\.html'\)/, 'landing/index.html wird im Bau zur Weiterleitung nach www');
  const {beurteile} = await import('../../scripts/ci/pages-artifact-size.mjs');
  const lim = ALLOWLIST.sizeLimit;
  assert.ok(lim.pagesArtifactWarnBytes < lim.pagesGuidelineBytes && lim.pagesArtifactWarnBytes === 950000000);
  assert.equal(beurteile(1088196892).status, 'OVER');
  assert.equal(beurteile(960000000).status, 'WARN');
  assert.equal(beurteile(940000000).status, 'PASS');
  assert.equal(beurteile(NaN).status, 'UNKNOWN');
  const wf = read('.github/workflows/pages-release.yml');
  assert.equal((wf.match(/pages-artifact-size\.mjs --artifact-id="\$ARTEFAKT"/g) || []).length, 2, 'Voll-Release und Schnellweg messen');
  assert.equal((wf.match(/ARTEFAKT: \$\{\{ steps\.hochladen\.outputs\.artifact_id \}\}/g) || []).length, 2);
});
