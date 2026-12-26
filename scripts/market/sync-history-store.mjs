/* =========================================================================
   VISION UNIVERSE — sync-history-store.mjs

   Die Bruecke zwischen der dauerhaften Ablage und dem Runner.

     --pull   Ablage -> .market-cache   (vor Faktoren und Technical)
     --push   .market-cache -> Ablage   (nach dem Gate-Lauf)

   WARUM EINE BRUECKE UND KEIN UMBAU

   market-store.js, build-market-factors.mjs, run-scale-gate.mjs und die
   Technical-Engines lesen alle aus .market-cache/<provider>/daily/. Diese
   Schnittstelle ist erprobt und wird an vielen Stellen benutzt - unter
   anderem von Arbeiten, die gerade laufen und die dieser Strang nicht
   anfassen darf.

   Also bleibt sie. Die Ablage fuellt das Verzeichnis vor dem Lauf und
   liest es danach aus. Kein Faktor-, Qualitaets- oder Technical-Skript
   aendert sich dafuer um eine Zeile.

   Der Preis ist Plattenplatz im Runner (das Verzeichnis entsteht wieder),
   der Gewinn ist, dass die 7.800 Historien den Runner ueberleben - und
   der naechste Lauf wirklich nur noch holt, was fehlt.

   Ausfuehren:
     node scripts/market/sync-history-store.mjs --pull --gate FULL_UNIVERSE
     node scripts/market/sync-history-store.mjs --push --gate FULL_UNIVERSE
   ========================================================================= */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { isDeepStrictEqual } from "node:util";
import { withBenchmark } from "./benchmark-reference.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Store = require(join(root, "quant", "engines", "history-store.js"));
const Guard = require(join(root, "quant", "engines", "zero-cost-guard.js"));
const Codec = require(join(root, "quant", "engines", "bar-codec.js"));
const SC = require(join(root, "quant", "engines", "survivorship-control.js"));
const EodGate = require(join(root, "quant", "engines", "market-eod-gate.js"));
/* Eine Preiswahrheit (ADR-002), dieselbe Regel wie im MarketStore (#3271): Kerzen an handelsfreien Tagen der Boerse
   (Wochenende, Feiertag laut quant/config/market-calendar.json) gehen nicht in die dauerhafte Ablage. Tiingo lieferte
   am 25.12.2026 fuer 5.632 Titel eine Kerze mit dem Vortagsschluss. Der MarketStore strich sie aus der Arbeitsablage;
   appendSeries zaehlt aber nur hinzugekommene und ersetzte Kerzen und schrieb die gekuerzte Reihe nie, die
   Materialisierung las die Ablage und sah 5.230 Titel mit einer Sitzung am Feiertag. Dieser Abgleich ist die einzige
   Bruecke von der Arbeitsablage in die dauerhafte; deshalb steht die Regel hier und nicht im Speicher-Engine
   (history-store.js gehoert zur Supertrader-Konvention, CONVENTION_FILES). Ohne Kalenderdatei keine Streichung. */
const CALENDAR_FILE = join(root, "quant", "config", "market-calendar.json");
const CALENDAR = existsSync(CALENDAR_FILE) ? JSON.parse(readFileSync(CALENDAR_FILE, "utf8")) : null;
const SCALE = JSON.parse(readFileSync(join(root, "quant", "config", "tiingo-scale.json"), "utf8"));

const argv = process.argv.slice(2);
function arg(name, fallback = null) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
}
const PULL = argv.includes("--pull");
const PUSH = argv.includes("--push");
const DRY_RUN = argv.includes("--dry-run");
const GATE = arg("--gate", "FULL_UNIVERSE");
const PROVIDER = arg("--provider", "tiingo");
const MARKET = arg("--market", "US");
const CONCURRENCY = parseInt(arg("--concurrency", "16"), 10) || 16;
const LIMIT = parseInt(arg("--limit", "0"), 10) || 0;
const LOCAL_ROOT = arg("--local-root", null);
const WORK_DIR = arg("--work-dir", join(root, SCALE.storage.workingDir));
const OUT = arg("--report", join(root, "quant", "data", "market", "history", "sync.json"));
const OPERATION = (arg("--operation", PUSH_DEFAULT_OP()) || "BULK_UPLOAD").toUpperCase();
const PREFLIGHT = arg("--preflight", join(root, "quant", "data", "market", "history", "preflight.json"));
function PUSH_DEFAULT_OP() { return argv.includes("--pull") ? "RECOVERY" : "BULK_UPLOAD"; }

