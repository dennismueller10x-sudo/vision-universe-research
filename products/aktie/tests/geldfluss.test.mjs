/* Geldfluss je Aktie: Erzeuger products/aktie/producer/build-geldfluss.py (SEC-XBRL → woher/wohin) und Baustein der
   Aktienseite aktie/geldfluss.js. Der Erzeuger läuft hier ohne Netz (--offline) auf einem erfundenen Bericht in einem
   Temp-Verzeichnis; nichts wird in das Repository geschrieben. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const require = createRequire(import.meta.url);
const G = require(join(ROOT, "aktie", "geldfluss.js"));
const Identity = require(join(ROOT, "core", "identity.js"));
const read = (p) => readFileSync(join(ROOT, p), "utf8");

const M = 1e6;
const FY = { "2022": ["2022-01-01", "2022-12-31"], "2023": ["2023-01-01", "2023-12-31"], "2024": ["2024-01-01", "2024-12-31"] };
const H1 = { cur: ["2025-01-01", "2025-06-30"], prev: ["2024-01-01", "2024-06-30"] };
// Umsatz − Herstellkosten − Vertrieb/Verwaltung − F&E − Steuern = Gewinn; Umsatz in drei Bereichen.
const VALUES = {
  "2022": { R: 800, C: 360, G: 170, D: 130, T: 40, seg: [400, 280, 120] },
  "2023": { R: 900, C: 380, G: 180, D: 140, T: 40, seg: [500, 280, 120] },
  "2024": { R: 1000, C: 400, G: 200, D: 150, T: 50, seg: [600, 300, 100] },
  cur: { R: 550, C: 210, G: 100, D: 80, T: 30, seg: [330, 160, 60] },
  prev: { R: 480, C: 190, G: 95, D: 70, T: 25, seg: [280, 150, 50] }
};
const SEG = ["tst:CloudMember", "tst:AdsMember", "tst:StoreMember"];
function facts(keys, span) {
  const out = [];
  for (const k of keys) {
    const v = VALUES[k], [st, en] = span[k];
    const n = v.R - v.C - v.G - v.D - v.T;
    out.push(["us-gaap:Revenues", st, en, null, null, v.R * M], ["us-gaap:CostOfRevenue", st, en, null, null, v.C * M],
      ["us-gaap:SellingGeneralAndAdministrativeExpense", st, en, null, null, v.G * M], ["us-gaap:ResearchAndDevelopmentExpense", st, en, null, null, v.D * M],
      ["us-gaap:IncomeTaxExpenseBenefit", st, en, null, null, v.T * M], ["us-gaap:NetIncomeLoss", st, en, null, null, n * M]);
    SEG.forEach((m, i) => out.push(["us-gaap:Revenues", st, en, "srt:ProductOrServiceAxis", m, v.seg[i] * M]));
  }
  return out;
}
const CALC = [["IncomeStatement", "us-gaap_NetIncomeLoss", "us-gaap_Revenues", 1], ["IncomeStatement", "us-gaap_NetIncomeLoss", "us-gaap_CostOfRevenue", -1],
  ["IncomeStatement", "us-gaap_NetIncomeLoss", "us-gaap_SellingGeneralAndAdministrativeExpense", -1], ["IncomeStatement", "us-gaap_NetIncomeLoss", "us-gaap_ResearchAndDevelopmentExpense", -1],
  ["IncomeStatement", "us-gaap_NetIncomeLoss", "us-gaap_IncomeTaxExpenseBenefit", -1]];
const LABELS = { "us-gaap_Revenues": "Revenues", "us-gaap_CostOfRevenue": "Cost of revenue", "tst_CloudMember": "Cloud Services", "tst_AdsMember": "Advertising", "tst_StoreMember": "Online Stores" };
function rawOf(ticker, withCalc, cik = "0000000001") {
  return { ticker, cik, name: "TEST CORP", sic: "7372", filings: {
    K0: { accn: "0000000001-25-000001", report: "2024-12-31", filed: "2025-02-01", form: "10-K", facts: facts(["2023", "2024"], FY), calc: withCalc ? CALC : [], labels: LABELS },
    K2: { accn: "0000000001-23-000001", report: "2022-12-31", filed: "2023-02-01", form: "10-K", facts: facts(["2022", "2023"], FY), calc: withCalc ? CALC : [] },
    Q: { accn: "0000000001-25-000009", report: "2025-06-30", filed: "2025-08-01", form: "10-Q", facts: facts(["cur", "prev"], H1), calc: [] }
  } };
}
function runProducer() {
  const dir = mkdtempSync(join(tmpdir(), "geldfluss-"));
  const cache = join(dir, "raw"), out = join(dir, "out");
  mkdirSync(cache);
  writeFileSync(join(cache, "TSTA.json"), JSON.stringify(rawOf("TSTA", true)));
  writeFileSync(join(cache, "NOCA.json"), JSON.stringify(rawOf("NOCA", false)));
  writeFileSync(join(dir, "uni.json"), JSON.stringify({ TSTA: "1", NOCA: "2" }));
  execFileSync("python3", [join(ROOT, "products/aktie/producer/build-geldfluss.py"), "--out=" + out, "--raw-cache=" + cache, "--offline", "--universe-file=" + join(dir, "uni.json"), "--workers=1"], { stdio: "pipe" });
  return out;
}
let OUT = null;
const out = () => (OUT = OUT || runProducer());

test("GF-1 Erzeuger: Säulen gleich hoch, Bereiche, Gewinn, zwölf Monate", () => {
  const meta = JSON.parse(readFileSync(join(out(), "meta.json"), "utf8"));
  assert.equal(meta.schemaVersion, "geldfluss-1.1.0");
  assert.equal(meta.counts.withFlow, 1);
  const file = join(out(), "rows", Identity.shardKey("TSTA") + ".json");
  assert.ok(existsSync(file), "Scherbe je core/identity.js#shardKey");
  const row = JSON.parse(readFileSync(file, "utf8")).rows.TSTA;
  assert.deepEqual(row.periods.map((p) => p.k), ["fy:2022-12-31", "fy:2023-12-31", "fy:2024-12-31", "ttm:2025-06-30"]);
  for (const p of row.periods) {
    const s = p.S.reduce((a, x) => a + x[1], 0), u = p.U.reduce((a, x) => a + x[1], 0);
    assert.ok(Math.abs(s - u) <= 2, p.k + ": Woher = Wohin");
  }
  const fy = row.periods[2];
  assert.deepEqual(fy.S.map((x) => x[0]), ["seg:CloudMember", "seg:AdsMember", "seg:StoreMember"]);
  assert.deepEqual(fy.U.find((x) => x[0] === "ni"), ["ni", 200 * M]);
  const ttm = row.periods[3];
  assert.equal(ttm.ni, (1000 - 400 - 200 - 150 - 50 + (550 - 210 - 100 - 80 - 30) - (480 - 190 - 95 - 70 - 25)) * M);
  assert.deepEqual(ttm.src, ["0000000001-25-000009", "2025-08-01", "10-Q"]);
  assert.equal(row.labels.CostOfRevenue.de, "Herstellkosten");
  assert.equal(row.labels["seg:CloudMember"].en, "Cloud Services");
  assert.deepEqual(row.basis, { K0: "0000000001-25-000001", K2: "0000000001-23-000001", Q: "0000000001-25-000009" });
  assert.equal(row.fin, false);
});

test("GF-1b Erzeuger: latestFilings je Scherbe, auch für ausgelassene Aktien; die Zeilen bleiben unberührt (Steuerung 17.12.2026)", () => {
  const meta = JSON.parse(readFileSync(join(out(), "meta.json"), "utf8"));
  const shard = JSON.parse(readFileSync(join(out(), "rows", Identity.shardKey("TSTA") + ".json"), "utf8"));
  assert.deepEqual(Object.keys(shard), ["asOf", "rows", "latestFilings"]);
  assert.deepEqual(shard.latestFilings.TSTA, { cik: "0000000001", annual: { form: "10-K", accn: "0000000001-25-000001", filed: "2025-02-01" }, quarter: { form: "10-Q", accn: "0000000001-25-000009", filed: "2025-08-01" } });
  assert.ok(!("latestFilings" in shard.rows.TSTA), "nicht in der Geldfluss-Zeile");
  assert.ok(meta.skipped.NOCA, "NOCA ist ausgelassen");
  const noca = JSON.parse(readFileSync(join(out(), "rows", Identity.shardKey("NOCA") + ".json"), "utf8"));
  assert.deepEqual(noca.rows, {}, "keine Zeile, aber eine Scherbe");
  assert.equal(noca.latestFilings.NOCA.annual.accn, "0000000001-25-000001");
  assert.equal(meta.counts.latestFilings, 2);
  /* Online liest der Erzeuger die Angabe aus der Einreichungsliste, die er ohnehin abruft: kein weiterer Abruf. */
  const src = read("products/aktie/producer/build-geldfluss.py");
  const fn = src.slice(src.indexOf("def latest_filings("), src.indexOf("def latest_from_raw("));
  assert.doesNotMatch(fn, /sec\.get|urllib|fetch/);
  assert.match(src, /sub = json\.loads\(sec\.get\("https:\/\/data\.sec\.gov\/submissions\/CIK%s\.json" % cik\)\)\n\s+lf\[0\] = latest_filings\(cik, sub\)/);
});

