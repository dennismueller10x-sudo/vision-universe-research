#!/usr/bin/env node
/**
 * Übernahme-Gate der wöchentlichen Aktualisierung von US-Wertpapierstamm und Firmennamen
 * (.github/workflows/security-master-weekly.yml). Erzeugt nichts selbst: es vergleicht den Lauf der bestehenden
 * Erzeuger (scripts/market/build-us-security-master.mjs, scripts/market/build-company-names.mjs) mit dem
 * committeten Stand und entscheidet, ob er übernommen werden darf.
 *
 *   node scripts/market/security-master-refresh-gate.mjs --prev <dir> --next <dir>
 *        [--prev-names <file>] [--next-names <file>] [--today YYYY-MM-DD] [--allow-version-change]
 *        [--thresholds <json-file>] [--approved-changes <datei> | --approved-reclassifications <datei>] [--out <report.json>]
 *
 * Fail closed (Exit 4, nichts wird übernommen):
 *   G1  Anbieterliste nicht erhoben (summary.status != OK, providerFetch != FETCHED)
 *   G2  Bestand nicht vollständig abgeglichen (BASELINE_ACCOUNTED_FOR != BASELINE_COUNT, destructiveViolations > 0)
 *   G3  Anbieterzeilen weichen mehr als maxProviderRowChangePct vom letzten Stand ab
 *   G4  ausgelieferte Zeilen fallen um mehr als maxRowsDrop
 *   G5  eine Bestands-securityId fehlt, oder eine securityId ist nicht core/identity.js-konform
 *   G6  neue doppelte canonical_id (bekannte Doppelungen der Anbieterliste werden nur ausgewiesen)
 *   G7  mehr Änderungen als erlaubt: canonical_id, Instrumenttyp, aktiv → inaktiv, Eignung, Ticker je securityId
 *   G8  Klassifikator-Version weicht ab, ohne --allow-version-change (erster Lauf 1.1.0 → 1.3.0: Owner-Prüfung)
 *   G9  Firmennamen: Produktuniversum weicht ab, securityIds fehlen, Namensabdeckung fällt, zu viele Namenswechsel
 *   G10 Eingaben fehlen oder sind nicht lesbar
 *
 * Sonderfreigabe (--approved-changes <datei>): Schema 1.0.0 nimmt genau belegte Typ- und Eignungswechsel aus G7;
 * Schema 1.1.0 trägt zusätzlich exakte Listen für Deaktivierungen, canonical_id-, Ticker- und Namenswechsel sowie neue
 * doppelte canonical_ids (G6, G7, G9). Beide gebunden an Quell-/Zielversion, SHA-256 des Ausgangsstamms und
 * --allow-version-change; nicht gelistete Wechsel zählen gegen die unveränderten Grenzen.
 *
 * Umklassifizierungsfreigabe (--approved-reclassifications <datei>, Steuerung 03.12.2026): für Typwechsel, die der
 * Anbieter bei GLEICHER Klassifikator-Version liefert (02.12.2026: 106 Titel EQUITY_COMMON → ETF). Nimmt genau die
 * gelisteten (securityId, von, nach) aus der G7-Zählung, je Eintrag mit Beleg; einen Eignungswechsel nur zusammen mit
 * dem gelisteten Typwechsel derselben securityId. Gebunden an die Version (kein Versionswechsel) und den SHA-256 des
 * Ausgangsstamms; nicht mit --approved-changes kombinierbar. Grenzen, G8 und alle anderen Wechselarten unverändert.
 *
 * Entscheidung bei bestandenem Gate (Idempotenz und Datenwachstum): COMMIT, wenn sich fachlich etwas geändert hat
 * oder der letzte Stand mindestens maxAgeDays alt ist; sonst SKIP_NO_MATERIAL_CHANGE (der Erzeuger schreibt je
 * Lauf alle Zeitstempel neu, ein Commit ohne fachliche Änderung brächte nur Datenwachstum und machte die
 * Quant-Backtest-Schlüssel ungültig).
 *
 * Rein lesend; schreibt nur den Bericht nach --out. Kein Netzzugriff.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Identity = createRequire(import.meta.url)(join(ROOT, "core", "identity.js"));

export const GATE_VERSION = "security-master-refresh-gate-1.0.0";
/** Vorgeschlagene Grenzen (Owner-Entscheidung; Begründung in docs/data/SECURITY_MASTER_WEEKLY.md). */
export const DEFAULT_THRESHOLDS = Object.freeze({
  maxProviderRowChangePct: 5,
  maxRowsDrop: 50,
  maxCanonicalIdChanges: 25,
  maxInstrumentTypeChanges: 25,
  maxDeactivations: 50,
  maxEligibilityFlips: 50,
  maxTickerChanges: 25,
  maxNamesCoverageDrop: 20,
  maxNameChanges: 200,
  maxAgeDays: 21,
});
const SAMPLE = 50;

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const sortedSet = (xs) => [...new Set(xs.filter((x) => x !== null && x !== undefined).map(String))].sort().join("|");

