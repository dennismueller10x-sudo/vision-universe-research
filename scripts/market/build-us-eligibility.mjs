/* =========================================================================
   VISION UNIVERSE — build-us-eligibility.mjs

   Die Produkteignung als eigene Schicht - neben der Mitgliedschaft,
   nicht statt ihrer.

   DAS PROBLEM

   Der Backfill hat 2.119 Titel aufgenommen. 583 davon sind keine
   Stammaktien: Warrants, Units und Rights in der punktlosen
   NASDAQ-Schreibweise (AACBW statt AACB-W). Sie stehen im gelieferten
   Universum, sie haben eine Historie in R2, und sie gehoeren nicht ins
   Produkt.

   DIE FALSCHE LOESUNG WAERE, SIE ZU LOESCHEN

   Sie aus universe-FULL_UNIVERSE.json zu entfernen hiesse: eine Datei,
   die als Bestand gilt, wird kleiner. Ein spaeterer Lauf kann dann
   nicht mehr sagen, ob ein Titel nie da war oder still verschwand.
   Dieselbe Ueberlegung wie in der Entdeckungsphase - ein Abgleich, der
   einen Titel weglaesst, erzeugt gar nichts, und niemand vermisst eine
   Zeile, die es nie gab.

   DIE SCHICHT

   Die Mitgliedschaft bleibt unveraendert. Daneben entsteht eine
   Eignungsschicht, die zu JEDEM Mitglied sagt, ob es ins Produkt
   gehoert und warum:

     eligibility.json                 die Entscheidung je Titel
     universe-ELIGIBLE_US_EQUITY.json das Produktuniversum
     eligibility-reconciliation.json  JEDE Aenderung gegenueber vorher

   Drei Ausgaenge, nicht zwei:

     ELIGIBLE        Stammaktie, aktiv, Primaerhandelsplatz
     SEPARATE_CLASS  belegt aktienartig, aber getrennt zu fuehren -
                     vor allem Vorzuege (BAC-P-E). Sie sind im Produkt,
                     zaehlen aber nicht in die Stammaktienzahl.
     EXCLUDED        belegte Nicht-Aktie (Warrant/Unit/Right/Testpapier)
     REVIEW          Verdacht ohne Beleg - BLEIBT, wird nicht ausgeschlossen

   Der letzte Ausgang ist der Grund, warum diese Datei nicht drei
   Zeilen lang ist. Ein fuenfstelliger Ticker auf W ist ohne
   gelisteten Stamm ein Verdacht; es gibt Gesellschaften, deren Ticker
   zufaellig so endet. Ein faelschlich ausgeschlossenes Unternehmen ist
   teurer als ein durchgerutschter Warrant.

   KEINE KURSABFRAGE

   Dieses Skript holt nichts. Es liest den Stamm, das Universum und -
   wenn vorhanden - die Anbieterzeilen aus der Arbeitsablage.
   TIINGO PRICE REQUESTS = 0.

   Ausfuehren:
     node scripts/market/build-us-eligibility.mjs
     node scripts/market/build-us-eligibility.mjs --master <pfad>
     node scripts/market/build-us-eligibility.mjs --dry-run
   ========================================================================= */
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadTickerReuseQuarantine } from "./universe-source.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Master = require(join(root, "quant", "engines", "us-security-master.js"));
const CompanyMaster = require(join(root, "quant", "engines", "company-master.js"));
const SCALE = JSON.parse(readFileSync(join(root, "quant", "config", "tiingo-scale.json"), "utf8"));

const argv = process.argv.slice(2);
function arg(name, fallback = null) {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
}
const has = (n) => argv.includes(n);

const DRY_RUN = has("--dry-run");
const TODAY = arg("--today", new Date().toISOString().slice(0, 10));
const UNIVERSE_FILE = arg("--universe",
  join(root, "quant", "data", "market", "scale", "universe-FULL_UNIVERSE.json"));
const MASTER_FILE = arg("--master",
  join(root, SCALE.storage.workingDir, "tiingo", "security-master", "us-security-master.json"));
