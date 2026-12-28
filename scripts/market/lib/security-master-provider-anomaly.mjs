/* =========================================================================
   VISION UNIVERSE — scripts/market/lib/security-master-provider-anomaly.mjs

   Register belegter Anbieterfehler im Startdatum
   (quant/config/security-master-provider-anomaly.json, Quant 28.12.2026).

   Fall 2025-11-05: Seit dem 23.12.2026 fuehrt die Tiingo-Liste
   supported_tickers Hunderte Zeilen mit demselben Startdatum 2025-11-05.
   Darunter sind Listings, die erst 2026 begannen, und alte Listings, die der
   Anbieter mit Start = Ende = 2025-11-05 beendet (FULC, NXTC, DRMA; SEC:
   aktiv an der Nasdaq). Die canonical_id traegt das Startdatum, also wechselte
   sie bei 107 Bestandstiteln, und das Uebernahme-Gate (G7) blieb zu Recht rot.

   Regel (eng): Fuer einen Ticker mit Zeilen im committeten Stamm (Bestand,
   baseline_security_id) und KEINER Zeile, die am Anomalie-Datum beginnt,
   werden die Anbieterzeilen mit Startdatum = Anomalie-Datum nicht als neues
   Listing gelesen. Die Vorzeilen bleiben (Boerse, Typ, Startdatum, also auch
   die canonical_id); ihr Ende ist das spaetere aus Vorzeile und den
   Anbieterzeilen des Tickers (der Anbieter liefert weiter Kurse unter der
   Anomaliezeile), aber nur fuer eine im Stamm aktive Vorzeile: eine beendete
   wird nicht reaktiviert. Ein Ende am Anomalie-Datum selbst (Start = Ende)
   zaehlt nicht. War die Vorzeile eine Bestandszeile ohne Anbieterzeile
   (source_provenance BASELINE_ONLY_...), entfaellt nur die Anomaliezeile.
   Ohne Vorzeile, nach validUntil oder mit "none" bleibt alles wie
   geliefert.

   Fail closed: fehlende Datei oder Formfehler werfen. Abschalten nur
   ausdruecklich mit dem Pfad "none" (Vorher-Lauf).
   ========================================================================= */
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
export const PROVIDER_ANOMALY_SCHEMA = "security-master-provider-anomaly-1.0.0";
export const DEFAULT_PROVIDER_ANOMALY_FILE = join(root, "quant", "config", "security-master-provider-anomaly.json");
export const DEFAULT_PREV_MASTER_FILE = join(root, "quant", "data", "market", "security-master", "us-security-master.json");
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Formpruefung (rein). Wirft bei jedem Fehler. */
export function validateProviderAnomaly(doc) {
  const bad = (m) => { throw new Error("PROVIDER_ANOMALY_INVALID: " + m); };
  if (!doc || doc.schemaVersion !== PROVIDER_ANOMALY_SCHEMA) bad("schemaVersion");
  if (!Array.isArray(doc.records)) bad("records");
  const seen = new Set();
  for (const r of doc.records) {
    if (!r || !ISO.test(r.startDate || "")) bad("startDate");
    if (seen.has(r.startDate)) bad("doppeltes startDate " + r.startDate);
    seen.add(r.startDate);
    if (!ISO.test(r.firstSeen || "") || !ISO.test(r.validUntil || "") || r.validUntil <= r.firstSeen) bad("firstSeen/validUntil");
    if (typeof r.provider !== "string" || r.provider !== "tiingo") bad("provider");
    if (!Array.isArray(r.evidence) || r.evidence.length < 2 || !r.evidence.every((e) => e && typeof e.ticker === "string" && typeof e.ref === "string" && e.ref.length >= 20)) {
      bad("evidence (mindestens zwei Belege je Ticker mit ref)");
    }
  }
  return doc;
}

/** -> { doc, file, sha256 } ; doc null bei "none". Wirft bei jedem Fehler. */
export function loadProviderAnomaly(file = DEFAULT_PROVIDER_ANOMALY_FILE) {
  if (file === "none") return { doc: null, file: null, sha256: null };
  if (!existsSync(file)) throw new Error("Anbieterfehler-Register fehlt: " + file + " (abschalten nur ausdruecklich mit 'none').");
  const bytes = readFileSync(file);
  let doc;
  try { doc = JSON.parse(bytes.toString("utf8")); }
  catch (err) { throw new Error("PROVIDER_ANOMALY_INVALID: kein JSON (" + err.message + ")"); }
  validateProviderAnomaly(doc);
  return { doc, file: file.startsWith(root + "/") ? file.slice(root.length + 1) : file,
           sha256: createHash("sha256").update(bytes).digest("hex") };
}

