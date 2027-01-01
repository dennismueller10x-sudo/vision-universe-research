// Statische Waechter: halten die Grenzen aus ADR-007 ein.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {readConfig, DEFAULT_CONFIG} from '../www/js/config.js';

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(app, '..');
const walk = d => fs.readdirSync(d, {withFileTypes: true}).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
// www/vendor/ ist das erzeugte Plugin-Bundle (nicht eingecheckt). Dessen Web-Rueckfall nutzt localStorage; pickStore() waehlt ihn nie (siehe token-store.test.mjs).
const www = walk(path.join(app, 'www')).filter(f => /\.(js|html|css)$/.test(f) && !f.includes(path.join('www', 'vendor')));
const read = f => fs.readFileSync(f, 'utf8');
// Kommentare zaehlen nicht: geprueft wird ausgefuehrter Code.
const code = f => read(f).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(l => !l.trim().startsWith('//')).join('\n');

test('www: kein Web-Speicher fuer irgendetwas', () => {
  for (const f of www) assert.doesNotMatch(code(f), /\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/, f);
});

test('www: keine Zahlungs- oder Store-Bibliotheken, keine Geheimnisse', () => {
  for (const f of www) {
    const t = code(f);
    assert.doesNotMatch(t, /stripe|revenuecat|storekit|in-?app-?purchase|sk_(live|test)|rk_(live|test)|whsec_|service_role|sb_secret_/i, f);
  }
});

test('Konfiguration im Repository ist leer und kein Schluessel', () => {
  assert.equal(DEFAULT_CONFIG.supabaseUrl, '');
  assert.equal(DEFAULT_CONFIG.supabasePublishableKey, '');
  assert.equal(readConfig({}).configured, false);
  assert.equal(readConfig({VU_APP_CONFIG: {supabaseUrl: 'https://p.supabase.co/', supabasePublishableKey: 'sb_publishable_x'}}).configured, true);
  assert.equal(readConfig({VU_APP_CONFIG: {supabaseUrl: 'https://p.supabase.co/', supabasePublishableKey: 'k'}}).supabaseUrl, 'https://p.supabase.co');
});

test('Capacitor: nur die Forschungsseite darf in der WebView navigiert werden, kein server.url, kein Klartext', () => {
  const c = JSON.parse(read(path.join(app, 'capacitor.config.json')));
  assert.equal(c.server.url, undefined);
  assert.equal(c.server.cleartext, false);
  assert.deepEqual(c.server.allowNavigation, ['research.visionuniverse.de']);
  assert.equal(c.webDir, 'www');
});

test('Shell: CSP ohne unsafe-inline/eval, Safe-Area vorbereitet', () => {
  const html = read(path.join(app, 'www/index.html'));
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.doesNotMatch(csp, /unsafe-(inline|eval)/);
  assert.doesNotMatch(csp, /localhost|127\.0\.0\.1/);
  assert.match(html, /viewport-fit=cover/);
  assert.match(read(path.join(app, 'www/app.css')), /safe-area-inset-bottom/);
});