const OUT_DIR = arg("--out", join(root, "quant", "data", "market", "security-master"));
const SCALE_DIR = arg("--scale-out", join(root, "quant", "data", "market", "scale"));
const PREVIOUS = arg("--previous", join(OUT_DIR, "eligibility.json"));
const NAMES_FILE = arg("--names", join(OUT_DIR, "company-names.json"));

const stamp = new Date().toISOString();
const sha = (b) => createHash("sha256").update(b).digest("hex");

console.log("VISION UNIVERSE — Produkteignung des US-Aktienuniversums");
console.log(`  Stichtag ${TODAY}${DRY_RUN ? "   [TROCKENLAUF]" : ""}`);
console.log("  Kursabfragen: 0 (dieses Skript holt keine Kurse)\n");

/* ------------------------------------------------------- 1. Eingaben */
if (!existsSync(UNIVERSE_FILE)) {
  console.error(`FEHLER: Universum nicht gefunden: ${UNIVERSE_FILE}`);
  process.exit(2);
}
const universeRaw = readFileSync(UNIVERSE_FILE);
const universeShaBefore = sha(universeRaw);
const universe = JSON.parse(universeRaw);
const members = universe.securities || [];
console.log(`  Universum: ${members.length} Mitglieder (${UNIVERSE_FILE.replace(root + "/", "")})`);

/* Anbieterzeilen aus der Arbeitsablage, wenn der Entdeckungslauf sie
   hinterlassen hat. Sie sind der STAERKSTE Stammbeleg: sie kennen auch
   Staemme, die es nicht ins Universum geschafft haben. Fehlen sie,
   traegt das Universum selbst den Beleg - schwaecher, aber ehrlich
   ausgewiesen. */
let masterRows = null;
let rootEvidence = "UNIVERSE_AND_BASELINE_ONLY";
let masterRejected = null;
let masterRejudge = null;
if (existsSync(MASTER_FILE)) {
  const m = JSON.parse(readFileSync(MASTER_FILE, "utf8"));
  /* Ein Stamm aus einer aelteren Klassiererversion traegt aeltere
     Urteile. Ihn zu uebernehmen hiesse, die Korrektur genau dort nicht
     anzuwenden, wo sie gebraucht wird: bei den Zeilen, die der alte
     Klassierer falsch eingeordnet hat. Er wird deshalb nicht
     "vorsichtshalber" benutzt, sondern abgelehnt - laut. */
  if (m.version !== Master.VERSION || m.classificationRuleVersion !== Master.CLASSIFICATION_RULE_VERSION) {
    /* Eine aeltere Klassiererversion traegt aeltere Urteile. Sie werden
       nicht uebernommen - aber die Anbieterzeilen selbst (Ticker, Boerse,
       Gattung, Name, Laufzeit, Aktivitaet) sind Belege, keine Urteile.
       Jede Zeile wird mit dem aktuellen Klassierer NEU beurteilt; so
       greift die Korrektur genau dort, wo der alte Klassierer irrte,
       ohne die Anbieterliste neu zu erheben (Lizenz, Netz). */
    masterRejudge = { file: MASTER_FILE.replace(root + "/", ""),
                      found: m.version || null, expected: Master.VERSION,
                      rows: (m.rows || []).length,
                      foundRules: m.classificationRuleVersion || null,
                      expectedRules: Master.CLASSIFICATION_RULE_VERSION };
    console.log(`  Arbeitsablage aus Version ${m.version} != ${Master.VERSION}: ` +
                "die Anbieterzeilen werden mit dem aktuellen Klassierer neu beurteilt.");
  }
  masterRows = m.rows || null;
  if (masterRows && masterRows.length) {
    rootEvidence = "PROVIDER_SUPPORTED_TICKERS";
    console.log(`  Stamm aus Arbeitsablage: ${masterRows.length} Anbieterzeilen ` +
                `(Version ${m.version})`);
  }
}
if (!masterRows) {
  console.log("  Keine Arbeitsablage gefunden - der Stammbeleg kommt aus dem Universum selbst.");
}

/* ------------------------------------------- 2. Stammbeleg und Urteil

   Die Wurzelmenge speist sich aus allem, was wir an gelisteten
   Kurztickern kennen. Ein Stamm, den nur eine der Quellen fuehrt,
   belegt sein Derivat trotzdem. */