/** Bestandszeilen je baseline_security_id (mehrdeutige Titel haben mehrere Zeilen). */
export function baselineIndex(master) {
  const by = new Map();
  for (const r of master.rows || []) {
    if (!r.baseline_member || !r.baseline_security_id) continue;
    if (!by.has(r.baseline_security_id)) by.set(r.baseline_security_id, []);
    by.get(r.baseline_security_id).push(r);
  }
  return by;
}

function aspect(rows) {
  return {
    canonical: sortedSet(rows.map((r) => r.canonical_id)),
    type: sortedSet(rows.map((r) => r.instrument_type)),
    active: rows.some((r) => r.active_status === "ACTIVE"),
    eligible: rows.some((r) => r.eligible_us_equity === true),
    ticker: sortedSet(rows.map((r) => r.ticker)),
  };
}

/** Fachlicher Vergleich zweier Stände (rein). */
export function compareMasters(prev, next) {
  const a = baselineIndex(prev), b = baselineIndex(next);
  const out = { lostIds: [], newIds: [], canonicalIdChanges: [], instrumentTypeChanges: [], deactivations: [], reactivations: [], eligibilityFlips: [], tickerChanges: [] };
  for (const [id, rows] of a) {
    if (!b.has(id)) { out.lostIds.push(id); continue; }
    const x = aspect(rows), y = aspect(b.get(id));
    if (x.canonical !== y.canonical) out.canonicalIdChanges.push({ securityId: id, from: x.canonical, to: y.canonical });
    if (x.type !== y.type) out.instrumentTypeChanges.push({ securityId: id, from: x.type, to: y.type });
    if (x.active && !y.active) out.deactivations.push({ securityId: id, ticker: y.ticker });
    if (!x.active && y.active) out.reactivations.push({ securityId: id, ticker: y.ticker });
    if (x.eligible !== y.eligible) out.eligibilityFlips.push({ securityId: id, from: x.eligible, to: y.eligible });
    if (x.ticker !== y.ticker) out.tickerChanges.push({ securityId: id, from: x.ticker, to: y.ticker });
  }
  for (const id of b.keys()) if (!a.has(id)) out.newIds.push(id);
  return out;
}

/** Identität: jede Bestands-securityId folgt core/identity.js; keine canonical_id doppelt. */
export function identityFindings(master) {
  const bad = [], seen = new Map(), dup = [];
  for (const r of master.rows || []) {
    if (r.baseline_member && r.baseline_security_id) {
      let ok = false;
      try { ok = Identity.consistent(r.ticker, r.baseline_security_id); } catch { ok = false; }
      if (!ok) bad.push(r.baseline_security_id);
    }
    if (r.canonical_id) { seen.set(r.canonical_id, (seen.get(r.canonical_id) || 0) + 1); }
  }
  for (const [k, n] of seen) if (n > 1) dup.push(k);
  return { nonCanonicalIds: [...new Set(bad)].sort(), duplicateCanonicalIds: dup.sort() };
}

/** Firmennamen: Universum, Abdeckung, Wechsel je securityId. */
export function compareNames(prev, next) {
  const p = new Map((prev.rows || []).map((r) => [r.securityId, r])), n = new Map((next.rows || []).map((r) => [r.securityId, r]));
  const lost = [...p.keys()].filter((k) => !n.has(k)), added = [...n.keys()].filter((k) => !p.has(k));
  const changes = [];
  for (const [id, r] of n) { const q = p.get(id); if (q && (q.companyName || null) !== (r.companyName || null)) changes.push({ securityId: id, from: q.companyName || null, to: r.companyName || null, source: r.nameSource || null }); }
  const withName = (d) => (d.rows || []).filter((r) => r.inProductUniverse && r.companyName).length;
  const product = (d) => (d.rows || []).filter((r) => r.inProductUniverse).length;
  return { lostIds: lost.sort(), addedIds: added.sort(), nameChanges: changes, withName: { prev: withName(prev), next: withName(next) }, productUniverse: { prev: product(prev), next: product(next) } };
}

const days = (from, to) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(String(from).slice(0, 10) + "T00:00:00Z")) / 864e5;

/**
 * Gesamturteil (rein). inputs: { prevMaster, nextMaster, prevSummary, nextSummary, nextReconciliation, prevNames,
 * nextNames } – fehlende Namen = Namen nicht Teil dieses Laufs.
 */