test("GF-1c Erzeuger: latest_filings nimmt 10-K/20-F/40-F als Jahresbericht und nur 10-Q als Quartalsbericht (kein 6-K)", () => {
  const py = `import importlib.util,json,sys
spec=importlib.util.spec_from_file_location("gf",sys.argv[1]);gf=importlib.util.module_from_spec(spec);spec.loader.exec_module(gf)
sub={"filings":{"recent":{"form":["6-K","20-F","10-Q","10-K"],"accessionNumber":["a6","a20","aq","ak"],"filingDate":["2026-06-01","2026-04-01","2025-11-01","2025-03-01"]}}}
print(json.dumps(gf.latest_filings("0000000009",sub)))
print(json.dumps(gf.latest_filings("0000000009",{"filings":{"recent":{"form":["6-K","8-K"],"accessionNumber":["x","y"],"filingDate":["2026-01-01","2026-01-02"]}}})))`;
  const [a, b] = execFileSync("python3", ["-c", py, join(ROOT, "products/aktie/producer/build-geldfluss.py")], { encoding: "utf8" }).trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(a, { cik: "0000000009", annual: { form: "20-F", accn: "a20", filed: "2026-04-01" }, quarter: { form: "10-Q", accn: "aq", filed: "2025-11-01" } });
  assert.equal(b, null);
});

