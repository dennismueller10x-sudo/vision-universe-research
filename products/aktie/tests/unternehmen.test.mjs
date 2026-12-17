/* Aktienanalyse · Unternehmensdaten (aktie/unternehmen.js, Owner 13.12.2026): aus einer geprüften Company-Intelligence-
   Lieferung werden Kapitelzeilen; die Lieferung läuft durch den echten Vertrag (company-intelligence/api/contract.js). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { companyPayload, companyIndex } from "./fixtures/company-amzn.mjs";

const require = createRequire(import.meta.url);
const CI = require("../../../company-intelligence/api/contract.js");
globalThis.VUCompanyIntelligence = CI;
const U = require("../../../aktie/unternehmen.js");
const NOW = Date.parse("2026-12-13T12:00:00Z");

function fakeFetch(files) {
  return async (url) => {
    const key = Object.keys(files).find((k) => url.endsWith(k));
    return key ? { ok: true, status: 200, json: async () => files[key] } : { ok: false, status: 404, json: async () => ({}) };
  };
}

test("UN-1: Testlieferung besteht den Vertrag, build ergibt alle Kapitelteile", async () => {
  const p = companyPayload(NOW), ix = companyIndex(p);
  const loaded = await CI.load("AMZN", { enabled: true, now: new Date(NOW).toISOString(), fetch: fakeFetch({ "index.json": ix, [p.companyId + ".json"]: p }) });
  assert.equal(loaded.state, "AVAILABLE", loaded.reason);
  const co = U.build(loaded, { now: NOW });
  assert.match(co.profile.text, /^Amazon betreibt/);
  assert.equal(co.profile.website, "https://www.aboutamazon.com/");
  assert.deepEqual(co.news.map((n) => n.type), ["Produkt", "SEC-Meldung", "Zahlen"], "neueste zuerst; LOW-Meldung und Meldungen über 90 Tage fehlen");
  assert.equal(co.news[1].title, "Vorstand, Aufsichtsrat oder Vergütung");
  assert.equal(co.news[2].title, "Geschäftszahlen veröffentlicht · Q3 2026");
  assert.equal(co.next.kind, "Quartalszahlen (geschätzt)");
  assert.ok(co.next.estimated);
  assert.equal(co.changes.length, 3, "Aktienanzahl zählt nicht");
  assert.equal(co.changes[0].label, "Umsatzwachstum");
  assert.equal(co.changes[0].word, "verlangsamt");
  assert.equal(co.changes[2].from, "430 Mio. $");
  assert.equal(co.changes[2].to, "-34,84 Mrd. $");
  assert.ok(co.changes.every((c) => !/\d\.\d{3},\d+ %/.test(c.from + c.to)), "keine Prozentveränderung von Beträgen");
  assert.deepEqual(co.docs.map((d) => d.badge + " " + d.title), ["10-Q Quartalsbericht Q3 2026", "Folien Präsentation Q3 2026", "10-K Jahresbericht Geschäftsjahr 2025"]);
  assert.equal(co.calls[0].title, "Ergebnisgespräch Q3 2026");
});

test("UN-2: Freigaben je Teil aus der Auslieferung werden eingehalten", () => {
  const p = companyPayload(NOW);
  const co = U.build(p, { now: NOW, modules: { profile: true, aktuelles: false, nextEvent: false, whatChanged: true, documents: false, calls: false } });
  assert.ok(co.profile);
  assert.deepEqual([co.news.length, co.next, co.docs.length, co.calls.length], [0, null, 0, 0]);
  assert.equal(co.changes.length, 3);
});

test("UN-3: unsichere Links und fremde Firmen fallen weg; EDGAR-Link aus der CIK", () => {
  const p = companyPayload(NOW);
  p.news.push({ companyId: "iss_cik_0000000001", eventType: "NEWS", headline: "fremd", publishedAt: p.generatedAt, canonicalUrl: "https://example.com/x" });
  p.news.push({ companyId: p.companyId, eventType: "NEWS", headline: "lokal", publishedAt: p.generatedAt, canonicalUrl: "http://localhost/x" });
  const co = U.build(p, { now: NOW });
  assert.ok(!co.news.some((n) => n.title === "fremd" || n.title === "lokal"));
  assert.equal(U.edgarUrl("0001018724"), "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001018724&type=&dateb=&owner=include&count=40");
  assert.equal(U.edgarUrl("x"), null);
});

test("UN-4: Aktienanalyse lädt die Unternehmensdaten nur über Vertrag und Freigabe; Discover und Quant nicht mehr", () => {
  const app = readFileSync(new URL("../../../aktie/app.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("../../../aktie/index.html", import.meta.url), "utf8");
  assert.match(app, /CIR\.enabled\(st\.ticker, \{\}\)/);
  assert.match(app, /CI\.load\(st\.ticker/);
  assert.match(app, /U\.build\(p, \{ modules: ex \? ex\.modules : null \}\)/);
  for (const s of ["/company-intelligence/api/contract.js", "/company-intelligence/config/rollout.js", "/aktie/unternehmen.js"]) assert.ok(html.includes('src="' + s), s);
  assert.ok(html.indexOf("/aktie/unternehmen.js") < html.indexOf("/aktie/app.js"));
});

test('UN-5 · die Aktienseite bindet Vertrag und Rollout so ein, dass Kill-Switch und Versionierung sie erreichen', async () => {
  const { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const html = readFileSync(new URL('../../../aktie/index.html', import.meta.url), 'utf8');
  for (const p of ['/company-intelligence/api/contract.js', '/company-intelligence/config/rollout.js']) assert.ok(html.includes('<script src="' + p + '"'), p);
  const { versionConsumerAssets } = await import('../../../scripts/company_intelligence/version-consumer-assets.mjs');
  const out = mkdtempSync(join(tmpdir(), 'aktie-version-'));
  try {
    for (const p of ['aktie/index.html', 'company-intelligence/config/rollout.js', 'company-intelligence/api/contract.js']) {
      mkdirSync(join(out, p, '..'), { recursive: true });
      writeFileSync(join(out, p), readFileSync(new URL('../../../' + p, import.meta.url)));
    }
    assert.deepEqual(versionConsumerAssets(out), ['aktie/index.html']);
    assert.match(readFileSync(join(out, 'aktie', 'index.html'), 'utf8'), /<script src="\/company-intelligence\/config\/rollout\.js\?v=[a-f0-9]{16}"/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("UN-6 · jeder Link im Company-Intelligence-Kapitel ist ein Tippziel von mindestens 44 px (auch Quellen des Reels)", () => {
  /* Anlass 13./14.12.2026: Seit dem Umzug in die Aktienanalyse (#2914) liegen „Quellen des Reels“ im Kapitel
     (.ci-company-intelligence). Ihre Links waren 35,9 px hoch; Chromium misst sie auch im zugeklappten <details>.
     Die Kandidaten-QA (scripts/company_intelligence/refresh-qa.mjs: Links mit Hoehe > 0 brauchen >= 44 px und https)
     scheiterte daran in jedem Refresh (CANDIDATE_QA), Company Intelligence blieb live aus. */
  const css = readFileSync(new URL("../../../aktie/app.css", import.meta.url), "utf8");
  const app = readFileSync(new URL("../../../aktie/app.js", import.meta.url), "utf8");
  const fn = (name) => { const i = app.indexOf("function " + name + "("); assert.ok(i >= 0, name); return app.slice(i, app.indexOf("\n  }\n", i)); };
  // Die Links des Kapitels entstehen nur in anNews (secs[3]) und anDocs (secs[4]); anFigures hat keine.
  assert.match(app, /secs\[3\] \+ secs\[4\] \+ "<\/div>"/);
  assert.doesNotMatch(fn("anFigures"), /<a /);
  const anchors = [...(fn("anNews") + fn("anDocs")).matchAll(/'<a ([^>]*?)href=/g)].map((m) => (m[1].match(/class="([^"]+)"/) || [])[1] || null);
  assert.deepEqual(anchors.sort(), ["ak-an-doc ci-doc k-tap", "ak-an-news ci-story k-tap", null].sort());
  const rule = (sel) => { const m = css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}")); assert.ok(m, sel); return m[1]; };
  for (const sel of [".ak .ak-an-news", ".ak .ak-an-doc", ".ak .ak-an-bel a"]) {
    const r = rule(sel), h = Number((r.match(/(?:^|;)min-height:(\d+)px/) || [])[1]);
    assert.ok(h >= 44, sel + " min-height " + h);
    assert.match(r, /box-sizing:border-box/, sel);
  }
});