const listedRoots = Master.collectListedRoots(masterRows || [], members);
console.log(`  Stammbeleg: ${Object.keys(listedRoots).length} eigenstaendig gelistete Kurzticker\n`);

/* Urteile des Stamms, sofern vorhanden - nach Ticker UND Handelsplatz,
   weil Tiingo denselben Ticker mehrfach fuehrt. */
const masterByKey = new Map();
const masterByTicker = new Map();
if (masterRows) {
  for (const r of masterRows) {
    const t = String(r.ticker || "").toUpperCase();
    const k = t + "|" + String(r.exchange || "").toUpperCase();
    if (!masterByKey.has(k)) masterByKey.set(k, []);
    masterByKey.get(k).push(r);
    if (!masterByTicker.has(t)) masterByTicker.set(t, []);
    masterByTicker.get(t).push(r);
  }
}

/* Dasselbe SEC-Delisting-Register wie der Erzeuger des Stamms: wird eine
   Stammzeile hier neu beurteilt (Versionswechsel, Namensschicht), leitet
   der Klassierer active sonst aus dem fortgeschriebenen Anbieter-endDate
   wieder ACTIVE ab (quant/engines/us-security-master.js, SEC-DELISTING-BELEG). */
const { loadDelistingEvidence, DEFAULT_DELISTING_EVIDENCE_FILE } =
  await import(join(root, "scripts", "market", "lib", "security-master-delisting-evidence.mjs"));
let delistingEvidence;
try { delistingEvidence = loadDelistingEvidence(arg("--delisting-evidence", DEFAULT_DELISTING_EVIDENCE_FILE)); }
catch (err) { console.error("ABBRUCH: " + err.message); process.exit(2); }
const CLASSIFY_OPTS = { today: TODAY, listedRoots, delistingEvidence: delistingEvidence.index };

/* Die kanonische Namensschicht (build-company-names.mjs) als zweiter Beleg:
   der Stamm wurde ohne Firmennamen klassifiziert. Mit Namen greifen die
   Namensregeln des Klassierers (Warrant, Unit, Right, ETN, CEF, Trust,
   REIT, SPAC, Testpapier ...). Das ist derselbe Klassierer, dieselben
   Regeln - nur mit dem Beleg, der vorher fehlte. Keine Liste im Frontend,
   keine Sonderfaelle: eine Zeile wird umgestuft, wenn der Klassierer mit
   Namen zu einer anderen Gattung kommt. */
const layerNames = new Map();
let nameLayerInfo = { file: null, present: false, names: 0 };
if (existsSync(NAMES_FILE)) {
  const raw = readFileSync(NAMES_FILE);
  const layer = JSON.parse(raw.toString("utf8"));
  for (const r of layer.rows || []) if (r.companyName) layerNames.set(r.securityId, r.companyName);
  nameLayerInfo = { file: NAMES_FILE.replace(root + "/", ""), present: true, version: layer.version || null,
                    generatedAt: layer.generatedAt || null, sha256: sha(raw), names: layerNames.size };
  console.log(`  Namensschicht: ${layerNames.size} Firmennamen (${nameLayerInfo.file})`);
} else {
  console.log("  Namensschicht: nicht vorhanden - Klassifikation ohne Firmennamen.");
}
const nameReclassified = {};
/* Belegte Ticker-Wiederverwendung (quant/config/ticker-reuse-quarantine.json): Der Name in der Namensschicht gehoert
   dem HEUTIGEN Wertpapier unter dem Kuerzel (z. B. ein ETF), die Stammzeile dieser securityId der alten Aktie. Ein
   Umstufen ueber diesen Namen waere ein Ticker-Join (BREW, Craft Brew Alliance ab 1995, als ETF ausgeschlossen).
   Diese Titel behalten die Einstufung aus ihrer eigenen Zeile und bleiben markiert (identityStatus). */
const reuseQuarantine = loadTickerReuseQuarantine(root);
const reuseIds = reuseQuarantine ? reuseQuarantine.records : new Map();
let nameReclassSkippedReuse = 0;

