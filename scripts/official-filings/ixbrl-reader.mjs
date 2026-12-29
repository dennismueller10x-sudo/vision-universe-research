// Leser fuer amtliche iXBRL-Jahresberichte (ESEF, UKSEF): Paket (ZIP, .xbri) oder einzelne XHTML-Datei -> Kontexte und Fakten.
//
// Warum neben scripts/marketstack/europe-fundamentals-mapping.mjs#packageContexts: dessen Grenzen (32 MB Paket, 128 MB
// entpackt, nur .xhtml, zwei Zahlformate) weisen viele echte Berichte ab (Lloyds 51 MB, .html; Schweizer und skandinavische
// Zahlformate). Rueckgabe wie dort ({contexts, rawFacts}); je Fakt zusaetzlich `decimals` (Rundung laut Bericht).
// Nur Kontexte ohne Dimension (Konzernsumme) mit LEI; Erweiterungen des Emittenten werden nicht gelesen. Nichts wird
// repariert: ein nicht lesbarer Fakt fehlt.
import { zipEntries } from './de-esef-facts.mjs';

export const LIMITS = Object.freeze({ maxPackageBytes: 160 * 1024 * 1024, maxReportBytes: 420 * 1024 * 1024 });
const IFRS_NS = /^https?:\/\/xbrl\.ifrs\.org\/taxonomy\/\d{4}-\d{2}-\d{2}\/ifrs-full$/;
const day = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && Number.isFinite(Date.parse(s));

