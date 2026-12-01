import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const GUARD = join(root, "scripts", "market", "assert-public-data-hygiene.mjs");

function runGuardAgainst(fixtureRoot) {
  return spawnSync(process.execPath, [GUARD, "--root=" + fixtureRoot], { cwd: root, encoding: "utf8" });
}

/* Fixture-Baum: nur die Datei-Schnittstelle des Guards, keine echte
   Provider-Anbindung noetig. Landet unter os.tmpdir(), nie im Repository -
   ein Testlauf darf nach DO-NOT-BREAK #10 keine Produktionsdaten anfassen. */
function withFixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), "vu-hygiene-"));
  try {
    mkdirSync(join(dir, "quant", "config"), { recursive: true });
    mkdirSync(join(dir, "quant", "data", "market", "golden-preview", "daily"), { recursive: true });
    writeFileSync(join(dir, "quant", "config", "development-preview.json"),
      JSON.stringify({ scope: ["AAPL", "MSFT", "NVDA", "JPM", "XOM"] }));
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("DH1 · Oeffentliche Pfade enthalten keine ungeklärten Provider-Rohbars", () => {
  const result = spawnSync(process.execPath, [join(root, "scripts", "market", "assert-public-data-hygiene.mjs")], {
    cwd: root,
    encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /no commercial-provider raw bars/i);
});

test("DH3 · golden-preview/daily akzeptiert reale Bars fuer Titel aus der deklarierten Scope-Liste", () => {
  withFixture((dir) => {
    writeFileSync(join(dir, "quant", "data", "market", "golden-preview", "daily", "ref_AAPL.json"),
      JSON.stringify({ ticker: "AAPL", isMock: false, bars: [{ date: "2026-09-01", close: 200 }] }));
    const result = runGuardAgainst(dir);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
});

test("DH4 · golden-preview/daily lehnt reale Bars fuer einen Titel ausserhalb der Scope-Liste ab " +
     "(die Ausnahme bleibt eng, kein blinder Fleck)", () => {
  withFixture((dir) => {
    writeFileSync(join(dir, "quant", "data", "market", "golden-preview", "daily", "ref_TSLA.json"),
      JSON.stringify({ ticker: "TSLA", isMock: false, bars: [{ date: "2026-09-01", close: 200 }] }));
    const result = runGuardAgainst(dir);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /outside the declared Golden Five scope/);
  });
});

test("DH5 · das allgemeine quant/data/market/daily/ bleibt gesperrt, auch fuer Golden-Five-Ticker " +
     "(die Ausnahme gilt nur unter golden-preview/, nicht global)", () => {
  withFixture((dir) => {
    mkdirSync(join(dir, "quant", "data", "market", "daily"), { recursive: true });
    writeFileSync(join(dir, "quant", "data", "market", "daily", "ref_AAPL.json"),
      JSON.stringify({ ticker: "AAPL", isMock: false, bars: [{ date: "2026-09-01", close: 200 }] }));
    const result = runGuardAgainst(dir);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /quant\/data\/market\/daily\/ref_AAPL\.json: raw bars in public tree/);
  });
});

test("DH6 · quant/data/technical/instruments akzeptiert reale Bundles fuer Golden-Five-Titel", () => {
  withFixture((dir) => {
    mkdirSync(join(dir, "quant", "data", "technical", "instruments"), { recursive: true });
    writeFileSync(join(dir, "quant", "data", "technical", "instruments", "AAPL.json"),
      JSON.stringify({ instrumentId: "AAPL", isMock: false, bars: [{ date: "2026-09-01", close: 200 }] }));
    const result = runGuardAgainst(dir);
    assert.equal(result.status, 0, result.stdout + result.stderr);
  });
});

test("DH7 · quant/data/technical/instruments lehnt ein reales Bundle ausserhalb der Scope-Liste ab", () => {
  withFixture((dir) => {
    mkdirSync(join(dir, "quant", "data", "technical", "instruments"), { recursive: true });
    writeFileSync(join(dir, "quant", "data", "technical", "instruments", "TSLA.json"),
      JSON.stringify({ instrumentId: "TSLA", isMock: false, bars: [{ date: "2026-09-01", close: 200 }] }));
    const result = runGuardAgainst(dir);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /outside the declared Golden Five scope/);
  });
});

test("DH8 · quant/data/market/tiingo-realtime-verification.json darf nie committet sein " +
     "(artefaktgebunden, siehe tiingo-verify.yml)", () => {
  withFixture((dir) => {
    writeFileSync(join(dir, "quant", "data", "market", "tiingo-realtime-verification.json"),
      JSON.stringify({ provider: "tiingo", findings: [] }));
    const result = runGuardAgainst(dir);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /tiingo-realtime-verification\.json.*must never be committed/);
  });
});