function withName(sec, j) {
  const name = layerNames.get(sec.securityId);
  if (!name) return j;
  if (reuseIds.has(sec.securityId)) { nameReclassSkippedReuse++; return j; }
  const c = Master.classifySecurity({
    ticker: sec.ticker, exchange: sec.exchange, assetType: sec.assetType,
    name, currency: sec.currency, startDate: sec.startDate, endDate: sec.endDate || null,
    active: j.activeStatus === "ACTIVE" ? true : j.activeStatus === "INACTIVE" ? false : undefined
  }, CLASSIFY_OPTS);
  /* Umstufen, wenn der Name die Gattung aendert ODER einen Verdacht
     bestaetigt (REVIEW -> belegt): ein Warrant, der ohne Namen nur
     "Verdacht" war, ist mit dem Namen "... Warrants (2027)" belegt. */
  const bestaetigt = c.classificationStatus === "CLASSIFIED" && j.classificationStatus !== "CLASSIFIED";
  if (c.instrumentType === j.instrumentType && !bestaetigt) return j;
  /* Die Form aus dem Tickerkennzeichen (-P-, W, U, R, V) steht ueber der Art
     des Emittenten im Namen: "CDR-P-B Cedar Realty Trust" bleibt ein
     Vorzugspapier, kein Trust. */
  const FORM = ["PREFERRED", "WARRANT", "UNIT", "RIGHT", "WHEN_ISSUED"];
  if (FORM.includes(j.instrumentType) && !FORM.includes(c.instrumentType) && c.instrumentType !== "TEST_SECURITY") return j;
  const k = j.instrumentType + "->" + c.instrumentType + (bestaetigt ? " (bestaetigt)" : "");
  nameReclassified[k] = (nameReclassified[k] || 0) + 1;
  return {
    instrumentType: c.instrumentType,
    classificationStatus: c.classificationStatus,
    confidence: c.classificationConfidence,
    activeStatus: j.activeStatus,
    policyBucket: c.policyBucket,
    eligible: c.eligibleUsEquity === true,
    reason: c.eligibilityReason,
    flags: (c.flags || []).concat(["NAME_LAYER_RECLASSIFIED:" + j.instrumentType]),
    source: j.source + "+NAME_LAYER"
  };
}