function attrsOf(s) {
  const out = {};
  for (const a of s.matchAll(/([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[a[1]] = a[2] ?? a[3];
  return out;
}

/** Zahl nach dem Format der iXBRL-Transformation; null, wenn unbekannt oder nicht lesbar. */
export function numberOf(raw, format) {
  const f = String(format || '').split(':').pop().toLowerCase().replace(/-/g, '');
  let t = raw.replace(/<[^>]+>/g, '').replace(/&(?:nbsp|#160|#xa0|#8239|#x202f|#8201|#x2009);/gi, ' ').replace(/[\s\u00a0\u202f\u2009']|&apos;|&#39;|\u2019/g, '');
  if (/^(zerodash|numdash|fixedzero|nocontent)$/.test(f)) return '0';
  if (/^num(comma)decimal(apos)?$/.test(f)) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^num(dot)decimal(apos)?$/.test(f) || !f) t = t.replace(/,/g, '');
  else return null;
  return /^\d+(?:\.\d+)?$|^\.\d+$/.test(t) && t.length < 64 ? t : null;
}

/** Dezimalstellen verschieben ohne Gleitkommafehler (43486,8 x 10^6). */
export function scaled(text, scale) {
  const [i, d = ''] = text.split('.'), n = Number(scale || 0);
  if (!Number.isInteger(n) || Math.abs(n) > 15) return NaN;
  return Number(`${i || 0}.${d || 0}e${n}`);
}

/** Einen Bericht (Text) lesen. */
export function readReport(xml) {
  if (/<!ENTITY/.test(xml.slice(0, 5000))) return null;
  const ns = new Map();
  for (const m of xml.matchAll(/xmlns:([A-Za-z_][\w.-]*)\s*=\s*["']([^"']+)["']/g)) { const s = ns.get(m[1]) || new Set(); s.add(m[2]); ns.set(m[1], s); }
  const is = (prefix, test) => [...(ns.get(prefix) || [])].some((u) => test.test(u));
  const contexts = new Map();
  for (const m of xml.matchAll(/<([A-Za-z_][\w.-]*):context\b([^>]*)>([\s\S]*?)<\/\1:context\s*>/g)) {
    if (!is(m[1], /^http:\/\/www\.xbrl\.org\/2003\/instance$/)) continue;
    const id = attrsOf(m[2]).id, body = m[3];
    if (!id || /<(?:[\w.-]+:)?(?:segment|scenario)\b/.test(body)) continue;
    const ident = body.match(/<[\w.-]+:identifier\b([^>]*)>\s*([A-Z0-9]{20})\s*</);
    if (!ident || !/^https?:\/\/standards\.iso\.org\/iso\/17442\/?$/.test(attrsOf(ident[1]).scheme || '')) continue;
    const tag = (n) => (body.match(new RegExp(`<[\\w.-]+:${n}\\b[^>]*>\\s*([0-9-]{10})(?:T00:00:00)?\\s*<`)) || [])[1] || null;
    const start = tag('startDate'), end = tag('endDate'), instant = tag('instant');
    if (instant ? !day(instant) : !day(start) || !day(end) || start >= end) continue;
    contexts.set(id, { lei: ident[2], start, end: instant || end, kind: instant ? 'instant' : 'duration' });
  }
  const units = new Map();
  for (const m of xml.matchAll(/<([A-Za-z_][\w.-]*):unit\b([^>]*)>([\s\S]*?)<\/\1:unit\s*>/g)) {
    const id = attrsOf(m[2]).id, ms = [...m[3].matchAll(/measure\b[^>]*>\s*([\w.-]+):([\w.-]+)\s*</g)];
    if (!id || !ms.length || !is(ms[0][1], /^http:\/\/www\.xbrl\.org\/2003\/iso4217$/)) continue;
    if (ms.length === 1) units.set(id, ms[0][2]);
    else if (ms.length === 2 && ms[1][2] === 'shares' && /:divide\b/.test(m[3])) units.set(id, ms[0][2] + '/shares');
  }
  /* Fakten mit Stapel: nonFraction darf verschachtelt sein (derselbe Betrag fuer zwei Konzepte). */
  const rawFacts = [], stack = [];
  for (const m of xml.matchAll(/<(\/?)([A-Za-z_][\w.-]*):nonFraction\b([^>]*)>/g)) {
    if (!m[1]) {
      if (/\/\s*$/.test(m[3])) continue;
      stack.push({ attrs: m[3], from: m.index + m[0].length }); continue;
    }
    const open = stack.pop(); if (!open) continue;
    const a = attrsOf(open.attrs), name = String(a.name || '').split(':');
    if (name.length !== 2 || !/^[A-Za-z_][\w.-]*$/.test(name[1]) || !units.has(a.unitRef) || !contexts.has(a.contextRef) || a.continuedAt) continue;
    if (m.index - open.from > 20000) continue;
    const inner = xml.slice(open.from, m.index);
    if (/:exclude\b/.test(inner)) continue;
    const t = numberOf(inner, a.format); if (t === null || (a.sign && a.sign !== '-')) continue;
    const v = scaled(t, a.scale); if (!Number.isFinite(v)) continue;
    /* Zeilen aus der Erweiterungstaxonomie des Emittenten ("Net revenue" nach Verbrauchsteuer) tragen den Vorsatz ext:, damit sie
       nie mit einem Standardkonzept gleichen Namens verwechselt werden. */
    const taxonomy = is(name[0], IFRS_NS) ? [...ns.get(name[0])].find((u) => IFRS_NS.test(u)) : null;
    const dec = a.decimals === 'INF' ? 99 : Number.isInteger(Number(a.decimals)) && a.decimals !== undefined && a.decimals !== '' ? Number(a.decimals) : null;
    rawFacts.push({ contextId: a.contextRef, concept: taxonomy ? `{${taxonomy}}${name[1]}` : `{emittent}ext:${name[1]}`, value: a.sign === '-' && v !== 0 ? -v : v, unit: units.get(a.unitRef), decimals: dec });
  }
  return { contexts, rawFacts };
}

/** Bericht eines Pakets fuer eine LEI: der lesbare mit den meisten Fakten dieses Emittenten; ohne: null. */
export function readPackage(bytes, { lei, reportFile = null } = {}) {
  const b = Buffer.from(bytes.buffer ? bytes : Buffer.from(bytes));
  if (b.length > LIMITS.maxPackageBytes) return null;
  let best = null, score = 0;
  const take = (buf, name) => {
    let p = null; try { p = readReport(buf.toString('utf8')); } catch { p = null; }
    if (!p) return;
    const n = p.rawFacts.filter((f) => p.contexts.get(f.contextId)?.lei === lei).length;
    if (n > score) { best = { ...p, report: name }; score = n; }
  };
  const walk = (buf, depth) => {
    let entries = null; try { entries = zipEntries(buf); } catch { entries = null; }
    if (!entries) { if (depth === 0 && /<(?:\w+:)?html\b/i.test(buf.subarray(0, 20000).toString('utf8'))) take(buf, null); return; }
    const names = entries.filter((e) => /\.x?html?$/i.test(e.name) && e.size <= LIMITS.maxReportBytes);
    const reports = names.filter((e) => /(^|\/)reports\//i.test(e.name));
    const named = reportFile ? names.filter((e) => e.name === reportFile || e.name.endsWith('/' + reportFile)) : [];
    for (const e of named.length ? named : reports.length ? reports : names) { try { take(e.read(), e.name); } catch { /* defekter Eintrag */ } }
    if (depth < 2) for (const e of entries) if (/\.(zip|xbri|xbr)$/i.test(e.name)) { try { walk(e.read(), depth + 1); } catch { /* defektes inneres Paket */ } }
  };
  walk(b, 0);
  return best;
}