if (PULL === PUSH) {
  console.error("Genau eine Richtung angeben: --pull oder --push.");
  process.exit(2);
}

/**
 * Das Budget aus der Vorabrechnung.
 *
 * Es wird GELESEN und nicht hier gerechnet. Ein Skript, das sich sein
 * eigenes Budget ausstellt, ist keine Schranke - die Rechnung gehoert
 * vor den Lauf und in eine eigene Datei, die man nachlesen kann.
 */
function loadBudget() {
  if (DRY_RUN && LOCAL_ROOT) {
    /* Ein lokaler Trockenlauf schreibt nichts. Er darf trotzdem lesen, um zu
       rechnen - und zaehlt, was ein echter Lauf kosten wuerde. */
    return { budget: Guard.createBudget({ unmetered: true }), preflight: null };
  }
  if (!existsSync(PREFLIGHT)) {
    console.error(Guard.BLOCKED + ": keine Vorabrechnung unter " + PREFLIGHT.replace(root + "/", "") + ".");
    console.error("  Zuerst: node scripts/market/preflight-zero-cost.mjs --operation " + OPERATION);
    process.exit(3);
  }
  const pf = JSON.parse(readFileSync(PREFLIGHT, "utf8"));

  /* Eine Freigabe altert.

     Sie stuetzt sich auf den Nutzungsstand des Monats und den belegten
     Speicher zum Zeitpunkt der Rechnung. Beides aendert sich mit jedem
     Lauf. Eine Freigabe von gestern - oder gar eine, die jemand ins
     Repository committet hat - wuerde einen Lauf decken, dessen
     Grundlage es nicht mehr gibt. */
  const ageMs = Date.now() - Date.parse(pf.generatedAt || 0);
  const MAX_AGE_MS = (parseInt(arg("--preflight-max-age-minutes", "120"), 10) || 120) * 60000;
  if (!(ageMs >= 0) || ageMs > MAX_AGE_MS) {
    console.error(Guard.BLOCKED + `: die Vorabrechnung ist ${Math.round(ageMs / 60000)} Minuten alt ` +
                  `(erlaubt: ${Math.round(MAX_AGE_MS / 60000)}).`);
    console.error("  Sie stuetzt sich auf einen Nutzungsstand, den es so nicht mehr geben muss.");
    console.error("  Neu rechnen: node scripts/market/preflight-zero-cost.mjs --operation " + OPERATION);
    process.exit(3);
  }
  if (!pf.verdict || pf.verdict.verdict !== Guard.ALLOWED) {
    console.error(Guard.BLOCKED + ": die Vorabrechnung hat nicht freigegeben " +
                  `(${pf.verdict && pf.verdict.verdict}).`);
    console.error("  Ueberschritten: " + ((pf.verdict && pf.verdict.exceeded) || []).join(", "));
    console.error("  OWNER DECISION REQUIRED.");
    process.exit(3);
  }
  if (pf.operation !== OPERATION) {
    /* Eine Freigabe fuer eine andere Operation ist keine Freigabe.
       Sonst deckte eine Rechnung fuer den Tagesabgleich einen
       vollstaendigen Backfill. */
    console.error(Guard.BLOCKED + `: die Vorabrechnung gilt fuer '${pf.operation}', ` +
                  `dieser Lauf ist '${OPERATION}'.`);
    process.exit(3);
  }
  // An offline estimate or a different universe/provider is not permission
  // to touch this store. Reject malformed/unmetered budgets before the driver.
  const b = pf.budgetForRun;
  if (pf.measured !== true || pf.offline !== false || pf.gate !== GATE ||
      pf.provider !== PROVIDER || pf.market !== MARKET || pf.symbolOverride ||
      !b || b.unmetered || !Number.isSafeInteger(b.classAOperations) || b.classAOperations < 0 ||
      !Number.isSafeInteger(b.classBOperations) || b.classBOperations < 0) {
    console.error(Guard.BLOCKED + ": preflight is unmeasured, mismatched or has an invalid budget.");
    process.exit(3);
  }
  console.log(`  Vorabrechnung: ${pf.operation} freigegeben ` +
              `(Class A ${b.classAOperations}, Class B ${b.classBOperations})`);
  return { budget: Guard.createBudget(b), preflight: pf };
}