function judge(sec) {
  const t = String(sec.ticker || "").toUpperCase();
  const ex = String(sec.exchange || "").toUpperCase();

  /* Erst der Stamm. Er hat die Anbieterzeile gesehen, samt endDate. */
  const exactVenueRows = masterByKey.get(t + "|" + ex) || [];
  /* Ein Ticker kann am selben Handelsplatz fuer mehrere Emittenten
     wiederverwendet worden sein (DNA: Genentech, dann Ginkgo). Der
     Beginn des bereits gelieferten Listings identifiziert dessen
     Anbieterzeile. Nur ein EINDEUTIGER Datumsbeleg darf die bisherige
     Auswahl ersetzen; ohne Beleg bleibt die bestehende Reihenfolge.
     Weder das neueste Listing noch die aktive Zeile allein beweist,
     dass sie zu diesem securityId gehoert. */
  const matchingPeriod = sec.startDate
    ? exactVenueRows.filter((r) => r.start_date === sec.startDate)
    : [];
  let row = matchingPeriod.length === 1 ? matchingPeriod[0] : exactVenueRows[0] || null;
  if (!row) {
    const group = masterByTicker.get(t);
    if (group && group.length === 1) row = group[0];
  }

  /* Der enge Namensregel-Fix fuer "Preferred Bank" betrifft auch einen
     Cache aus derselben Schemaversion. Genau diese alten PREFERRED-
     Urteile muessen neu beurteilt werden, bevor withName seine FORM-
     Schutzregel anwendet. Ein explizites Vorzugssuffix bleibt staerker;
     ein Name mit tatsaechlich genannten Preferred Shares wird vom
     aktuellen Klassierer weiterhin als Vorzug bestaetigt. */
  const canonicalName = layerNames.get(sec.securityId) || (row && row.security_name) || sec.company || null;
  const explicitPreferredRowName = /\b(PREFERRED|PFD|PREF\.)/i.test(
    String((row && row.security_name) || "").replace(/\bPREFERRED\s+BANK\b/gi, ""));
  const preferredIssuerCacheInvalidated = row && row.instrument_type === "PREFERRED" &&
    /\bPREFERRED\s+BANK\b/i.test(canonicalName || "") && !Master.tickerMarker(t)?.type && !explicitPreferredRowName;
  if (row && (masterRejudge || preferredIssuerCacheInvalidated)) {
    const c = Master.classifySecurity({
      ticker: row.ticker || sec.ticker, exchange: row.exchange || sec.exchange,
      assetType: row.asset_type || sec.assetType,
      name: preferredIssuerCacheInvalidated ? canonicalName : row.security_name || sec.company || null,
      currency: row.currency || sec.currency, startDate: row.start_date || sec.startDate,
      endDate: row.end_date || sec.endDate || null,
      active: row.active_status === "ACTIVE" ? true : row.active_status === "INACTIVE" ? false : undefined
    }, CLASSIFY_OPTS);
    /* Dieselbe Gattung, aber der Stamm hatte den staerkeren Beleg (er
       sah die ganze Anbieterliste, samt Staemmen ausserhalb des
       Universums): dann bleibt sein Befund - ein Warrant, dessen Stamm
       der Anbieter fuehrt, wird nicht zum Verdacht, weil dieses Skript
       den Stamm nicht kennt. */
    const staerker = c.instrumentType === row.instrument_type &&
      row.classification_status === "CLASSIFIED" && c.classificationStatus !== "CLASSIFIED";
    if (staerker) {
      return {
        instrumentType: row.instrument_type,
        classificationStatus: row.classification_status,
        confidence: row.classification_confidence,
        activeStatus: row.active_status,
        policyBucket: row.policy_bucket,
        eligible: row.eligible_us_equity === true,
        reason: row.eligibility_reason,
        flags: (row.review_flags || []).concat(["MASTER_REJUDGED:SAME_TYPE_STRONGER_EVIDENCE"]),
        source: "SECURITY_MASTER_REJUDGED"
      };
    }
    return {
      instrumentType: c.instrumentType,
      classificationStatus: c.classificationStatus,
      confidence: c.classificationConfidence,
      activeStatus: row.active_status || (c.active === null ? "UNKNOWN" : c.active ? "ACTIVE" : "INACTIVE"),
      policyBucket: c.policyBucket,
      eligible: c.eligibleUsEquity === true,
      reason: c.eligibilityReason,
      flags: (c.flags || []).concat(["MASTER_REJUDGED:" + (row.instrument_type || "?")],
        preferredIssuerCacheInvalidated ? ["NAME_RULE_CACHE_INVALIDATED:PREFERRED_BANK_ISSUER"] : []),
      source: "SECURITY_MASTER_REJUDGED"
    };
  }
  if (row) {
    return {
      instrumentType: row.instrument_type,
      classificationStatus: row.classification_status,
      confidence: row.classification_confidence,
      activeStatus: row.active_status,
      policyBucket: row.policy_bucket,
      eligible: row.eligible_us_equity === true,
      reason: row.eligibility_reason,
      flags: row.review_flags || [],
      source: "SECURITY_MASTER"
    };
  }

  /* Ohne Stammzeile wird das Universumsmitglied selbst klassifiziert.
     Es traegt weniger Felder - kein endDate -, deshalb wird active
     durchgereicht statt abgeleitet. */
  const c = Master.classifySecurity({
    ticker: sec.ticker, exchange: sec.exchange, assetType: sec.assetType,
    name: sec.company, currency: sec.currency, startDate: sec.startDate,
    endDate: sec.endDate || null,
    active: typeof sec.active === "boolean" ? sec.active : undefined
  }, CLASSIFY_OPTS);
  return {
    instrumentType: c.instrumentType,
    classificationStatus: c.classificationStatus,
    confidence: c.classificationConfidence,
    activeStatus: c.active === null ? "UNKNOWN" : c.active ? "ACTIVE" : "INACTIVE",
    policyBucket: c.policyBucket,
    eligible: c.eligibleUsEquity === true,
    reason: c.eligibilityReason,
    flags: c.flags || [],
    source: "UNIVERSE_ROW_CLASSIFIED"
  };
}

