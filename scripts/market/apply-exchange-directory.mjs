#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — apply-exchange-directory.mjs

   Die WERTPAPIERBEZEICHNUNG der Boerse als Beleg fuer die Gattung.

   DAS PROBLEM
   Der Stamm und die Namensschicht (company-names.json) kennen je Ticker
   nur den Namen des EMITTENTEN: KMPB heisst dort "Kemper Corporation",
   genau wie die Stammaktie KMPR. Die Namensregeln des Klassierers
   (DEBT, ETN, ETF, PREFERRED ...) haben damit nichts zu greifen - eine
   nachrangige Anleihe ("5.875% ... Junior Subordinated Debentures due
   2062") bleibt EQUITY_COMMON/ELIGIBLE. Das ist kein Einzelfall, sondern
   strukturell: jede boersennotierte Schuldverschreibung, jeder ETN und
   jeder ETF ohne Gattungskennzeichen im Ticker faellt durch.

   DER BELEG
   Das Symbolverzeichnis der Boersen (Nasdaq Trader, nasdaqlisted.txt und
   otherlisted.txt; bereits Quelle in tiingo2-refresh.mjs) fuehrt je
   Ticker die Bezeichnung DES PAPIERS ("Oxford Lane Capital Corp. - 5.00%
   Notes due 2027"), eine ETF-Kennung und eine Testpapier-Kennung. US-
   Ticker sind boersenuebergreifend eindeutig; die Zuordnung laeuft
   ueber core/identity.js (ADR-001).

   DIE REGEL (deterministisch, je Klasse festgelegt)
   Derselbe Klassierer (us-security-master.js#classifySecurity), dieselbe
   Eignungsentscheidung (decideProductEligibility) - nur mit dem Beleg,
   der vorher fehlte. Uebernommen wird ein Befund nur, wenn er CLASSIFIED
   ist und die Klassenregel ihn traegt:
     (Standard: DEBT, ETN, PREFERRED, WARRANT/RIGHT/UNIT; ETF nur mit --classes, s. DEFAULT_CLASSES)
     DEBT       Name weist Schuldverschreibung aus (Notes/Debentures due ...)
     ETN        Name weist Exchange Traded Note aus
     ETF        Verzeichnis-Kennung ETF = Y, und der Name belegt keine andere
               Klasse (weist ETF aus, oder bleibt laut Name Stammaktie/Trust)
     PREFERRED  Name weist Vorzug aus UND kein Hinterlegungsschein auf
                Stamm-/Ordinary-Aktien (ITUB, PBR-A: ADR auf Vorzuege sind
                die Hauptnotiz der Gesellschaft, keine Vorzugsanleihe)
     WARRANT / RIGHT / UNIT  nur Bestaetigung eines bestehenden Verdachts
                (REVIEW -> belegt), nie Umstufung einer Stammaktie
   Nicht angewendet (Produktpolicy, nicht Datenfehler; im Bericht gezaehlt):
     ADR, REIT, SPAC, TRUST, CEF (Nasdaq fuehrt BDCs wie ARCC als
     "Closed End Fund"), Umstufungen ZUR Stammaktie.
   Die Form aus dem Tickerkennzeichen (-P-, W, U, R) steht weiter ueber
   dem Namen (dieselbe Vorrangregel wie build-us-eligibility.mjs).

   FEHLENDE ZEILE (LISTING_ABSENT, 05.12.2026)
   Ohne heutige Zeile und ohne Registereintrag gilt die im vorigen Lauf
   belegte Gattung weiter (--previous, Standard: committete eligibility.json),
   statt dass das Papier als EQUITY_COMMON ins Produkt faellt.

   AKTIVITAET
   Eine Entscheidung "UNCONFIRMED:LISTING_INACTIVE", deren Ticker im
   heutigen Verzeichnis als handelbares Papier (kein Testpapier) steht,
   ist belegt aktiv. Sie wird mit active=true und dem bisherigen Namen
   neu beurteilt; die Gattung bleibt (nur die Aktivitaet war falsch).

   Kursabfragen: 0. Die Mitgliedschaft (universe-FULL_UNIVERSE.json)
   bleibt unveraendert; jede Aenderung steht mit Bezeichnung, Quelle und
   Regel in eligibility-reconciliation.json.

   Ausfuehren:
     node scripts/market/apply-exchange-directory.mjs [--dir <ordner>] [--previous <eligibility.json>] [--today JJJJ-MM-TT] [--dry-run]
       --dir: Ordner mit nasdaqlisted.txt und otherlisted.txt; fehlen sie,
              werden sie von nasdaqtrader.com geladen (nicht committet).
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadTickerReuseQuarantine } from "./universe-source.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Master = require(join(root, "quant", "engines", "us-security-master.js"));
const CompanyMaster = require(join(root, "quant", "engines", "company-master.js"));
const Identity = require(join(root, "core", "identity.js"));

export const RULE_VERSION = "exchange-directory-class-1.0.0";
export const SOURCE = "NASDAQ_TRADER_SYMBOL_DIRECTORY";
export const KNOWN_CLASSES = ["DEBT", "ETN", "ETF", "PREFERRED", "WARRANT", "RIGHT", "UNIT"];
/* Standard ohne ETF (Aufruf ohne --classes). Der Eignungs-Workflow ruft seit dem 05.11.2026 mit ETF auf: belegte ETFs
   gehoeren nicht ins Aktien-Produktuniversum (Nachholen 05.11.2026, 131 ETFs; Bereinigung 249). SPY und die anderen
   Benchmarks stehen nicht in der Eignung, sondern im Multi-Asset-Segment, und sind davon nicht betroffen. */
export const DEFAULT_CLASSES = ["DEBT", "ETN", "PREFERRED", "WARRANT", "RIGHT", "UNIT"];
const FORM = ["PREFERRED", "WARRANT", "UNIT", "RIGHT"];
const CONFIRM_ONLY = ["WARRANT", "RIGHT", "UNIT"];
const EXCHANGE = { N: "NYSE", A: "NYSE AMERICAN", P: "NYSE ARCA", Z: "BATS", V: "IEX", M: "NYSE CHICAGO" };

/** Ein Verzeichnis (Pipe-Format) → Zeilen; wirft bei falschem Format (kein stilles Leerergebnis). */
export function parseDirectory(text, source) {
  const lines = String(text).trim().split(/\r?\n/), fields = lines.shift().split("|");
  const symbolField = source === "nasdaqlisted" ? "Symbol" : "ACT Symbol";
  if (!fields.includes(symbolField) || !fields.includes("Security Name")) throw new Error("INVALID_EXCHANGE_DIRECTORY:" + source);
  const rows = [];
  for (const line of lines) {
    if (line.startsWith("File Creation Time:")) continue;
    const cells = line.split("|");
    if (cells.length !== fields.length) throw new Error("INVALID_EXCHANGE_DIRECTORY_ROW:" + source);
    const r = Object.fromEntries(fields.map((f, i) => [f, cells[i]]));
    rows.push({ ticker: r[symbolField].replaceAll(".", "-"), securityName: r["Security Name"], etf: r.ETF === "Y", test: r["Test Issue"] === "Y",
                exchange: source === "nasdaqlisted" ? "NASDAQ" : (EXCHANGE[r.Exchange] || r.Exchange), source });
  }
  return rows;
}
/** Verzeichniszeilen je securityId (Identitaet ueber core/identity.js). */
export function directoryIndex(rows) {
  const m = new Map();
  for (const r of rows) {
    let id; try { id = Identity.securityIdForTicker(r.ticker); } catch (e) { continue; }   // Verzeichnis-Schreibweisen ohne Produktidentitaet (ABR$D)
    m.set(id, r);
  }
  return m;
}

/** Klassenregel: traegt die Bezeichnung die Gattung? (zusaetzlich zum CLASSIFIED-Befund des Klassierers) */
export function classRuleHolds(cls, entry) {
  if (cls === "ETF") return entry.etf === true;
  if (cls === "PREFERRED") return !/\b(AMERICAN DEPOSIT[AO]RY|ADRS?|ADS|GLOBAL DEPOSIT[AO]RY|ORDINARY SHARES?)\b/i.test(entry.securityName);
  return true;
}

/**
 * Reine Entscheidung je Zeile — testbar ohne Dateien.
 * @returns {null | {next, rule}}  null = unveraendert
 */
export function judgeWithDirectory(decision, entry, member, companyName, opts, classes = DEFAULT_CLASSES) {
  if (!entry || entry.test) return null;
  const decide = (c) => Master.decideProductEligibility({ instrumentType: c.instrumentType, classificationStatus: c.classificationStatus,
    policyBucket: c.policyBucket, eligible: c.eligibleUsEquity === true, reason: c.eligibilityReason });
  const row = (name, active) => ({ ticker: decision.ticker, exchange: decision.exchange, assetType: member && member.assetType, name,
    currency: (member && member.currency) || "USD", startDate: decision.start_date || (member && member.startDate), active });
  const active = decision.active_status === "ACTIVE" ? true : decision.active_status === "INACTIVE" ? false : undefined;
  /* 1. Gattung aus der Wertpapierbezeichnung */
  let c = Master.classifySecurity(row(entry.securityName, active === false ? true : active), opts);
  /* ETF-Kennung der Boerse als eigener Beleg: Fonds, deren Bezeichnung "ETF" nicht nennt ("ProShares Ultra COIN",
     "VanEck Bitcoin Trust", "Common Shares of Beneficial Interest"), fuehrt das Verzeichnis mit ETF = Y. Gilt nur, wenn
     der Name keine andere Klasse belegt (bleibt Stammaktie oder Trust laut Name) - ein ETN oder eine Anleihe bleibt das. */
  if (classes.includes("ETF") && entry.etf === true && (c.instrumentType === "EQUITY_COMMON" || c.instrumentType === "TRUST")) {
    c = { ...c, instrumentType: "ETF", classificationStatus: "CLASSIFIED", classificationConfidence: "HIGH", policyBucket: undefined,
      eligibleUsEquity: false, eligibilityReason: "EXCHANGE_DIRECTORY_ETF_FLAG" };
  }
  const from = decision.instrument_type;
  const typeOk = c.classificationStatus === "CLASSIFIED" && classes.includes(c.instrumentType) && classRuleHolds(c.instrumentType, entry);
  const confirm = typeOk && c.instrumentType === from && decision.product_eligibility === "REVIEW";   // Verdacht → belegt
  const change = typeOk && c.instrumentType !== from && !FORM.includes(from) && !CONFIRM_ONLY.includes(c.instrumentType);
  if (change || confirm) {
    const d = decide(c);
    return { rule: "DIRECTORY_NAME:" + c.instrumentType + (confirm ? ":CONFIRMED" : ""), next: { ...decision, instrument_type: c.instrumentType, classification_status: c.classificationStatus,
      classification_confidence: c.classificationConfidence, active_status: "ACTIVE", product_eligibility: d.status, product_eligibility_reason: d.reason,
      evidence_source: String(decision.evidence_source || "") + "+EXCHANGE_DIRECTORY",
      review_flags: (decision.review_flags || []).filter((f) => f !== "NAME_MISSING_ADR_REIT_SPAC_UNVERIFIED").concat(["EXCHANGE_DIRECTORY_RECLASSIFIED:" + from]) } };
  }
  /* 2. Aktivitaet: im heutigen Verzeichnis gelistet → aktiv; Gattung bleibt */
  if (decision.product_eligibility_reason === "UNCONFIRMED:LISTING_INACTIVE") {
    const a = Master.classifySecurity(row(companyName || entry.securityName, true), opts);
    if (a.instrumentType !== from) return null;
    const d = decide(a);
    if (d.status === decision.product_eligibility) return null;
    return { rule: "DIRECTORY_LISTED:ACTIVE", next: { ...decision, active_status: "ACTIVE", classification_status: a.classificationStatus, classification_confidence: a.classificationConfidence,
      product_eligibility: d.status, product_eligibility_reason: d.reason, evidence_source: String(decision.evidence_source || "") + "+EXCHANGE_DIRECTORY",
      review_flags: (decision.review_flags || []).concat(["EXCHANGE_DIRECTORY_LISTED_ACTIVE"]) } };
  }
  return null;
}

/* Belegte Nicht-Aktien (quant/config/confirmed-non-equity.json, Steuerung 19.11.2026): Endet die Notierung eines belegten ETF,
   verschwindet seine Verzeichniszeile, und der Stamm fuehrt ihn ohne Namen als EQUITY_COMMON (MEMY, 17.11.). Das Register haelt
   den Beleg fest; es greift nur ohne heutige Verzeichniszeile (die entscheidet wie bisher) und nur je securityId. */
export const REGISTER_SOURCE = "CONFIRMED_NON_EQUITY_REGISTER";
export function loadConfirmedNonEquity(root) {
  const f = join(root, "quant", "config", "confirmed-non-equity.json");
  if (!existsSync(f)) return new Map();
  const doc = JSON.parse(readFileSync(f, "utf8"));
  const out = new Map();
  for (const r of doc.records || []) {
    if (!r.securityId || !r.instrumentType || !r.evidence || !r.approval) throw new Error("CONFIRMED_NON_EQUITY_RECORD_INCOMPLETE:" + (r.ticker || "?"));
    out.set(r.securityId, r);
  }
  return out;
}
export function judgeWithRegister(decision, rec) {
  if (!rec || decision.product_eligibility === "EXCLUDED") return null;
  if (rec.ticker && rec.ticker !== decision.ticker) return null;            // Schluessel securityId, Ticker als Gegenprobe
  const d = Master.decideProductEligibility({ instrumentType: rec.instrumentType, classificationStatus: "CLASSIFIED" });
  if (d.status !== "EXCLUDED") return null;
  return { rule: "REGISTER:" + rec.instrumentType, next: { ...decision, instrument_type: rec.instrumentType, classification_status: "CLASSIFIED",
    classification_confidence: "HIGH", product_eligibility: d.status, product_eligibility_reason: d.reason,
    evidence_source: String(decision.evidence_source || "") + "+" + REGISTER_SOURCE,
    review_flags: (decision.review_flags || []).filter((f) => f !== "NAME_MISSING_ADR_REIT_SPAC_UNVERIFIED").concat(["CONFIRMED_NON_EQUITY_REGISTER:" + decision.instrument_type]) } };
}

/* Fehlende Verzeichniszeile (LISTING_ABSENT, Steuerung 05.12.2026): Verschwindet die Zeile eines Papiers, dessen Gattung im
   vorigen Eignungslauf belegt war (Verzeichnis, Register oder schon fortgeschrieben), fuehrt der Stamm es ohne Namen als
   EQUITY_COMMON (oder TRUST), und es rutschte als Stammaktie ins Produkt (OXLCZ 05.12., MEMY 17.11.). Ohne heutige Zeile
   und ohne Registereintrag gilt die zuletzt belegte Gattung weiter; die Eignung entscheidet dieselbe Funktion
   (decideProductEligibility). Eine heutige Zeile entscheidet immer selbst (auch bei Ticker-Wiederverwendung). */
export const ABSENT_SOURCE = "LISTING_ABSENT";
const ABSENT_FROM = ["EQUITY_COMMON", "TRUST"];
const BELEGT = /EXCHANGE_DIRECTORY|CONFIRMED_NON_EQUITY_REGISTER|LISTING_ABSENT/;
export function judgeListingAbsent(decision, previous) {
  if (!decision || !previous || previous.ticker !== decision.ticker) return null;
  if (!ABSENT_FROM.includes(decision.instrument_type) || !KNOWN_CLASSES.includes(previous.instrument_type)) return null;
  if (previous.instrument_type === decision.instrument_type || !BELEGT.test(String(previous.evidence_source || ""))) return null;
  const d = Master.decideProductEligibility({ instrumentType: previous.instrument_type, classificationStatus: "CLASSIFIED" });
  return { rule: "LISTING_ABSENT:" + previous.instrument_type, next: { ...decision, instrument_type: previous.instrument_type, classification_status: "CLASSIFIED",
    classification_confidence: previous.classification_confidence || "HIGH", product_eligibility: d.status, product_eligibility_reason: d.reason,
    evidence_source: String(decision.evidence_source || "") + "+" + ABSENT_SOURCE,
    review_flags: (decision.review_flags || []).filter((f) => f !== "NAME_MISSING_ADR_REIT_SPAC_UNVERIFIED").concat(["LISTING_ABSENT:" + decision.instrument_type]) } };
}

/* Ticker-Wiederverwendung mit SEC-Beleg (Steuerung 06.12.2026, ADR-001 A1). Die Verzeichniszeile beschreibt das HEUTIGE
   Papier unter dem Kuerzel. Endete die Notierung des Emittenten dieser securityId laut SEC-Delisting-Register
   (quant/config/security-master-delisting-evidence.json, dasselbe Register wie der Stamm) vor heute, und nennt die
   Bezeichnung der Zeile diesen Emittenten nicht, ist die Zeile ein anderes Papier (ANSS: Ansys, Form 25 vom 17.07.2025;
   heute "Leverage Shares 1X Short Anthropic Daily ETF"). Dann wird nichts aus der Zeile uebernommen: die securityId bleibt
   beim alten Emittenten, dessen Notierung belegt beendet ist -> EXCLUDED CONFIRMED_LISTING_ENDED:TICKER_REUSED. Ein
   Boersenwechsel desselben Emittenten (Form 25, Name bleibt) loest die Regel nicht aus. */
export const REUSE_SOURCE = "SEC_DELISTING_REGISTER";
const NAME_NOISE = new Set(["THE", "INC", "INCORPORATED", "CORP", "CORPORATION", "CO", "COMPANY", "LTD", "LIMITED", "PLC", "LLC", "LP",
  "HOLDINGS", "HOLDING", "GROUP", "SA", "NV", "AG", "SE", "TRUST", "FUND", "ETF", "CLASS", "COMMON", "STOCK", "SHARES", "ORDINARY"]);
/** Erstes kennzeichnendes Wort eines Emittentennamens ("ANSYS INC" -> "ANSYS"); null ohne belastbares Wort. */
export function issuerToken(name) {
  const w = String(name || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter((x) => x.length >= 3 && !NAME_NOISE.has(x));
  return w[0] || null;
}
export function loadDelistedListings(root) {
  const f = join(root, "quant", "config", "security-master-delisting-evidence.json");
  if (!existsSync(f)) return new Map();
  const m = new Map();
  for (const r of JSON.parse(readFileSync(f, "utf8")).records || []) {
    if (!r || !r.securityId || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.effectiveDate || ""))) continue;
    m.set(r.securityId, r);
  }
  return m;
}
export function judgeTickerReuse(decision, entry, delisting, companyName, today) {
  if (!decision || !entry || entry.test || !delisting || delisting.securityId !== decision.securityId) return null;
  if (!(delisting.effectiveDate < today)) return null;
  if (decision.start_date && decision.start_date > delisting.effectiveDate) return null;   // spaeteres Listing: nicht das beendete
  const tokens = [issuerToken(delisting.issuer), issuerToken(companyName)].filter(Boolean);
  if (!tokens.length) return null;                                                           // ohne Emittentennamen kein Beleg
  const paper = " " + String(entry.securityName || "").toUpperCase().replace(/[^A-Z0-9 ]/g, " ") + " ";
  if (tokens.some((t) => paper.includes(" " + t + " "))) return null;                        // derselbe Emittent (Boersenwechsel)
  return { rule: "TICKER_REUSED:SEC_DELISTING", next: { ...decision, active_status: "INACTIVE", product_eligibility: "EXCLUDED",
    product_eligibility_reason: "CONFIRMED_LISTING_ENDED:TICKER_REUSED", evidence_source: String(decision.evidence_source || "") + "+" + REUSE_SOURCE,
    review_flags: (decision.review_flags || []).concat(["TICKER_REUSED:DIRECTORY_" + (entry.etf ? "ETF" : "OTHER_PAPER")]) } };
}

/** Zaehler aus den Entscheidungen (nicht fortgeschrieben) — wie apply-name-layer-class.mjs. */
export function countDecisions(decisions) {
  const counts = { universeMembers: decisions.length, ELIGIBLE: 0, SEPARATE_CLASS: 0, EXCLUDED: 0, REVIEW: 0 }, excludedByClass = {}, separateByClass = {};
  for (const d of decisions) {
    counts[d.product_eligibility]++;
    if (d.product_eligibility === "EXCLUDED") excludedByClass[d.instrument_type] = (excludedByClass[d.instrument_type] || 0) + 1;
    if (d.product_eligibility === "SEPARATE_CLASS") separateByClass[d.instrument_type] = (separateByClass[d.instrument_type] || 0) + 1;
  }
  counts.productUniverse = counts.ELIGIBLE + counts.SEPARATE_CLASS + counts.REVIEW;
  return { counts, excludedByClass, separateByClass };
}

async function loadDirectory(dir) {
  const rows = [];
  for (const name of ["nasdaqlisted", "otherlisted"]) {
    const f = join(dir, name + ".txt");
    if (!existsSync(f)) {
      const r = await fetch("https://www.nasdaqtrader.com/dynamic/SymDir/" + name + ".txt", { signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error("EXCHANGE_DIRECTORY_HTTP_" + r.status);
      mkdirSync(dir, { recursive: true }); writeFileSync(f, await r.text());
    }
    const text = readFileSync(f, "utf8");
    rows.push(...parseDirectory(text, name));
    const m = text.match(/File Creation Time:\s*(\d{2})(\d{2})(\d{4})/), stamp = m ? m[3] + "-" + m[1] + "-" + m[2] : null;   // MMTTJJJJhh:mm
    loadDirectory.asOf = loadDirectory.asOf || stamp || null;
  }
  return rows;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const DRY = argv.includes("--dry-run");
  const SM = join(root, "quant", "data", "market", "security-master");
  const ELIG = arg("--eligibility", join(SM, "eligibility.json"));
  const RECON = arg("--reconciliation", join(SM, "eligibility-reconciliation.json"));
  const PRODUCT = arg("--product-universe", join(root, "quant", "data", "market", "scale", "universe-ELIGIBLE_US_EQUITY.json"));
  const FULL = join(root, "quant", "data", "market", "scale", "universe-FULL_UNIVERSE.json");
  const NAMES = join(SM, "company-names.json");
  const DIR = arg("--dir", join(root, ".market-cache", "exchange-directory"));
  const today = arg("--today", new Date().toISOString().slice(0, 10));
  const classes = String(arg("--classes", DEFAULT_CLASSES.join(","))).split(",").map((x) => x.trim()).filter(Boolean);
  for (const k of classes) if (!KNOWN_CLASSES.includes(k)) { console.error("unbekannte Klasse " + k); process.exit(2); }

  const rows = await loadDirectory(DIR), byId = directoryIndex(rows);
  const elig = JSON.parse(readFileSync(ELIG, "utf8")), full = JSON.parse(readFileSync(FULL, "utf8"));
  const names = existsSync(NAMES) ? new Map((JSON.parse(readFileSync(NAMES, "utf8")).rows || []).filter((r) => r.companyName).map((r) => [r.securityId, r.companyName])) : new Map();
  const memberOf = new Map((full.securities || []).map((s) => [s.securityId, s]));
  const opts = { today, listedRoots: Master.collectListedRoots(full.securities || []) };
  const changes = [], before = countDecisions(elig.decisions);
  /* Belegte Ticker-Wiederverwendung (quant/config/ticker-reuse-quarantine.json): die Verzeichniszeile beschreibt das HEUTIGE
     Papier unter dem Kuerzel (oft ein ETF), die securityId die alte Aktie. Kein Umstufen ueber das Verzeichnis - dieselbe
     Regel wie build-us-eligibility.mjs withName(); die Titel bleiben markiert (identityStatus). */
  const reuse = loadTickerReuseQuarantine(root);
  const reuseIds = reuse ? reuse.records : new Map();
  const belegt = loadConfirmedNonEquity(root);
  const PREV = arg("--previous", join(SM, "eligibility.json"));
  const previous = new Map((existsSync(PREV) ? JSON.parse(readFileSync(PREV, "utf8")).decisions || [] : []).map((d) => [d.securityId, d]));
  const delisted = loadDelistedListings(root);
  let matched = 0, skippedReuse = 0;
  elig.decisions = elig.decisions.map((d) => {
    if (reuseIds.has(d.securityId)) { skippedReuse++; return d; }
    const e = byId.get(d.securityId); if (e) matched++;
    const reused = e && judgeTickerReuse(d, e, delisted.get(d.securityId), names.get(d.securityId), today);
    if (reused) {
      const r = delisted.get(d.securityId);
      skippedReuse++;
      changes.push({ securityId: d.securityId, ticker: d.ticker, from: { instrumentType: d.instrument_type, productEligibility: d.product_eligibility, activeStatus: d.active_status },
        to: { instrumentType: reused.next.instrument_type, productEligibility: reused.next.product_eligibility, activeStatus: reused.next.active_status },
        source: REUSE_SOURCE, evidence: { cik: r.cik || null, issuer: r.issuer || null, form: r.form || null, accession: r.accession || null, effectiveDate: r.effectiveDate,
          directorySecurityName: e.securityName, directoryEtfFlag: e.etf, directoryAsOf: loadDirectory.asOf || null },
        rule: reused.rule, ruleVersion: RULE_VERSION, classifier: Master.VERSION });
      return reused.next;
    }
    /* Register (quant/config/confirmed-non-equity.json): greift, wenn das Verzeichnis keine Zeile fuehrt ODER seine heutige
       Zeile nichts einstuft (Name ohne Klassenbeleg, z. B. "Tennessee Valley Authority" fuer TVA-Anleihen, 22.11.2026).
       Eine Zeile, die selbst eine Klasse belegt, entscheidet wie bisher. */
    const jRow = e ? judgeWithDirectory(d, e, memberOf.get(d.securityId), names.get(d.securityId), opts, classes) : null;
    const reg = !jRow && judgeWithRegister(d, belegt.get(d.securityId));
    if (reg) {
      changes.push({ securityId: d.securityId, ticker: d.ticker, from: { instrumentType: d.instrument_type, productEligibility: d.product_eligibility, activeStatus: d.active_status },
        to: { instrumentType: reg.next.instrument_type, productEligibility: reg.next.product_eligibility, activeStatus: reg.next.active_status },
        source: REGISTER_SOURCE, evidence: belegt.get(d.securityId).evidence, approval: belegt.get(d.securityId).approval, rule: reg.rule, ruleVersion: RULE_VERSION, classifier: Master.VERSION });
      return reg.next;
    }
    const absent = !e && !belegt.has(d.securityId) && judgeListingAbsent(d, previous.get(d.securityId));
    if (absent) {
      const p = previous.get(d.securityId);
      changes.push({ securityId: d.securityId, ticker: d.ticker, from: { instrumentType: d.instrument_type, productEligibility: d.product_eligibility, activeStatus: d.active_status },
        to: { instrumentType: absent.next.instrument_type, productEligibility: absent.next.product_eligibility, activeStatus: absent.next.active_status },
        source: ABSENT_SOURCE, evidence: { previousInstrumentType: p.instrument_type, previousEvidenceSource: p.evidence_source, previousReason: p.product_eligibility_reason },
        rule: absent.rule, ruleVersion: RULE_VERSION, classifier: Master.VERSION });
      return absent.next;
    }
    const j = jRow;
    if (!j) return d;
    changes.push({ securityId: d.securityId, ticker: d.ticker, from: { instrumentType: d.instrument_type, productEligibility: d.product_eligibility, activeStatus: d.active_status },
      to: { instrumentType: j.next.instrument_type, productEligibility: j.next.product_eligibility, activeStatus: j.next.active_status },
      securityName: e.securityName, directoryExchange: e.exchange, etfFlag: e.etf, source: SOURCE, directoryAsOf: loadDirectory.asOf || null, rule: j.rule, ruleVersion: RULE_VERSION, classifier: Master.VERSION });
    return j.next;
  });
  const after = countDecisions(elig.decisions);
  const byRule = {};
  for (const c of changes) { const k = c.from.instrumentType + "/" + c.from.productEligibility + " -> " + c.to.instrumentType + "/" + c.to.productEligibility; byRule[k] = (byRule[k] || 0) + 1; }
  console.log(`Verzeichnis: ${rows.length} Zeilen (Stand ${loadDirectory.asOf || "?"}), ${matched} von ${elig.decisions.length} Entscheidungen zugeordnet`);
  console.log(`Geaendert: ${changes.length} (Ticker-Wiederverwendung ausgelassen: ${skippedReuse})`);
  for (const [k, n] of Object.entries(byRule).sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${k}`);
  console.log("Vorher:", JSON.stringify(before.counts));
  console.log("Nachher:", JSON.stringify(after.counts));
  if (DRY || !changes.length) return;

  const at = new Date().toISOString();
  const applied = { at, ruleVersion: RULE_VERSION, source: SOURCE, directoryAsOf: loadDirectory.asOf || null, classes, changed: changes.length, skippedTickerReuse: skippedReuse, byTransition: byRule,
                    countsBefore: before.counts, script: "scripts/market/apply-exchange-directory.mjs" };
  Object.assign(elig, { counts: after.counts, excludedByClass: after.excludedByClass, separateByClass: after.separateByClass, exchangeDirectoryApplied: applied });
  writeFileSync(ELIG, JSON.stringify(elig, null, 1) + "\n");

  const recon = JSON.parse(readFileSync(RECON, "utf8"));
  recon.changes = (recon.changes || []).concat(changes.map((c) => ({ ...c, at })));
  recon.totals = { ...(recon.totals || {}), changed: recon.changes.length };
  recon.exchangeDirectoryApplied = applied;
  writeFileSync(RECON, JSON.stringify(recon, null, 1) + "\n");

  const product = JSON.parse(readFileSync(PRODUCT, "utf8"));
  const byIdD = new Map(elig.decisions.map((d) => [d.securityId, d]));
  product.securities = product.securities.filter((s) => { const d = byIdD.get(s.securityId); return !d || d.product_eligibility !== "EXCLUDED"; })
    .map((s) => { const d = byIdD.get(s.securityId); return d ? { ...s, instrumentType: CompanyMaster.SECURITY_CLASS_TO_TYPE[d.instrument_type] || s.instrumentType, productEligibility: d.product_eligibility } : s; });
  product.actualSize = product.securities.length;
  product.counts = { ELIGIBLE: after.counts.ELIGIBLE, SEPARATE_CLASS: after.counts.SEPARATE_CLASS, REVIEW: after.counts.REVIEW, EXCLUDED_NOT_LISTED_HERE: after.counts.EXCLUDED };
  writeFileSync(PRODUCT, JSON.stringify(product, null, 1) + "\n");
  console.log(`Produktuniversum: ${product.actualSize} Titel`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