async function makeStore(budget) {
  if (LOCAL_ROOT) {
    const { createFsDriver } = await import(join(root, "scripts", "market", "storage", "fs-driver.mjs"));
    return Store.createHistoryStore({ driver: createFsDriver(LOCAL_ROOT), provider: PROVIDER,
                                      market: MARKET, budget, dryRun: DRY_RUN });
  }
  const { createS3DriverFromEnv } = await import(join(root, "scripts", "market", "storage", "s3-driver.mjs"));
  return Store.createHistoryStore({ driver: createS3DriverFromEnv(), provider: PROVIDER,
                                    market: MARKET, budget, dryRun: DRY_RUN });
}

function universeMembers() {
  const file = join(root, "quant", "data", "market", "scale", `universe-${GATE}.json`);
  if (!existsSync(file)) {
    console.error(`Kein Gate-Universum unter ${file}.`);
    process.exit(1);
  }
  let list = JSON.parse(readFileSync(file, "utf8")).securities;
  if (!Array.isArray(list) || !list.length) throw new Error("HISTORY_UNIVERSE_IDENTITY_INVALID");
  const ids = new Set(), tickers = new Set();
  for (const s of list) {
    if (!s || typeof s.securityId !== "string" || !s.securityId || /[\\/]/.test(s.securityId) ||
        typeof s.ticker !== "string" || !s.ticker || ids.has(s.securityId) || tickers.has(s.ticker)) {
      throw new Error("HISTORY_UNIVERSE_IDENTITY_INVALID");
    }
    ids.add(s.securityId); tickers.add(s.ticker);
  }
  if (LIMIT) list = list.slice(0, LIMIT);
  /* Die Benchmark (SPY) fuehrt die volle Ablage als BENCHMARK_REFERENCE
     mit - fuer Gesamtrendite-Vergleiche in Backtests. Sie wird dadurch kein
     Aktienprodukt: das Gate- und das Produktuniversum bleiben unveraendert. */
  return withBenchmark(GATE, list.map((s) => ({ ticker: s.ticker, securityId: s.securityId })), SCALE)
    .map((s) => ({ ticker: s.ticker, securityId: s.securityId }));
}

// An identity mismatch is a handoff failure, never an implicit ticker alias.
function assertSeries(member, series) {
  if (!series || series.ticker !== member.ticker || series.securityId !== member.securityId ||
      series.provider !== PROVIDER || !Array.isArray(series.bars)) {
    throw new Error("HISTORY_IDENTITY_MISMATCH");
  }
  let previous = null;
  for (const bar of series.bars) {
    if (!bar || bar.securityId !== member.securityId) throw new Error("HISTORY_IDENTITY_MISMATCH");
    const date = typeof bar.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(bar.date) ? Date.parse(bar.date + "T00:00:00Z") : NaN;
    if (!Number.isFinite(date) || new Date(date).toISOString().slice(0,10) !== bar.date ||
        (previous !== null && bar.date <= previous)) throw new Error("HISTORY_INVALID_DATES");
    previous = bar.date;
  }
}

function cacheFile(securityId) {
  return join(WORK_DIR, PROVIDER, "daily", securityId + ".json");
}

/** Arbeiter mit fester Breite. Kein Paket dafuer - zwanzig Zeilen. */
async function pool(items, width, fn) {
  let i = 0;
  const results = [];
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      try { results[idx] = await fn(items[idx], idx); }
      catch (err) { results[idx] = { error: String(err.message).slice(0, 300) }; }
    }
  }
  await Promise.all(Array.from({ length: Math.min(width, items.length || 1) }, worker));
  return results;
}