test("DH2 · Provider-Abrufe schreiben standardmaessig nur in die private Arbeitsablage", () => {
  const source = join(root, "scripts", "market", "fetch-market-data.mjs");
  const result = spawnSync(process.execPath, [source], { cwd: root, encoding: "utf8" });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /Mock-Modus/);
  assert.doesNotMatch(result.stdout, /quant[\\/]data[\\/]market[\\/]status\.json/);
});

/* DH6-DH10: Uebergang nach einem Eignungslauf (Steuerung 01.12.2026). Fixture-Baeume unter os.tmpdir(); Tage und Kuerzel als Konstanten
   ausserhalb der Erwartungen (TI-7). */
import { gzipSync } from "node:zlib";
const T_SHARD = "2026-12-01T05:00:00.000Z", T_ELIG = "2026-12-01T06:00:00.000Z", T_NEU = "2026-12-01T07:00:00.000Z";
const JETZT_OK = "2026-12-01T06:30:00.000Z", JETZT_LANG = "2026-12-01T13:00:00.000Z";
const AUS = "FFAI", IM_UMFANG = "AAPL";
const bars = { timestamps: ["2026-11-27", "2026-11-28"], open: [1, 2], high: [1, 2], low: [1, 2], close: [1, 2], volume: [1, 2] };
const instrument = (ticker, securityId) => ({ instrumentId: ticker, securityId, bars,
  provenance: { historyOwner: "quant/engines/history-store.js", corporateActionReconciliation: { status: "PASS" }, calendarValidation: { status: "PASS" } } });
