#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — intraday-fastpath.mjs

   SCHNELLWEG FUER INTRADAY-DATEN (Owner/Steuerung 11.11.2026)

   Ein Voll-Release (Bau + zwei Browser-Smokes) dauert ~20 Minuten, der Takt
   schreibt alle 5 Minuten. Der Chart auf der Aktienseite lag dadurch bis zu
   45 Minuten hinter der Boerse (Befund iPhone 11.11.2026). Aenderte sich seit
   dem letzten VOLL-Release nichts ausser Intraday-Dateien, braucht es keinen
   Bau: das ausgelieferte Paket (Pages-Artefakt) bekommt die neuen Intraday-
   Dateien darueber, ein kleiner Smoke prueft sie, dann wird ausgerollt.
   Code-Releases bleiben bei vollem Bau und vollem Smoke.

   Unterbefehle:
     klassifiziere --base=<sha> [--head=HEAD] [--list=<datei>] [--fenster=ja|nein|auto]   gibt FAST, FULL oder AUFSCHUB aus (+ Grund), schreibt name-status
     datenzweig-live --data=<zweig-dir> --site=<paket>   legt Im Blick (LIVE_BRANCH_IDS) aus data/live ueber das Paket, Ausgabe geaendert=<n>
     overlay --repo=<dir> --site=<dir> [--list=<datei>]           Intraday- und Datendateien ueber das Paket legen
     smoke --repo=<dir> --site=<dir> [--list=<datei>]             Pruefsumme, Schema, JSON, ein Seitenaufruf
   ========================================================================= */
