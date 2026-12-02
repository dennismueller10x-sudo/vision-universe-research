/* =========================================================================
   VISION UNIVERSE — scripts/quality/test-inputs.mjs

   WOVON LEBEN UNSERE TESTS?

   Rote Tests sollen nur kommen, wenn Code kaputt ist, nicht weil sich
   taeglich Marktdaten aendern (Audit 10.11.2026: OR14, model-depots, OV6/9/11,
   PF-8, vu2-chart, n-home). Dieses Modul findet Tests, die Produktionsartefakte
   unter quant/data, discover/data, supertrader/data, social/data, technical/data
   oder core/data LESEN, und schaetzt, wie fest ihre Erwartungen sind.

   Verwendet von
     - core/tests/test-inputs.test.mjs  (Vertragstest: kein neuer Live-Leser)
     - dieser Datei als CLI:  node scripts/quality/test-inputs.mjs --doc docs/quality/TESTARTEN.md

   Die Erkennung ist eine Heuristik (Text, kein AST). Sie ist absichtlich grob
   und lieber zu streng: ein Fehlalarm kostet eine Zeile Begruendung in
   core/registry/test-input-allowlist.json, ein Fehlgriff kostet einen roten
   Tag.
   ========================================================================= */
import { readFileSync, readdirSync, statSync, existsSync, writeFileSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const TEST_DIRS = ["core/tests", "quant/tests", "discover/tests", "scripts/supertrader/tests", "screener/tests", "technical/tests"];
export const EXTRA_FILES = ["scripts/vu2/browser-qa.mjs", "scripts/discover/browser-qa.mjs"];
export const DATA_DIRS = ["quant", "discover", "supertrader", "social", "technical", "core"];

/* "/quant/data/..." oder "./quant/data/..." direkt nach dem Anfuehrungszeichen ist ein URL-Literal bzw. ein Pfad unter einer Fixture-Wurzel (Testeingabe), kein Dateizugriff auf die Produktionsdaten. */
const LIVE_RE = new RegExp(
  "(?<![\"'`](?:\\./|/))\\b(?:" + DATA_DIRS.join("|") + ")/data\\b"
  + "|[\"'`](?:" + DATA_DIRS.join("|") + ")[\"'`]\\s*,\\s*[\"'`]data[\"'`]"
);
const READ_RE = /readFileSync|readFile\(|readJson|loadJson|readJSON|JSON\.parse|readdirSync|statSync|existsSync|\bimport\(|\brequire\(/;
const TICKER_RE = /["'`](?:NVDA|AAPL|MSFT|AMZN|GOOGL?|META|TSLA|AVGO|SAP|ASML|NFLX|AMD|JPM|V|KO|BRK[.-]B)["'`]/;
/* Leitplanke TI-7 (22.11.2026): ein Kuerzel in Anfuehrungszeichen (NVDA, IBN, APGE, BRK.B) in einer Erwartung eines Tests, der Live-Daten
   liest, ist ein fester Live-Wert: der Titel wandert aus dem Universum oder aendert Zahlen, und main ist rot, ohne dass Code falsch ist.
   Woerter wie PASS/FAIL/USD sind keine Kuerzel. */
const KUERZEL_RE = /["'`]([A-Z]{1,5}(?:[.-][A-Z])?)["'`]/g;
const KEIN_KUERZEL = new Set(["OK", "NA", "NO", "YES", "PASS", "FAIL", "WARN", "USD", "EUR", "GBP", "JPY", "CHF", "ETF", "ADR", "SEC", "NULL", "TRUE", "FALSE", "GET", "POST", "PUT", "ALL", "NONE", "ON", "OFF", "BUY", "SELL", "HOLD", "CALL", "A", "B", "C", "D", "E", "X", "Y", "Z", "N", "P", "R", "S", "T", "U"]);
export const LIVE_PRUEFUNG_RE = /LIVE-PRUEFUNG:\s*Monitor/;
const DATE_RE = /["'`]20\d\d-\d\d-\d\d/;
const ASSERT_RE = /\b(?:assert(?:\.\w+)?|expect)\s*\(/;
const NUM_RE = /(?:equal|deepEqual|strictEqual)\s*\([^)]*,\s*-?\d+(?:\.\d+)?\s*[,)]|length\s*,\s*\d+|\.length\s*(?:===|>=|<=|>|<)\s*\d{2,}/;
const NOW_RE = /Date\.now\(|new Date\(\)|\btoday\b/;
const FRESH_RE = /updated_?at|generated_?at|asOf|as_of|stale|fresh|Frische|veraltet/i;

function walk(dir, out) {
  if (!existsSync(dir)) return;
  for (const n of readdirSync(dir)) {
    if (n === "fixtures" || n === "node_modules") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.test\.(mjs|js)$/.test(n)) out.push(relative(ROOT, p));
  }
}

export function listTestFiles(root = ROOT) {
  const out = [];
  for (const d of TEST_DIRS) walk(join(root, d), out);
  const prod = join(root, "products");
  if (existsSync(prod)) for (const p of readdirSync(prod)) walk(join(prod, p, "tests"), out);
  for (const f of EXTRA_FILES) if (existsSync(join(root, f))) out.push(f);
  /* Der Waechter selbst nennt die Datenpfade nur als Testeingabe. */
  return out.filter((f) => f !== "core/tests/test-inputs.test.mjs").sort();
}

const isComment = (l) => /^\s*(\/\/|\*|\/\*)/.test(l);

/** Ergebnis je Datei, oder null wenn kein Produktionsartefakt gelesen wird. */
export function scanFile(root, file) {
  const lines = readFileSync(join(root, file), "utf8").split("\n");
  const refs = [];
  lines.forEach((l, i) => { if (!isComment(l) && LIVE_RE.test(l)) refs.push(i + 1); });
  if (!refs.length) return null;
  /* Eingefrorener Datenstand (22.11.2026): importiert der Test scripts/quant/lib/frozen-data.mjs und liegt sein Buendel
     fixtures/frozen/<name>.json.gz daneben, liest er keine Produktionsdaten (die Lesezugriffe sind umgelenkt). */
  if (lines.some((l) => !isComment(l) && /lib\/frozen-data\.mjs/.test(l))
      && existsSync(join(root, dirname(file), "fixtures", "frozen", file.split("/").pop().replace(/\.test\.(mjs|js)$/, "") + ".json.gz"))) return null;
  const body = lines.filter((l) => !isComment(l));
  const reads = body.some((l) => READ_RE.test(l));
  let dates = 0, tickers = 0, nums = 0, firstFix = 0;
  lines.forEach((l, i) => {
    if (isComment(l) || !ASSERT_RE.test(l)) return;
    const d = DATE_RE.test(l), t = TICKER_RE.test(l), n = NUM_RE.test(l);
    if (d || t || n) { if (!firstFix) firstFix = i + 1; }
    dates += d; tickers += t; nums += n;
  });
  let harte = 0;
  lines.forEach((l) => {
    if (isComment(l) || !ASSERT_RE.test(l)) return;
    for (const m of l.matchAll(KUERZEL_RE)) if (!KEIN_KUERZEL.has(m[1]) && m[1].length >= 2) harte++;
    if (DATE_RE.test(l)) harte++;
  });
  const liveCheck = lines.slice(0, 40).some((l) => LIVE_PRUEFUNG_RE.test(l));
  const signals = dates + tickers + nums;
  const nowDep = body.some((l) => NOW_RE.test(l));
  const fresh = body.some((l) => FRESH_RE.test(l));
  /* Gewichtung: Datum und Ticker in einer Erwartung sind die typischen Tagesbrecher (OR14, OV6, PF-8, vu2-chart);
     reine Zaehlungen sind laut, deshalb erst ab 5 Treffern ein Hinweis. */
  const score = 2 * dates + 2 * tickers + (nums >= 5 ? 1 : 0) + (nowDep && fresh ? 2 : 0);
  let art = "Regel/Vertrag";
  if (reads && nowDep && fresh) art = "Datenzustand";
  else if (reads && score >= 2) art = "Regel (feste Werte)";
  let risiko = "NIEDRIG";
  if (!reads) risiko = "KEIN LESEN";
  else if (score >= 5) risiko = "HOCH";
  else if (score >= 2) risiko = "MITTEL";
  return { file, line: refs[0], refs: refs.length, reads, art, risiko, score, dates, tickers, nums, firstFix, harte, liveCheck };
}

export function scanAll(root = ROOT) {
  return listTestFiles(root).map((f) => scanFile(root, f)).filter(Boolean);
}

export function renderTable(rows) {
  const rank = { HOCH: 0, MITTEL: 1, NIEDRIG: 2, "KEIN LESEN": 3 };
  const sorted = [...rows].sort((a, b) => rank[a.risiko] - rank[b.risiko] || a.file.localeCompare(b.file));
  const head = "| Testdatei | Zeile | Art | Risiko | feste Erwartungen (Datum/Ticker/Zahl) |\n|---|---|---|---|---|\n";
  return head + sorted.map((r) =>
    `| \`${r.file}\` | ${r.line}${r.firstFix && r.firstFix !== r.line ? " (Erwartung ab " + r.firstFix + ")" : ""} | ${r.art} | ${r.risiko} | ${r.dates}/${r.tickers}/${r.nums} |`).join("\n") + "\n";
}

/* TI-14 (02.12.2026): Der Schritt "Contract and regression tests" im naechtlichen Marktdaten-Refresh entscheidet, ob der
   ganze Produktstand committet wird. Am 01.12.2026 fehlte AAPL/JPM ein Handelstag, zwei Tests lasen Live-Daten mit festen
   Erwartungen und hielten alles an (#2580). Ein Test in diesem Schritt darf deshalb weder feste Erwartungen auf Live-Daten
   (fixture-offen) noch eine Zustandspruefung des heutigen Standes (datenzustand-offen) tragen. Die Liste wird aus der
   Workflow-Datei gelesen, nicht abgeschrieben. */
export const MATERIALIZE_WORKFLOW = ".github/workflows/product-intelligence-materialization.yml";
export const MATERIALIZE_STEP = "Contract and regression tests";
export const GATE_FORBIDDEN = ["datenzustand-offen", "fixture-offen"];

const globRe = (g) => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + "$");

/** Testdateien aller `node --test`-Aufrufe im genannten Schritt der Workflow-Datei (Globs gegen `files` aufgeloest). */
export function gateTestFiles(text, step = MATERIALIZE_STEP, files = listTestFiles()) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => new RegExp("^\\s*-\\s+name:\\s*[\"']?" + step.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\"']?\\s*$").test(l));
  if (start < 0) throw new Error("Schritt '" + step + "' nicht gefunden");
  const indent = lines[start].search(/\S/);
  const block = [];
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i];
    if (l.trim() && l.search(/\S/) <= indent) break;
    block.push(l);
  }
  const out = [];
  const body = block.join("\n").replace(/\\\n/g, " ");
  for (const m of body.matchAll(/node\s+(?:--[\w-]+(?:=\S+)?\s+)*--test\b([^\n;&|]*)/g)) {
    for (const raw of m[1].trim().split(/\s+/)) {
      const tok = raw.replace(/^["']|["']$/g, "");
      if (!/\.test\.(mjs|js)$/.test(tok)) continue;
      if (tok.includes("*")) { const re = globRe(tok); out.push(...files.filter((f) => re.test(f))); }
      else out.push(tok);
    }
  }
  return [...new Set(out)];
}

/** Eintraege der Allowlist, die ein Test des Materialisierungsschritts nicht tragen darf. */
export function gateViolations(files, reg) {
  const by = new Map(reg.eintraege.map((e) => [e.file, e]));
  return files.filter((f) => by.has(f) && GATE_FORBIDDEN.includes(by.get(f).kategorie)).map((f) => f + ": " + by.get(f).kategorie);
}

export const REGISTRY = "core/registry/test-input-allowlist.json";
export const loadRegistry = (root = ROOT) => JSON.parse(readFileSync(join(root, REGISTRY), "utf8"));

/** docs/quality/TESTARTEN.md: Inventur aus Registry (Kategorie, Grund) und Scan (Zeile, Risiko). */
export function renderDoc(rows, reg) {
  const by = Object.fromEntries(rows.map((r) => [r.file, r]));
  const rank = { "datenzustand-offen": 0, "fixture-offen": 1, "schema-vertrag": 2 };
  const es = [...reg.eintraege].sort((a, b) => rank[a.kategorie] - rank[b.kategorie] || a.file.localeCompare(b.file));
  const n = (k) => es.filter((e) => e.kategorie === k).length;
  let t = `# Testarten: wovon leben unsere Tests?

Stand 10.11.2026 (Strang S). **Diese Datei ist erzeugt:** \`node scripts/quality/test-inputs.mjs --doc docs/quality/TESTARTEN.md\`, nicht von Hand aendern.

Rote Tests sollen nur kommen, wenn Code kaputt ist, nicht weil sich taeglich Marktdaten aendern. Ausloeser waren OR14, model-depots, OV6/OV9/OV11, PF-8, vu2-chart, n-home (#1769–#1776).

## Regeln

1. **Regressions- und Rechentests** lesen eingefrorene echte Kopien unter \`<produkt>/tests/fixtures/\` (Quell-Commit in der README daneben). Die Assertions bleiben gleich streng.
2. **Zustandspruefungen** (Frische, Schema, Plausibilitaet des heutigen Standes) gehoeren in \`scripts/core/data-quality.mjs\` bzw. den Freshness-Monitor. Dort alarmieren sie und blockieren keinen Code-PR (CLAUDE.md).
3. **Zustaende wie INSUFFICIENT_SAMPLE, fehlende Daten, zurueckgehaltene Evidenz** bekommen je einen Fixture-Test mit eigener Eingabe (\`quant/tests/evidence-states.test.mjs\`), nie einen Ticker, der heute zufaellig in diesem Zustand ist.
4. **Rueckfallschutz:** \`core/tests/test-inputs.test.mjs\` verbietet neue Tests, die Live-Artefakte lesen, ausser mit Eintrag samt Grund in \`${REGISTRY}\`. Die Liste darf nur kleiner werden.
5. **Keine festen Live-Werte (TI-7, 22.11.2026):** Kuerzel und Daten in Erwartungen eines Tests, der Live-Daten liest, werden gezaehlt (\`harteWerte\` je Eintrag, Basis mit \`--baseline\`); die Zahl darf nur sinken. Neue Kuerzel gehoeren in eine eingefrorene Fixture (\`scripts/quant/lib/data-fixture.mjs\`) oder unter die Halbstand-Regel (\`scripts/quant/lib/follow-artifact.mjs\`); ausdrueckliche Live-Pruefungen im Monitor tragen \`LIVE-PRUEFUNG: Monitor\` im Kopf.
6. **Eingefroren ohne Umbau (22.11.2026):** \`import "<rel>/scripts/quant/lib/frozen-data.mjs"\` als erster Import plus Buendel \`<testdir>/fixtures/frozen/<name>.json.gz\` (Erzeuger \`node scripts/quant/freeze-frozen-data.mjs --test <datei>\`: live gruen, Buendel gruen, hoechstens 2 MB; Quell-Commit im Buendel; danach \`node scripts/quant/dedupe-frozen-bundles.mjs\`, TI-11) lenkt die Lesezugriffe auf \`*/data\` um. Solche Tests stehen nicht mehr in der Allowlist. Kindprozesse erben den eingefrorenen Stand (NODE_OPTIONS). Nicht geeignet: Buendel ueber 2 MB. Alle Buendel zusammen hoechstens 21 MiB (TI-10), gleiche Dateien nur einmal (geteilte Blobs in core/tests/fixtures/frozen-shared).

## Messung

Die Liste stammt aus zwei Quellen: Text-Scan (\`scripts/quality/test-inputs.mjs\`, liefert Zeile und Risiko-Schaetzung) und Laufzeitmessung (\`scripts/quality/test-input-tracer.mjs\`: \`TRACE_LOG=/pfad/trace.jsonl node --test --import ./scripts/quality/test-input-tracer.mjs "quant/tests/*.test.mjs"\` protokolliert jede geoeffnete Datei unter den Datenordnern). Eintraege mit \`dynamisch\` liest der Test ueber einen Helfer, den der Text-Scan nicht sieht. Alle Suiten waren bei der Messung gruen (8.826 Tests).

**Art** ist die Kategorie aus der Registry; **Risiko** die Schaetzung des Scans: HOCH = Datum/Ticker/Frische in den Erwartungen einer Datei, die Live-Daten liest. Das ist eine Pruefliste, kein Urteil; ein Treffer kann in einem ganz anderen Test der Datei liegen.

## Stand

| Kategorie | Anzahl |
|---|---|
| datenzustand-offen (Ziel: Datenqualitaet) | ${n("datenzustand-offen")} |
| fixture-offen (Ziel: eingefrorene Kopie) | ${n("fixture-offen")} |
| schema-vertrag (darf lesen) | ${n("schema-vertrag")} |
| scan-fehlalarm (Scan meldet, Test liest nicht) | ${n("scan-fehlalarm")} |

Bereits umgestellt: \`discover/tests/market-detail.test.mjs\` und \`core/tests/chart-standard.test.mjs\` (Fixtures mit Quell-Commit), neu: \`quant/tests/evidence-states.test.mjs\`. Seit S2 (10.11.2026) sind Tests auf Fixtures umgestellt (Quell-Commits in den READMEs unter tests/fixtures) und Zustandspruefungen als DQ-PQ-1..9 in der Datenqualitaet (\`core/product-quality.js\`).

## UI-geschuetzte Skripte

\`scripts/vu2/browser-qa.mjs\` und \`scripts/discover/browser-qa.mjs\` stehen unter UI-Schutz (\`docs/quality/ui-protection-revisions.json\`). Sie stehen in der Inventur, sind aber nicht umgestellt; eine Aenderung braucht eine Revision mit Owner-Freigabe.

## Inventur

| Testdatei | Zeile | Art | Risiko | liest |
|---|---|---|---|---|
`;
  for (const e of es) {
    const r = by[e.file];
    t += `| \`${e.file}\` | ${r && r.reads ? r.line : "–"} | ${e.kategorie}${e.dynamisch ? " (dyn.)" : ""} | ${r ? r.risiko : "unbekannt"} | ${(e.liest || []).join(", ") || "–"} |\n`;
  }
  return t;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = scanAll();
  const i = process.argv.indexOf("--out"), d = process.argv.indexOf("--doc");
  if (process.argv.includes("--baseline")) {
    /* TI-7: Basis der festen Live-Werte je Eintrag setzen (nur zum einmaligen Anlegen oder nach einem Rueckbau, sie darf nur sinken). */
    const reg = loadRegistry(); const by = Object.fromEntries(rows.map((r) => [r.file, r]));
    for (const e of reg.eintraege) { const h = by[e.file] ? by[e.file].harte : 0; e.harteWerte = Math.min(h, e.harteWerte ?? h); }
    writeFileSync(join(ROOT, REGISTRY), JSON.stringify(reg, null, 2) + "\n");
  } else if (d > 0) writeFileSync(process.argv[d + 1], renderDoc(rows, loadRegistry()));
  else if (i > 0) writeFileSync(process.argv[i + 1], renderTable(rows));
  else process.stdout.write(renderTable(rows));
}