function uebergang({ shardAt, tickers, eligibility }, fn) {
  const dir = mkdtempSync(join(tmpdir(), "vu-hygiene-ueb-"));
  try {
    const put = (f, o) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), typeof o === "string" || Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
    put("quant/config/development-preview.json", { scope: [IM_UMFANG] });
    put("quant/data/universe/market-capability.json", { members: [{ s: IM_UMFANG, m: "ref_" + IM_UMFANG }] });
    put("quant/data/market/security-master/eligibility.json", { generatedAt: T_ELIG, decisions: eligibility });
    const instruments = Object.fromEntries(tickers.map(([t, id]) => [t, instrument(t, id)]));
    put("quant/data/product/technical-signals-v1/AA.json.gz", gzipSync(JSON.stringify({ schemaVersion: "technical-product-artifact-1.0.0", shard: "AA", generatedAt: shardAt, instruments })));
    fn(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const lauf = (dir, jetzt) => spawnSync(process.execPath, [GUARD, "--root=" + dir, "--now=" + jetzt], { cwd: root, encoding: "utf8" });
const ausgeschieden = [{ ticker: AUS, securityId: "ref_" + AUS, product_eligibility: "EXCLUDED" }];
const beide = [[IM_UMFANG, "ref_" + IM_UMFANG], [AUS, "ref_" + AUS]];

test("DH6 · gelb: Ausgeschiedener in einem Shard VOR dem Eignungsstand, bis 6 h: Warnung 'Materialisierung ausstehend', kein Fehler", () => {
  uebergang({ shardAt: T_SHARD, tickers: beide, eligibility: ausgeschieden }, (dir) => {
    const r = lauf(dir, JETZT_OK);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /Materialisierung ausstehend/);
    assert.ok(r.stdout.includes(AUS));
    assert.match(r.stdout, /1 ausgeschiedene Titel/, "Zahl der betroffenen Ticker");
    assert.match(r.stdout, /ist 0\.5 h alt/, "Alter des Eignungsstands (Hinweis auf eine haengende Materialisierung)");
  });
});

test("DH7 · rot: ein Ticker, der nie im Umfang war (nicht in der Eignung, oder anderer Titel unter demselben Kuerzel)", () => {
  uebergang({ shardAt: T_SHARD, tickers: beide, eligibility: [] }, (dir) => {
    const r = lauf(dir, JETZT_OK);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /never part of the product scope/);
  });
  uebergang({ shardAt: T_SHARD, tickers: beide, eligibility: [{ ticker: AUS, securityId: "ref_ANDERER", product_eligibility: "EXCLUDED" }] }, (dir) => {
    assert.equal(lauf(dir, JETZT_OK).status, 1, "andere securityId unter demselben Kuerzel");
  });
  uebergang({ shardAt: T_SHARD, tickers: beide, eligibility: [{ ticker: AUS, securityId: "ref_" + AUS, product_eligibility: "ELIGIBLE" }] }, (dir) => {
    assert.equal(lauf(dir, JETZT_OK).status, 1, "ein ELIGIBLE gehoert in den Umfang: ausserhalb ist ein Widerspruch");
  });
});

test("DH8 · rot: Shard NACH dem Eignungsstand traegt Ausgeschiedene (der Erzeuger hat versagt)", () => {
  uebergang({ shardAt: T_NEU, tickers: beide, eligibility: ausgeschieden }, (dir) => {
    const r = lauf(dir, JETZT_OK);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /newer than the eligibility state/);
  });
});

test("DH9 · rot: Uebergang laenger als 6 h (die Materialisierung haengt)", () => {
  uebergang({ shardAt: T_SHARD, tickers: beide, eligibility: ausgeschieden }, (dir) => {
    const r = lauf(dir, JETZT_LANG);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /materialization is stuck/);
  });
});

test("DH10 · ohne Ausgeschiedene bleibt alles still: keine Warnung, kein Fehler", () => {
  uebergang({ shardAt: T_SHARD, tickers: [[IM_UMFANG, "ref_" + IM_UMFANG]], eligibility: ausgeschieden }, (dir) => {
    const r = lauf(dir, JETZT_OK);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /Materialisierung ausstehend/);
  });
});

test("DH11 · REVIEW gehoert zum Produktumfang (UF-1: alles ausser EXCLUDED): ein REVIEW-Titel im Umfang ist weder Warnung noch Fehler (Fall VAL vom 30.11.)", () => {
  const review = [{ ticker: IM_UMFANG, securityId: "ref_" + IM_UMFANG, product_eligibility: "REVIEW" }];
  uebergang({ shardAt: T_SHARD, tickers: [[IM_UMFANG, "ref_" + IM_UMFANG]], eligibility: review }, (dir) => {
    const r = lauf(dir, JETZT_OK);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.doesNotMatch(r.stdout, /Materialisierung ausstehend/);
  });
  /* Gegenprobe: ein REVIEW-Titel AUSSERHALB des aufgeloesten Umfangs ist ein Widerspruch (nicht EXCLUDED), also rot */
  const ausserhalb = [{ ticker: AUS, securityId: "ref_" + AUS, product_eligibility: "REVIEW" }];
  uebergang({ shardAt: T_SHARD, tickers: beide, eligibility: ausserhalb }, (dir) => {
    assert.equal(lauf(dir, JETZT_OK).status, 1);
  });
});