import {refreshHeroPreview} from './discover-hero-preview.mjs';
import {externalized} from '../vu2/data-origin.mjs';
import {execFileSync, spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import {cp, mkdir, readdir, readFile, rm, writeFile} from 'node:fs/promises';
import {join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

/* Was der Schnellweg ausliefert (alles andere erzwingt den Voll-Release). */
export const INTRADAY_DIR = 'quant/data/market/intraday';
export const INTRADAY_FILES = ['quant/data/market/commercial/intraday-delivery-watchdog.json'];
/* Aenderungen, die nicht in die Auslieferung gehen und nichts am Bau aendern: sie zaehlen nicht gegen den Schnellweg.
   Gemessen am gebauten Release (12.11.2026): diese Pfade kommen darin nicht vor. NICHT dazu gehoert, was der Bau liest oder
   ausfuehrt (scripts/vu2, scripts/core, scripts/account, scripts/watchlist, scripts/mobile, scripts/technical/elliott-home,
   scripts/market, scripts/company_intelligence, scripts/access-gate) und pages-release.yml selbst. */
export const IGNORED_PREFIXES = ['docs/', '.claude/', 'app/', 'brand-media/', 'providers/', 'worker/', 'worker-waker/',
  'scripts/quality/', 'scripts/ci/', 'scripts/quant/', 'scripts/supertrader/', 'scripts/research/', 'scripts/design/',
  'scripts/diagnose/', 'scripts/brevo/', 'scripts/legal/', 'scripts/insider/', 'scripts/marketstack/',
  'scripts/official-filings/', 'scripts/dashboard/', 'scripts/home/', 'scripts/discover/'];
export const IGNORED_PATTERNS = [/\.md$/, /(^|\/)tests\/[^/]+/, /-qa\.mjs$/, /^\.github\/(?!workflows\/pages-release\.yml$)/,
  /^(\.gitignore|\.vercelignore|\.env\.example)$/];

/* Erweiterung 13.11.2026 (Steuerung, Entscheidung B): Datenverzeichnisse, die der Bau BYTE-GLEICH ins Paket kopiert und
   aus denen er nichts ableitet. Nachweis: Vollbau vom 13.11.2026, jede Datei unter quant/data/market und discover/data
   liegt im Paket mit gleicher Pruefsumme (ausser den Ausnahmen unten). Der Vertragstest FP-6 laesst jede Bau-Quelle gegen
   diese Liste pruefen: liest oder projiziert der Bau eine Datei darin, schlaegt er an.
   Bleiben VOLL: Code, quant/data/product/**, Datenzweig-Pfade (core/registry/data-branch.json), FAST_EXCLUDE. */
export const FAST_DIRS = ['quant/data/market/', 'discover/data/'];
export const FAST_EXCLUDE = [
  /* Bau-Eingaben (der Bau leitet daraus andere Dateien ab) */
  'quant/data/market/factors/',          // build-release.mjs: factors-product + product-shards
  'quant/data/market/fx/',               // build-release.mjs (FX_DATA), watchlist/build-summary, mobile/refresh-code
  'quant/data/market/capabilities/',     // build-product-capabilities.mjs
  'quant/data/market/security-master/',  // stock-availability.mjs (company-names), Zertifizierung
  'quant/data/market/discover-series/',  // watchlist/build-summary.mjs
  'discover/data/stock-index/',          // stock-availability.mjs
  'discover/data/stocks/',               // stock-availability.mjs (fundamentals.available)
  'discover/data/europe/',               // stock-availability.mjs (catalog, manifest)
];
let datenzweig = null;
function datenzweigPfade() {
  if (datenzweig) return datenzweig;
  const reg = JSON.parse(readFileSync(new URL('../../core/registry/data-branch.json', import.meta.url), 'utf8'));
  const list = [];
  for (const d of reg.domains || []) list.push(...(d.paths || []), ...(d.prefixes || []));
  for (const d of reg.internal || []) if (d.pathPrefix) list.push(d.pathPrefix);
  return (datenzweig = list);
}
export function isDatenzweig(path) {
  return datenzweigPfade().some((p) => path === p || (p.endsWith('/') && path.startsWith(p)));
}
export function isFastData(path) {
  if (!FAST_DIRS.some((d) => path.startsWith(d))) return false;
  // Baeume, die der Objektspeicher ausliefert (core/registry/data-origin.json, nur bei eingeschaltetem Schalter): der Schnellweg legt
  // Dateien nur ueber das Pages-Paket und laedt nichts hoch, also erzwingt eine Aenderung dort den Voll-Release.
  if (externalized(path)) return false;
  if (FAST_EXCLUDE.some((d) => path.startsWith(d))) return false;
  return !isDatenzweig(path);
}
export function isIntraday(path) {
  return path.startsWith(INTRADAY_DIR + '/') || INTRADAY_FILES.includes(path);
}
export function isIgnored(path) {
  return IGNORED_PREFIXES.some((p) => path.startsWith(p)) || IGNORED_PATTERNS.some((r) => r.test(path));
}
/* BOERSENFENSTER (Steuerung 19.11.2026, seit 23.11.2026 ab 13:30): Mo-Fr 13:30 bis 21:30 UTC (Boerse 14:30; die letzte halbe Stunde davor ist der Vorlauf, weil ein Voll-Release bis 22 Minuten dauert). In dieser Zeit blockierte ein Voll-Release (~15-30 Minuten) die
   gemeinsame Gruppe pages-production; der Intraday-Stand lag 25-31 Minuten hinter der Boerse. Im Fenster liefert der Schnellweg
   deshalb auch dann nur die Intraday-Dateien aus, wenn andere Dateien warten; der Voll-Release dafuer kommt ab 21:30 UTC (der
   Wecker stoesst bis 21:55 an) oder sofort mit workflow_dispatch notfall=true. Zeitumstellung: die Grenzen sind UTC, im Sommer
   (US-Handel ab 13:30 UTC) ist das Fenster anzupassen. Befund 19.11.: ein Voll-Release (Technical-Screener per workflow_run) startete 14:23 und
   lief bis 14:45; die erste Live-Lieferung kam erst 14:47 (Watchdog auslieferungVerspaetet). Deshalb begann das Fenster um 14:00, seit 23.11.2026 um 13:30. */
/* 23.11.2026 (Steuerung): das Fenster beginnt um 13:30 UTC, ein Fenster fuer alles (Takte, Datenlaeufe, push auf main) und gleich wie
   pages-frei.sh. Anlass: 14:24 (#2333) und 15:11/15:16 (#2346, #2347) UTC liefen push-Voll-Releases von 16-26 Minuten im Fenster, die
   Takte fielen 14:25-14:43 und 15:13-15:40 aus (Waechter 15:30/15:45 rot). push-Laeufe gehen jetzt durch denselben Schnellweg-Job. */
/* 24.11.2026 (Steuerung): Das Aufschubfenster endet um 21:30 UTC statt 21:00 (Sammelrelease). Am 23.11. entstanden nach 21:00 SIEBEN
   Voll-Releases in 95 Minuten (Deploys 21:16, 21:31, 21:45, 21:59, 22:15, 22:36, 22:51): der Takt 21:01 lieferte alles Aufgeschobene, danach
   mergten alle Sitzungen (ab 21:00 erlaubt, pages-frei.sh) und die Datenlaeufe kamen dazu; solange alle 5-10 Minuten ein Ausloeser folgt, folgt
   auf jedes Release das naechste, und die Live-Seite wechselt ununterbrochen (Zugangsmaske ohne Inhalt, 5xx nach dem Wechsel). Jetzt wartet
   alles bis zum EINEN Voll-Release des Wecker-Takts um 21:30 (INTRADAY_CRON: alle 5 Minuten von 13 bis 21 Uhr, trifft 21:30); Mergen bleibt ab 21:00 erlaubt. */
export const FENSTER = {von: 13 * 60 + 30, bis: 21 * 60 + 30};
export function imFenster(jetzt = new Date()) {
  const wt = jetzt.getUTCDay();
  if (wt < 1 || wt > 5) return false;
  const min = jetzt.getUTCHours() * 60 + jetzt.getUTCMinutes();
  return min >= FENSTER.von && min < FENSTER.bis;
}
export function klassifiziere(changed, {fenster = false} = {}) {
  const other = changed.filter((p) => p && !isIntraday(p) && !isFastData(p) && !isIgnored(p));
  const intraday = changed.filter((p) => isIntraday(p) || isFastData(p));
  if (other.length && fenster) {
    const wartet = other.length + ' andere Dateien warten bis 21:30 UTC (Sammelrelease)';
    if (intraday.length) return {mode: 'FAST', reason: 'Fenster: ' + intraday.length + ' Intraday-/Datendateien, ' + wartet, aufgeschoben: other.length};
    return {mode: 'AUFSCHUB', reason: 'Fenster: ' + wartet + ', keine Intraday-Aenderung', aufgeschoben: other.length};
  }
  if (other.length) return {mode: 'FULL', reason: 'andere Dateien geaendert: ' + other.slice(0, 5).join(', ') + (other.length > 5 ? ' (+' + (other.length - 5) + ')' : '')};
  /* Messung 20.11.2026: vor Boersenbeginn (13:45, 14:05, 14:20 UTC) liefen Voll-Releases von ~15 min, obwohl nichts Neues
     vorlag; der von 14:20 hielt die Gruppe bis 14:35 und der erste Live-Takt (14:24) wartete. Im Fenster gibt es dann nichts
     auszuliefern: kein Voll-Release (Notfall bleibt workflow_dispatch notfall=true). Ausserhalb des Fensters bleibt FULL. */
  if (!intraday.length && fenster) return {mode: 'AUFSCHUB', reason: 'Fenster: keine Aenderung seit dem Basis-Release, nichts auszuliefern', aufgeschoben: 0};
  if (!intraday.length) return {mode: 'FULL', reason: 'keine Intraday-Aenderung seit dem Basis-Release (nichts zu beschleunigen)'};
  return {mode: 'FAST', reason: intraday.length + ' Intraday-/Datendateien'};
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/* DATENZWEIG IM SCHNELLWEG (17.12.2026, Befund Freshness-Monitor 16.12. 17:45/19:45 UTC): "Im Blick" (discover/live/*) liegt nur im
   Datenzweig data/live (core/registry/data-branch.json, discoverImBlickLive, BRANCH_ONLY). Der Schnellweg verglich nur main und sah
   die Slots I1 (16:06) und I2 (18:06) nie; erst das Sammelrelease 21:30 legte den Zweig ueber das Paket. Die Seite zeigte die ganze
   Sitzung den Nachtlauf-Stand. Jetzt legt der Schnellweg die Dateien dieser Datenarten aus dem Zweig ueber das Basis-Paket, wenn sie
   sich unterscheiden und der Vertrag (domains.json: Zeitstempel, Datensaetze) nicht aelter ist als im Paket. */
export const LIVE_BRANCH_IDS = ['discoverImBlickLive'];
export async function datenzweigLive(data, site, {ids = LIVE_BRANCH_IDS} = {}) {
  const reg = JSON.parse(readFileSync(new URL('../../core/registry/data-branch.json', import.meta.url), 'utf8'));
  const domains = JSON.parse(readFileSync(new URL('../../core/registry/domains.json', import.meta.url), 'utf8'));
  const {contractFor, inspect} = await import('./overlay-data-branch.mjs');
  const out = [];
  for (const id of ids) {
    const d = (reg.domains || []).find((x) => x.id === id);
    if (!d || (d.prefixes || []).length) { out.push({id, status: 'NICHT_UNTERSTUETZT'}); continue; }
    const paths = d.paths || [];
    const vertrag = paths.find((p) => contractFor(domains, p)) || null;
    const neu = {};
    for (const p of paths) { const f = resolve(data, p); if (existsSync(f)) neu[p] = await readFile(f); }
    if (vertrag === null || !neu[vertrag]) { out.push({id, status: 'ZWEIG_FEHLT'}); continue; }
    const c = contractFor(domains, vertrag), z = inspect(neu[vertrag], c);
    if (!z.ok) { out.push({id, status: 'ZWEIG_UNGUELTIG', reason: z.reason}); continue; }
    const altPfad = resolve(site, vertrag), alt = existsSync(altPfad) ? inspect(await readFile(altPfad), c) : null;
    if (alt && alt.ok && alt.ts && z.ts && z.ts < alt.ts) { out.push({id, status: 'ZWEIG_AELTER', zweig: z.ts, paket: alt.ts}); continue; }
    const kopiert = [];
    for (const p of paths) {
      if (!neu[p]) continue;
      try { JSON.parse(neu[p].toString('utf8')); } catch { continue; }
      const ziel = resolve(site, p);
      if (existsSync(ziel) && sha256(await readFile(ziel)) === sha256(neu[p])) continue;
      await mkdir(resolve(ziel, '..'), {recursive: true});
      await writeFile(ziel, neu[p]);
      kopiert.push(p);
    }
    out.push({id, status: kopiert.length ? 'UEBERNOMMEN' : 'UNVERAENDERT', kopiert, stand: z.ts});
  }
  return {geaendert: out.reduce((n, x) => n + ((x.kopiert || []).length), 0), datenarten: out};
}
async function walk(dir, base = dir, out = []) {
  for (const e of await readdir(dir, {withFileTypes: true})) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, base, out); else out.push(relative(base, p));
  }
  return out;
}

/* Liste "S<TAB>pfad" (git diff --name-status --no-renames) -> nur Datendateien des Schnellwegs */
export function leseListe(text) {
  return String(text || '').split('\n').filter(Boolean).map((l) => { const [st, ...r] = l.split('\t'); return {st: st[0], pfad: r.join('\t')}; })
    .filter((e) => e.pfad && isFastData(e.pfad) && !isIntraday(e.pfad));
}

export async function overlay(repo, site, liste = []) {
  const src = resolve(repo, INTRADAY_DIR), dst = resolve(site, INTRADAY_DIR);
  if (!existsSync(src)) throw Error('INTRADAY_QUELLE_FEHLT');
  await rm(dst, {recursive: true, force: true});
  await mkdir(dst, {recursive: true});
  await cp(src, dst, {recursive: true});
  for (const f of INTRADAY_FILES) {
    if (!existsSync(resolve(repo, f))) continue;
    await mkdir(resolve(site, f, '..'), {recursive: true});
    await cp(resolve(repo, f), resolve(site, f));
  }
  let daten = 0;
  for (const e of liste) {
    const z = resolve(site, e.pfad);
    if (e.st === 'D') { await rm(z, {force: true}); daten++; continue; }
    await mkdir(resolve(z, '..'), {recursive: true});
    await cp(resolve(repo, e.pfad), z);
    daten++;
  }
  /* Vorschau der ersten Discover-Folie (Ladezeit 21.11.2026): zieht nach, wenn eine ihrer Quellen im Paket steckt. */
  const heroPreview = await refreshHeroPreview(site, liste).catch((e) => ({state: 'FAILED', reason: String(e && e.message || e).slice(0, 120)}));
  const files = (await walk(dst)).length;
  const marker = {schema: 1, kind: 'INTRADAY_FASTPATH', files, dataFiles: daten, heroPreview: heroPreview.state, at: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', 'HEAD'], {cwd: repo, encoding: 'utf8'}).trim()};
  await writeFile(resolve(site, 'intraday-fastpath.json'), JSON.stringify(marker) + '\n');
  return marker;
}

export async function pruefe(repo, site, liste = []) {
  const fehler = [];
  for (const e of liste) {
    const q = resolve(repo, e.pfad), z = resolve(site, e.pfad);
    if (e.st === 'D') { if (existsSync(z)) fehler.push('geloescht, aber im Paket: ' + e.pfad); continue; }
    if (!existsSync(z)) { fehler.push('fehlt im Paket: ' + e.pfad); continue; }
    const b = await readFile(z);
    if (sha256(await readFile(q)) !== sha256(b)) fehler.push('Pruefsumme weicht ab: ' + e.pfad);
    if (e.pfad.endsWith('.json')) { try { JSON.parse(b.toString('utf8')); } catch { fehler.push('kein gueltiges JSON: ' + e.pfad); } }
  }
  const src = resolve(repo, INTRADAY_DIR), dst = resolve(site, INTRADAY_DIR);
  const quell = await walk(src);
  const ziel = new Set(await walk(dst));
  for (const f of quell) {
    if (!ziel.has(f)) { fehler.push('fehlt im Paket: ' + f); continue; }
    if (sha256(await readFile(join(src, f))) !== sha256(await readFile(join(dst, f)))) fehler.push('Pruefsumme weicht ab: ' + f);
  }
  for (const f of quell) {
    if (!f.endsWith('.json')) continue;
    let j; try { j = JSON.parse(await readFile(join(dst, f), 'utf8')); } catch { fehler.push('kein gueltiges JSON: ' + f); continue; }
    if (/\/ref_[^/]+\.json$/.test('/' + f) && j.schemaVersion !== 'intraday-snapshot-1.0.0') fehler.push('Schema weicht ab: ' + f + ' (' + j.schemaVersion + ')');
  }
  if (!quell.includes('index.json')) fehler.push('index.json fehlt');
  return {geprueft: quell.length, fehler};
}

async function seitenaufruf(site) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const srv = spawn(process.execPath, [resolve(import.meta.dirname, 'static-server.mjs'), '--dir=' + site, '--port=' + port], {stdio: 'ignore'});
  try {
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) { try { ok = (await fetch(`http://127.0.0.1:${port}/discover/`)).ok; } catch { await new Promise((r) => setTimeout(r, 250)); } }
    if (!ok) return ['Seitenaufruf /discover/ nicht erreichbar'];
    const fehler = [];
    for (const p of ['/quant/data/market/intraday/index.json']) {
      const r = await fetch(`http://127.0.0.1:${port}${p}`);
      if (!r.ok) fehler.push(p + ' -> ' + r.status); else JSON.parse(await r.text());
    }
    return fehler;
  } finally { srv.kill(); }
}

