/**
 * Meldetage je CIK für das Methoden-Labor: Einreichungstage der SEC-Formulare 8-K mit Item 2.02 (Quartalszahlen) aus
 * data.sec.gov/submissions. Nur öffentliche Indexdaten, höchstens 6 Anfragen je Sekunde, Zwischenspeicher als Datei.
 * Annahme: Der Termin war vorab bekannt (Unternehmen kündigen ihn üblicherweise Wochen vorher an); eine nach Börsenschluss
 * am Folgetag eingereichte Meldung trägt den Folgetag. CIKs ohne vollständigen Index bleiben ohne Termine (gezählt).
 */
import fs from 'node:fs';
export const EARNINGS_DATES_VERSION = 'lab-earnings-dates-1.0.0';
const pad = (c) => String(c).replace(/^0+/, '').padStart(10, '0');
export const reportDates = (rec) => (rec?.form ?? []).flatMap((f, i) => (f === '8-K' && /(^|,)\s*2\.02/.test(rec.items?.[i] ?? '') ? [rec.filingDate[i]] : []));
export async function loadEarningsDates(ciks, { from, userAgent, file = null, fetchImpl = fetch, perSecond = 6, maxPages = 8, log = () => {}, deadlineMs = Infinity } = {}) {
  const cache = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}, todo = [...new Set([...ciks].map(pad))].filter((c) => !cache[c]), t0 = Date.now();
  const get = async (name) => { for (let n = 0; n < 3; n++) { try { const r = await fetchImpl(`https://data.sec.gov/submissions/${name}`, { headers: { 'User-Agent': userAgent, 'Accept-Encoding': 'gzip, deflate' }, signal: AbortSignal.timeout(30e3) }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch { /* neuer Versuch */ } await new Promise((z) => setTimeout(z, 1500 * (n + 1))); } return null; };
  let next = Date.now(), k = 0, failed = 0;
  const turn = async () => { const w = next - Date.now(); next = Math.max(next, Date.now()) + 1000 / perSecond; if (w > 0) await new Promise((z) => setTimeout(z, w)); };
  const save = () => file && fs.writeFileSync(file, JSON.stringify(cache));
  if (todo.length && userAgent) await Promise.all(Array.from({ length: 6 }, async () => {
    while (k < todo.length && Date.now() - t0 < deadlineMs) {
      const c = todo[k++]; await turn(); const j = await get(`CIK${c}.json`); if (!j?.filings?.recent) { failed++; continue; }
      let dates = reportDates(j.filings.recent), oldest = j.filings.recent.filingDate?.at(-1) ?? null, ok = true;
      const pages = (j.filings.files ?? []).filter((f) => f.filingTo >= from); if (oldest && oldest > from && pages.length > maxPages) ok = false;
      if (ok && oldest && oldest > from) for (const f of pages) { await turn(); const p = await get(f.name); if (!p) { ok = false; break; } dates = dates.concat(reportDates(p)); }
      if (!ok) failed++;
      cache[c] = { ok, dates: [...new Set(dates)].filter((d) => d >= from).sort() };
      if (k % 1000 === 0) { log(`earnings index: ${k} of ${todo.length}`); save(); }
    }
  }));
  save();
  return { dates: new Map(Object.entries(cache).filter(([, v]) => v.ok && v.dates.length).map(([c, v]) => [c, v.dates])), requested: todo.length, failed, incomplete: k < todo.length };
}
export const cikKey = pad;