test("UN-7 · Aktie nur aus dem Stamm: das freigegebene Kapitel ist nie leer (EDGAR aus iss_cik_, sonst Hinweis)", () => {
  /* Anlass 14.12.2026: Wiederherstellung 49221205551 scheiterte in der Profil-QA (universe-browser-qa.mjs) an BNT. Ohne
     Discover-Daten (masterOnly) und ohne Meldungen war .ci-company-intelligence leer (0 px, "element is not visible"). */
  const app = readFileSync(new URL("../../../aktie/app.js", import.meta.url), "utf8");
  const i = app.indexOf("function anDocs("), docs = app.slice(i, app.indexOf("\n  }\n", i));
  const m = docs.match(/\/\^iss_cik_\(\\d\{1,10\}\)\$\//);
  assert.ok(m, "CIK aus der Firmenkennung");
  const re = new RegExp(m[0].slice(1, -1));
  assert.equal(re.exec("iss_cik_0001837429")[1], "0001837429");
  assert.equal(re.exec("vu_0123456789abcd"), null);
  assert.match(U.edgarUrl("0001837429"), /^https:\/\/www\.sec\.gov\/cgi-bin\/browse-edgar\?action=getcompany&CIK=0001837429/);
  assert.match(docs, /if \(!cik && st\.ci && st\.ci\.state === "AVAILABLE"\)/);
  // Ohne Meldungen, Unterlagen und CIK steht ein sichtbarer Hinweis im Kapitel; keine der von den QAs verbotenen Wendungen.
  const empty = app.match(/ci\.state === "AVAILABLE" && !secs\[3\] && !secs\[4\] \? '(<p class="[^"]*ci-empty[^"]*">([^<]+)<\/p>)'/);
  assert.ok(empty, "Hinweis bei leerem Kapitel");
  for (const banned of ["keine Meldungen enthalten", "Kein bestätigter kommender Termin"]) assert.ok(!empty[2].includes(banned), banned);
});

test('UN-8 · Umsatzwachstum: ein schwächerer Rückgang bleibt ein Rückgang, der Wechsel über null ist ausdrücklich (aus der früheren Discover-Anzeige übernommen)', () => {
  const { direction } = require("../../../aktie/unternehmen.js");
  for (const [previous, current, word] of [
    [-48, -22.93, "Rückgang schwächer"], [-5, -10, "Rückgang stärker"],
    [-5, 5, "wieder Wachstum"], [5, -5, "jetzt Rückgang"],
    [-5, 0, "kein Rückgang mehr"], [5, 0, "kein Wachstum mehr"],
    [0, 5, "jetzt Wachstum"], [0, -5, "jetzt Rückgang"],
    [18, 24, "beschleunigt"], [24, 18, "verlangsamt"], [-5, -5, "unverändert"]
  ]) assert.equal(direction({ metric: "revenue_growth", previous, current }), word, previous + " -> " + current);
  assert.equal(direction({ metric: "total_debt", previous: 1, current: 2 }), "gestiegen");
});

test('UN-9 · zuletzt berichtete Zahlen nur mit Freigabe „financials“, nur wo die SEC-Kennzahlen fehlen', () => {
  const now = Date.parse("2026-12-13T12:00:00Z"), p = companyPayload(now);
  const on = U.build(p, { now, modules: { financials: true } });
  assert.deepEqual(on.figures.map((x) => x.label), ["Umsatz", "Gewinn je Aktie", "Bruttomarge"]);
  assert.equal(on.figures[0].value, "180,2 Mrd. $");
  assert.equal(on.figuresStale, false);
  assert.deepEqual(U.build(p, { now, modules: { aktuelles: true } }).figures, []);
  const app = require("node:fs").readFileSync(new URL("../../../aktie/app.js", import.meta.url), "utf8");
  assert.match(app, /anFigures\(co, st\) \+ \(ci\.state === "AVAILABLE" && !secs\[3\] && !secs\[4\] \?/, "Zahlen im Kapitel, vor dem Hinweis");
  assert.match(app, /if \(!co \|\| !co\.figures\.length \|\| anFacts\(st\.src\.detail\)\) return "";/, "keine Zahlen doppelt zu den SEC-Kennzahlen");
});