test('Gate-Hygiene: nur App-Pfade und ausdruecklich freigegebene Integrationen', () => {
  let base;
  try { base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], {cwd: repo, encoding: 'utf8'}).trim(); } catch { return; } // flacher Checkout ohne Basis: nicht pruefbar
  const files = execFileSync('git', ['diff', '--name-only', base], {cwd: repo, encoding: 'utf8'}).split('\n').filter(Boolean);
  // Ausschluss von app/ aus Pages: Owner-Freigabe Phase 2 (eine Zeile in permitted() und seine Pruefung)
  // Aktivierung der TestFlight-Pipeline (Owner-Auftrag 03.11.2026): genau eine Workflow-Datei, deren Rumpf der Vorlage gleicht (naechster Test)
  const approved = new Set(['docs/quality/ui-protection-revisions.json', 'assets/site-navigation.js', 'assets/vu-ui.js', 'assets/vu-gestures.js', 'assets/vu-gestures.css', 'scripts/vu2/build-release.mjs', 'quant/tests/release-delivery.test.mjs', '.github/workflows/app-ios-testflight.yml', '.github/workflows/app-android-build.yml', '.github/workflows/app-android-release.yml', 'core/registry/workflow-bundles.json',
    // Owner-Auftrag Strang E4: Konto-API, FCM-Versand und zugehoerige SQL/RLS-Tests.
    'workers/vu-account/src/auth.mjs', 'workers/vu-account/src/index.mjs', 'workers/vu-account/src/push.mjs',
    'workers/vu-account/tests/push.test.mjs', 'workers/vu-account/tests/flows.test.mjs',
    // Strang AA: Konto-Client im App-Rahmen (Bearer statt Cookie, native Anmeldung).
    'konto/account-api.js', 'konto/konto.js', 'konto/tests/app-frame.test.mjs',
    // Zurück/Vor (Owner-Auftrag 28.12.2026): Verlaufsfallen und Fenster der Seiten, die die App zeigt.
    'aktie/app.js', 'vorsorge/ui/etfwelt.js', 'mein-dashboard/dashboard.js', 'insights/marktbriefing/index.html', 'assets/stock-navigator.js',
    'docs/quality/ui-protection-revisions/zurueck-vor-assets-stock-navigator-js.json',
    // Leiste auf der Aktienseite und Zurück-Knopf im Kopf (Owner 29.12.2026).
    'core/tests/shell-navigation.test.mjs', 'scripts/NAVIGATION.md', 'technical/ideen/index.html', 'scripts/quality/shell-browser-qa.mjs', 'docs/quality/ui-protection-revisions/dock-aktienzentrale-assets-site-navigation-js.json', 'docs/quality/ui-protection-revisions/leiste-kontrast-suche-assets-site-navigation-js.json', 'docs/quality/ui-protection-revisions/leiste-kontrast-suche-assets-site-navigation-css.json', 'assets/site-navigation.css', 'scripts/discover/browser-qa.mjs',
    // Startbildschirm bei jedem Start (Owner-Auftrag 29.12.2026): dieselbe Seite in der installierten Web-App.
    'assets/einstieg/einstieg.js', 'scripts/home/index.template.html', 'index.html', 'core/tests/home-render-budget.test.mjs', 'docs/accounts/NUTZERFUEHRUNG.md',
    // Fester Startbildschirm, kein Nachfedern, Rechtliches nur im Menü (Owner-Auftrag 30.12.2026).
    'assets/einstieg/einstieg.css', 'ask/app.js', 'discover/ui/v3.js', 'quant/app/pages.js', 'quant/app/page-stock.js', 'docs/quality/ui-protection-revisions/rechtliches-nur-im-menue-quant-app-pages-js.json', 'docs/quality/ui-protection-revisions/rechtliches-nur-im-menue-quant-app-page-stock-js.json', 'supertrader/assets/st-redesign.js', 'vorsorge/ui/etfziel.js', 'willkommen/app.js', 'willkommen/index.html', 'willkommen/tests/willkommen.test.mjs', 'docs/legal/EINORDNUNG.md', 'docs/quality/ui-protection-revisions/rechtliches-nur-im-menue-assets-site-navigation-css.json',
    // Einstieg immer dunkel und Hinweis oben auf Home (Owner-Auftrag 31.12.2026).
    'scripts/home/einstieg.mjs', 'willkommen/config/hinweis.json',
    // Verweis „Neu bei Vision Universe“ am Seitenende entfernt (Owner-Auftrag 31.12.2026).
    'willkommen/app.css',
    // Startseite im Browser ohne Fußbereich, 1:1 wie in der App (Owner-Auftrag 01.01.2027).
    'scripts/home/build-home.mjs', 'scripts/home/cancel-link.mjs', 'core/tests/home-cancel-link.test.mjs', 'products/reels/tests/reels.test.mjs', 'quant/tests/elliott-home.test.mjs', 'quant/tests/home-elliott-v3.test.mjs', 'quant/tests/real-backtest-selection.test.mjs', 'quant/tests/real-backtest-read.test.mjs', 'scripts/quant/lib/data-fixture.mjs', 'scripts/ci/ci-checks.json', '.github/workflows/home-refresh.yml', 'docs/accounts/ACCOUNTS_AND_SUBSCRIPTIONS.md', 'docs/accounts/DEV_ENVIRONMENT.md', 'docs/accounts/LIVE_RELEASE.md',
    // Titelseite je Bereich (Owner-Auftrag 31.12.2026).
    'willkommen/bereich/index.html', 'willkommen/bereich/app.css', 'willkommen/bereich/app.js', 'willkommen/bereich/bereiche.js', 'willkommen/tests/bereich.test.mjs',
    'scripts/quality/a11y-axe-qa.mjs', 'scripts/discover/browser-qa.mjs', 'scripts/technical/world/browser-qa.mjs', 'scripts/technical/elliott-home/browser-qa.mjs', 'scripts/vu2/browser-qa.mjs', '.github/workflows/ci.yml', 'docs/quality/ui-protection-revisions/titelseiten-site-navigation-js.json', 'docs/quality/ui-protection-revisions/titelseiten-scripts-vu2-browser-qa-mjs.json',
    'supabase/migrations/20261106000400_mobile_push.sql', 'supabase/tests/15_mobile_push.sql']);
  // Handybilder des Einstiegs, mit der neuen Leiste neu aufgenommen (Owner-Auftrag 29.12.2026); die App packt sie ein.
  for (const b of ['discover', 'screener', 'aktie', 'fundamental', 'supertrader', 'hedgefonds', 'plan', 'foerderung']) for (const m of ['', '-hell']) approved.add(`assets/einstieg/${b}${m}.webp`);
  // Bildschirme der Titelseiten: nur Aufnahmen der eigenen App (welche genau, prüft willkommen/tests/bereich.test.mjs)
  // Erklaervideos Reels, Insights, Reports samt Rezept (Owner-Auftrag 01.01.2027); stories.json traegt sie ein, insights/index.html baut products/insights/build.mjs daraus.
  for (const f of ['willkommen/config/stories.json', 'insights/index.html']) approved.add(f);
  const video = /^(assets\/stories\/(reels|insights|reports)-v\d+(-thumb)?\.(mp4|jpg)|studio\/stories\/(README\.md|(kit|reels|insights|reports)\/.+))$/;
  const bad = files.filter(f => !approved.has(f) && !video.test(f) && !/^assets\/bereich\/[a-z]+-\d(-hell)?\.webp$/.test(f) && !/^(app\/|docs\/architecture\/ADR-00[4-9]|docs\/mobile\/|docs\/handover\/)/.test(f));
  assert.deepEqual(bad, []);
});