/**
 * Sonderfreigabe für den einmaligen Klassifiziererwechsel (Owner P1/P3, 28.10.2026): nimmt GENAU die belegten Typ- und
 * Eignungswechsel (securityId, from, to) aus der G7-Zählung. Gebunden an Quell-/Zielversion und den SHA-256 des
 * Ausgangsstamms; nur zusammen mit allowVersionChange. Jeder andere Wechsel zählt weiter gegen die unveränderten Grenzen.
 * Erzeugt von scripts/market/security-master-v130-evidence.mjs.
 */
export const APPROVED_CHANGES_SCHEMA = "security-master-approved-changes-1.0.0";
function applyApproval(cmp, approved, ctx, fail) {
  const ok = approved && approved.schema === APPROVED_CHANGES_SCHEMA && Array.isArray(approved.instrumentTypeChanges) && Array.isArray(approved.eligibilityFlips);
  if (!ok) { fail.push("G10 Sonderfreigabe unlesbar oder falsches Schema"); return null; }
  // Einträge streng: securityId und Typen als Text, Eignung als Wahrheitswert, keine Doppelungen (kein stilles Umdeuten)
  const shape = { instrumentTypeChanges: "string", eligibilityFlips: "boolean" };
  for (const k of Object.keys(shape)) {
    const seen = new Set();
    for (const x of approved[k]) {
      if (!x || typeof x.securityId !== "string" || typeof x.from !== shape[k] || typeof x.to !== shape[k] || x.from === x.to) { fail.push(`G10 Sonderfreigabe: ungültiger Eintrag in ${k}`); return null; }
      if (seen.has(x.securityId)) { fail.push(`G10 Sonderfreigabe: doppelte securityId ${x.securityId} in ${k}`); return null; }
      seen.add(x.securityId);
    }
  }
  if (!ctx.allowVersionChange) fail.push("G8 Sonderfreigabe nur zusammen mit --allow-version-change");
  if (approved.fromVersion !== ctx.prevVersion || approved.toVersion !== ctx.nextVersion) fail.push(`G8 Sonderfreigabe gilt für ${approved.fromVersion} → ${approved.toVersion}, nicht für ${ctx.prevVersion} → ${ctx.nextVersion}`);
  if (!ctx.prevMasterSha256 || approved.prevMasterSha256 !== ctx.prevMasterSha256) fail.push("G8 Sonderfreigabe gehört zu einem anderen Ausgangsstamm (SHA-256)");
  const key = (x) => `${x.securityId}|${x.from}|${x.to}`, used = { instrumentTypeChanges: 0, eligibilityFlips: 0 }, out = { ...cmp };
  for (const k of ["instrumentTypeChanges", "eligibilityFlips"]) {
    const allow = new Set(approved[k].map(key));
    out[k] = cmp[k].filter((x) => { const hit = allow.has(key(x)); if (hit) used[k]++; return !hit; });
  }
  return { cmp: out, applied: used, unused: { instrumentTypeChanges: approved.instrumentTypeChanges.length - used.instrumentTypeChanges, eligibilityFlips: approved.eligibilityFlips.length - used.eligibilityFlips } };
}

/**
 * Sonderfreigabe 1.1.0 (Owner-Entscheidung 30.10.2026): wie 1.0.0 gebunden an Quell-/Zielversion, SHA-256 des
 * Ausgangsstamms und allowVersionChange, trägt aber zusätzlich EXAKTE Listen für Deaktivierungen, canonical_id-,
 * Ticker- und Namenswechsel sowie neue doppelte canonical_ids. Jeder Eintrag: {securityId, from, to, evidence:{source, ref}}
 * (doppelte canonical_id: zusätzlich canonicalId; securityId = beteiligte Bestands-securityIds, from/to = Zeilenzahl
 * vorher/nachher). Ausgenommen wird nur, was nach (Schlüssel, from, to) genau getroffen wird; alles andere zählt gegen die
 * unveränderten Grenzen. Erzeugt von scripts/market/build-security-master-approval-list.mjs.
 */