/* Was ein Abgleich an einer Reihe aendert: dauerhafte und Arbeitsreihe zusammenfuehren (bei gleichem Datum gewinnt
   die neue Kerze), dann die Kerzen an handelsfreien Tagen streichen. Eine gestrichene Kerze ist eine Aenderung. */
function planAppend(stored, incoming) {
  const joined = Codec.mergeBars(stored ? stored.bars : [], incoming || []);
  const exchange = MARKET === "US" ? "XNYS" : null;
  const open = CALENDAR && exchange ? EodGate.dropClosedDays(joined.bars, CALENDAR, exchange) : { points: joined.bars, dropped: [] };
  /* Je gestrichene Kerze der Handelstag davor: zeigt, ob die Kerze den Vortag wiederholt oder eigenes Volumen traegt. */
  const struck = [];
  if (open.dropped.length) {
    const gone = new Set(open.dropped);
    let prev = null;
    for (const b of joined.bars) {
      if (gone.has(b.date)) struck.push({ bar: b, prev });
      else prev = b;
    }
  }
  return { bars: open.points, droppedClosed: open.dropped, struck, added: joined.added, replaced: joined.replaced,
           changed: joined.changed + open.dropped.length };
}

async function main() {
  const members = universeMembers();
  const { budget, preflight } = loadBudget();
  const store = await makeStore(budget);
  const started = Date.now();

  console.log(`Vision Universe — Historienablage ${PULL ? "lesen" : "schreiben"}\n`);
  console.log(`  Gate:      ${GATE} (${members.length} Titel)`);
  console.log(`  Ablage:    ${store.driver.kind} ${store.driver.endpoint || ""}`);
  console.log(`  Praefix:   ${store.seriesPrefix}`);
  console.log(`  Kodierung: ${store.codec}\n`);

  const tally = { requested: members.length, ok: 0, missing: 0, skipped: 0, unchanged: 0,
                  failed: 0, bytes: 0, bars: 0 };
  const failures = [];

  if (PULL) {
    /* Der Objektindex traegt den Zeitpunkt, zu dem die jeweilige kanonische
       Reihe dauerhaft geschrieben wurde. Der Codec bewahrt absichtlich nur
       Kurssemantik auf; ohne diesen Indexzeitpunkt koennte eine interne
       Folgeauswertung den abgeschlossenen Handelstag nicht gegen einen
       beobachteten Snapshot pruefen. Das ist ein bestehender R2-GET, keine
       neue Serving-Schnittstelle. */
    const durableIndex = await store.readIndex();
    const results = await pool(members, CONCURRENCY, async (m) => {
      const series = await store.getSeries(m.ticker);
      if (!series) return { missing: true, ticker: m.ticker };
      assertSeries(m, series);
      const file = cacheFile(m.securityId);
      const existing = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
      if (existing) {
        assertSeries(m, existing);
        if ((existing.adjustmentStatus ?? null) !== (series.adjustmentStatus ?? null)) {
          throw new Error("HISTORY_RECONCILIATION_REQUIRED");
        }
      }
      const byDate = new Map(series.bars.map(bar => [bar.date, bar]));
      for (const bar of existing?.bars || []) {
        if (byDate.has(bar.date) && !isDeepStrictEqual(byDate.get(bar.date), bar)) {
          throw new Error("HISTORY_RECONCILIATION_REQUIRED");
        }
        byDate.set(bar.date, bar);
      }
      const bars = [...byDate.values()].sort((a,b) => a.date.localeCompare(b.date));
      if (!DRY_RUN) {
        mkdirSync(dirname(file), { recursive: true });
        // Restore time is not market freshness. Keep local evidence, never
        // fabricate checkpoints, corporate-action checks or provider finality.
        const payload = { ...(existing || {}),
          ticker: series.ticker, securityId: series.securityId, provider: series.provider,
          adjustmentStatus: existing?.adjustmentStatus ?? series.adjustmentStatus,
          barCount: bars.length, first: bars[0]?.date ?? null, last: bars.at(-1)?.date ?? null,
          updatedAt: existing?.updatedAt ?? null,
          durableUpdatedAt: existing?.durableUpdatedAt ?? durableIndex.symbols?.[m.ticker]?.updatedAt ?? null,
          restoredAt: new Date().toISOString(), restoredFrom: "history-store", bars
        };
        writeFileSync(file + ".tmp", JSON.stringify(payload));
        renameSync(file + ".tmp", file);
      }
      return { ok: true, ticker: m.ticker, bars: series.bars.length };
    });
    for (const r of results) {
      if (!r) continue;
      if (r.error) { tally.failed++; failures.push(r.error); }
      else if (r.missing) tally.missing++;
      else { tally.ok++; tally.bars += r.bars; }
    }
  }

  if (PUSH) {
    // Revalidate persisted accounting before any series mutation, even when
    // an earlier preflight was valid. Corruption must not be discovered late.
    const month = Guard.monthKey();
    const usage = await store.readUsage(month);
    const results = await pool(members, CONCURRENCY, async (m) => {
      const file = cacheFile(m.securityId);
      if (!existsSync(file)) return { skipped: true, ticker: m.ticker };
      const payload = JSON.parse(readFileSync(file, "utf8"));
      assertSeries(m, payload);
      if (!payload.bars.length) return { skipped: true, ticker: m.ticker };
      const stored = await store.getSeries(m.ticker);
      if (stored) assertSeries(m, stored);
      /* Der Probelauf rechnet denselben Abgleich wie der echte (planAppend), schreibt aber nichts: so zeigt er vorher,
         welche Kerzen gestrichen, hinzugefuegt oder ersetzt wuerden. Die Listing-Kuerzung bleibt dem echten Lauf. */
      const plan = planAppend(stored, payload.bars);
      if (DRY_RUN) {
        return { ok: true, ticker: m.ticker, bars: plan.bars.length, bytes: statSync(file).size,
          meta: { dryRun: true, skipped: plan.changed === 0, droppedClosed: plan.droppedClosed, struck: plan.struck,
                  barsAdded: plan.added, barsReplaced: plan.replaced } };
      }
      /* Gekuerzt auf das juengste Listing (guard-listing-continuity.mjs):
         Zusammenfuehren allein brachte die Kerzen der frueheren Firma unter
         demselben Kuerzel zurueck. Deshalb hier: dauerhafte und Arbeitsreihe
         zusammenfuehren, dann dieselbe Listing-Regel anwenden und die Reihe
         ERSETZEN. Keine Kerze des aktuellen Listings geht verloren - auch
         wenn die Arbeitsablage kuerzer ist als die dauerhafte. */
      if (payload.listingContinuity) {
        const merged = plan.bars;
        const seg = SC.currentListingSegment(merged);
        const meta = await store.putSeries({ ticker: m.ticker, securityId: m.securityId, provider: PROVIDER,
          adjustmentStatus: payload.adjustmentStatus || (stored && stored.adjustmentStatus) || null, bars: seg.bars },
          { checkRemote: true });
        return { ok: true, ticker: m.ticker, bars: meta.barCount, bytes: meta.bytes,
          meta: Object.assign(meta, { droppedClosed: plan.droppedClosed, struck: plan.struck }), listingCut: !!seg.cut || null };
      }
      /* appendSeries statt putSeries: ein zweiter Lauf soll eine
         vorhandene Reihe ergaenzen und nicht ersetzen. Liegt nichts da,
         ist das Ergebnis dasselbe wie ein put. */
      /* Faellt eine Kerze an einem handelsfreien Tag weg, wird die Reihe ersetzt (appendSeries saehe keine
         Aenderung); sonst bleibt es beim Anhaengen. */
      if (plan.droppedClosed.length) {
        const meta = await store.putSeries({ ticker: m.ticker, securityId: m.securityId, provider: PROVIDER,
          adjustmentStatus: payload.adjustmentStatus || (stored && stored.adjustmentStatus) || null, bars: plan.bars },
          { checkRemote: false });
        return { ok: true, ticker: m.ticker, bars: meta.barCount, bytes: meta.bytes,
          meta: Object.assign(meta, { droppedClosed: plan.droppedClosed, struck: plan.struck, barsAdded: plan.added, barsReplaced: plan.replaced }) };
      }
      const meta = await store.appendSeries(m.ticker, payload.bars, {
        securityId: m.securityId, provider: PROVIDER,
        adjustmentStatus: payload.adjustmentStatus
      });
      return { ok: true, ticker: m.ticker, bars: meta.barCount, bytes: meta.bytes, meta };
    });

    const symbols = {};
    let closedTitles = 0; const closedDates = {}; const closedBy = {};
    let otherTitles = 0, otherAdded = 0, otherReplaced = 0;
    for (const r of results) {
      if (!r) continue;
      if (r.error) { tally.failed++; failures.push(r.error); }
      else if (r.skipped) tally.skipped++;
      else {
        tally.ok++; tally.bars += r.bars; tally.bytes += r.bytes || 0;
        if (r.meta && (r.meta.barsAdded || r.meta.barsReplaced)) {
          otherTitles++; otherAdded += r.meta.barsAdded || 0; otherReplaced += r.meta.barsReplaced || 0;
        }
        if (r.meta && r.meta.droppedClosed && r.meta.droppedClosed.length) {
          closedTitles++;
          for (const d of r.meta.droppedClosed) closedDates[d] = (closedDates[d] || 0) + 1;
          for (const x of r.meta.struck || []) (closedBy[x.bar.date] = closedBy[x.bar.date] || []).push({ ticker: r.ticker, ...x });
        }
        /* Unveraendert heisst geschrieben-haette-nichts-gebracht. Es
           zaehlt getrennt, damit ein Lauf, der nichts zu tun hatte,
           nicht wie ein Lauf aussieht, der nichts getan hat. */
        if (r.meta && r.meta.skipped) {
          tally.unchanged++;
          /* Ein uebersprungener Titel bekommt KEINEN neuen Indexeintrag.
             Der alte steht schon da und traegt seine Byte-Groesse; ihn
             durch einen Eintrag ohne Groesse zu ersetzen liesse den
             belegten Speicher auf null fallen - und die naechste
             Vorabrechnung haette keine Grundlage mehr. */
        } else if (r.meta) {
          symbols[r.ticker] = r.meta;
        }
      }
    }
    /* Gegenprobe zur Regel oben (planAppend): welche Kerzen an handelsfreien Tagen die Ablage verlor. */
    console.log(closedTitles
      ? `  Handelsfreie Tage aus der Ablage gestrichen: ${closedTitles} Titel - ` +
        Object.entries(closedDates).sort().map(([d, n]) => `${d} (${n})`).join(", ")
      : "  Handelsfreie Tage: keine Kerze in der Ablage");
    /* Je Datum die Kuerzel; bei seltenen Daten (hoechstens 20 Titel) jede Kerze mit dem Handelstag davor. */
    const zahl = (v) => (v === undefined || v === null ? "-" : v);
    for (const [d, list] of Object.entries(closedBy).sort()) {
      const tickers = list.map((x) => x.ticker).sort();
      console.log(`    ${d}: ${tickers.length} Titel - ` + tickers.slice(0, 20).join(", ") + (tickers.length > 20 ? ", ..." : ""));
      if (tickers.length > 20) continue;
      for (const x of list.sort((a, b) => (a.ticker < b.ticker ? -1 : 1))) {
        const b = x.bar, p = x.prev;
        const gleich = !!p && ["open", "high", "low", "close"].every((k) => b[k] === p[k]);
        console.log(`      ${x.ticker} ${d}: close ${zahl(b.close)} vol ${zahl(b.volume)}` +
          (p ? ` | Vortag ${p.date}: close ${zahl(p.close)} vol ${zahl(p.volume)}` : " | kein Vortag") +
          (gleich ? " | Wiederholung des Vortags" : ""));
      }
    }
    console.log(`  Neue oder ersetzte Kerzen${DRY_RUN ? " (Probelauf)" : ""}: ${otherTitles} Titel - ${otherAdded} neu, ${otherReplaced} ersetzt`);
    if (!DRY_RUN) {
      const idx = await store.readIndex();
      const merged = Object.assign({}, idx.symbols || {}, symbols);

      /* Der Index wird nur geschrieben, wenn sich etwas geaendert hat.
         Ein Lauf ohne Aenderung soll KEINEN Schreibvorgang kosten. */
      if (Object.keys(symbols).length) {
        const written = await store.writeIndex({ symbols: merged });
        console.log(`  Index:     ${written.symbols} Titel, ${written.bytes} Byte`);
      } else {
        console.log("  Index:     unveraendert, nicht geschrieben");
      }

      /* Der Nutzungsstand dagegen wird IMMER fortgeschrieben - auch nach
         einem Lauf ohne Aenderung. Seine Lesevorgaenge haben stattgefunden
         und zaehlen gegen die Freigrenze; ein Stand, der sie verschweigt,
         laeuft ueber die Monate aus dem Tritt. */
      const spent = store.budget.spent;
      const totalBytes = Object.values(merged).reduce((a, m) => a + (m.bytes || 0), 0);
      await store.writeUsage(Guard.applyUsage(usage, {
        /* +1 fuer den Schreibvorgang, der diesen Stand selbst ablegt.
           Ohne ihn zaehlt die Buchfuehrung sich selbst nicht mit und
           laeuft ueber die Monate langsam aus dem Tritt. */
        classAOperations: spent.classA + 1, classBOperations: spent.classB,
        storageBytes: totalBytes, objectCount: Object.keys(merged).length,
        bytesUploaded: spent.bytesUploaded, bytesDownloaded: spent.bytesDownloaded,
        run: { at: new Date().toISOString(), operation: OPERATION,
               classA: spent.classA, classB: spent.classB,
               runId: process.env.GITHUB_RUN_ID || null }
      }));
      console.log(`  Nutzung:   Monat ${month} fortgeschrieben`);
    }
  }

  const runtimeMs = Date.now() - started;
  console.log(`\n  ok ${tally.ok}   unveraendert ${tally.unchanged}   fehlend ${tally.missing}` +
              `   uebersprungen ${tally.skipped}   Fehler ${tally.failed}`);
  const spent = store.budget.spent;
  console.log(`  Operationen: Class A ${spent.classA}, Class B ${spent.classB}` +
              `, nicht geschrieben ${spent.writesSkipped}`);
  console.log(`  Kerzen ${tally.bars.toLocaleString("de-DE")}` +
              (tally.bytes ? `   Ablage ${(tally.bytes / 1048576).toFixed(1)} MB` : ""));
  console.log(`  Laufzeit ${(runtimeMs / 1000).toFixed(1)} s`);
  if (failures.length) {
    console.log("\n  Erste Fehler:");
    failures.slice(0, 5).forEach((f) => console.log("    " + f));
  }

  if (!DRY_RUN) {
    mkdirSync(dirname(OUT), { recursive: true });
    writeFileSync(OUT, JSON.stringify({
      generatedAt: new Date().toISOString(),
      direction: PULL ? "PULL" : "PUSH",
      gate: GATE, provider: PROVIDER, market: MARKET,
      storage: { kind: store.driver.kind, prefix: store.seriesPrefix, codec: store.codec },
      run: { source: process.env.GITHUB_ACTIONS ? "github-actions" : "local",
             runId: process.env.GITHUB_RUN_ID || null, runtimeMs },
      tally,
      operation: OPERATION,
      zeroCost: {
        preflight: preflight ? { operation: preflight.operation,
                                 verdict: preflight.verdict.verdict,
                                 generatedAt: preflight.generatedAt } : null,
        spent: store.budget.spent,
        remaining: store.budget.remaining
      },
      failures: failures.slice(0, 20),
      note: "Keine Kursniveaus in diesem Bericht - nur Anzahlen."
    }, null, 2) + "\n");
    console.log(`\n  ${OUT.replace(root + "/", "")}`);
  }

  /* Ein fehlender Titel beim Lesen ist kein Fehler: er ist der Grund,
     warum der Gate-Lauf ihn danach holt. Ein FEHLER ist ein Fehler. */
  if (tally.failed) process.exit(1);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
