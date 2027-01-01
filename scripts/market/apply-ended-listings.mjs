#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — apply-ended-listings.mjs

   Beendete Notierungen verlassen das Produktuniversum (Steuerung 17.11.2026).

   DAS PROBLEM
   Ein Titel, den der Wertpapierstamm INACTIVE fuehrt, bekommt in der
   Eignung REVIEW ("UNCONFIRMED:LISTING_INACTIVE") und bleibt damit im
   Produktuniversum (#1822: Verdacht ohne Beleg bleibt). Tiingo schrieb fuer
   viele dieser Titel den letzten Schluss monatelang fort; seit dem 06.11.2026
   liefert es fuer 222 von ihnen nichts mehr. Sie stehen weiter im Universum,
   tragen aber weder Kurs noch Faktorwert (Faktordeckung 94 %).

   DER BELEG (beides noetig, Kursabfragen: 0)
   A  Stamm INACTIVE (keine ACTIVE-Zeile, core/listing-staleness.js#masterIndex; die Entscheidung fuehrt
      active_status INACTIVE - REVIEW "LISTING_INACTIVE" ebenso wie inaktive SPACs und Vorzuege in SEPARATE_CLASS)
      UND die Tagesreihe ist zu Ende: ihre letzte Bar liegt mehr als MAX_LAG
      Sitzungen hinter der neuesten Sitzung DES DATENBESTANDS (nicht der Uhr -
      faellt der Kursabruf aus, bleibt jeder Titel unberuehrt).
      -> EXCLUDED, "CONFIRMED_LISTING_ENDED:MASTER_INACTIVE"
      Eine laufende Reihe (Ticker-Wiederverwendung, MASTER_INACTIVE_SERIES_CURRENT)
      bleibt REVIEW. Ohne Reihe kein Beleg: bleibt REVIEW.
   B  Ein Eintrag im quellengebundenen Register quant/config/listing-ended-evidence.json
      (Uebernahme mit Stichtag, Kaeufer, Quelle) UND die Reihe endet spaetestens
      GRACE_DAYS nach dem Stichtag und ist zu Ende wie unter A.
      -> EXCLUDED, "CONFIRMED_LISTING_ENDED:" + event
   Belegte Ticker-Wiederverwendung (quant/config/ticker-reuse-quarantine.json)
   wird nie umgestuft - dieselbe Regel wie apply-exchange-directory.mjs.

   Die Mitgliedschaft (universe-FULL_UNIVERSE.json) bleibt unveraendert; jede
   Aenderung steht mit Beleg und Regel in eligibility-reconciliation.json.
   Ueber die Grenzen je Lauf (core/registry/eligibility-gate.json) geht es nur
   mit Freigabeliste und eigenem PR (security-master-eligibility.yml, approved_catchup).

   Ausfuehren:
     node scripts/market/apply-ended-listings.mjs [--eligibility F] [--reconciliation F] [--product-universe F]
       [--series-dir D] [--master F] [--evidence F] [--dry-run]
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadTickerReuseQuarantine } from "./universe-source.mjs";
import { countDecisions } from "./apply-exchange-directory.mjs";
import { loadSuccessions } from "./lib/ticker-succession-bars.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Staleness = require(join(root, "core", "listing-staleness.js"));
const TS = require(join(root, "quant", "engines", "realtime", "trading-session.js"));

export const RULE_VERSION = "ended-listings-1.0.0";
export const EVIDENCE_SCHEMA = "listing-ended-evidence-1.0.0";
export const MAX_LAG = 2;
export const GRACE_DAYS = 7;
/** Mindestlaenge des konstanten Endlaufs, ab der Regel B ihn als Anbieter-Fortschreibung liest (28.12.2026). */
export const FORWARD_FILL_MIN_RUN = 3;
/* Regel B: ACQUISITION; DELISTED (24.11.2026, Liquidation/Boersenabgang mit Form 25) nur mit sec.gov-Beleg;
   SUCCESSOR_ISSUER (Steuerung 19.12.2026, VBNK -> VRSA): ein Nachfolge-Emittent mit NEUER CIK ersetzt die Klasse per 8-K12B
   (Rule 12g-3). Eng gefasst: nur Formular 8-K12B auf sec.gov, ausdruecklicher Tausch der alten Klasse (replacesClass: true,
   exchangeRatio), Nachfolger-CIK und -Kuerzel und ein woertliches Zitat. Keine Verkettung der Historie (ADR-009 verlangt die
   gleiche CIK): der Nachfolger beginnt mit eigener Reihe und kommt ueber die Freigabeliste ins Produkt. */