/* ------------------------------------------------------- 3. Entscheiden

   Der Ausgang haengt nicht nur an der Eignung, sondern daran, wie gut
   sie belegt ist. Ein Ausschluss braucht einen Befund; ein Verdacht
   bekommt REVIEW und bleibt im Produkt sichtbar, aber markiert. */
const decisions = [];
const byStatus = { ELIGIBLE: 0, SEPARATE_CLASS: 0, EXCLUDED: 0, REVIEW: 0 };
const excludedByClass = {};
const separateByClass = {};
const reviewByReason = {};

for (const sec of members) {
  const t = String(sec.ticker || "").toUpperCase();
  const j = withName(sec, judge(sec));

  /* Die Entscheidung faellt im Klassierer, nicht hier. Sie dort zu
     halten heisst, dass ein Test sie angreifen kann, ohne dieses
     Skript zu starten - und dass es genau EINE Stelle gibt, an der
     "belegt" definiert ist. */
  const decision = Master.decideProductEligibility(j);
  const status = decision.status;
  const why = decision.reason;
  if (status === "EXCLUDED") {
    excludedByClass[j.instrumentType] = (excludedByClass[j.instrumentType] || 0) + 1;
  } else if (status === "SEPARATE_CLASS") {
    separateByClass[j.instrumentType] = (separateByClass[j.instrumentType] || 0) + 1;
  } else if (status === "REVIEW") {
    reviewByReason[why] = (reviewByReason[why] || 0) + 1;
  }
  byStatus[status]++;

  decisions.push({
    ticker: t,
    securityId: sec.securityId,
    exchange: sec.exchange,
    instrument_type: j.instrumentType,
    classification_status: j.classificationStatus,
    classification_confidence: j.confidence,
    active_status: j.activeStatus,
    product_eligibility: status,
    product_eligibility_reason: why,
    evidence_source: j.source,
    review_flags: j.flags,
    start_date: sec.startDate || null
  });
}

console.log("  Produkteignung");
for (const k of ["ELIGIBLE", "SEPARATE_CLASS", "EXCLUDED", "REVIEW"]) {
  console.log(`    ${k.padEnd(15)} ${String(byStatus[k]).padStart(6)}`);
}
console.log(`    ${"Summe".padEnd(15)} ${String(members.length).padStart(6)}\n`);

if (byStatus.ELIGIBLE + byStatus.SEPARATE_CLASS + byStatus.EXCLUDED + byStatus.REVIEW !== members.length) {
  console.error("FEHLER: Die Eignungsschicht zaehlt nicht alle Mitglieder.");
  process.exit(3);
}

console.log("  Ausschluesse nach Gattung");
for (const [k, v] of Object.entries(excludedByClass).sort((a, b) => b[1] - a[1])) {
  console.log(`    ${k.padEnd(16)} ${String(v).padStart(5)}`);
}
if (Object.keys(separateByClass).length) {
  console.log("  Getrennt gefuehrt (im Produkt, nicht in der Stammaktienzahl)");
  for (const [k, v] of Object.entries(separateByClass).sort((a, b) => b[1] - a[1])) {
    console.log(`    ${k.padEnd(16)} ${String(v).padStart(5)}`);
  }
}
console.log("");

/* --------------------------------------- 4. Abgleich gegen vorher

   Jede Aenderung der Produkteignung wird einzeln ausgewiesen. Nicht
   eine Zahl "583 entfernt", sondern 583 Zeilen mit Ticker, Gattung,
   Beleg und vorherigem Zustand. */
let previous = null;
if (existsSync(PREVIOUS)) {
  try { previous = JSON.parse(readFileSync(PREVIOUS, "utf8")); } catch { previous = null; }
}
const prevByTicker = new Map();
if (previous && previous.decisions) {
  for (const d of previous.decisions) prevByTicker.set(d.ticker, d.product_eligibility);
}

