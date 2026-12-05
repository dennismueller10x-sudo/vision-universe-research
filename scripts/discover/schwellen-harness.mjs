#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE DISCOVER — schwellen-harness.mjs

   Laesst den Discover-Erzeuger und sein Prueftor auf Grenztiteln laufen,
   bevor es der Nachtlauf tut (Steuerung 05.12.2026: ANT #2634, HYNE #2650,
   Abgaenge #2629/#2635/#2636 - jedes Mal ein einzelner Titel genau auf
   einer Schwelle, jedes Mal ein Tag Verlust).

   WAS PASSIERT
     1. Eine Schattenkopie des Repositorys (git worktree, Temp-Verzeichnis)
        auf --ref (Standard HEAD). In das Repository wird nichts geschrieben.
     2. Je Spezifikation N[:Variante] wird ein realer Produkttitel
        "verjuengt": seine Faktorzeile entsteht neu aus N Bars mit DERSELBEN
        Engine wie im Lauf (market-quality.js + market-factors.js), seine
        Reihe wird wie von publish-discover-series.mjs gekuerzt (ab 30
        kompakt, darunter Kurzreihe), sein Listing beginnt mit dem ersten Bar.
        Unter 30 verwertbaren Bars faellt die Faktorzeile weg (FAIL) wie im Lauf.
        Varianten: (leer) echte AAPL-Bars | dull/rise/fall Kursformen ohne
        Signal | flat 35 gleiche Schluesse | p<Preis> Kursniveau (Penny) |
        stale<k> letzter Bar k Sitzungen alt | split<R> Split 1:R vor 20 Sitzungen.
     3. Erzwungene Positionen (Steuerung 05.12.2026, Lauf 47486122946: "ohne
        passende rankingReason", sobald ein Titel ohne Aussage VOR einer Karte
        steht): in jeder Reihe verliert der Titel auf Platz 1, 2, 4, 8, 30 und
        31 (--positionen) seine Klartext-Aussage. Das geschieht nur in der
        Klartext-Engine der Kopie (harness-stumm.json), Erzeuger und
        Nachrechnung sehen dieselbe Engine.
     4. build-discover-data.mjs und verify-discover-data.mjs in der Kopie;
        mit --tests zusaetzlich node --test discover/tests.

   Aufruf
     node scripts/discover/schwellen-harness.mjs                 Standardsatz
     node scripts/discover/schwellen-harness.mjs --specs 252:dull,253:dull --keep
     Optionen: --ref <rev>  --specs <liste>  --positionen <plaetze|keine>
     --today <YYYY-MM-DD> (Uhr der Staleness-Regel; Standard letzter Bar)
     --tests  --keep (Kopie behalten)
     In der CI (ci.yml, Job discover) laeuft der Standardsatz bei jeder
     Aenderung an discover/**, scripts/discover/** und quant/engines/*.

   Exit 0 = Erzeuger und Pruefung gruen auf allen Grenztiteln.
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync, rmSync, mkdtempSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync, execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const DEFAULT_SPECS = "1,2,3,9,10,11,29,30,31,59,60,61,63,64,125,126,127,251,252,253,254," +
  "251:dull,252:dull,253:dull,29:dull,30:dull,300:flat,300:p0.05,300:p0.000001,300:split10,300:split0.5,40:split10,300:stale6";
const SPECS = opt("--specs", DEFAULT_SPECS).split(",").map((x) => { const [n, v] = x.split(":"); return { N: Number(n), v: v || "" }; });
const ref = opt("--ref", "HEAD");
const keep = argv.includes("--keep");
const POSITIONEN = opt("--positionen", "1,2,4,8,30,31") === "keine" ? [] : opt("--positionen", "1,2,4,8,30,31").split(",").map(Number);

const GOLDEN = new Set(["AAPL", "MSFT", "NVDA", "JPM", "XOM"]);
const PREIS = ["open", "high", "low", "close", "adjustedOpen", "adjustedHigh", "adjustedLow", "adjustedClose"];

/** Speist die Grenztitel in die Schattenkopie `root` ein. Nie im Repository selbst. */
export function inject(root, specs, { today = null } = {}) {
  if (resolve(root) === repo) throw new Error("schwellen-harness: nur in einer Schattenkopie, nie im Repository");
  const rd = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
  const wr = (p, o) => writeFileSync(join(root, p), JSON.stringify(o));
  const MF = require(join(root, "quant/engines/market-factors.js"));
  const MQ = require(join(root, "quant/engines/market-quality.js"));
  const aapl = rd("quant/data/market/golden-preview/daily/ref_AAPL.json").bars;
  const spy = rd("quant/data/market/discover-series/ref_SPY.json");
  const benchmark = { id: "SPY", returnBasis: "SPLIT_ADJUSTED_PRICE", priceSource: "PROVIDER_COLUMN", adjustmentStatus: "adjusted",
    dates: spy.points.map((p) => p[0]), closes: spy.points.map((p) => p[1]), last: spy.points[spy.points.length - 1][0], bars: spy.points.length };
  const FF = "quant/data/market/factors/factors-FULL_UNIVERSE.json";
  const factors = rd(FF);
  const produkt = new Set(rd("quant/data/market/scale/universe-ELIGIBLE_US_EQUITY.json").securities.map((s) => s.ticker));
  /* Opfer: gewoehnliche Aktien mit langer, sauberer Historie und kompakter Reihe, ohne Abschluesse (der HYNE-Fall), deterministisch. */
  const opfer = factors.securities.filter((r) => r.bars > 400 && r.instrumentType === "EQUITY_COMMON" && r.dataQuality === "PASS" &&
      !GOLDEN.has(r.ticker) && produkt.has(r.ticker) && existsSync(join(root, "quant/data/market/discover-series", r.securityId + ".json")))
    .filter((r) => { try { return !rd("discover/data/stocks/US_REAL/" + r.ticker + ".json").signals.fundamentals; } catch { return false; } })
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
  if (opfer.length < specs.length) throw new Error("schwellen-harness: zu wenige Opfertitel fuer " + specs.length + " Grenztitel");
  const lc = rd("quant/data/market/listing-continuity-v1.json");
  const pu = lc.productUniverse, C = pu.columns;
  const out = [];
  specs.forEach(({ N, v: variante }, k) => {
    const v = opfer[k];
    const quelle = variante.startsWith("stale") ? aapl.slice(0, aapl.length - Number(variante.slice(5))) : aapl;
    const bars = quelle.slice(-N).map((b) => Object.assign({}, b, { securityId: v.securityId }));
    const form = { dull: (i) => 20 * (1 + 0.12 * Math.sin(i / 9)) * (1 - 0.0004 * i), rise: (i) => 20 * Math.pow(1.004, i),
                   fall: (i) => 20 * Math.pow(0.996, i) }[variante];
    if (form) bars.forEach((b, i) => { const c = form(i) * (1 + 0.01 * Math.sin(i * 1.7));
      Object.assign(b, { open: c, high: c * 1.01, low: c * 0.99, close: c, adjustedOpen: c, adjustedHigh: c * 1.01, adjustedLow: c * 0.99,
                         adjustedClose: c, volume: 2e6, adjustedVolume: 2e6, splitFactor: 1, dividend: 0 }); });
    if (/^p[0-9.]+$/.test(variante)) { const f = Number(variante.slice(1)) / aapl[aapl.length - 1].close; bars.forEach((b) => PREIS.forEach((c) => { b[c] *= f; })); }
    if (variante === "flat") bars.forEach((b, i) => { if (i >= N - 35) { PREIS.forEach((c) => { b[c] = 0.5; }); b.volume = 0; b.adjustedVolume = 0; } });
    if (variante.startsWith("split")) { /* Rohkurse vor dem Splittag um R verschoben, Faktor 1/R am Tag (Tiingo-Konvention) */
      const R = Number(variante.slice(5)) || 10, at = Math.max(1, N - 20);
      bars.forEach((b, i) => { if (i < at) { ["open", "high", "low", "close"].forEach((c) => { b[c] /= R; }); b.volume *= R; } });
      bars[at].splitFactor = 1 / R;
    }
    const payload = { ticker: v.ticker, securityId: v.securityId, adjustmentStatus: "adjusted", bars };
    const urteil = MQ.assessSeries(payload, { today: today || bars[bars.length - 1].date });
    const idx = factors.securities.findIndex((r) => r.ticker === v.ticker);
    if (urteil.status === "FAIL" || urteil.status === "UNAVAILABLE") {
      factors.securities.splice(idx, 1);
      factors.skipped.push({ ticker: v.ticker, reason: urteil.status, message: urteil.statusReason });
    } else {
      const f = MF.computeFactors(Object.assign({ ticker: v.ticker }, payload), { benchmark, module: "quantV2Momentum" });
      const pub = MF.stripPriceLevels(f);
      Object.assign(factors.securities[idx], { dataQuality: urteil.status, dataQualityReason: urteil.statusReason, bars: f.bars, asOf: f.asOf,
                                               values: pub.values, fieldStatus: pub.fieldStatus });
    }
    const kompakt = "quant/data/market/discover-series/" + v.securityId + ".json";
    const kurz = "quant/data/market/discover-series-kurz/" + v.securityId + ".json";
    const kopf = rd(kompakt), punkte = bars.map((b) => [b.date, b.close]);
    if (N >= 30) {
      const p = punkte.slice(-270);
      wr(kompakt, Object.assign(kopf, { points: p, from: p[0][0], to: p[p.length - 1][0], asOf: p[p.length - 1][0], barCount: p.length, sourceBarCount: N }));
      if (existsSync(join(root, kurz))) rmSync(join(root, kurz));
    } else {
      rmSync(join(root, kompakt));
      wr(kurz, Object.assign(kopf, { points: punkte, from: punkte[0][0], to: punkte[N - 1][0], asOf: punkte[N - 1][0], barCount: N, sourceBarCount: N, short: true }));
    }
    const zeile = pu.rows.find((r) => r[C.indexOf("ticker")] === v.ticker);
    if (zeile) zeile[C.indexOf("keptFrom")] = bars[0].date;
    else pu.rows.push(C.map((c) => ({ securityId: v.securityId, ticker: v.ticker, keptFrom: bars[0].date, gapDays: 0, droppedBars: 0 })[c] ?? null));
    out.push({ N, variante: variante || "aapl", ticker: v.ticker, qualitaet: urteil.status + "/" + urteil.statusReason });
  });
  wr(FF, factors);
  wr("quant/data/market/listing-continuity-v1.json", lc);
  return out;
}