const EVENTS = ["ACQUISITION", "DELISTED", "SUCCESSOR_ISSUER"];
/* Regel E (Steuerung 23.11.2026): Ereignisse fuer Titel OHNE eigene Reihe. Nur mit SEC-Beleg (sources auf sec.gov) und
   noSeries: true im Eintrag; wirkt nur ueber die Freigabeliste (Gate --approved), nie fuer einen Titel mit Reihe. */
export const EVENTS_NO_SERIES = Object.freeze(["TICKER_CHANGE", "DELISTED"]);
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function addDays(date, n) { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

/** Register -> Map securityId -> Eintrag. Fail closed bei jedem Formfehler. */
export function indexEvidence(doc) {
  const by = new Map();
  if (doc === null || doc === undefined) return by;
  if (!doc || doc.schemaVersion !== EVIDENCE_SCHEMA || !Array.isArray(doc.records)) throw new Error("LISTING_ENDED_EVIDENCE_INVALID: schemaVersion " + EVIDENCE_SCHEMA + " mit records[] erwartet");
  doc.records.forEach((r, i) => {
    const bad = (m) => { throw new Error("LISTING_ENDED_EVIDENCE_INVALID: records[" + i + "] " + m); };
    if (!r || typeof r.securityId !== "string" || !/^ref_/.test(r.securityId)) bad("securityId");
    if (typeof r.ticker !== "string" || !r.ticker) bad("ticker");
    const noSeries = r.noSeries === true;
    if (!noSeries && r.event === "TICKER_CHANGE") bad("Regel E verlangt noSeries: true und einen sec.gov-Beleg");
    if (noSeries ? !EVENTS_NO_SERIES.includes(r.event) : !EVENTS.includes(r.event)) bad("event " + r.event);
    if (r.event === "DELISTED" && !(r.sources || []).some((u) => /^https:\/\/www\.sec\.gov\//.test(u))) bad("DELISTED verlangt einen sec.gov-Beleg");
    if (r.event === "SUCCESSOR_ISSUER") {
      const n = r.successor || {};
      if (!(r.sources || []).some((u) => /^https:\/\/www\.sec\.gov\//.test(u))) bad("SUCCESSOR_ISSUER verlangt einen sec.gov-Beleg");
      if (n.form !== "8-K12B" || !/^\d{10}-\d{2}-\d{6}$/.test(String(n.accession || ""))) bad("SUCCESSOR_ISSUER verlangt form 8-K12B mit accession");
      if (n.replacesClass !== true || !/^\d+(\.\d+)?:\d+(\.\d+)?$/.test(String(n.exchangeRatio || ""))) bad("SUCCESSOR_ISSUER verlangt replacesClass: true und exchangeRatio");
      if (!/^\d{10}$/.test(String(n.cik || "")) || typeof n.ticker !== "string" || !n.ticker || typeof n.quote !== "string" || n.quote.length < 20) bad("SUCCESSOR_ISSUER verlangt cik, ticker und quote des Nachfolgers");
    }
    if (noSeries && !(r.sources || []).some((u) => /^https:\/\/www\.sec\.gov\//.test(u))) bad("Regel E verlangt noSeries: true und einen sec.gov-Beleg");
    if (!ISO.test(r.effectiveDate || "")) bad("effectiveDate");
    if (typeof r.counterparty !== "string" || !r.counterparty) bad("counterparty");
    if (!Array.isArray(r.sources) || !r.sources.length || !r.sources.every((u) => /^https:\/\//.test(u))) bad("sources");
    if (by.has(r.securityId)) bad("doppelt " + r.securityId);
    by.set(r.securityId, Object.freeze({ ...r }));
  });
  return by;
}

/** Sitzungsabstand ueber den Handelskalender. */
export function lagFn(calendar) {
  return (date, ref) => {
    if (!date || !ref) return null;
    if (date >= ref) return 0;
    let d = date, n = 0;
    while (d < ref && n < 400) { d = TS.nextTradingDay(d, { calendar }); if (!d) return null; n++; }
    return n;
  };
}

/**
 * Reine Entscheidung je Zeile - testbar ohne Dateien.
 * @returns {null | {next, rule, evidence}}  null = unveraendert
 */
export function judgeEnded(decision, series, state, evidence, ref, lag) {
  if (!decision || decision.product_eligibility === "EXCLUDED") return null;
  const t = series ? Staleness.tailRun(series.points) : null;
  if (!t) return null;
  // Anbieter-Fortschreibung (Quant 28.12.2026, MKTX/IRDM): Nach dem Abgang schreibt der Anbieter den letzten Schluss
  // unveraendert fort, die Reihe "laeuft" also bis heute. Mit Registereintrag (Regel B) gilt als Ende der Beginn dieses
  // konstanten Endlaufs, wenn er spaetestens effectiveDate + GRACE_DAYS beginnt und mindestens FORWARD_FILL_MIN_RUN
  // Punkte lang ist (Handover 11.11.2026: ein konstanter fortgeschriebener Kurs nach dem Ende ist kein Handel).
  const fwd = !!(evidence && !evidence.noSeries && EVENTS.includes(evidence.event) && ISO.test(evidence.effectiveDate || "")
    && t.run >= FORWARD_FILL_MIN_RUN && t.since <= addDays(evidence.effectiveDate, GRACE_DAYS) && t.to > evidence.effectiveDate);
  const end = fwd ? t.since : t.to;
  const behind = lag(end, ref);
  if (!fwd && (behind === null || behind <= MAX_LAG)) return null;
  const base = { seriesTo: t.to, sessionsBehind: behind, referenceSession: ref, tailRun: t.run, tailSince: t.since, ...(fwd ? { providerForwardFill: true } : {}) };
  const exclude = (reason, rule, ev) => ({ rule, evidence: { ...base, ...ev }, next: { ...decision, product_eligibility: "EXCLUDED", product_eligibility_reason: reason,
    evidence_source: String(decision.evidence_source || "") + "+ENDED_LISTING", review_flags: (decision.review_flags || []).concat([rule]) } });
  if (decision.active_status === "INACTIVE" && state && !state.active) {
    return exclude("CONFIRMED_LISTING_ENDED:MASTER_INACTIVE", "ENDED_LISTING:MASTER_INACTIVE", { master: state.status, masterEnd: state.maxEnd });
  }
  if (evidence && !evidence.noSeries && EVENTS.includes(evidence.event) && end <= addDays(evidence.effectiveDate, GRACE_DAYS)) {
    return exclude("CONFIRMED_LISTING_ENDED:" + evidence.event, "ENDED_LISTING:" + evidence.event,
      { event: evidence.event, effectiveDate: evidence.effectiveDate, counterparty: evidence.counterparty, sources: evidence.sources,
        ...(evidence.successor ? { successor: evidence.successor } : {}) });
  }
  return null;
}

/**
 * Regel E (Steuerung 23.11.2026): beendete Notierung OHNE eigene Reihe (z. B. JAB, SPAC-Kuerzel nach Umfirmierung).
 * Regel A/B brauchen das Ende der Reihe als Beleg; ein Titel, der nie eine Reihe hatte, blieb dadurch im Produkt.
 * Greift nur, wenn es keine Reihe gibt, Eignung und Stamm INACTIVE sind und das Register einen Eintrag mit einem
 * Ereignis aus EVENTS_NO_SERIES fuehrt (sec.gov-Beleg, noSeries: true). Der Abgang braucht wie jeder andere die Freigabeliste.
 * @returns {null | {next, rule, evidence}}
 */
export function judgeEndedNoSeries(decision, series, state, evidence) {
  if (!decision || decision.product_eligibility === "EXCLUDED" || !evidence || evidence.noSeries !== true || !EVENTS_NO_SERIES.includes(evidence.event)) return null;
  if (series && Array.isArray(series.points) && series.points.length) return null;
  if (decision.active_status !== "INACTIVE" || !state || state.active) return null;
  const reason = "CONFIRMED_LISTING_ENDED:" + evidence.event, rule = "ENDED_LISTING:NO_SERIES";
  return { rule, evidence: { event: evidence.event, effectiveDate: evidence.effectiveDate, counterparty: evidence.counterparty, sources: evidence.sources, master: state.status, seriesRemoved: false },
    next: { ...decision, product_eligibility: "EXCLUDED", product_eligibility_reason: reason,
      evidence_source: String(decision.evidence_source || "") + "+ENDED_LISTING", review_flags: (decision.review_flags || []).concat([rule]) } };
}

/**
 * Regel C (22.11.2026): Fortschreibung. Nach der Bereinigung entfernt die Umfangsfolge die Kursreihen der beendeten
 * Notierungen (privat gesichert, B2a). Ohne Reihe fehlte Regel A/B der Beleg "Reihe zu Ende", und der Titel kaeme
 * beim naechsten Lauf zurueck. Ein Titel bleibt deshalb EXCLUDED mit seinem bisherigen Grund, wenn
 *   - der VORIGE Stand ihn als CONFIRMED_LISTING_ENDED:* fuehrte,
 *   - es keine Reihe gibt (eine wieder auftauchende Reihe - Neuvergabe des Kuerzels - entscheidet neu nach A/B),
 *   - und sein Beleg weiter gilt: Stamm INACTIVE (Regel A) bzw. Registereintrag (Regel B).
 * @returns {null | {next, rule, evidence}}
 */
export function judgeCarried(decision, previous, series, state, evidence, succession = null) {
  if (!decision || decision.product_eligibility === "EXCLUDED" || !previous) return null;
  const why = String(previous.product_eligibility_reason || "");
  if (previous.product_eligibility !== "EXCLUDED" || !why.startsWith("CONFIRMED_LISTING_ENDED:")) return null;
  if (series && Array.isArray(series.points) && series.points.length) return null;
  const event = why.slice("CONFIRMED_LISTING_ENDED:".length);
  const stillProven = event === "MASTER_INACTIVE" ? !!(state && !state.active)
    : event === "SUCCEEDED" ? !!(succession && succession.retirePredecessor !== false)
    : !!(evidence && evidence.event === event);
  if (!stillProven) return null;
  return { rule: "ENDED_LISTING:CARRIED", evidence: { previousReason: why, seriesRemoved: true, master: state ? state.status : null, register: evidence ? evidence.securityId : null },
    next: { ...decision, product_eligibility: "EXCLUDED", product_eligibility_reason: why,
      evidence_source: String(decision.evidence_source || "") + "+ENDED_LISTING", review_flags: (decision.review_flags || []).concat(["ENDED_LISTING:CARRIED"]) } };
}

/**
 * Regel D (Steuerung 22.11.2026): Kuerzelwechsel. Ein Titel, der im Nachfolgeregister (quant/config/ticker-successions.json,
 * ADR-009, Beleg 8-K mit gleicher CIK) Vorgaenger ist, verlaesst das Produkt, sobald der Stichtag erreicht ist und sein
 * Nachfolger im Produkt steht - eine Zeile je Wertpapier, kein haengender Stummel. Die Historie fuehrt ticker-succession
 * im Nachfolger zusammen. retirePredecessor: false haelt einen Vorgaenger bewusst (z. B. TCBI bis zum Speicherbeleg).
 * @returns {null | {next, rule, evidence}}
 */
export function judgeSucceeded(decision, entry, productIds, ref) {
  if (!decision || decision.product_eligibility === "EXCLUDED" || !entry || entry.retirePredecessor === false) return null;
  if (!productIds.has(entry.to) || !ref || entry.effective > ref) return null;
  const s = entry.source || {};
  return { rule: "ENDED_LISTING:SUCCEEDED",
    evidence: { successor: entry.to, successorTicker: entry.toTicker, effective: entry.effective, cik: entry.cik, source: s.type, accession: s.accession || null, referenceSession: ref },
    next: { ...decision, product_eligibility: "EXCLUDED", product_eligibility_reason: "CONFIRMED_LISTING_ENDED:SUCCEEDED",
      evidence_source: String(decision.evidence_source || "") + "+ENDED_LISTING", review_flags: (decision.review_flags || []).concat(["ENDED_LISTING:SUCCEEDED"]) } };
}

/** Neueste Sitzung des Datenbestands: die haeufigste letzte Bar unter allen Reihen, die nicht weiter zurueckliegt als die neueste. */
/**
 * Warnung "Regel A mit aktiver CIK" (Steuerung 27.11.2026): Geht ein Titel ueber MASTER_INACTIVE, obwohl die SEC
 * seine CIK heute unter einem anderen Kuerzel an einer regulaeren US-Boerse fuehrt, ist es vermutlich eine
 * Umbenennung (WPRT -> AETR, Westport -> Aetherion, 16.10.2026), kein Delisting. Nur eine Warnung, keine Sperre.
 * Still bleibt sie, wenn das Nachfolge-Register den Abgang schon kennt oder das andere Kuerzel schon im Produkt ist
 * (weitere Aktienklasse desselben Emittenten).
 * @param {Array<object>} changes  Aenderungen dieses Laufs (ticker, securityId, to.reason)
 * @param {object} o
 * @param {Map<string,string>} o.cikByTicker  Kuerzel -> CIK (Stand vor dem Lauf, sec-universe.json)
 * @param {object} o.cikMap                    cik-map.json#byTicker (heutige SEC-Tickerliste)
 * @param {Set<string>} o.productTickers       Kuerzel des Produktuniversums vor dem Lauf
 * @param {object} o.succession                Nachfolge-Register je Vorgaenger-securityId
 * @param {string[]} o.listedLabels            SEC-Schreibweisen regulaerer US-Boersen (core/exchanges.js)
 * @returns {Array<{ticker, securityId, cik, candidates: string[]}>}
 */
export function renameWarnings(changes, { cikByTicker, cikMap, productTickers, succession, listedLabels }) {
  const labels = new Set((listedLabels || []).map((x) => String(x).toUpperCase()));
  const byCik = new Map();
  for (const [t, r] of Object.entries(cikMap || {})) {
    if (!r || r.status !== "RESOLVED" || !r.cik || !labels.has(String(r.exchange || "").toUpperCase())) continue;
    const c = String(r.cik).padStart(10, "0");
    if (!byCik.has(c)) byCik.set(c, []);
    byCik.get(c).push(t.toUpperCase());
  }
  const out = [];
  for (const ch of changes || []) {
    /* Nur Regel A dieses Laufs: uebernommene Abgaenge (Regel C, ENDED_LISTING:CARRIED) tragen denselben Grund und
       stuenden sonst jeden Tag wieder in der Warnung (Lauf 46116121182, 28.11.2026: 7 Altfaelle). */
    if (!ch || ch.rule !== "ENDED_LISTING:MASTER_INACTIVE" || !ch.to || ch.to.reason !== "CONFIRMED_LISTING_ENDED:MASTER_INACTIVE") continue;
    if (succession && succession[ch.securityId]) continue;
    const t = String(ch.ticker || "").toUpperCase();
    const cik = cikByTicker && cikByTicker.get(t);
    if (!cik) continue;
    const candidates = (byCik.get(String(cik).padStart(10, "0")) || []).filter((x) => x !== t && !(productTickers && productTickers.has(x))).sort();
    if (candidates.length) out.push({ ticker: t, securityId: ch.securityId, cik: String(cik).padStart(10, "0"), candidates });
  }
  return out;
}

export function referenceSession(lastDates) {
  const m = new Map();
  for (const d of lastDates) if (d) m.set(d, (m.get(d) || 0) + 1);
  if (!m.size) return null;
  return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0][0];
}

function main() {
  const argv = process.argv.slice(2);
  const arg = (k, d = null) => { const i = argv.indexOf(k); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const DRY = argv.includes("--dry-run");
  const SM = join(root, "quant", "data", "market", "security-master");
  const ELIG = arg("--eligibility", join(SM, "eligibility.json"));
  const RECON = arg("--reconciliation", join(SM, "eligibility-reconciliation.json"));
  const PRODUCT = arg("--product-universe", join(root, "quant", "data", "market", "scale", "universe-ELIGIBLE_US_EQUITY.json"));
  const SERIES = arg("--series-dir", join(root, "quant", "data", "market", "discover-series"));
  const MASTER = arg("--master", join(SM, "us-security-master.json"));
  const EVID = arg("--evidence", join(root, "quant", "config", "listing-ended-evidence.json"));
  /* voriger Stand fuer Regel C: im Workflow die committete Eignung (der Kandidat liegt in RUNNER_TEMP) */
  const PREV = arg("--previous", join(SM, "eligibility.json"));
  const calendar = JSON.parse(readFileSync(join(root, "quant", "config", "market-calendar.json"), "utf8"));

  const elig = JSON.parse(readFileSync(ELIG, "utf8"));
  const succession = loadSuccessions(root).map;
  const productIds = new Set(JSON.parse(readFileSync(PRODUCT, "utf8")).securities.map((x) => x.securityId));
  const prevById = new Map((existsSync(PREV) ? JSON.parse(readFileSync(PREV, "utf8")).decisions || [] : []).map((d) => [d.securityId, d]));
  const mIdx = Staleness.masterIndex(JSON.parse(readFileSync(MASTER, "utf8")));
  const evidence = indexEvidence(existsSync(EVID) ? JSON.parse(readFileSync(EVID, "utf8")) : null);
  const series = new Map();
  for (const f of readdirSync(SERIES).filter((n) => /^ref_.*\.json$/.test(n))) {
    try { const s = JSON.parse(readFileSync(join(SERIES, f), "utf8")); if (s && s.securityId && Array.isArray(s.points)) series.set(s.securityId, s); } catch (e) { /* unlesbar: kein Beleg */ }
  }
  const ref = referenceSession([...series.values()].map((s) => s.points.length ? s.points[s.points.length - 1][0] : null));
  if (!ref) throw new Error("ENDED_LISTINGS_NO_REFERENCE_SESSION");
  const lag = lagFn(calendar);
  const reuse = loadTickerReuseQuarantine(root);
  const reuseIds = reuse ? reuse.records : new Map();
  const changes = [], before = countDecisions(elig.decisions), usedEvidence = new Set();
  let skippedReuse = 0;
  elig.decisions = elig.decisions.map((d) => {
    if (reuseIds.has(d.securityId)) { skippedReuse++; return d; }
    const j = judgeEnded(d, series.get(d.securityId), mIdx.byId[d.securityId], evidence.get(d.securityId), ref, lag)
      || judgeSucceeded(d, succession[d.securityId], productIds, ref)
      || judgeEndedNoSeries(d, series.get(d.securityId), mIdx.byId[d.securityId], evidence.get(d.securityId))
      || judgeCarried(d, prevById.get(d.securityId), series.get(d.securityId), mIdx.byId[d.securityId], evidence.get(d.securityId), succession[d.securityId]);
    if (!j) return d;
    if (evidence.has(d.securityId)) usedEvidence.add(d.securityId);
    changes.push({ securityId: d.securityId, ticker: d.ticker, from: { productEligibility: d.product_eligibility, reason: d.product_eligibility_reason },
      to: { productEligibility: j.next.product_eligibility, reason: j.next.product_eligibility_reason }, rule: j.rule, ruleVersion: RULE_VERSION, evidence: j.evidence });
    return j.next;
  });
  const unusedEvidence = [...evidence.keys()].filter((id) => !usedEvidence.has(id));
  /* Warnung "Regel A mit aktiver CIK": moeglicher Kuerzelwechsel statt Delisting (keine Sperre) */
  let warnings = [];
  try {
    const UNI = join(root, "quant", "data", "universe");
    const secU = existsSync(join(UNI, "sec-universe.json")) ? JSON.parse(readFileSync(join(UNI, "sec-universe.json"), "utf8")).companies || [] : [];
    const cikMap = existsSync(join(UNI, "cik-map.json")) ? JSON.parse(readFileSync(join(UNI, "cik-map.json"), "utf8")).byTicker || {} : {};
    const Exchanges = require(join(root, "core", "exchanges.js"));
    const productTickers = new Set(JSON.parse(readFileSync(PRODUCT, "utf8")).securities.map((x) => String(x.ticker || "").toUpperCase()));
    warnings = renameWarnings(changes, { cikByTicker: new Map(secU.filter((c) => c.ticker && c.cik).map((c) => [String(c.ticker).toUpperCase(), c.cik])),
      cikMap, productTickers, succession, listedLabels: Exchanges.listedSecLabels() });
  } catch (e) { console.log(`::warning::Regel-A-Pruefung auf aktive CIK nicht moeglich: ${String(e.message || e).slice(0, 160)}`); }
  for (const w of warnings) console.log(`::warning::Regel A mit aktiver CIK: ${w.ticker} (CIK ${w.cik}) geht ueber MASTER_INACTIVE, die SEC fuehrt die CIK heute als ${w.candidates.join(", ")} - moeglicher Kuerzelwechsel ${w.ticker} -> ${w.candidates[0]}, Nachfolge-Register pruefen`);
  const after = countDecisions(elig.decisions), byRule = {};
  for (const c of changes) byRule[c.rule] = (byRule[c.rule] || 0) + 1;
  console.log(`Bezugssitzung ${ref} · Reihen ${series.size} · Register ${evidence.size} (ungenutzt: ${unusedEvidence.join(", ") || "keins"})`);
  console.log(`Geaendert: ${changes.length} ${JSON.stringify(byRule)} (Ticker-Wiederverwendung ausgelassen: ${skippedReuse})`);
  console.log("Vorher:", JSON.stringify(before.counts));
  console.log("Nachher:", JSON.stringify(after.counts));
  if (DRY || !changes.length) return;

  const at = new Date().toISOString();
  const applied = { at, ruleVersion: RULE_VERSION, referenceSession: ref, maxLag: MAX_LAG, graceDays: GRACE_DAYS, changed: changes.length, byRule,
                    skippedTickerReuse: skippedReuse, unusedEvidence, renameWarnings: warnings, countsBefore: before.counts, script: "scripts/market/apply-ended-listings.mjs" };
  Object.assign(elig, { counts: after.counts, excludedByClass: after.excludedByClass, separateByClass: after.separateByClass, endedListingsApplied: applied });
  writeFileSync(ELIG, JSON.stringify(elig, null, 1) + "\n");
  const recon = JSON.parse(readFileSync(RECON, "utf8"));
  recon.changes = (recon.changes || []).concat(changes.map((c) => ({ ...c, at })));
  recon.totals = { ...(recon.totals || {}), changed: recon.changes.length };
  recon.endedListingsApplied = applied;
  writeFileSync(RECON, JSON.stringify(recon, null, 1) + "\n");
  const product = JSON.parse(readFileSync(PRODUCT, "utf8"));
  const byIdD = new Map(elig.decisions.map((d) => [d.securityId, d]));
  product.securities = product.securities.filter((s) => { const d = byIdD.get(s.securityId); return !d || d.product_eligibility !== "EXCLUDED"; })
    .map((s) => { const d = byIdD.get(s.securityId); return d ? { ...s, productEligibility: d.product_eligibility } : s; });
  product.actualSize = product.securities.length;
  product.counts = { ELIGIBLE: after.counts.ELIGIBLE, SEPARATE_CLASS: after.counts.SEPARATE_CLASS, REVIEW: after.counts.REVIEW, EXCLUDED_NOT_LISTED_HERE: after.counts.EXCLUDED };
  writeFileSync(PRODUCT, JSON.stringify(product, null, 1) + "\n");
  console.log(`Produktuniversum: ${product.actualSize} Titel`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