export const APPROVED_CHANGES_SCHEMA_V11 = "security-master-approved-changes-1.1.0";
const V11_LISTS = {
  instrumentTypeChanges: (x) => typeof x.from === "string" && typeof x.to === "string",
  eligibilityFlips: (x) => typeof x.from === "boolean" && typeof x.to === "boolean",
  deactivations: (x) => x.from === "ACTIVE" && x.to === "INACTIVE",
  canonicalIdChanges: (x) => typeof x.from === "string" && typeof x.to === "string",
  tickerChanges: (x) => typeof x.from === "string" && typeof x.to === "string",
  newDuplicateCanonicalIds: (x) => typeof x.canonicalId === "string" && x.canonicalId !== "" && Number.isInteger(x.from) && Number.isInteger(x.to) && x.from >= 0 && x.to > 1,
  nameChanges: (x) => (x.from === null || typeof x.from === "string") && (x.to === null || typeof x.to === "string"),
};
// Deaktivierungen tragen im Vergleich keine from/to-Felder (Richtung ist immer aktiv → inaktiv; Einträge sind darauf geprüft)
const v11Key = (k, x) => (k === "newDuplicateCanonicalIds" ? `${x.canonicalId}|${x.securityId}|${x.from}|${x.to}` : k === "deactivations" ? `${x.securityId}|ACTIVE|INACTIVE` : `${x.securityId}|${x.from}|${x.to}`);
const v11Id = (k, x) => (k === "newDuplicateCanonicalIds" ? x.canonicalId : x.securityId);
/** Beschreibung einer neuen doppelten canonical_id in der Form der Freigabeeinträge (für den exakten Abgleich). */
export function describeDuplicates(prevMaster, nextMaster, keys) {
  return keys.map((k) => ({
    canonicalId: k,
    securityId: sortedSet(nextMaster.rows.filter((r) => r.canonical_id === k).map((r) => r.baseline_security_id)),
    from: prevMaster.rows.filter((r) => r.canonical_id === k).length,
    to: nextMaster.rows.filter((r) => r.canonical_id === k).length,
  }));
}
function applyApprovalV11(lists, approved, ctx, fail) {
  for (const k of Object.keys(V11_LISTS)) if (!Array.isArray(approved[k])) { fail.push(`G10 Sonderfreigabe 1.1.0: Liste ${k} fehlt`); return null; }
  for (const [k, shape] of Object.entries(V11_LISTS)) {
    const seen = new Set();
    for (const x of approved[k]) {
      const ev = x && x.evidence;
      if (!x || typeof x.securityId !== "string" || !shape(x) || x.from === x.to || !ev || typeof ev.source !== "string" || !ev.source.trim() || typeof ev.ref !== "string" || !ev.ref.trim()) { fail.push(`G10 Sonderfreigabe: ungültiger Eintrag in ${k}`); return null; }
      if (k !== "newDuplicateCanonicalIds" && x.securityId === "") { fail.push(`G10 Sonderfreigabe: ungültiger Eintrag in ${k}`); return null; }
      if (seen.has(v11Id(k, x))) { fail.push(`G10 Sonderfreigabe: doppelte securityId ${v11Id(k, x)} in ${k}`); return null; }
      seen.add(v11Id(k, x));
    }
  }
  if (!ctx.allowVersionChange) fail.push("G8 Sonderfreigabe nur zusammen mit --allow-version-change");
  if (approved.fromVersion !== ctx.prevVersion || approved.toVersion !== ctx.nextVersion) fail.push(`G8 Sonderfreigabe gilt für ${approved.fromVersion} → ${approved.toVersion}, nicht für ${ctx.prevVersion} → ${ctx.nextVersion}`);
  if (!ctx.prevMasterSha256 || approved.prevMasterSha256 !== ctx.prevMasterSha256) fail.push("G8 Sonderfreigabe gehört zu einem anderen Ausgangsstamm (SHA-256)");
  const out = {}, applied = {}, unused = {};
  for (const k of Object.keys(V11_LISTS)) {
    const allow = new Set(approved[k].map((x) => v11Key(k, x)));
    let n = 0;
    out[k] = (lists[k] || []).filter((x) => { const hit = allow.has(v11Key(k, x)); if (hit) n++; return !hit; });
    applied[k] = n; unused[k] = approved[k].length - n;
  }
  return { lists: out, applied, unused };
}

/**
 * Umklassifizierungsfreigabe 1.0.0 (Steuerung 03.12.2026): Typwechsel bei gleicher Klassifikator-Version. Eintrag:
 * {securityId, ticker, from, to, eligibility: {from, to} | null, evidence: {source, ref}}; ticker und securityId müssen
 * nach core/identity.js zusammenpassen. Erzeugt von scripts/market/build-security-master-reclassification-list.mjs.
 */