test('Signier- und Zugangsdaten: ignoriert und nirgends im App-Verzeichnis eingecheckt', () => {
  const ignore = read(path.join(app, '.gitignore'));
  for (const p of ['*.p12', '*.p8', '*.key', '*.pem', '*.csr', '*.cer', '*.mobileprovision', 'vu-signing/', 'AuthKey_*.p8']) assert.ok(ignore.includes(p), p);
  const tracked = execFileSync('git', ['ls-files', '-z', 'app'], {cwd: repo, encoding: 'utf8'}).split('\0').filter(Boolean);
  const bad = tracked.filter(f => /\.(p12|p8|pfx|key|pem|csr|cer|mobileprovision|provisionprofile|jks|keystore)$/i.test(f) || /(^|\/)AuthKey_/.test(f) || /(^|\/)\.env/.test(f));
  assert.deepEqual(bad, []);
  for (const f of tracked.filter(f => /\.(m?js|json|sh|md|template|plist|yml|yaml|html|css|swift|rb)$/i.test(f) || /Fastfile$/.test(f))) {
    const t = fs.readFileSync(path.join(repo, f), 'utf8');
    assert.doesNotMatch(t, /-----BEGIN (RSA |EC |ENCRYPTED )?PRIVATE KEY-----[\s\S]{20,}-----END/, f);
    assert.doesNotMatch(t, /\bsk_(live|test)_[A-Za-z0-9]{10,}|\bsb_secret_[A-Za-z0-9_]{10,}|\bwhsec_[A-Za-z0-9]{10,}/, f);
  }
});