/** Erzwungene Positionen: in jeder Reihe verlieren die Titel auf den Plaetzen `positionen` (laut Zugehoerigkeitsindex der Kopie) ihre
    Klartext-Aussage - nur in der Klartext-Engine der Kopie. So steht in jeder Reihe ein Titel ohne Aussage vor, zwischen und hinter den
    Karten, unabhaengig davon, ob die Tagesdaten gerade einen solchen Titel liefern. */
export function stummSchalten(root, positionen) {
  if (resolve(root) === repo) throw new Error("schwellen-harness: nur in einer Schattenkopie, nie im Repository");
  if (!positionen.length) return 0;
  const m = JSON.parse(readFileSync(join(root, "discover/data/membership/US_REAL.json"), "utf8"));
  const plaetze = new Set(positionen), paare = [];
  for (const [symbol, liste] of Object.entries(m.members)) {
    for (const [zeile, platz] of liste) if (plaetze.has(platz) && m.rows[zeile]) paare.push(m.rows[zeile].id + "|" + symbol);
  }
  writeFileSync(join(root, "harness-stumm.json"), JSON.stringify(paare.sort()));
  const engine = join(root, "discover/engines/klartext.js");
  writeFileSync(engine, readFileSync(engine, "utf8") + `
/* schwellen-harness: erzwungene Positionen ohne Aussage (nur in der Schattenkopie) */
(function () {
  var fs = require("fs"), path = require("path"), f = path.join(__dirname, "..", "..", "harness-stumm.json");
  if (!fs.existsSync(f)) return;
  var stumm = new Set(JSON.parse(fs.readFileSync(f, "utf8"))), api = module.exports;
  var ohne = function (k) { return Object.assign({}, k, { story: null, storyId: null }); };
  var karte = api.karte, reihe = api.reihe;
  api.karte = function (stock, opt) {
    var k = karte.apply(this, arguments);
    return stock && opt && stumm.has(opt.rowId + "|" + stock.symbol) ? ohne(k) : k;
  };
  api.reihe = function (liste, rowId) {
    return reihe.apply(this, arguments).map(function (k, i) { return liste[i] && stumm.has(rowId + "|" + liste[i].symbol) ? ohne(k) : k; });
  };
})();
`);
  return paare.length;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = opt("--dir", mkdtempSync(join(tmpdir(), "vu-schwellen-")));
  const schatten = join(dir, "repo");
  execFileSync("git", ["-C", repo, "worktree", "add", "-q", "--detach", schatten, ref], { stdio: "inherit" });
  let code = 1;
  try {
    console.table(inject(schatten, SPECS, { today: opt("--today", null) }));
    console.log(`Erzwungene Positionen ${POSITIONEN.join(", ") || "keine"}: ${stummSchalten(schatten, POSITIONEN)} Titel/Reihe-Paare ohne Aussage`);
    const lauf = (name, args) => {
      const r = spawnSync(process.execPath, args, { cwd: schatten, encoding: "utf8", maxBuffer: 1 << 28 });
      const text = (r.stdout || "") + (r.stderr || "");
      console.log(`\n${name}: exit ${r.status}\n` + text.split("\n").filter((z) => z.trim()).slice(-12).join("\n"));
      return r.status;
    };
    code = lauf("build-discover-data", ["scripts/discover/build-discover-data.mjs"]) ||
           lauf("verify-discover-data", ["scripts/discover/verify-discover-data.mjs"]) ||
           (argv.includes("--tests") ? lauf("discover-tests", ["--test", "discover/tests/*.test.mjs"]) : 0);
  } finally {
    if (keep) console.log(`\nSchattenkopie bleibt: ${schatten}`);
    else execFileSync("git", ["-C", repo, "worktree", "remove", "--force", schatten]);
  }
  console.log(code === 0 ? "\nGrenztitel: Erzeuger und Pruefung gruen." : "\nGrenztitel: ROT - siehe oben.");
  process.exit(code);
}