test("GF-1d Plausibilitaet im Lauf (pipeline-daily, Teil geldfluss) prueft dasselbe Schema wie der Erzeuger und die latestFilings", () => {
  const schema = /^SCHEMA = "([^"]+)"/m.exec(read("products/aktie/producer/build-geldfluss.py"))[1];
  const wf = read(".github/workflows/pipeline-daily.yml");
  assert.ok(wf.includes('m.schemaVersion !== "' + schema + '"'), "pipeline-daily.yml prueft " + schema);
  assert.match(wf, /c\.latestFilings >= 0\.8 \* \(c\.withCik - c\.deferred\)/);
});

test("GF-1e Scherbe ohne Zeilen (nur latestFilings) stoert die Aktienseite nicht: load ergibt null, filings den Block", async () => {
  const shard = { asOf: "2026-12-18T05:00:00Z", rows: {}, latestFilings: { TSLA: { cik: "0001318605", annual: { form: "10-K", accn: "0001628280-26-003952", filed: "2026-01-29" } } } };
  const getJSON = async () => shard;
  assert.equal(await G.load("TSLA", "TS", getJSON), null);
  assert.deepEqual(await G.filings("TSLA", "TS", getJSON), shard.latestFilings.TSLA);
  assert.equal(await G.filings("TSLX", "TS", getJSON), null);
  assert.equal(await G.filings("TSLA", "TS", async () => ({ asOf: "x", rows: {} })), null, "alte Scherbe ohne latestFilings (Schema 1.0.0)");
  assert.equal(await G.filings("TSLA", "TS", async () => null), null, "fehlende Scherbe");
});

