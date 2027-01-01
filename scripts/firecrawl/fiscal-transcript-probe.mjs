#!/usr/bin/env node
/* Stichprobe Mitschriften von Telefonkonferenzen (Fiscal.ai ueber Firecrawl Alexandria, events/transcript, 30 Credits je Konferenz).
 * Nur Bericht, kein Einbau: gibt es die Mitschrift, sind Sprecher und Fragerunde getrennt, und wie viele begruendende Aussagen der
 * Unternehmensleitung findet scripts/filings/statements.mjs?
 *
 * Ausgabe NUR Struktur und Zaehlungen, KEIN Wortlaut und KEINE Namen (Schedule D: keine Rohdaten; Repo und Laeufe sind oeffentlich).
 * Guthaben: vor dem ersten Credit gelesen; es bleiben mindestens 1.000 Credits.
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-transcript-probe.mjs --out=/abs/dir --keys=NASDAQ_NVDA:q3-2027,XETR_SAP:q3-2026 --budget=60
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pick } from "../filings/statements.mjs";

export const CAPABILITY = "events/transcript";
export const FLOOR = 1000;

export function shape(v, depth = 0) {
  if (v === null) return "null";
  if (Array.isArray(v)) return depth > 4 ? "array" : `array(${v.length})<${v.length ? shape(v[0], depth + 1) : "?"}>`;
  if (typeof v === "object") return depth > 4 ? "object" : `{${Object.keys(v).slice(0, 30).sort().map((k) => `${/^[A-Za-z_]{1,30}$/.test(k) ? k : "<id>"}:${shape(v[k], depth + 1)}`).join(",")}}`;
  return typeof v;
}

/** Alle Textstuecke ab 40 Zeichen, unabhaengig vom genauen Aufbau; `path` ohne Indizes. */
export function texts(v, path = "") {
  if (typeof v === "string") return v.length >= 40 && !/^https?:/.test(v) ? [{ path, text: v }] : [];
  if (Array.isArray(v)) return v.flatMap((x) => texts(x, path + "[]"));
  if (v && typeof v === "object") return Object.entries(v).flatMap(([k, x]) => texts(x, path + "." + (/^[A-Za-z_]{1,30}$/.test(k) ? k : "<id>")));
  return [];
}

export function summarize(body) {
  const all = texts(body), byPath = {};
  for (const t of all) { const p = (byPath[t.path] ||= { parts: 0, chars: 0 }); p.parts++; p.chars += t.text.length; }
  /* Nur die Unternehmensleitung: Fragen der Analysten sind keine Aussagen des Unternehmens. */
  const role = new Map((body?.speakers || []).map((x) => [x.speaker, String(x.speakerType || "")])), roles = {};
  const paras = (body?.transcript?.paragraphs || []).filter((p) => typeof p?.text === "string");
  for (const p of paras) { const r = role.get(p.speaker) || "unbekannt"; roles[r] = (roles[r] || 0) + 1; }
  const chosen = pick(paras.filter((p) => !/analyst|operator/i.test(role.get(p.speaker) || "")).map((p) => p.text)), topics = {};
  for (const c of chosen) topics[c.topic] = (topics[c.topic] || 0) + 1;
  return { shape: shape(body), textPaths: byPath, roles, sections: (body?.sections || []).map?.((x) => x.sectionType) ?? null, statements: chosen.length, topics };
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const out = arg("out"); if (!out || !isAbsolute(out)) throw new Error("--out=/abs erforderlich");
  const keys = (arg("keys", "") || "NASDAQ_NVDA:q3-2027,XETR_SAP:q3-2026").split(",").map((s) => /^([A-Z]{3,6}_[A-Z0-9.]{1,12}):(q[1-4]-20\d\d)$/.exec(s.trim())).filter(Boolean).slice(0, 5);
  const budget = Number(arg("budget", "60")); if (!(budget > 0 && budget <= 150)) throw new Error("--budget zwischen 1 und 150");
  if (!keys.length) throw new Error("--keys BOERSE_KUERZEL:q3-2026");
  const key = process.env.FIRECRAWL_API_KEY; if (!key) throw new Error("FIRECRAWL_API_KEY fehlt");
  mkdirSync(out, { recursive: true });
  const { readBalance } = await import("./credit-balance.mjs");
  const { callFiscal, CREDITS } = await import("./fiscal-sample-test.mjs");
  const bal = await fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const balance = bal ? readBalance(bal).remaining : null;
  if (!Number.isFinite(balance)) throw new Error("Guthaben nicht lesbar - kein Abruf");
  const ledger = { budget, used: 0, calls: 0, fatal: null, balance, pauseMs: 1500 }, rows = [];
  for (const [, companyKey, eventKey] of keys) {
    if (ledger.fatal) break;
    if (balance - ledger.used - CREDITS[CAPABILITY] < FLOOR) { rows.push({ companyKey, eventKey, error: "GUTHABEN_UNTERGRENZE" }); continue; }
    const r = await callFiscal(key, CAPABILITY, { companyKey, eventKey }, ledger);
    rows.push(r.skipped ? { companyKey, eventKey, error: r.skipped } : r.error ? { companyKey, eventKey, error: `${r.error.status} ${r.error.code || ""} ${r.error.message}`.slice(0, 200) } : { companyKey, eventKey, ...summarize(r.body) });
  }
  const md = "# Stichprobe Mitschriften (Fiscal.ai)\n\n```json\n" + JSON.stringify({ ledger, rows }, null, 1) + "\n```\nKein Wortlaut und keine Namen gespeichert.\n";
  writeFileSync(join(out, "summary.md"), md); console.log(md);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