const maxDate = (...ds) => ds.filter((d) => ISO.test(d || "")).sort().pop() || null;

/**
 * Wendet das Register auf die Anbieterzeilen an (rein, aendert die Eingaben nicht).
 * providerRows: [{ticker, exchange, assetType, currency, startDate, endDate, name}]
 * prevRows:     Zeilen des committeten Stamms (us-security-master.json#rows)
 * -> { rows, report } ; report null, wenn nichts angewandt wurde (Artefakte bleiben dann byte-gleich).
 */
export function applyProviderAnomaly(providerRows, prevRows, doc, today) {
  if (!doc || !doc.records.length) return { rows: providerRows, report: null };
  const active = doc.records.filter((r) => r.firstSeen <= today && today <= r.validUntil);
  if (!active.length) return { rows: providerRows, report: null };
  const dates = new Set(active.map((r) => r.startDate));
  const prevBy = new Map();
  for (const r of prevRows || []) {
    if (!r || !r.baseline_security_id || r.provider !== "tiingo") continue;
    const t = String(r.ticker).toUpperCase();
    if (!prevBy.has(t)) prevBy.set(t, []);
    prevBy.get(t).push(r);
  }
  const provBy = new Map();
  providerRows.forEach((r, i) => {
    const t = String(r.ticker || "").toUpperCase();
    if (!provBy.has(t)) provBy.set(t, []);
    provBy.get(t).push(i);
  });
  const drop = new Set(), patch = new Map(), add = [], applied = [];
  for (const [t, idx] of provBy) {
    const anom = idx.filter((i) => dates.has(providerRows[i].startDate));
    if (!anom.length) continue;
    const prev = prevBy.get(t);
    if (!prev || prev.some((p) => dates.has(p.start_date))) continue;
    const anomEnd = maxDate(...anom.map((i) => providerRows[i].endDate).filter((e, k) => e !== providerRows[anom[k]].startDate));
    for (const i of anom) drop.add(i);
    const kept = [];
    for (const p of prev) {
      /* Bestandszeile ohne Anbieterzeile (BASELINE_ONLY_...): die Anomaliezeile faellt weg, es wird keine Anbieterzeile erfunden. */
      if (p.source_provenance && p.source_provenance !== "PROVIDER_SUPPORTED_TICKERS") { kept.push({ canonicalId: p.canonical_id, baselineOnly: true }); continue; }
      const same = idx.find((i) => !drop.has(i) && providerRows[i].exchange === p.exchange && providerRows[i].startDate === p.start_date);
      /* Nur eine aktive Vorzeile laeuft unter der Anomaliezeile weiter; eine beendete reaktiviert sie nicht. */
      const end = maxDate(p.end_date, p.active_status === "ACTIVE" ? anomEnd : null, same !== undefined ? providerRows[same].endDate : null);
      if (same !== undefined) patch.set(same, end);
      else add.push({ ticker: providerRows[anom[0]].ticker, exchange: p.exchange, assetType: providerRows[anom[0]].assetType,
                      currency: p.currency || providerRows[anom[0]].currency, startDate: p.start_date, endDate: end, name: null });
      kept.push({ canonicalId: p.canonical_id, endDate: end, fromProvider: same !== undefined });
    }
    applied.push({ ticker: t, anomalyRows: anom.map((i) => ({ exchange: providerRows[i].exchange, startDate: providerRows[i].startDate, endDate: providerRows[i].endDate })), kept });
  }
  if (!applied.length) return { rows: providerRows, report: null };
  const rows = [];
  providerRows.forEach((r, i) => { if (!drop.has(i)) rows.push(patch.has(i) ? { ...r, endDate: patch.get(i) } : r); });
  rows.push(...add);
  return { rows, report: { schemaVersion: PROVIDER_ANOMALY_SCHEMA, startDates: [...dates].sort(), tickers: applied.length,
                           droppedRows: drop.size, synthesizedRows: add.length, applied: applied.sort((a, b) => a.ticker.localeCompare(b.ticker)) } };
}