test("GF-2 Erzeuger: ohne Rechenstruktur kein Geldfluss, aber ein Grund", () => {
  const meta = JSON.parse(readFileSync(join(out(), "meta.json"), "utf8"));
  assert.ok(meta.skipped.NOCA && /Berechnungsstruktur/.test(meta.skipped.NOCA.grund) || /Zwischensumme|Berechnungsstruktur/.test(JSON.stringify(meta.skipped.NOCA)));
  assert.ok(Array.isArray(meta.labelsWithoutGerman));
});

test("GF-3 Baustein: Zeiträume, Start, Kopfsatz, Farben bleiben beim Blättern", () => {
  const row = JSON.parse(readFileSync(join(out(), "rows", Identity.shardKey("TSTA") + ".json"), "utf8")).rows.TSTA;
  const ps = G.periods(row);
  assert.deepEqual(ps.map((p) => p.label), ["Jahr 2022", "Jahr 2023", "Jahr 2024", "12 Monate bis 06/2025"]);
  assert.equal(G.startIndex(ps), 2, "Start auf dem letzten vollen Geschäftsjahr");
  assert.equal(ps[2].prev.k, "fy:2023-12-31");
  assert.equal(ps[3].prev, null);
  const h = G.headline(row, ps[2].d);
  assert.equal(h.pre + h.strong + h.post, "Von jedem Dollar Umsatz blieben 20 Cent als Gewinn.");
  const a = G.split(row, ps[0].d, "dark"), b = G.split(row, ps[2].d, "dark");
  assert.equal(a.S[0].col, b.S[0].col);
  assert.notEqual(G.split(row, ps[2].d, "light").S[0].col, b.S[0].col, "eigene Farben im hellen Schema");
  assert.equal(G.money(1.5e9), "1,5 Mrd. $");
  assert.equal(G.money(2.25e12), "2,25 Bio. $");
  assert.equal(G.money(42e6), "42,0 Mio. $");
  const loss = Object.assign({}, ps[2].d, { ni: -10 * M });
  assert.match(JSON.stringify(G.headline(Object.assign({}, row, { fin: true }), loss)), /Auf jeden Dollar Ertrag kam/);
});

test("GF-4 Einbindung: Aktienseite lädt den Baustein, Reel ohne Knopf „Quellen und Hinweise“", () => {
  const html = read("aktie/index.html"), app = read("aktie/app.js"), reel = read("aktie/reel.js");
  assert.ok(html.indexOf("/aktie/geldfluss.js") > 0 && html.indexOf("/aktie/geldfluss.js") < html.indexOf("/aktie/app.js"));
  assert.match(html, /\/aktie\/geldfluss\.css/);
  assert.match(app, /VUGeldfluss/);
  assert.match(app, /I\.shardKey\(st\.ticker\)/);
  assert.equal(G.PATH, "/quant/data/product/geldfluss/rows/");
  assert.doesNotMatch(reel, /Quellen und Hinweise/);
  assert.doesNotMatch(read("aktie/geldfluss.js"), /\b(kaufen|verkaufen|Kaufempfehlung|Kursziel)\b/i);
});

