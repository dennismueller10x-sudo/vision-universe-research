#!/usr/bin/env node
/* Holt je Unternehmen den juengsten Quartals- oder Jahresbericht (10-Q/10-K) und die juengste Ergebnismeldung (8-K, Item 2.02,
 * Anlagen EX-99) von der SEC und schreibt die besten Aussagen (statements.mjs) als <TICKER>.json.
 *
 *   SEC_USER_AGENT=... node scripts/filings/build-statements.mjs --out=/abs/dir --tickers=NVDA,AAPL [--print]
 *
 * CIK nur aus quant/data/universe/cik-map.json (Status RESOLVED). Hoechstens 5 Anfragen je Sekunde (SEC erlaubt 10). */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { paragraphs, mdna, pick, verbatim, deepLink } from "./statements.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SCHEMA = "vu-filing-statements-1";

/** Aus submissions.filings.recent: juengster Periodenbericht und juengste Ergebnismeldung. */
export function latestFilings(sub) {
  const r = sub?.filings?.recent || {}, rows = (r.form || []).map((form, i) => ({ form, filed: r.filingDate[i], period: r.reportDate[i] || null,
    accession: r.accessionNumber[i], doc: r.primaryDocument[i], items: String(r.items?.[i] || "") }));
  rows.sort((a, b) => b.filed.localeCompare(a.filed));
  return { report: rows.find((x) => x.form === "10-Q" || x.form === "10-K") || null,
    release: rows.find((x) => x.form === "8-K" && x.items.split(",").includes("2.02")) || null };
}
export const folder = (cik, accession) => `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}/`;

/** Anlagen EX-99 aus der Uebersichtsseite einer Einreichung. */
export function exhibits(indexHtml) {
  const out = [];
  for (const row of String(indexHtml).match(/<tr[\s\S]*?<\/tr>/gi) || []) {
    const type = /<td[^>]*>\s*(EX-99[\d.]*)\s*<\/td>/i.exec(row), href = /href="([^"]+\.html?)"/i.exec(row);
    if (type && href) out.push({ type: type[1].toUpperCase(), file: href[1].split("/").pop() });
  }
  return out;
}

export function assemble({ ticker, cik, name, docs }) {
  const statements = [], seen = new Set(), meta = [];
  docs.forEach((d) => {
    const paras = paragraphs(d.html), body = d.kind === "report" ? mdna(paras) : paras;
    const chosen = pick(body, d.kind === "report" ? {} : { perTopic: 3, max: 12 }).filter((s) => verbatim(s.text, paras) && !seen.has(s.text));
    const di = meta.push({ kind: d.kind, form: d.form, period: d.period, filed: d.filed, url: d.url, paragraphs: body.length }) - 1;
    for (const s of chosen) { seen.add(s.text); statements.push({ id: "s" + (statements.length + 1), topic: s.topic, text: s.text, doc: di, url: deepLink(d.url, s.text) }); }
  });
  return { schema: SCHEMA, ticker, cik, name, docs: meta, statements };
}

function client(ua) {
  let last = 0;
  return async (url) => {
    const wait = last + 200 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    for (let i = 0; ; i++) {
      const res = await fetch(url, { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(60000) });
      if (res.ok) return res;
      if (i >= 2 || ![429, 500, 502, 503].includes(res.status)) throw new Error(`HTTP ${res.status} ${url}`);
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  };
}

export async function company(ticker, { get, cikMap }) {
  const id = cikMap[ticker]; if (!id || id.status !== "RESOLVED") throw new Error("CIK nicht eindeutig");
  const sub = await (await get(`https://data.sec.gov/submissions/CIK${id.cik}.json`)).json();
  const { report, release } = latestFilings(sub), docs = [];
  if (report) { const url = folder(id.cik, report.accession) + report.doc;
    docs.push({ kind: "report", form: report.form, period: report.period, filed: report.filed, url, html: await (await get(url)).text() }); }
  if (release) { const base = folder(id.cik, release.accession);
    const list = exhibits(await (await get(`${base}${release.accession}-index.htm`)).text());
    for (const x of list.slice(0, 3)) docs.push({ kind: "release", form: "8-K " + x.type, period: release.period, filed: release.filed, url: base + x.file, html: await (await get(base + x.file)).text() }); }
  if (!docs.length) throw new Error("kein Bericht gefunden");
  return assemble({ ticker, cik: id.cik, name: id.name, docs });
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const out = arg("out"); if (!out || !isAbsolute(out)) throw new Error("--out=/abs erforderlich");
  const tickers = arg("tickers", "").split(",").map((s) => s.trim().toUpperCase()).filter((s) => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(s));
  if (!tickers.length) throw new Error("--tickers erforderlich");
  const ua = process.env.SEC_USER_AGENT; if (!ua) throw new Error("SEC_USER_AGENT fehlt");
  const cikMap = JSON.parse(readFileSync(join(ROOT, "quant/data/universe/cik-map.json"), "utf8")).byTicker;
  mkdirSync(out, { recursive: true });
  const get = client(ua); let bad = 0;
  for (const t of tickers) {
    try {
      const c = await company(t, { get, cikMap });
      writeFileSync(join(out, t + ".json"), JSON.stringify(c) + "\n");
      console.log(`## ${t}: ${c.statements.length} Aussagen aus ${c.docs.map((d) => `${d.form} (${d.paragraphs} Absaetze)`).join(", ")}`);
      if (process.argv.includes("--print")) for (const s of c.statements) console.log(`[${s.topic}] (${c.docs[s.doc].form}) ${s.text}`);
    } catch (e) { bad++; console.log(`## ${t}: Fehler ${String(e.message).slice(0, 160)}`); }
  }
  if (bad === tickers.length) process.exit(1);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
