import test from 'node:test';
import assert from 'node:assert/strict';
import {ohneVorubergehende5xx, szeneMitWiederholung, holeMitWiederholung, wiederholungNach, ABSTAENDE_MS} from '../../scripts/technical/world/transient-5xx.mjs';
const keinWarten = () => Promise.resolve();
const CONS = 'Failed to load resource: the server responded with a status of 503 ()';

/* Regel seit 07.12.2026 (Steuerung, scripts/quality/transient-5xx.mjs): nur 502/503/504, höchstens zwei Wiederholungen nach 5 s und 15 s. */
test('LQ-0 Abstände der Wiederholungen: 5 s, dann 15 s', async () => {
  assert.deepEqual(ABSTAENDE_MS, [5000, 15000]);
  const gewartet = [];
  await ohneVorubergehende5xx({failed: ['503 /x'], errs: [], holen: async () => 503, warten: async (ms) => { gewartet.push(ms); }});
  assert.deepEqual(gewartet, [5000, 15000]);
});
test('LQ-1 ein 503, der beim Nachladen 200 liefert, ist kein Befund (samt Konsolenmeldung)', async () => {
  const r = await ohneVorubergehende5xx({failed: ['503 /technical/data/meta.json'], errs: [CONS], holen: async () => 200, warten: keinWarten});
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.errs, []);
  assert.deepEqual(r.erholt, ['503 /technical/data/meta.json']);
});
test('LQ-2 ein anhaltender 503 bleibt Befund, nach zwei Wiederholungen', async () => {
  let n = 0;
  const r = await ohneVorubergehende5xx({failed: ['503 /x.json'], errs: [CONS], holen: async () => { n++; return 503; }, warten: keinWarten});
  assert.equal(n, 2);
  assert.deepEqual(r.failed, ['503 /x.json']);
  assert.deepEqual(r.errs, [CONS]);
});
test('LQ-3 4xx und 500 bleiben immer Befund und werden nicht nachgeladen', async () => {
  for (const f of ['404 /a.json', '401 /b', '500 /c.js']) {
    let n = 0;
    const r = await ohneVorubergehende5xx({failed: [f], errs: ['Failed to load resource: the server responded with a status of ' + f.slice(0, 3) + ' ()'], holen: async () => { n++; return 200; }, warten: keinWarten});
    assert.equal(n, 0, f);
    assert.deepEqual(r.failed, [f]);
    assert.equal(r.errs.length, 1);
  }
});
test('LQ-4 Netzfehler beim Nachladen zaehlt als nicht erholt; andere Konsolenfehler bleiben; 502 und 504 zaehlen wie 503', async () => {
  const r = await ohneVorubergehende5xx({failed: ['502 /b.png'], errs: ['PAGEERROR x'], holen: async () => { throw Error('net'); }, warten: keinWarten});
  assert.deepEqual(r.failed, ['502 /b.png']);
  assert.deepEqual(r.errs, ['PAGEERROR x']);
  const s = await ohneVorubergehende5xx({failed: ['504 /c.json'], errs: [], holen: async () => 200, warten: keinWarten});
  assert.deepEqual(s.erholt, ['504 /c.json']);
});

/* ---------- Szene nur nach 502/503/504 in derselben Szene wiederholen, höchstens zweimal ---------- */
test("LQ-5 Szene scheitert nach einem 503: neu laden, zweiter Versuch ok -> kein Befund, einmal wiederholt", async () => {
  let n = 0, neu = 0;
  const r = await szeneMitWiederholung({ lauf: async () => { n++; if (n === 1) throw new Error("page.waitForSelector: Timeout 90000ms exceeded."); }, fuenfxx: () => ["503 /technical/engine/chart-explain.js"], neuLaden: async () => { neu++; }, warten: keinWarten });
  assert.equal(r.fehler, null); assert.equal(r.wiederholt, 1); assert.equal(r.code, "503"); assert.equal(n, 2); assert.equal(neu, 1);
});
test("LQ-6 ohne vorherigen 502/503/504 bleibt ein Timeout rot: kein Neuladen, keine Wiederholung (4xx und 500 zaehlen nicht)", async () => {
  for (const liste of [[], ["404 /technical/x.js"], ["500 /technical/y.js"], ["200 /a"]]) {
    let n = 0, neu = 0;
    const r = await szeneMitWiederholung({ lauf: async () => { n++; throw new Error("Timeout"); }, fuenfxx: () => liste, neuLaden: async () => { neu++; }, warten: keinWarten });
    assert.match(r.fehler.message, /Timeout/); assert.equal(r.wiederholt, 0); assert.equal(n, 1); assert.equal(neu, 0);
  }
});
test("LQ-7 dauerhafter 503: nach zwei Wiederholungen bleibt es ein Befund, nie ein vierter Versuch; eine gelungene Szene wird nie wiederholt", async () => {
  let n = 0, neu = 0;
  const r = await szeneMitWiederholung({ lauf: async () => { n++; throw new Error("Timeout " + n); }, fuenfxx: () => ["503 /a"], neuLaden: async () => { neu++; }, warten: keinWarten });
  assert.match(r.fehler.message, /Timeout 3/); assert.equal(r.wiederholt, 2); assert.equal(n, 3); assert.equal(neu, 2);
  assert.match(r.erster.message, /Timeout 1/);
  let m = 0, neu2 = 0;
  const ok = await szeneMitWiederholung({ lauf: async () => { m++; }, fuenfxx: () => ["503 /a"], neuLaden: async () => { neu2++; }, warten: keinWarten });
  assert.equal(ok.fehler, null); assert.equal(ok.wiederholt, 0); assert.equal(m, 1); assert.equal(neu2, 0);
});

/* ---------- Einzelabruf (z. B. content.json der Academy) ---------- */
test("LQ-8 holeMitWiederholung: 503 dann 200 -> ok mit Protokoll; 404 nie wiederholt; dauerhaft 503 bleibt 503", async () => {
  const folge = (...codes) => { let i = 0; return async () => ({ status: codes[Math.min(i++, codes.length - 1)] }); };
  const a = await holeMitWiederholung("https://x.test/technical/academy/content.json", { holen: folge(503, 200), warten: keinWarten });
  assert.equal(a.response.status, 200); assert.deepEqual(a.versuche, ["503 /technical/academy/content.json"]);
  const b = await holeMitWiederholung("https://x.test/a", { holen: folge(404, 200), warten: keinWarten });
  assert.equal(b.response.status, 404); assert.deepEqual(b.versuche, []);
  const c = await holeMitWiederholung("https://x.test/a", { holen: folge(503), warten: keinWarten });
  assert.equal(c.response.status, 503); assert.equal(c.versuche.length, 2);
});

/* ---------- Ganze Prüfung (Supertrader-Seitenaufruf, scripts/supertrader/browser-qa.mjs) ---------- */
test("LQ-9 wiederholungNach: nur bei 502/503/504, höchstens zweimal (5 s, 15 s); 4xx, 500 und keine Fehler -> nie", () => {
  assert.equal(wiederholungNach(["503"], 0), 5000);
  assert.equal(wiederholungNach(["404", "502"], 1), 15000);
  assert.equal(wiederholungNach(["504"], 2), null, "dauerhafter 5xx bleibt nach zwei Wiederholungen rot");
  for (const c of [[], ["404"], ["403", "401"], ["500"]]) assert.equal(wiederholungNach(c, 0), null, c.join(","));
});