const changes = [];
for (const d of decisions) {
  /* Ohne Vorgaengerdatei gilt der Zustand VOR dieser Schicht: das
     gelieferte Universum hat jedes Mitglied als Produkttitel gefuehrt.
     Genau das ist der Zustand, gegen den berichtet werden muss. */
  const before = prevByTicker.has(d.ticker) ? prevByTicker.get(d.ticker) : "ELIGIBLE";
  if (before === d.product_eligibility) continue;
  changes.push({
    ticker: d.ticker, exchange: d.exchange,
    from: before, to: d.product_eligibility,
    instrument_type: d.instrument_type,
    classification_confidence: d.classification_confidence,
    reason: d.product_eligibility_reason,
    evidence: d.review_flags.filter((f) => f.indexOf("NASDAQ_FIFTH_LETTER") === 0 ||
                                           f === "PROVIDER_TEST_SECURITY" ||
                                           f === "EXCLUSION_CANDIDATE_UNCONFIRMED"),
    start_date: d.start_date,
    historyRetained: true,
    historyNote: "Die Historie in R2 bleibt bestehen. Diese Aenderung betrifft " +
                 "ausschliesslich die Produktzugehoerigkeit."
  });
}
const changeCounts = {};
for (const c of changes) {
  const k = c.from + "->" + c.to;
  changeCounts[k] = (changeCounts[k] || 0) + 1;
}
console.log(`  Eignungsaenderungen gegenueber ${previous ? "dem letzten Lauf" : "dem gelieferten Universum"}: ${changes.length}`);
for (const [k, v] of Object.entries(changeCounts).sort((a, b) => b[1] - a[1])) {
  console.log(`    ${k.padEnd(24)} ${String(v).padStart(5)}`);
}
console.log("");

/* ----------------------------------------------------- 5. Schreiben */
const eligibleTickers = decisions
  .filter((d) => d.product_eligibility === "ELIGIBLE")
  .map((d) => d.ticker);
const eligibleSet = new Set(eligibleTickers);
const labelByTicker = new Map(decisions.map((d) => [d.ticker, d.product_eligibility]));

/* Das Produktuniversum. Verdachtsfaelle sind DRIN - sie sind nicht
   widerlegt - aber sie tragen ihre Markierung mit. */
const IN_PRODUCT = new Set(Master.IN_PRODUCT_UNIVERSE);
/* instrumentType der Projektion folgt der Gattung der Entscheidung (Company-Master-Abbildung), nicht der Anbieterzeile
   der Mitgliedsliste: eine Vorzugsaktie (WFC-P-Y) ist PREFERRED, keine COMMON_STOCK (05.11.2026, 308 Titel). */
const classByTicker = new Map(decisions.map((d) => [d.ticker, d.instrument_type]));
const productMembers = members.filter((s) =>
  IN_PRODUCT.has(labelByTicker.get(String(s.ticker || "").toUpperCase()))
).map((s) => {
  const t = String(s.ticker || "").toUpperCase();
  return { ...s, instrumentType: CompanyMaster.SECURITY_CLASS_TO_TYPE[classByTicker.get(t)] || s.instrumentType, productEligibility: labelByTicker.get(t) };
});

const eligibility = {
  generatedAt: stamp,
  version: Master.VERSION,
  classificationRuleVersion: Master.CLASSIFICATION_RULE_VERSION,
  coverageEngine: require(join(root, "quant", "engines", "coverage-metrics.js")).VERSION,
  today: TODAY,
  phase: "POST_BACKFILL_CLEANUP_NO_PRICE_REQUESTS",
  tiingoPriceRequests: 0,
  scope: "US_LISTED_EQUITIES_PRODUCT_ELIGIBILITY",
  rootEvidence,
  securityMasterRejected: masterRejected, securityMasterRejudged: masterRejudge,
  delistingEvidence: delistingEvidence.doc
    ? { file: delistingEvidence.file, sha256: delistingEvidence.sha256, records: delistingEvidence.doc.records.length }
    : { status: "DISABLED_BY_FLAG" },
  listedRootCount: Object.keys(listedRoots).length,
  nameLayer: Object.assign({}, nameLayerInfo, { reclassified: nameReclassified, skippedTickerReuse: nameReclassSkippedReuse }),
  nonDestructive: {
    universeFile: UNIVERSE_FILE.replace(root + "/", ""),
    universeMembersBefore: members.length,
    universeMembersAfter: members.length,
    universeSha256: universeShaBefore,
    membersRemoved: 0,
    r2ObjectsDeleted: 0,
    note: "Die Mitgliedschaft wird nicht angetastet. Eignung ist eine " +
          "zweite Schicht daneben, kein Eingriff in den Bestand."
  },
  counts: {
    universeMembers: members.length,
    ELIGIBLE: byStatus.ELIGIBLE,
    SEPARATE_CLASS: byStatus.SEPARATE_CLASS,
    EXCLUDED: byStatus.EXCLUDED,
    REVIEW: byStatus.REVIEW,
    productUniverse: productMembers.length
  },
  excludedByClass,
  separateByClass,
  reviewByReason,
  decisions
};