export const APPROVED_RECLASSIFICATIONS_SCHEMA = "security-master-approved-reclassifications-1.0.0";
function applyReclassifications(cmp, approved, ctx, fail) {
  const list = approved && approved.schema === APPROVED_RECLASSIFICATIONS_SCHEMA && Array.isArray(approved.reclassifications) ? approved.reclassifications : null;
  if (!list) { fail.push("G10 Umklassifizierungsfreigabe unlesbar oder falsches Schema"); return null; }
  const seen = new Set();
  for (const x of list) {
    const ev = x && x.evidence, el = x && x.eligibility;
    let idOk = false;
    try { idOk = !!x && typeof x.ticker === "string" && Identity.consistent(x.ticker, x.securityId); } catch { idOk = false; }
    const elOk = el === null || (!!el && typeof el.from === "boolean" && typeof el.to === "boolean" && el.from !== el.to);
    if (!x || typeof x.securityId !== "string" || !idOk || typeof x.from !== "string" || typeof x.to !== "string" || !x.from || !x.to || x.from === x.to || !elOk
      || !ev || typeof ev.source !== "string" || !ev.source.trim() || typeof ev.ref !== "string" || !ev.ref.trim()) { fail.push("G10 Umklassifizierungsfreigabe: ungültiger Eintrag"); return null; }
    if (seen.has(x.securityId)) { fail.push(`G10 Umklassifizierungsfreigabe: doppelte securityId ${x.securityId}`); return null; }
    seen.add(x.securityId);
  }
  if (ctx.prevVersion !== ctx.nextVersion) fail.push(`G8 Umklassifizierungsfreigabe nur ohne Versionswechsel (${ctx.prevVersion} → ${ctx.nextVersion})`);
  if (approved.version !== ctx.prevVersion) fail.push(`G8 Umklassifizierungsfreigabe gilt für ${approved.version}, nicht für ${ctx.prevVersion}`);
  if (!ctx.prevMasterSha256 || approved.prevMasterSha256 !== ctx.prevMasterSha256) fail.push("G8 Umklassifizierungsfreigabe gehört zu einem anderen Ausgangsstamm (SHA-256)");
  const typeKey = (x) => `${x.securityId}|${x.from}|${x.to}`;
  const allowType = new Set(list.map(typeKey));
  const hitType = new Set(cmp.instrumentTypeChanges.filter((x) => allowType.has(typeKey(x))).map((x) => x.securityId));
  // Eignung nur, wo derselbe Eintrag die Richtung nennt UND sein Typwechsel tatsächlich getroffen wurde
  const allowElig = new Set(list.filter((x) => x.eligibility && hitType.has(x.securityId)).map((x) => `${x.securityId}|${x.eligibility.from}|${x.eligibility.to}`));
  const out = { ...cmp };
  out.instrumentTypeChanges = cmp.instrumentTypeChanges.filter((x) => !hitType.has(x.securityId) || !allowType.has(typeKey(x)));
  out.eligibilityFlips = cmp.eligibilityFlips.filter((x) => !allowElig.has(`${x.securityId}|${x.from}|${x.to}`));
  const applied = { instrumentTypeChanges: cmp.instrumentTypeChanges.length - out.instrumentTypeChanges.length, eligibilityFlips: cmp.eligibilityFlips.length - out.eligibilityFlips.length };
  return { cmp: out, applied, unused: { instrumentTypeChanges: list.length - applied.instrumentTypeChanges, eligibilityFlips: list.filter((x) => x.eligibility).length - applied.eligibilityFlips } };
}

