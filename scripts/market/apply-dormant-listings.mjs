#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — apply-dormant-listings.mjs

   Ruhende Notierungen verlassen das Produktuniversum
   (Owner 29.11.2026: "Tote Titel und Pfennigwerte aus dem Universum nehmen").

   DAS PROBLEM
   Der Anbieter schreibt fuer delistete oder uebernommene Titel den letzten
   Schluss fort. Solange der Wertpapierstamm sie ACTIVE fuehrt, gelten sie als
   Stammaktie und stehen mit Seite, Faktorzeile und Rang im Produkt (ADEX:
   270 gleiche Tagesschluesse, ADE Corp, 2006 uebernommen). Dazu Titel, deren
   Kurs unter zehn Cent liegt. Beides meldet DQ-PX-6 seit Oktober, schliesst
   aber nichts aus.

   DIE REGEL (eine Definition: core/listing-staleness.js#dormancy)
     F1  FROZEN_CLOSE  Endlauf >= 30 exakt gleicher Tagesschluesse
     F2  PENNY_PRICE   letzter veroeffentlichter Schluss < 0,10 USD
                       (quant/engines/published-close.js#lastPoint, ADR-002)
     -> EXCLUDED, "DORMANT_LISTING:<Grund>", Regel "DORMANT_LISTING:<Grund>"
   Beleg ist allein die Tagesreihe (quant/data/market/discover-series).
   Kursabfragen: 0.

   WARUM HIER
   Die Eignung ist die einzige Stelle, die fuer ALLE Verbraucher gilt
   (Aktienseiten, Suche, Screener, Ranglisten, Technical, Supertrader lesen
   das Produktuniversum), und security-master-eligibility.yml ist der einzige
   Schreiber samt Folgekette (Vertrag UF). Der Faktorlauf sperrt nur die
   Faktorzeile; Verzeichnis, Technical und Watchlist blieben.

   RUECKKEHR (Entscheidung 29.11.2026, docs/quant/QUANT_FINAL_HANDOVER.md)
   Solange die Reihe im Repo liegt, entscheidet jeder Lauf neu: gilt keine
   der beiden Bedingungen mehr, ist der Titel wieder im Produkt. Nach der
   Umfangsfolge liegt die Reihe privat gesichert in R2 (B2a) und wird nicht
   mehr abgerufen (Abrufumfang = Produktuniversum). Dann traegt Regel F3:
     F3  CARRIED  der vorige Stand fuehrte den Titel als DORMANT_LISTING:*
                  und es gibt keine Reihe -> bleibt EXCLUDED mit seinem Grund.
   Ohne F3 kaeme jeder bereinigte Titel im naechsten Lauf zurueck, wuerde neu
   abgerufen und wieder ausgeschlossen. Zurueck kommt er dann ueber die
   Ausnahmeliste (quant/config/dormant-listings.json#exempt, mit Grund und
   Quelle): der naechste Lauf nimmt ihn wieder auf und der Abruf laeuft
   wieder. Die Ausnahme gilt, bis der Eintrag entfernt wird; danach prueft
   die Regel den Titel wie jeden anderen. Ein Zugang ist in
   diesem System immer ein belegter Schritt (Gate, Deckungsabnahme der
   Fundamentalschicht, Umfangsregression Company Intelligence).

   SCHALTER
   quant/config/dormant-listings.json#enabled. Aus: der Lauf misst und
   berichtet nur, schreibt nichts. Die erste Bereinigung uebersteigt die
   Gate-Grenzen (core/registry/eligibility-gate.json) und braucht eine
   Freigabeliste mit eigenem PR; der PR schaltet ein. --enable schaltet fuer
   einen Probelauf ein (Workflow-Eingabe ruhende_probe).

   SICHERUNG (fail closed)
   Faellt mehr als MAX_SHARE der beurteilten Titel unter die Regel, bricht der
   Lauf ab: das ist kein Markt, das ist ein Anbieter, der fortschreibt.
   Belegte Ticker-Wiederverwendung wird nie umgestuft (wie die anderen Regeln).

   Die Mitgliedschaft (universe-FULL_UNIVERSE.json) bleibt unveraendert; jede
   Aenderung steht mit Beleg in eligibility-reconciliation.json.

   Ausfuehren:
     node scripts/market/apply-dormant-listings.mjs [--eligibility F] [--reconciliation F] [--product-universe F]
       [--series-dir D] [--previous F] [--config F] [--today JJJJ-MM-TT] [--enable] [--dry-run] [--report F]
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadTickerReuseQuarantine } from "./universe-source.mjs";
import { countDecisions } from "./apply-exchange-directory.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Staleness = require(join(root, "core", "listing-staleness.js"));
const PublishedClose = require(join(root, "quant", "engines", "published-close.js"));

export const RULE_VERSION = "dormant-listings-1.0.0";
export const CONFIG_SCHEMA = "dormant-listings-1.0.0";
export const CONFIG_FILE = "quant/config/dormant-listings.json";
export const REASON_PREFIX = "DORMANT_LISTING:";
export const MAX_SHARE = 0.10;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export const isDormantReason = (reason) => String(reason || "").startsWith(REASON_PREFIX);

/** Konfiguration -> { enabled, exempt: Map securityId -> Eintrag }. Fail closed bei jedem Formfehler. */
export function indexConfig(doc) {
  if (doc === null || doc === undefined) return { enabled: false, exempt: new Map() };
  const bad = (m) => { throw new Error("DORMANT_LISTINGS_CONFIG_INVALID: " + m); };
  if (!doc || doc.schemaVersion !== CONFIG_SCHEMA || typeof doc.enabled !== "boolean" || !Array.isArray(doc.exempt)) bad("schemaVersion " + CONFIG_SCHEMA + ", enabled und exempt[] erwartet");
  const exempt = new Map();
  doc.exempt.forEach((r, i) => {
    if (!r || typeof r.securityId !== "string" || !/^ref_/.test(r.securityId)) bad("exempt[" + i + "] securityId");
    if (typeof r.ticker !== "string" || !r.ticker) bad("exempt[" + i + "] ticker");
    if (typeof r.reason !== "string" || r.reason.length < 10) bad("exempt[" + i + "] reason (Begruendung)");
    if (!ISO.test(r.since || "")) bad("exempt[" + i + "] since");
    if (!Array.isArray(r.sources) || !r.sources.length || !r.sources.every((u) => /^https:\/\//.test(u))) bad("exempt[" + i + "] sources");
    if (exempt.has(r.securityId)) bad("exempt doppelt " + r.securityId);
    exempt.set(r.securityId, Object.freeze({ ...r }));
  });
  return { enabled: doc.enabled, exempt };
}

const hasPoints = (series) => !!(series && Array.isArray(series.points) && series.points.length);

function exclude(decision, reason, rule, evidence) {
  return { rule, evidence, next: { ...decision, product_eligibility: "EXCLUDED", product_eligibility_reason: reason,
    evidence_source: String(decision.evidence_source || "") + "+DORMANT_LISTING", review_flags: (decision.review_flags || []).concat([rule]) } };
}

/**
 * Regel F1/F2 - reine Entscheidung je Zeile, testbar ohne Dateien.
 * @param {object} decision  Zeile der Eignung
 * @param {object} series    Tagesreihe (discover-series) oder null
 * @param {string} today     Stichtag fuer den veroeffentlichten Schluss (kein Datum aus der Zukunft)
 * @param {Map} [exempt]     Ausnahmeliste je securityId
 * @returns {null | {next, rule, evidence}}  null = unveraendert
 */
export function judgeDormant(decision, series, today, exempt = null) {
  if (!decision || decision.product_eligibility === "EXCLUDED" || !hasPoints(series)) return null;
  if (exempt && exempt.has(decision.securityId)) return null;
  if (series.grain && series.grain !== "daily") return null;
  /* Pfennigwert nur mit einem Schluss, der den Vertrag der Reihe erfuellt (ADR-002); sonst zaehlt nur der Endlauf. */
  const last = PublishedClose.lastPoint(series, today);
  const d = Staleness.dormancy(series.points, last ? { close: last.close } : { belowClose: 0 });
  if (!d) return null;
  const rule = REASON_PREFIX + d.reason;
  return exclude(decision, rule, rule, { reasons: d.reasons, tailRun: d.run, tailSince: d.since, seriesTo: d.to, lastClose: d.close,
    minRun: d.minRun, belowClose: d.belowClose, previousEligibility: decision.product_eligibility });
}

/**
 * Regel F3 - Fortschreibung ohne Reihe (siehe Kopf). Eine wieder vorhandene Reihe entscheidet neu nach F1/F2.
 * @returns {null | {next, rule, evidence}}
 */
export function judgeDormantCarried(decision, previous, series, exempt = null) {
  if (!decision || decision.product_eligibility === "EXCLUDED" || !previous) return null;
  if (previous.product_eligibility !== "EXCLUDED" || !isDormantReason(previous.product_eligibility_reason)) return null;
  if (hasPoints(series) || (exempt && exempt.has(decision.securityId))) return null;
  return exclude(decision, previous.product_eligibility_reason, REASON_PREFIX + "CARRIED", { previousReason: previous.product_eligibility_reason, seriesRemoved: true });
}

/** Alle Zeilen beurteilen. -> { decisions, changes, judged, skippedReuse, exemptUsed } */
export function applyDormant(decisions, { series, previous = new Map(), today, exempt = new Map(), reuseIds = new Map() }) {
  const changes = [], exemptUsed = new Set();
  let judged = 0, skippedReuse = 0;
  const out = decisions.map((d) => {
    if (d.product_eligibility === "EXCLUDED") return d;
    if (reuseIds.has(d.securityId)) { skippedReuse++; return d; }
    const s = series.get(d.securityId);
    if (hasPoints(s)) judged++;
    if (exempt.has(d.securityId)) { exemptUsed.add(d.securityId); return d; }
    const j = judgeDormant(d, s, today, exempt) || judgeDormantCarried(d, previous.get(d.securityId), s, exempt);
    if (!j) return d;
    changes.push({ securityId: d.securityId, ticker: d.ticker, from: { productEligibility: d.product_eligibility, reason: d.product_eligibility_reason },
      to: { productEligibility: j.next.product_eligibility, reason: j.next.product_eligibility_reason }, rule: j.rule, ruleVersion: RULE_VERSION, evidence: j.evidence });
    return j.next;
  });
  return { decisions: out, changes, judged, skippedReuse, exemptUsed };
}

/** Sicherung: Anteil der frisch beurteilten Abgaenge (F1/F2) an den Titeln mit Reihe. Wirft ueber MAX_SHARE. */
export function assertPlausibleShare(changes, judged, maxShare = MAX_SHARE) {
  const fresh = changes.filter((c) => c.rule !== REASON_PREFIX + "CARRIED").length;
  if (judged > 0 && fresh / judged > maxShare) {
    throw new Error("DORMANT_LISTINGS_IMPLAUSIBLE: " + fresh + " von " + judged + " Titeln mit Reihe waeren ruhend (" + (fresh / judged * 100).toFixed(1) +
      " %, Grenze " + (maxShare * 100) + " %) - schreibt der Anbieter Kurse fort? Nichts geschrieben.");
  }
  return fresh;
}

function main() {
  const argv = process.argv.slice(2);
  const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const SM = join(root, "quant", "data", "market", "security-master");
  const ELIG = arg("--eligibility", join(SM, "eligibility.json"));
  const RECON = arg("--reconciliation", join(SM, "eligibility-reconciliation.json"));
  const PRODUCT = arg("--product-universe", join(root, "quant", "data", "market", "scale", "universe-ELIGIBLE_US_EQUITY.json"));
  const SERIES = arg("--series-dir", join(root, "quant", "data", "market", "discover-series"));
  /* voriger Stand fuer Regel F3: im Workflow die committete Eignung (der Kandidat liegt in RUNNER_TEMP) */
  const PREV = arg("--previous", join(SM, "eligibility.json"));
  const CONFIG = arg("--config", join(root, CONFIG_FILE));
  const TODAY = arg("--today", new Date().toISOString().slice(0, 10));
  const REPORT = arg("--report");
  const cfg = indexConfig(existsSync(CONFIG) ? JSON.parse(readFileSync(CONFIG, "utf8")) : null);
  const active = cfg.enabled || argv.includes("--enable");
  const DRY = argv.includes("--dry-run") || !active;

  const elig = JSON.parse(readFileSync(ELIG, "utf8"));
  const previous = new Map((existsSync(PREV) ? JSON.parse(readFileSync(PREV, "utf8")).decisions || [] : []).map((d) => [d.securityId, d]));
  const series = new Map();
  for (const f of readdirSync(SERIES).filter((n) => /^ref_.*\.json$/.test(n))) {
    try { const s = JSON.parse(readFileSync(join(SERIES, f), "utf8")); if (s && s.securityId && Array.isArray(s.points)) series.set(s.securityId, s); } catch (e) { /* unlesbar: kein Beleg */ }
  }
  const reuse = loadTickerReuseQuarantine(root);
  const before = countDecisions(elig.decisions);
  const r = applyDormant(elig.decisions, { series, previous, today: TODAY, exempt: cfg.exempt, reuseIds: reuse ? reuse.records : new Map() });
  const byRule = {}, byReasons = {};
  for (const c of r.changes) {
    byRule[c.rule] = (byRule[c.rule] || 0) + 1;
    const k = (c.evidence.reasons || ["CARRIED"]).join("+"); byReasons[k] = (byReasons[k] || 0) + 1;
  }
  const after = countDecisions(r.decisions);
  const unusedExempt = [...cfg.exempt.keys()].filter((id) => !r.exemptUsed.has(id));
  console.log(`Ruhende Notierungen (${RULE_VERSION}) · ${active ? "AKTIV" : "nicht aktiv: nur Messung, nichts geschrieben"} · Stichtag ${TODAY}`);
  console.log(`Reihen ${series.size} · beurteilt ${r.judged} · Ausnahmen ${cfg.exempt.size} (ungenutzt: ${unusedExempt.join(", ") || "keine"})`);
  console.log(`Geaendert: ${r.changes.length} ${JSON.stringify(byRule)} · nach Gruenden ${JSON.stringify(byReasons)} (Ticker-Wiederverwendung ausgelassen: ${r.skippedReuse})`);
  console.log("Vorher:", JSON.stringify(before.counts));
  console.log("Nachher:", JSON.stringify(after.counts));
  if (REPORT) writeFileSync(REPORT, JSON.stringify({ ruleVersion: RULE_VERSION, today: TODAY, active, judged: r.judged, changed: r.changes.length, byRule, byReasons,
    countsBefore: before.counts, countsAfter: after.counts, changes: r.changes }, null, 1) + "\n");
  /* Sicherung: eingeschaltet ein Abbruch vor dem Schreiben; in der reinen Messung nur ein Hinweis (sie aendert nichts). */
  try { assertPlausibleShare(r.changes, r.judged); }
  catch (e) { if (active) throw e; console.log("::warning::" + e.message); }
  if (DRY || !r.changes.length) return;

  const at = new Date().toISOString();
  const applied = { at, ruleVersion: RULE_VERSION, stalenessVersion: Staleness.VERSION, today: TODAY, minRun: Staleness.DEFAULTS.dormantMinRun, belowClose: Staleness.DEFAULTS.dormantBelowClose,
                    changed: r.changes.length, byRule, byReasons, judged: r.judged, skippedTickerReuse: r.skippedReuse, exempt: [...r.exemptUsed].sort(), unusedExempt,
                    countsBefore: before.counts, script: "scripts/market/apply-dormant-listings.mjs" };
  Object.assign(elig, { decisions: r.decisions, counts: after.counts, excludedByClass: after.excludedByClass, separateByClass: after.separateByClass, dormantListingsApplied: applied });
  writeFileSync(ELIG, JSON.stringify(elig, null, 1) + "\n");
  const recon = JSON.parse(readFileSync(RECON, "utf8"));
  recon.changes = (recon.changes || []).concat(r.changes.map((c) => ({ ...c, at, historyRetained: true })));
  recon.totals = { ...(recon.totals || {}), changed: recon.changes.length };
  recon.dormantListingsApplied = applied;
  writeFileSync(RECON, JSON.stringify(recon, null, 1) + "\n");
  const product = JSON.parse(readFileSync(PRODUCT, "utf8"));
  const byId = new Map(r.decisions.map((d) => [d.securityId, d]));
  product.securities = product.securities.filter((s) => { const d = byId.get(s.securityId); return !d || d.product_eligibility !== "EXCLUDED"; });
  product.actualSize = product.securities.length;
  product.counts = { ELIGIBLE: after.counts.ELIGIBLE, SEPARATE_CLASS: after.counts.SEPARATE_CLASS, REVIEW: after.counts.REVIEW, EXCLUDED_NOT_LISTED_HERE: after.counts.EXCLUDED };
  writeFileSync(PRODUCT, JSON.stringify(product, null, 1) + "\n");
  console.log(`Produktuniversum: ${product.actualSize} Titel`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { main(); } catch (e) { console.error("ABBRUCH: " + e.message); process.exitCode = 3; }
}