const reconciliation = {
  generatedAt: stamp,
  version: Master.VERSION,
  today: TODAY,
  phase: "POST_BACKFILL_CLEANUP_NO_PRICE_REQUESTS",
  comparedAgainst: previous
    ? { kind: "PREVIOUS_ELIGIBILITY_RUN", generatedAt: previous.generatedAt }
    : { kind: "DELIVERED_UNIVERSE_MEMBERSHIP",
        note: "Vor dieser Schicht galt jedes Universumsmitglied als Produkttitel." },
  totals: { universeMembers: members.length, changed: changes.length, ...changeCounts },
  invariants: {
    noMemberRemoved: true,
    noR2ObjectDeleted: true,
    noPriceRequest: true,
    everyChangeListed: true
  },
  changes
};

const productUniverse = {
  generatedAt: stamp,
  gate: "ELIGIBLE_US_EQUITY",
  derivedFrom: UNIVERSE_FILE.replace(root + "/", ""),
  derivedFromSha256: universeShaBefore,
  version: Master.VERSION,
  today: TODAY,
  method: "PRODUCT_ELIGIBILITY_LAYER",
  provider: "tiingo",
  actualSize: productMembers.length,
  counts: { ELIGIBLE: byStatus.ELIGIBLE, SEPARATE_CLASS: byStatus.SEPARATE_CLASS,
            REVIEW: byStatus.REVIEW, EXCLUDED_NOT_LISTED_HERE: byStatus.EXCLUDED },
  note: "Abgeleitet, nicht gepflegt. Die Mitgliedschaft steht in " +
        "universe-FULL_UNIVERSE.json und bleibt dort vollstaendig. " +
        "Verdachtsfaelle (REVIEW) sind enthalten und markiert.",
  securities: productMembers
};

if (DRY_RUN) {
  console.log("  TROCKENLAUF: nichts geschrieben.");
} else {
  mkdirSync(OUT_DIR, { recursive: true });
  mkdirSync(SCALE_DIR, { recursive: true });
  writeFileSync(join(OUT_DIR, "eligibility.json"), JSON.stringify(eligibility, null, 1));
  writeFileSync(join(OUT_DIR, "eligibility-reconciliation.json"), JSON.stringify(reconciliation, null, 1));
  writeFileSync(join(SCALE_DIR, "universe-ELIGIBLE_US_EQUITY.json"), JSON.stringify(productUniverse, null, 1));
  console.log("  Geschrieben");
  for (const f of [join(OUT_DIR, "eligibility.json"),
                   join(OUT_DIR, "eligibility-reconciliation.json"),
                   join(SCALE_DIR, "universe-ELIGIBLE_US_EQUITY.json")]) {
    console.log(`    ${f.replace(root + "/", "").padEnd(58)} ${(statSync(f).size / 1024).toFixed(0)} KiB`);
  }
}

/* --------------------------------- 6. Die Zusage nachrechnen, nicht behaupten */
const universeShaAfter = sha(readFileSync(UNIVERSE_FILE));
if (universeShaAfter !== universeShaBefore) {
  console.error("\nFEHLER: universe-FULL_UNIVERSE.json wurde veraendert. " +
                "Dieses Skript darf den Bestand nicht anfassen.");
  process.exit(4);
}
console.log(`\n  NICHT-DESTRUKTIV bestaetigt: universe-FULL_UNIVERSE.json unveraendert ` +
            `(sha256 ${universeShaBefore.slice(0, 12)}…)`);
console.log("  R2-Objekte geloescht: 0   Kursabfragen: 0");