export function evaluateRefresh(inputs, { today, allowVersionChange = false, thresholds = DEFAULT_THRESHOLDS, approvedChanges = null, approvedReclassifications = null, prevMasterSha256 = null } = {}) {
  const t = { ...DEFAULT_THRESHOLDS, ...thresholds }, fail = [], { prevMaster, nextMaster, prevSummary, nextSummary, nextReconciliation } = inputs;
  if (!prevMaster || !nextMaster || !prevSummary || !nextSummary || !nextReconciliation) return { version: GATE_VERSION, pass: false, decision: "BLOCKED", failures: ["G10 Eingaben fehlen"], report: null };
  // Grenzen nur als endliche, nicht negative Zahlen (sonst gingen Vergleiche wie n > "x" still durch)
  const badT = Object.keys(DEFAULT_THRESHOLDS).filter((k) => !(typeof t[k] === "number" && Number.isFinite(t[k]) && t[k] >= 0));
  if (badT.length) return { version: GATE_VERSION, pass: false, decision: "BLOCKED", failures: [`G10 ungültige Grenzen: ${badT.join(", ")}`], report: null };
  if (!Array.isArray(prevMaster.rows) || !Array.isArray(nextMaster.rows) || !(prevMaster.rowsDelivered >= 0)) return { version: GATE_VERSION, pass: false, decision: "BLOCKED", failures: ["G10 Stamm ohne Zeilen oder ohne rowsDelivered"], report: null };
  if (nextSummary.status !== "OK" || nextReconciliation.providerFetch?.status !== "FETCHED") fail.push(`G1 Anbieterliste nicht erhoben (status ${nextSummary.status}, providerFetch ${nextReconciliation.providerFetch?.status})`);
  const h = nextSummary.headline || {}, inv = nextReconciliation.invariants || {};
  if (h.BASELINE_ACCOUNTED_FOR !== h.BASELINE_COUNT || !(h.BASELINE_COUNT > 0)) fail.push(`G2 Bestand nicht vollständig abgeglichen (${h.BASELINE_ACCOUNTED_FOR}/${h.BASELINE_COUNT})`);
  if (inv.destructiveViolations !== 0) fail.push(`G2 destructiveViolations ${inv.destructiveViolations}`);
  const pr = prevSummary.headline?.RAW_US_PROVIDER_CANDIDATES, nr = h.RAW_US_PROVIDER_CANDIDATES;
  if (!(pr > 0) || !(nr > 0) || Math.abs(nr / pr - 1) * 100 > t.maxProviderRowChangePct) fail.push(`G3 Anbieterzeilen ${pr} → ${nr} (Grenze ±${t.maxProviderRowChangePct} %)`);
  if (!(nextMaster.rowsDelivered >= prevMaster.rowsDelivered - t.maxRowsDrop)) fail.push(`G4 ausgelieferte Zeilen ${prevMaster.rowsDelivered} → ${nextMaster.rowsDelivered} (höchstens −${t.maxRowsDrop})`);
  const cmp = compareMasters(prevMaster, nextMaster), idf = identityFindings(nextMaster);
  if (cmp.lostIds.length) fail.push(`G5 ${cmp.lostIds.length} Bestands-securityIds fehlen (z. B. ${cmp.lostIds.slice(0, 5).join(", ")})`);
  if (idf.nonCanonicalIds.length) fail.push(`G5 ${idf.nonCanonicalIds.length} securityIds nicht nach core/identity.js (z. B. ${idf.nonCanonicalIds.slice(0, 5).join(", ")})`);
  // bekannte Doppelungen der Anbieterliste (heute 7, als REVIEW geführt) bleiben sichtbar; neue blockieren
  const knownDup = new Set(identityFindings(prevMaster).duplicateCanonicalIds), newDup = idf.duplicateCanonicalIds.filter((k) => !knownDup.has(k));
  const ctx = { allowVersionChange, prevVersion: prevMaster.version, nextVersion: nextMaster.version, prevMasterSha256 };
  // Firmennamen rein vorab vergleichen (die Sonderfreigabe 1.1.0 braucht die Namenswechsel); Prüfungen bleiben unten bei G9
  const bothNames = !!(inputs.prevNames && inputs.nextNames), namesCmp = bothNames ? compareNames(inputs.prevNames, inputs.nextNames) : null;
  // 1.1.0: exakte Listen auch für G6, G7 (alle Arten) und G9; 1.0.0 bleibt unten unverändert (nur Typ und Eignung)
  const v11 = approvedChanges && approvedChanges.schema === APPROVED_CHANGES_SCHEMA_V11
    ? applyApprovalV11({ ...cmp, newDuplicateCanonicalIds: describeDuplicates(prevMaster, nextMaster, newDup), nameChanges: namesCmp ? namesCmp.nameChanges : [] }, approvedChanges, ctx, fail)
    : null;
  const isV11 = !!(approvedChanges && approvedChanges.schema === APPROVED_CHANGES_SCHEMA_V11);
  const countedDup = v11 ? v11.lists.newDuplicateCanonicalIds.map((d) => d.canonicalId) : newDup;
  if (countedDup.length) fail.push(`G6 ${countedDup.length} neue doppelte canonical_id (z. B. ${countedDup.slice(0, 5).join(", ")})${v11 && v11.applied.newDuplicateCanonicalIds ? " (ohne die freigegebenen)" : ""}`);
  const lim = [["canonicalIdChanges", "maxCanonicalIdChanges", "canonical_id-Wechsel"], ["instrumentTypeChanges", "maxInstrumentTypeChanges", "Instrumenttyp-Wechsel"], ["deactivations", "maxDeactivations", "aktiv → inaktiv (Delistings)"], ["eligibilityFlips", "maxEligibilityFlips", "Eignungswechsel"], ["tickerChanges", "maxTickerChanges", "Tickerwechsel je securityId"]];
  const approval = approvedChanges && !isV11 ? applyApproval(cmp, approvedChanges, ctx, fail) : null;
  if (approvedReclassifications && approvedChanges) fail.push("G10 Umklassifizierungsfreigabe nicht zusammen mit einer Sonderfreigabe");
  const reclass = approvedReclassifications && !approvedChanges ? applyReclassifications(cmp, approvedReclassifications, ctx, fail) : null;
  const counted = v11 ? { ...cmp, ...v11.lists } : approval ? approval.cmp : reclass ? reclass.cmp : cmp;
  for (const [k, tk, label] of lim) if (counted[k].length > t[tk]) fail.push(`G7 ${counted[k].length} ${label} (Grenze ${t[tk]}${v11 || ((approval || reclass) && (k === "instrumentTypeChanges" || k === "eligibilityFlips")) ? ", ohne die freigegebenen" : ""})`);
  const versionChanged = prevMaster.version !== nextMaster.version;
  if (versionChanged && !allowVersionChange) fail.push(`G8 Klassifikator-Version ${prevMaster.version} → ${nextMaster.version}: nur mit --allow-version-change nach Vorher/Nachher-Prüfung`);
  let names = null;
  if (inputs.prevNames || inputs.nextNames) {
    if (!bothNames) fail.push("G10 Firmennamen nur teilweise vorhanden");
    else {
      names = namesCmp;
      if (names.productUniverse.prev !== names.productUniverse.next) fail.push(`G9 Produktuniversum der Namensschicht ${names.productUniverse.prev} → ${names.productUniverse.next}`);
      if (names.lostIds.length) fail.push(`G9 ${names.lostIds.length} securityIds fehlen in den Firmennamen`);
      if (names.withName.next < names.withName.prev - t.maxNamesCoverageDrop) fail.push(`G9 Namensabdeckung ${names.withName.prev} → ${names.withName.next} (höchstens −${t.maxNamesCoverageDrop})`);
      const nameCount = v11 ? v11.lists.nameChanges.length : names.nameChanges.length;
      if (nameCount > t.maxNameChanges) fail.push(`G9 ${nameCount} Namenswechsel (Grenze ${t.maxNameChanges}${v11 ? ", ohne die freigegebenen" : ""})`);
    }
  }
  const material = cmp.canonicalIdChanges.length + cmp.instrumentTypeChanges.length + cmp.deactivations.length + cmp.reactivations.length + cmp.eligibilityFlips.length + cmp.tickerChanges.length + cmp.newIds.length + (versionChanged ? 1 : 0) + (names ? names.nameChanges.length + names.addedIds.length : 0);
  const ageDays = today ? days(prevMaster.generatedAt, today) : null;
  const pass = fail.length === 0;
  const decision = !pass ? "BLOCKED" : material > 0 ? "COMMIT" : ageDays !== null && ageDays >= t.maxAgeDays ? "COMMIT" : "SKIP_NO_MATERIAL_CHANGE";
  const s = (xs) => xs.slice(0, SAMPLE);
  return {
    version: GATE_VERSION, pass, decision, failures: fail, thresholds: t,
    report: {
      prev: { version: prevMaster.version, generatedAt: prevMaster.generatedAt, rowsDelivered: prevMaster.rowsDelivered, providerRows: pr },
      next: { version: nextMaster.version, generatedAt: nextMaster.generatedAt, rowsDelivered: nextMaster.rowsDelivered, providerRows: nr, newProviderListings: h.NEW_ELIGIBLE_ADDITIONS ?? null, redistribution: nextMaster.redistribution ?? null },
      ageDays, materialChanges: material, versionChanged,
      approval: v11 ? { schema: APPROVED_CHANGES_SCHEMA_V11, fromVersion: approvedChanges.fromVersion, toVersion: approvedChanges.toVersion, prevMasterSha256: approvedChanges.prevMasterSha256, applied: v11.applied, unused: v11.unused, counted: Object.fromEntries(Object.entries(v11.lists).map(([k, v]) => [k, v.length])) }
        : approval ? { fromVersion: approvedChanges.fromVersion, toVersion: approvedChanges.toVersion, prevMasterSha256: approvedChanges.prevMasterSha256, applied: approval.applied, unused: approval.unused } : null,
      // nur mit Umklassifizierungsfreigabe (ohne sie bleibt der Bericht byte-gleich, SMA-1)
      ...(reclass ? { reclassification: { schema: APPROVED_RECLASSIFICATIONS_SCHEMA, version: approvedReclassifications.version, prevMasterSha256: approvedReclassifications.prevMasterSha256, applied: reclass.applied, unused: reclass.unused,
        counted: { instrumentTypeChanges: reclass.cmp.instrumentTypeChanges.length, eligibilityFlips: reclass.cmp.eligibilityFlips.length } } } : {}),
      counts: Object.fromEntries(Object.entries(cmp).map(([k, v]) => [k, v.length])),
      samples: Object.fromEntries(Object.entries(cmp).map(([k, v]) => [k, s(v)])),
      identity: { nonCanonicalIds: s(idf.nonCanonicalIds), duplicateCanonicalIds: s(idf.duplicateCanonicalIds), newDuplicateCanonicalIds: s(newDup) },
      names: names && { ...names, nameChanges: s(names.nameChanges), lostIds: s(names.lostIds), addedIds: s(names.addedIds), nameChangeCount: names.nameChanges.length },
    },
  };
}