const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cmd = process.argv[2];
  try {
    if (cmd === 'klassifiziere') {
      const base = arg('base'), head = arg('head', 'HEAD');
      if (!/^[0-9a-f]{40}$/.test(base || '')) throw Error('BASIS_SHA_UNGUELTIG');
      const status = execFileSync('git', ['diff', '--name-status', '--no-renames', base, head], {encoding: 'utf8', maxBuffer: 1 << 28});
      const changed = status.split('\n').filter(Boolean).map((l) => l.split('\t').slice(1).join('\t'));
      const f = arg('fenster', 'nein');
      const k = klassifiziere(changed, {fenster: f === 'ja' || (f === 'auto' && imFenster())});
      if (arg('list')) await writeFile(arg('list'), status);
      console.log(k.mode + ' ' + k.reason);
      if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, 'mode=' + k.mode + '\n', {flag: 'a'});
    } else if (cmd === 'datenzweig-live') {
      const r = await datenzweigLive(arg('data'), arg('site'));
      console.log(JSON.stringify(r));
      if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, 'geaendert=' + r.geaendert + '\n', {flag: 'a'});
    } else if (cmd === 'overlay') {
      console.log(JSON.stringify(await overlay(arg('repo', '.'), arg('site'), arg('list') ? leseListe(readFileSync(arg('list'), 'utf8')) : [])));
    } else if (cmd === 'smoke') {
      const r = await pruefe(arg('repo', '.'), arg('site'), arg('list') ? leseListe(readFileSync(arg('list'), 'utf8')) : []);
      r.fehler.push(...await seitenaufruf(resolve(arg('site'))));
      console.log(JSON.stringify(r));
      if (r.fehler.length) { console.error(r.fehler.slice(0, 10).join('\n')); process.exitCode = 1; }
    } else throw Error('UNBEKANNTER_BEFEHL');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