test("GF-5 Abgleich mit der SEC: nur Aktien, deren Umsatz und Ergebnis stimmen, werden veröffentlicht", () => {
  const dir = mkdtempSync(join(tmpdir(), "geldfluss-ref-"));
  const cache = join(dir, "raw"), ref = join(dir, "ref"), o = join(dir, "out");
  mkdirSync(cache); mkdirSync(ref);
  writeFileSync(join(cache, "TSTA.json"), JSON.stringify(rawOf("TSTA", true, "0000000001")));
  writeFileSync(join(cache, "TSTB.json"), JSON.stringify(rawOf("TSTB", true, "0000000002")));
  writeFileSync(join(cache, "TSTC.json"), JSON.stringify(rawOf("TSTC", true, "0000000003")));
  writeFileSync(join(dir, "uni.json"), JSON.stringify({ TSTA: "1", TSTB: "2", TSTC: "3" }));
  // TSTA: SEC-Werte wie im Bericht; TSTB: Umsatz laut SEC 1,5 Mrd. statt 1 Mrd.; TSTC: keine SEC-Werte.
  writeFileSync(join(ref, "Revenues_2024.json"), JSON.stringify({ data: [
    { cik: 1, end: "2024-12-31", val: 1000 * M }, { cik: 2, end: "2024-12-31", val: 1500 * M }] }));
  writeFileSync(join(ref, "NetIncomeLoss_2024.json"), JSON.stringify({ data: [
    { cik: 1, end: "2024-12-31", val: 200 * M }, { cik: 2, end: "2024-12-31", val: 200 * M }] }));
  execFileSync("python3", [join(ROOT, "products/aktie/producer/build-geldfluss.py"), "--out=" + o, "--raw-cache=" + cache, "--offline",
    "--reference-dir=" + ref, "--universe-file=" + join(dir, "uni.json"), "--workers=1"], { stdio: "pipe" });
  const meta = JSON.parse(readFileSync(join(o, "meta.json"), "utf8"));
  assert.equal(meta.validation.mode, "Ordner");
  assert.equal(meta.counts.withFlow, 1);
  assert.ok(existsSync(join(o, "rows", Identity.shardKey("TSTA") + ".json")));
  assert.match(meta.skipped.TSTB.grund, /Umsatz weicht ab/);
  assert.equal(meta.validation.mismatches.TSTB.sec[0], 1500 * M);
  assert.match(meta.skipped.TSTC.grund, /kein Jahr pruefbar/);
  assert.equal(meta.validation.removed, 2);
});

test("GF-6 Abgleich: ein Datenlauf mit Netz prüft immer (SEC-Frames), ohne Netz nur mit Referenzordner", () => {
  const src = read("products/aktie/producer/build-geldfluss.py");
  assert.match(src, /if sec or a\.reference_dir:/);
  assert.match(src, /api\/xbrl\/frames\/us-gaap/);
  assert.match(src, /SEC-Frames unvollstaendig/);
});

test("GF-7 Aktienanalyse: eigene Ansicht #/<T>/analyse mit Reel und Geldfluss, Kachel in „Analyse aus N Modulen“", () => {
  const app = read("aktie/app.js");
  assert.match(app, /m\[2\] === "analyse"/);
  assert.match(app, /function analyseHtml\(v\)/);
  assert.match(app, /if \(analyseReady\(\)\) t\.push\(analyseTile\(\)\)/);
  assert.match(app, /'\/analyse" style=/);
  const page = /function pageHtml\(v\) \{[\s\S]*?\n  \}/.exec(app)[0];
  assert.doesNotMatch(page, /ak-reel-slot|ak-gf-slot/, "Reel und Geldfluss stehen nur in der Aktienanalyse");
  const an = /function analyseHtml\(v\) \{[\s\S]*?\n  \}/.exec(app)[0];
  assert.match(an, /anHero\(st, v\)/, "Reel oben als Held (Entwurf 2, Owner 13.12.2026)"); assert.match(an, /id="ak-gf-slot"/);
  assert.match(app, /function anHero\(st, v\) \{[\s\S]*?data-ak-reel/);
  assert.equal(typeof G.mini, "function");
});