test('Pipeline-Vorlagen: keine Artefakt-Uploads, Geheimnisse nur aus secrets, Eingaben nur ueber env, Umgebung mit Pruefern', () => {
  const wf = read(path.join(app, 'ci/ios-testflight.workflow.yml.template'));
  assert.doesNotMatch(wf, /upload-artifact|actions\/cache/, 'keine Artefakte oder Caches mit Signierdaten');
  const runBlocks = wf.split('\n').filter(l => /^\s+run:/.test(l) || /^\s{12,}/.test(l)).join('\n');
  assert.doesNotMatch(runBlocks, /\$\{\{\s*(inputs|secrets|vars)\./, 'in run-Bloecken keine Ausdruecke, nur env');
  assert.match(wf, /environment:\s*app-testflight/);
  assert.match(wf, /permissions:\s*\n\s+contents:\s*read/);
  assert.match(wf, /github\.ref == 'refs\/heads\/main'/);
  assert.match(wf, /preflight_only/);
  assert.doesNotMatch(wf, /pull_request/, 'nur von Hand');
});

test('aktiver Workflow: gleicher Rumpf wie die Vorlage, nur von Hand, Vorpruefung als Standard, kein Upload ohne Freigabe', () => {
  const body = (s) => s.slice(s.indexOf('name: App - iOS TestFlight'));
  const live = read(path.join(repo, '.github/workflows/app-ios-testflight.yml'));
  assert.equal(body(live), body(read(path.join(app, 'ci/ios-testflight.workflow.yml.template'))), 'Workflow und Vorlage weichen ab');
  assert.match(live, /on:\s*\n\s+workflow_dispatch:/);
  assert.doesNotMatch(live, /\n\s+(push|pull_request|pull_request_target|schedule|workflow_run):/);
  assert.match(live, /preflight_only:[\s\S]*?default:\s*true/);
  const steps = live.split('\n      - ').filter(s => /fastlane ios beta/.test(s));
  assert.equal(steps.length, 1);
  assert.match(steps[0], /if:\s*\$\{\{\s*!inputs\.preflight_only\s*\}\}/, 'Upload nur ohne preflight_only');
});

test('iOS-Version: eine niedrigere als die letzte bricht vor der Freigabe ab, Standard ist zulaessig', () => {
  const run = (...a) => { try { execFileSync(path.join(app, 'ci/check-ios-version.sh'), a, {stdio: 'pipe'}); return true; } catch { return false; } };
  for (const [v, ok] of [['0.2.1', true], ['0.2.2', true], ['0.10.0', true], ['1.0.0', true], ['0.1.0', false], ['0.2.0', false], ['', false], ['0.2', false]]) assert.equal(run(v, '0.2.1'), ok, v);
  const wf = read(path.join(app, 'ci/ios-testflight.workflow.yml.template'));
  assert.ok(run(wf.match(/marketing_version:[\s\S]*?default: "([^"]+)"/)[1]), 'Standard im Formular');
  assert.match(wf, /testflight:\s*\n\s+needs: version/);
});

test('Android: Projekt vorhanden, kein Backup, kein Klartext, Version aus der Pipeline, keine Schluessel', () => {
  const manifest = read(path.join(app, 'android/app/src/main/AndroidManifest.xml'));
  assert.match(manifest, /android:allowBackup="false"/, 'Sitzungs-Token duerfen nicht in Backups wandern');
  assert.match(manifest, /android:usesCleartextTraffic="false"/);
  assert.doesNotMatch(manifest, /READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|RECORD_AUDIO|CAMERA|ACCESS_FINE_LOCATION/, 'nur INTERNET');
  const gradle = read(path.join(app, 'android/app/build.gradle'));
  assert.match(gradle, /applicationId "de\.visionuniverse\.app"/);
  assert.match(gradle, /vuVersionCode/);
  assert.doesNotMatch(gradle, /storePassword\s+['\"]|keyPassword\s+['\"]|storeFile\s+file\(['\"]/, 'Signierdaten nur aus der Umgebung, nie als Wert');
  assert.match(gradle, /System\.getenv\('ANDROID_KEYSTORE_PATH'\)/);
  const c = JSON.parse(read(path.join(app, 'capacitor.config.json')));
  assert.equal(c.android.allowMixedContent, false);
  assert.equal(c.android.webContentsDebuggingEnabled, false);
  assert.equal(c.server.androidScheme, 'https');
  const tracked = execFileSync('git', ['ls-files', '-z', 'app/android'], {cwd: repo, encoding: 'utf8'}).split('\0').filter(Boolean);
  assert.ok(tracked.includes('app/android/gradlew'));
  assert.deepEqual(tracked.filter(f => /\/build\/|local\.properties|\.jks$|\.keystore$|google-services\.json|service-account/i.test(f)), []);
});

test('Android-Workflow: Bauprobe ohne Geheimnisse, Umgebung und Upload', () => {
  const wf = read(path.join(repo, '.github/workflows/app-android-build.yml'));
  assert.doesNotMatch(wf, /\$\{\{\s*secrets\./, 'keine Geheimnisse');
  assert.doesNotMatch(wf, /^\s+environment:/m, 'keine Umgebung: der signierte Build kommt in einem eigenen PR');
  assert.doesNotMatch(wf, /upload-artifact|upload_to_play|r0adkll|supply|actions\/cache/);
  assert.match(wf, /permissions:\s*\n\s+contents:\s*read/);
  assert.doesNotMatch(wf, /pull_request_target|\n\s+(push|schedule|workflow_run):/);
  const runBlocks = wf.split('\n').filter(l => /^\s+run:/.test(l) || /^\s{10,}/.test(l)).join('\n');
  assert.doesNotMatch(runBlocks, /\$\{\{\s*(inputs|secrets|vars)\./, 'in run-Bloecken nur env');
});

test('Android-Release-Workflow: nur von Hand, Vorpruefung als Standard, geschuetzte Umgebung, kein Upload zu Google Play', () => {
  const wf = read(path.join(repo, '.github/workflows/app-android-release.yml'));
  assert.match(wf, /on:\s*\n\s+workflow_dispatch:/);
  assert.doesNotMatch(wf, /pull_request|\n\s+(push|schedule|workflow_run):/);
  assert.match(wf, /environment:\s*app-android/);
  assert.match(wf, /github\.ref == 'refs\/heads\/main'/);
  assert.match(wf, /permissions:\s*\n\s+contents:\s*read/);
  assert.match(wf, /preflight_only:[\s\S]*?default:\s*true/);
  assert.doesNotMatch(wf, /upload_to_play|r0adkll|supply|play-service|PLAY_SERVICE|androidpublisher|actions\/cache/, 'kein automatischer Play-Upload, kein Cache mit Signierdaten');
  const runBlocks = wf.split('\n').filter(l => /^\s+run:/.test(l) || /^\s{10,}/.test(l)).join('\n');
  assert.doesNotMatch(runBlocks, /\$\{\{\s*(inputs|secrets|vars)\./, 'in run-Bloecken nur env');
  for (const step of wf.split('\n      - ').filter(s => /bundleRelease|upload-artifact/.test(s))) assert.match(step, /if:\s*\$\{\{\s*!inputs\.preflight_only\s*\}\}/, 'Build/Artefakt nur ohne preflight_only');
  const upload = wf.split('\n      - ').find(s => /upload-artifact/.test(s));
  const pathLine = upload.split('\n').find(l => /^\s+path:/.test(l));
  assert.match(pathLine, /\.aab$/); assert.doesNotMatch(pathLine, /\.p12|keystore|sign/i, 'nur das Bundle, nie den Schluessel');
});

test('Android-Upload-Schluessel-Skript: lokal, verweigert Repository und Cloud-Ordner, loescht den Klartext-Schluessel', () => {
  const sh = read(path.join(app, 'ci/make-android-upload-key.sh'));
  assert.match(sh, /rev-parse --is-inside-work-tree/);
  assert.match(sh, /OneDrive\*\|\*iCloud\*\|\*Dropbox/);
  assert.match(sh, /rm -f "\$dir\/vu-android-upload\.key"/);
  assert.match(sh, /-ge 16/);
  assert.doesNotMatch(sh, /curl|wget|scp |git push/);
});

test('Signier-Skripte: Git Bash unter Windows darf "/CN=..." nicht in einen Pfad umwandeln, echte Dateipfade aber schon', () => {
  for (const f of ['ci/make-android-upload-key.sh', 'ci/make-signing-request.sh']) {
    const sh = read(path.join(app, f));
    assert.match(sh, /export MSYS2_ARG_CONV_EXCL="\/CN=;\/emailAddress="/, f);
    assert.doesNotMatch(sh, /MSYS_NO_PATHCONV=1/, f + ': das schaltet auch die Umwandlung der Dateipfade ab (OpenSSL findet dann /c/Users/... nicht)');
    assert.ok(sh.indexOf('MSYS2_ARG_CONV_EXCL') < sh.indexOf('openssl'), f + ': vor dem ersten OpenSSL-Aufruf');
  }
});

test('Android: minSdk mindestens 24 (Google Play verlangt es fuer den automatischen Schutz)', () => {
  const v = read(path.join(app, 'android/variables.gradle'));
  const m = v.match(/minSdkVersion\s*=\s*(\d+)/);
  assert.ok(m && Number(m[1]) >= 24, 'minSdkVersion ' + (m && m[1]));
});

test('Android: Ziel-API mindestens 36 (Google Play lehnt API 35 fuer neue Apps ab, Stand 11/2026)', () => {
  const v = read(path.join(app, 'android/variables.gradle'));
  assert.ok(Number(v.match(/targetSdkVersion\s*=\s*(\d+)/)[1]) >= 36, 'targetSdkVersion');
  assert.ok(Number(v.match(/compileSdkVersion\s*=\s*(\d+)/)[1]) >= 36, 'compileSdkVersion');
});

test('Shell: das native Bundle wird vom richtigen Pfad geladen und das Startbild nie vergessen', () => {
  const main = read(path.join(app, 'www/js/main.js'));
  const m = main.match(/import\('([^']*native\.js)'\)/);
  assert.ok(m, 'dynamischer Import des Bundles');
  const target = path.resolve(app, 'www/js', m[1]);
  assert.equal(target, path.join(app, 'www/vendor/native.js'), 'Pfad ist relativ zu www/js/main.js');
  assert.match(main, /setTimeout\(hideSplash, 5000\)/, 'Startbild verschwindet spaetestens nach 5 s');
  const flow = read(path.join(app, 'www/js/start-flow.js'));   // Startablauf liegt in start-flow.js (Test: start-flow.test.mjs)
  assert.match(main, /startFlow\(\{native, auth, biometricEnabled: Boolean\(biometric\?\.enabled\(\)\)\}\)/);
  assert.match(flow, /Promise\.race\(\[auth\.restore\(\)/, 'ein haengender Speicher blockiert den Start nicht');
  assert.match(flow, /if \(biometricEnabled\) await auth\.restore\(\{forceRefresh: true\}\)/, 'nur mit Biometrie: Pruefung und Refresh vor Sitzungsfreigabe abwarten');
});

test('iOS: Mindestversion mindestens 15.0 (Apple verlangt ab April 2027 iOS 15, Warnung ITMS-90068)', () => {
  const pbx = read(path.join(app, 'ios/App/App.xcodeproj/project.pbxproj'));
  const targets = [...pbx.matchAll(/IPHONEOS_DEPLOYMENT_TARGET = ([\d.]+);/g)].map(m => Number(m[1]));
  assert.ok(targets.length >= 2 && targets.every(v => v >= 15), 'IPHONEOS_DEPLOYMENT_TARGET ' + targets);
  assert.match(read(path.join(app, 'ios/App/Podfile')), /platform :ios, '15\.0'/);
});

test('iOS: Exportkonformitaet vorab erklaert (nur Betriebssystem-Verschluesselung), keine Rueckfrage je Build', () => {
  assert.match(read(path.join(app, 'ios/App/App/Info.plist')), /<key>ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
});

test('App-Shell: in der App keine eigene Leiste, Inhalt bis unten, Anmeldung erreichbar', () => {
  const css = read(path.join(app, 'www/app.css')), main = read(path.join(app, 'www/js/main.js')), html = read(path.join(app, 'www/index.html'));
  assert.match(css, /\.native #tabs\{display:none\}/, 'Leiste nur in der App ausgeblendet (Browser-Test behaelt sie)');
  assert.match(main, /classList\.add\('native'\)/);
  assert.match(main, /gate = true;[^\n]*show\('account'\)/, 'ohne Sitzung zuerst die Anmeldung');
  assert.match(html, /id="skip-login"/); assert.equal((html.match(/class="secondary back"/g) || []).length, 2, 'Rueckweg aus Konto und Watchlist');
  const open = main.slice(main.indexOf("'vu:open'") - 400, main.indexOf("'vu:open'") + 400);
  assert.match(open, /event\.origin !== config\.contentOrigin/); assert.match(open, /event\.source !== frame\?\.contentWindow/, 'nur die eigene Seite darf Konto oeffnen');
});

test('AA: Token-Bruecke - nur auf Anfrage, nur contentOrigin, nur eigene Rahmen, Refresh-Token bleibt in der Shell', () => {
  const main = read(path.join(app, 'www/js/main.js'));
  assert.equal((main.match(/type !== 'vu:open'/g) || []).length, 1, 'vu:open-Listener genau einmal registriert');
  const i = main.indexOf("'vu:token-request'"), bridge = main.slice(i - 200, i + 1400);
  assert.ok(i > 0);
  assert.match(bridge, /event\.origin !== config\.contentOrigin/); assert.match(bridge, /frameWindows\(\)\.includes\(event\.source\)/);
  assert.match(bridge, /postMessage\(\{type: 'vu:token', id: d\.id, token: token \|\| null\}, config\.contentOrigin\)/, 'Antwort nie an "*"');
  assert.doesNotMatch(bridge, /refreshToken/, 'Refresh-Token verlaesst die Shell nie');
  assert.doesNotMatch(main, /postMessage\([^)]*'\*'\)/);
});

test('K1: iOS nutzt den eigenen Bridge-Controller mit nativer Randgeste (Datei im Xcode-Ziel, Storyboard umgestellt)', () => {
  const ios = path.join(app, 'ios/App');
  assert.match(read(path.join(ios, 'App/Base.lproj/Main.storyboard')), /customClass="VUBridgeViewController" customModule="App"/);
  const pbx = read(path.join(ios, 'App.xcodeproj/project.pbxproj'));
  assert.match(pbx, /VUBridgeViewController\.swift in Sources \*\/,/);
  const swift = read(path.join(ios, 'App/VUBridgeViewController.swift'));
  assert.match(swift, /class VUBridgeViewController: CAPBridgeViewController/);
  assert.match(swift, /UIScreenEdgePanGestureRecognizer/);
  assert.match(swift, /isMainFrame/, 'nur das App-Bundle steuert die Geste, nie der Iframe');
  assert.match(read(path.join(app, 'www/js/main.js')), /event\.origin !== config\.contentOrigin \|\| event\.source !== frame\?\.contentWindow\) return;\n  const d = event\.data/);
});