const blocked = (msg) => ({ version: GATE_VERSION, pass: false, decision: "BLOCKED", failures: [msg], report: null });

function main() {
  const argv = process.argv.slice(2), arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const prev = arg("--prev"), next = arg("--next");
  const load = (dir, f) => { const p = dir && join(dir, f); try { return p && existsSync(p) ? readJson(p) : null; } catch { return null; } };
  const loadFile = (p) => { try { return p && existsSync(p) ? readJson(p) : null; } catch { return null; } };
  let thresholds = DEFAULT_THRESHOLDS, res;
  // Sonderfreigabe: Datei unlesbar → G10; der SHA-256 kommt aus den Bytes des Ausgangsstamms, nicht aus der Datei selbst
  const sha = (pm) => (pm && existsSync(pm) ? createHash("sha256").update(readFileSync(pm)).digest("hex") : null);
  const reclassArgs = () => {
    if (!argv.includes("--approved-reclassifications")) return {};
    const f = arg("--approved-reclassifications");
    if (!f || f.startsWith("--")) throw new Error("G10 --approved-reclassifications ohne Datei");
    const a = loadFile(f); if (!a) throw new Error("G10 --approved-reclassifications nicht lesbar");
    return { approvedReclassifications: a, prevMasterSha256: sha(prev && join(prev, "us-security-master.json")) };
  };
  const approvalArgs = () => {
    if (!argv.includes("--approved-changes")) return {};
    if (!arg("--approved-changes") || arg("--approved-changes").startsWith("--")) throw new Error("G10 --approved-changes ohne Datei");
    const a = loadFile(arg("--approved-changes")); if (!a) throw new Error("G10 --approved-changes nicht lesbar");
    const pm = prev && join(prev, "us-security-master.json");
    return { approvedChanges: a, prevMasterSha256: pm && existsSync(pm) ? createHash("sha256").update(readFileSync(pm)).digest("hex") : null };
  };
  // jeder Ausgang schreibt eine Entscheidung (BLOCKED bei jedem Fehler), auch bei unlesbaren Grenzen oder einer Ausnahme
  try {
  if (arg("--thresholds")) { const t = loadFile(arg("--thresholds")); if (!t || typeof t !== "object") throw new Error("G10 --thresholds nicht lesbar"); thresholds = t; }
  res = evaluateRefresh({
    prevMaster: load(prev, "us-security-master.json"), nextMaster: load(next, "us-security-master.json"),
    prevSummary: load(prev, "summary.json"), nextSummary: load(next, "summary.json"), nextReconciliation: load(next, "reconciliation.json"),
    prevNames: arg("--prev-names") ? loadFile(arg("--prev-names")) ?? undefined : undefined,
    nextNames: arg("--next-names") ? loadFile(arg("--next-names")) ?? undefined : undefined,
  }, { today: arg("--today"), allowVersionChange: argv.includes("--allow-version-change"), thresholds, ...reclassArgs(), ...approvalArgs() });
  if (arg("--prev-names") && !res.report?.names && res.pass) { res.pass = false; res.decision = "BLOCKED"; res.failures.push("G10 Firmennamen angegeben, aber nicht lesbar"); }
  } catch (e) { res = blocked(String(e && e.message || e).startsWith("G10") ? String(e.message) : `G10 Ausnahme im Gate: ${e && e.message}`); }
  if (arg("--out")) writeFileSync(arg("--out"), JSON.stringify(res, null, 2) + "\n");
  console.log(`[security-master-gate] ${res.pass ? "PASS" : "BLOCKED"} · Entscheidung ${res.decision}`);
  for (const f of res.failures) console.log(`::error::${f}`);
  if (res.report) console.log(`  Änderungen ${JSON.stringify(res.report.counts)}, fachlich ${res.report.materialChanges}, Alter ${res.report.ageDays} Tage${res.report.names ? `, Namenswechsel ${res.report.names.nameChangeCount}, Abdeckung ${res.report.names.withName.prev} → ${res.report.names.withName.next}` : ""}`);
  if (process.env.GITHUB_OUTPUT) writeFileSync(process.env.GITHUB_OUTPUT, `decision=${res.decision}\n`, { flag: "a" });
  process.exit(res.pass ? 0 : 4);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
