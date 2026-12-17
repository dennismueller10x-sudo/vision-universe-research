/* Monitor nach einem Pages-Deployment (17.12.2026): curl wiederholt einmal nach 2 Minuten bei 5xx oder Verbindungsfehler,
   ein echter Fehler (404, dauerhaft 5xx) bleibt rot. Echt: lokaler Server, die eingecheckte .curlrc, Wartezeit im Test auf 1 s. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFileSync, mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const HOME = join(ROOT, 'scripts/ci/monitor-curlrc');
const OUT = join(mkdtempSync(join(tmpdir(), 'mc-')), 'monitor-curl.out');

async function server(handler) {
  const hits = {};
  const srv = createServer((q, r) => { hits[q.url] = (hits[q.url] || 0) + 1; handler(q, r, hits[q.url]); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return {base: 'http://127.0.0.1:' + srv.address().port, hits, close: () => srv.close()};
}
/* Asynchron: der Server laeuft im selben Prozess (spawnSync blockierte ihn). */
const curl = (args) => new Promise((ok) => {
  const c = spawn('curl', ['--retry-delay', '1', ...args], {env: {...process.env, CURL_HOME: HOME, http_proxy: '', HTTP_PROXY: '', NO_PROXY: '*', no_proxy: '*'}});
  let stdout = '', stderr = '';
  c.stdout.on('data', (d) => { stdout += d; }); c.stderr.on('data', (d) => { stderr += d; });
  const t = setTimeout(() => c.kill(), 30000);
  c.on('close', (status) => { clearTimeout(t); ok({status, stdout, stderr}); });
});

test('MC-1 Konfiguration: genau eine Wiederholung nach 120 s, im Monitor ueber CURL_HOME wirksam', () => {
  const rc = readFileSync(join(HOME, '.curlrc'), 'utf8');
  assert.match(rc, /^retry = 1$/m);
  assert.match(rc, /^retry-delay = 120$/m);
  assert.doesNotMatch(rc, /retry-all-errors|fail-with-body/, '404 darf nicht wiederholt werden');
  const wf = readFileSync(join(ROOT, '.github/workflows/monitor.yml'), 'utf8');
  assert.match(wf, /\nenv:\n(?:  .*\n)*  CURL_HOME: scripts\/ci\/monitor-curlrc\n/);
  // Mit -o /dev/null scheitert die Wiederholung (curl kann /dev/null nicht kuerzen: Exit 23, MC-4); der Monitor schreibt in eine Datei.
  assert.doesNotMatch(wf, /-o \/dev\/null/);
});

test('MC-2 voruebergehendes 503 nach dem Deploy: einmal wiederholt, dann gruen (-f und -w)', async () => {
  const s = await server((q, r, n) => { r.writeHead(n === 1 ? 503 : 200); r.end(n === 1 ? 'wechsel' : '{"ok":true}'); });
  try {
    const f = await curl(['-sf', s.base + '/a.json']);
    assert.equal(f.status, 0, f.stderr); assert.equal(f.stdout, '{"ok":true}'); assert.equal(s.hits['/a.json'], 2);
    const w = await curl(['-s', '-o', OUT, '-w', '%{http_code}', s.base + '/b/']);
    assert.equal(w.stdout, '200'); assert.equal(s.hits['/b/'], 2);
  } finally { s.close(); }
});

test('MC-3 echter Fehler bleibt rot: 404 sofort ohne Wiederholung, dauerhaftes 503 nach genau einer Wiederholung', async () => {
  const s = await server((q, r) => { r.writeHead(q.url === '/weg' ? 404 : 503); r.end('x'); });
  try {
    const nf = await curl(['-sf', s.base + '/weg']);
    assert.equal(nf.status, 22); assert.equal(s.hits['/weg'], 1, '404 wird nicht wiederholt');
    const down = await curl(['-sf', s.base + '/down']);
    assert.notEqual(down.status, 0); assert.equal(s.hits['/down'], 2, 'genau eine Wiederholung');
    const code = await curl(['-s', '-o', OUT, '-w', '%{http_code}', s.base + '/down2']);
    assert.notEqual(code.stdout, '200'); assert.equal(s.hits['/down2'], 2);
  } finally { s.close(); }
});

/* MC-4: Grund fuer -o <Datei>. curl 8.5 (Ubuntu 24.04, Playwright-Container der Monitor-Jobs) kann /dev/null beim Wiederholen nicht
   kuerzen und endet mit Exit 23; neuere curl (ubuntu-26.04-Runner) wiederholen sauber. Der Test haelt beide Faelle fest: entweder
   Exit 23 oder 200 nach genau einer Wiederholung; mit -o <Datei> (MC-2) ist es in jeder Version 200. */
test('MC-4 Grund fuer -o <Datei>: -o /dev/null haengt beim Wiederholen von der curl-Version ab (Exit 23 oder 200)', async () => {
  const s = await server((q, r, n) => { r.writeHead(n === 1 ? 503 : 200); r.end('x'); });
  try {
    const r = await curl(['-s', '-o', '/dev/null', '-w', '%{http_code}', s.base + '/c/']);
    assert.ok(r.status === 23 || (r.status === 0 && r.stdout === '200'), 'curl ' + r.status + ' ' + r.stdout);
  } finally { s.close(); }
});
