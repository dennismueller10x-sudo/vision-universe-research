/* Zusatz-Adapter HSBC und Janus Henderson (gleicher Vertrag wie scripts/vorsorge/lib/issuers.mjs).

   HSBC (assetmanagement.hsbc.de, Privatanleger DE):
     Die oeffentliche Fondsseite holt sich fuer jede Komponente ein kurzlebiges JWT ueber
     POST /api/v1/token/issue (X-Country/X-Language/X-Component, ohne Anmeldung) und schickt
     es als Bearer an /api/v1/nav/* bzw. /api/v1/detail/*. Wir machen genau das Gleiche.
     Bestaende kommen als altes .xls (BIFF8) -> eigener Minimal-Leser (OLE2 + BIFF8) unten.
     NAV-Historie kommt als .xlsx ohne Zellreferenzen -> eigener Minimal-Leser unten.
     KID: /api/v1/download/document/<isin>/de/de/priips (deutsches Basisinformationsblatt).
   Janus Henderson (janushenderson.com/de-de/investor):
     ETF-Liste ueber den oeffentlichen WP-REST-Endpunkt get_tab_data (filterEMEAetfs),
     Fakten, vollstaendige Bestaende und KID-Link aus der HTML-Fondsseite. Letzter Anteilswert je Klasse aus der Liste, keine NAV-Reihe
     (die Seite zeigt nur Balken der Wertentwicklung). Die Produktsuche (403) wird nicht genutzt. */
import { inflateRawSync } from "node:zlib";
import { helpers } from "./issuers.mjs";
import { xlsxRows } from "./xlsx.mjs";

const { num, isoDate } = helpers;
const pctRows = (rows) => rows.filter((p) => p.gewicht != null && Number.isFinite(p.gewicht));
const scaleToPercent = (rows) => {
  const sum = rows.reduce((s, p) => s + (p.gewicht || 0), 0);
  return sum > 0 && sum < 1.5 ? rows.map((p) => ({ ...p, gewicht: p.gewicht * 100 })) : rows;
};
const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
/** Deutsche Zahl ("554.306.500 USD", "0,250 %", "25,22") -> Number. */
const deNum = (v) => {
  if (v == null) return null;
  const m = String(v).match(/-?\d[\d.]*(?:,\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const DE_MON = { jan: 1, feb: 2, mrz: 3, "mär": 3, mar: 3, apr: 4, mai: 5, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, dez: 12, dec: 12 };
/** "20.Aug 2020" / "17.Dez 2026" -> ISO */
const deDate = (v) => {
  const m = String(v ?? "").match(/(\d{1,2})\.?\s*([A-Za-zä]{3})[a-zä.]*\s*(\d{4})/i);
  if (m) { const mo = DE_MON[m[2].toLowerCase()]; if (mo) return `${m[3]}-${String(mo).padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  return isoDate(v);
};
const excelDate = (v) => { const n = Number(v); return Number.isFinite(n) && n > 20000 && n < 80000 ? new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10) : null; };
const ddmmyyyy = (s) => { const m = String(s ?? "").match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const ertrag = (s) => (/acc|thesaur/i.test(s || "") ? "thesaurierend" : /dist|aussch/i.test(s || "") ? "ausschüttend" : s || null);

/* ================================================================= Minimal-Leser */
/** OLE2/CFB: Stream mit Namen lesen (z. B. "Workbook"). */
function cfbStream(buf, wanted = /^(Workbook|Book)$/) {
  if (buf.readUInt32LE(0) !== 0xe011cfd0) throw Error("xls: kein OLE2");
  const ss = 1 << buf.readUInt16LE(30), mss = 1 << buf.readUInt16LE(32);
  const sec = (n) => 512 + n * ss;
  const difat = [];
  for (let i = 0; i < 109; i++) { const v = buf.readInt32LE(76 + i * 4); if (v >= 0) difat.push(v); }
  let dn = buf.readInt32LE(68), dcount = buf.readUInt32LE(72);
  while (dn >= 0 && dcount-- > 0) { for (let i = 0; i < ss / 4 - 1; i++) { const v = buf.readInt32LE(sec(dn) + i * 4); if (v >= 0) difat.push(v); } dn = buf.readInt32LE(sec(dn) + ss - 4); }
  const fat = [];
  for (const s of difat) for (let i = 0; i < ss / 4; i++) fat.push(buf.readInt32LE(sec(s) + i * 4));
  const chain = (start, table) => { const out = []; for (let s = start, g = 0; s >= 0 && g < 1e6; s = table[s], g++) out.push(s); return out; };
  const read = (start) => Buffer.concat(chain(start, fat).map((s) => buf.subarray(sec(s), sec(s) + ss)));
  const dir = read(buf.readInt32LE(48));
  const entries = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = dir.readUInt16LE(o + 64);
    entries.push({ name: dir.toString("utf16le", o, o + Math.max(0, nl - 2)), type: dir[o + 66], start: dir.readInt32LE(o + 116), size: dir.readUInt32LE(o + 120) });
  }
  const e = entries.find((x) => x.type === 2 && wanted.test(x.name));
  if (!e) throw Error("xls: kein Workbook-Stream");
  if (e.size >= buf.readUInt32LE(56)) return read(e.start).subarray(0, e.size);
  const mini = read(entries[0].start), mfat = [];
  const mf = read(buf.readInt32LE(60));
  for (let i = 0; i < mf.length / 4; i++) mfat.push(mf.readInt32LE(i * 4));
  return Buffer.concat(chain(e.start, mfat).map((s) => mini.subarray(s * mss, (s + 1) * mss))).subarray(0, e.size);
}
/** BIFF8 (.xls): Zeilen des ersten Arbeitsblatts als Array von Arrays (Strings/Zahlen). */
export function xlsRows(buf) {
  const wb = cfbStream(buf);
  const recs = [];
  for (let o = 0; o + 4 <= wb.length;) { const t = wb.readUInt16LE(o), l = wb.readUInt16LE(o + 2); recs.push({ t, d: wb.subarray(o + 4, o + 4 + l), o }); o += 4 + l; }
  // SST mit CONTINUE-Grenzen
  const sst = [];
  const si = recs.findIndex((r) => r.t === 0x00fc);
  if (si >= 0) {
    const parts = [recs[si].d];
    for (let k = si + 1; k < recs.length && recs[k].t === 0x003c; k++) parts.push(recs[k].d);
    let p = 0, pos = 8; // Teil-Index, Position im Teil
    const need = () => { if (pos >= parts[p].length) { p++; pos = 0; } };
    const u8 = () => { need(); return parts[p][pos++]; };
    const u16 = () => u8() | (u8() << 8);
    const u32 = () => (u16() | (u16() << 16)) >>> 0;
    const skip = (n) => { while (n > 0) { need(); const k = Math.min(n, parts[p].length - pos); pos += k; n -= k; } };
    const count = parts[0].readUInt32LE(4);
    for (let i = 0; i < count && p < parts.length; i++) {
      let cch = u16(), fl = u8(); const rich = fl & 8 ? u16() : 0, ext = fl & 4 ? u32() : 0;
      let s = "";
      while (cch > 0) {
        if (pos >= parts[p].length) { p++; pos = 0; fl = parts[p][pos++]; } // neuer Teil: Flag-Byte
        const wide = fl & 1, avail = Math.floor((parts[p].length - pos) / (wide ? 2 : 1)), n = Math.min(cch, avail);
        s += wide ? parts[p].toString("utf16le", pos, pos + 2 * n) : parts[p].toString("latin1", pos, pos + n);
        pos += n * (wide ? 2 : 1); cch -= n;
      }
      skip(rich * 4 + ext);
      sst.push(s);
    }
  }
  // erstes Arbeitsblatt: zweiter BOF
  const bofs = recs.map((r, i) => (r.t === 0x0809 ? i : -1)).filter((i) => i >= 0);
  const rows = [];
  const put = (r, c, v) => { (rows[r] ||= [])[c] = v; };
  const rk = (v) => { let n; if (v & 2) n = v >> 2; else { const b = Buffer.alloc(8); b.writeInt32LE(v & 0xfffffffc, 4); n = b.readDoubleLE(0); } return v & 1 ? n / 100 : n; };
  const xstr = (d, o) => { const cch = d.readUInt16LE(o), fl = d[o + 2]; return fl & 1 ? d.toString("utf16le", o + 3, o + 3 + 2 * cch) : d.toString("latin1", o + 3, o + 3 + cch); };
  let pendingFormula = null;
  for (let i = (bofs[1] ?? 0) + 1; i < recs.length && recs[i].t !== 0x000a; i++) {
    const { t, d } = recs[i];
    if (t === 0x00fd) put(d.readUInt16LE(0), d.readUInt16LE(2), sst[d.readUInt32LE(6)] ?? "");
    else if (t === 0x0203) put(d.readUInt16LE(0), d.readUInt16LE(2), d.readDoubleLE(6));
    else if (t === 0x027e) put(d.readUInt16LE(0), d.readUInt16LE(2), rk(d.readInt32LE(6)));
    else if (t === 0x00bd) { const r = d.readUInt16LE(0), c0 = d.readUInt16LE(2); for (let k = 0; 4 + k * 6 + 6 <= d.length - 2; k++) put(r, c0 + k, rk(d.readInt32LE(4 + k * 6 + 2))); }
    else if (t === 0x0204) put(d.readUInt16LE(0), d.readUInt16LE(2), xstr(d, 6));
    else if (t === 0x0006) { const r = d.readUInt16LE(0), c = d.readUInt16LE(2); if (d.readUInt16LE(12) === 0xffff) { if (d[6] === 0) pendingFormula = [r, c]; else put(r, c, d[6] === 1 ? d[8] : ""); } else put(r, c, d.readDoubleLE(6)); }
    else if (t === 0x0207 && pendingFormula) { put(pendingFormula[0], pendingFormula[1], xstr(d, 0)); pendingFormula = null; }
  }
  return Array.from(rows, (r) => Array.from(r || [], (v) => (v === undefined ? "" : v)));
}
/** XLSX ohne Zellreferenzen (HSBC-NAV-Export): Zeilen als Strings. */
export function xlsxLooseRows(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 65557; i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Error("xlsx: kein Zip");
  const files = {};
  for (let n = 0, off = buf.readUInt32LE(eocd + 16); n < buf.readUInt16LE(eocd + 10); n++) {
    const method = buf.readUInt16LE(off + 10), csize = buf.readUInt32LE(off + 20), nlen = buf.readUInt16LE(off + 28), elen = buf.readUInt16LE(off + 30), clen = buf.readUInt16LE(off + 32), lho = buf.readUInt32LE(off + 42);
    files[buf.toString("utf8", off + 46, off + 46 + nlen)] = { method, csize, lho };
    off += 46 + nlen + elen + clen;
  }
  const read = (name) => { const e = files[name]; if (!e) return null; const s = e.lho + 30 + buf.readUInt16LE(e.lho + 26) + buf.readUInt16LE(e.lho + 28); const d = buf.subarray(s, s + e.csize); return (e.method === 8 ? inflateRawSync(d) : d).toString("utf8"); };
  const unx = (s) => String(s).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const shared = [];
  const ss = read("xl/sharedStrings.xml");
  if (ss) for (const m of ss.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)) shared.push([...m[1].matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map((t) => unx(t[1])).join(""));
  const sheet = Object.keys(files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const xml = read(sheet) || "";
  const rows = [];
  for (const r of xml.matchAll(/<(?:\w+:)?row\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
    const cells = [];
    for (const c of (r[1] || "").matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const typ = (c[1].match(/t="(\w+)"/) || [])[1], v = ((c[2] || "").match(/<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/) || [])[1];
      const ref = (c[1].match(/r="([A-Z]+)\d+"/) || [])[1];
      const col = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : cells.length;
      cells[col] = typ === "s" ? shared[Number(v)] ?? "" : typ === "inlineStr" ? unx(((c[2] || "").match(/<(?:\w+:)?t[^>]*>([\s\S]*?)<\//) || [])[1] || "") : v != null ? unx(v) : "";
    }
    rows.push(Array.from(cells, (x) => x ?? ""));
  }
  return rows;
}

/* ===================================================================== HSBC */
const HS = "https://www.assetmanagement.hsbc.de";
const HS_PAGE = { country: "DE", language: "DE", investorType: "INDV" };
const HS_NAV = { dataUrl: { url: "/api/v1/nav/funds", id: "e0FFNDg5MTJELUFEMzEtNEQ5RC04MzA4LTdBQzZERTgyQTc4Rn0=" } };
const HS_DETAIL = { presentation: { url: "/api/v1/detail/presentation", id: "ezhEMjE1OTQxLUY3ODktNERBMy05MkM1LUZGMkQ4MTM2MjRFM30=" } };
const hsTokens = new Map(); // Komponente -> { jwt, exp }
async function hsToken(http, component) {
  const c = hsTokens.get(component);
  if (c && c.exp - 60 > Date.now() / 1000) return c.jwt;
  const jwt = (await http.req(HS + "/api/v1/token/issue", { method: "POST", body: "", as: "text", headers: { "X-Country": "DE", "X-Language": "DE", "X-Component": component } })).trim();
  let exp = Date.now() / 1000 + 600;
  try { exp = JSON.parse(Buffer.from(jwt.split(".")[1], "base64url").toString()).exp || exp; } catch { /* Standard */ }
  hsTokens.set(component, { jwt, exp });
  return jwt;
}
async function hsPost(http, url, component, body, as = "json") {
  const jwt = await hsToken(http, component);
  return http.req(url.startsWith("http") ? url : HS + url, { method: "POST", as, body: JSON.stringify(body), headers: { "content-type": "application/json", authorization: "Bearer " + jwt } });
}
const MONATE = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
/** "23.Dez 2026" -> 2026-12-23 */
export function deTag(s) {
  const m = String(s).match(/^(\d{1,2})\.\s*([A-Za-zä]{3})[a-zä]*\.?\s*(\d{4})/), i = m ? MONATE.indexOf(m[2].toLowerCase().replace("mrz", "mär")) : -1;
  return i < 0 ? null : `${m[3]}-${String(i + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
}
/** Waehrung, in der die HSBC-Liste den Anteilswert gerade zeigt (ausgewaehlte Option der Waehrungsspalte). */
export function hsWaehrung(data) {
  const d = (data || []).find((x) => x.columnId === "DropDown_PriceCurrency");
  return (d?.groups || []).flatMap((g) => g.options || []).find((o) => o.id === d.selected)?.value || null;
}
/** HSBC-Bestandsdatei in drei Aufbauten: Index-ETFs (.xls, Spalte Weighting), Anleihen-ETFs (.xlsx, nur Marktwerte, keine ISIN)
    und Geldmarktfonds (.xlsx, "Portfolio holdings listing"). Die beiden .xlsx-Aufbauten wurden bis 30.12.2026 nicht gelesen. */
export function hsbcBestand(rows) {
  let positionen = [], stand = null;
  const mw = rows.findIndex((r) => r.includes("SecurityNameTPAProvided"));
  if (mw >= 0) {
    const k = Object.fromEntries(rows[mw].map((c, i) => [c, i])), z = rows.slice(mw + 1).filter((r) => r[k.SecurityNameTPAProvided] && Number.isFinite(Number(r[k.MarketValue])));
    const summe = z.reduce((s, r) => s + Number(r[k.MarketValue]), 0);
    if (!(summe > 0)) return { stand, positionen };
    // Buchungszeilen haben weder Kupon noch Faelligkeit; das Papier selbst schon.
    return { stand: ddmmyyyy(z[0][k.PortfolioDate]), positionen: z.map((r) => ({ name: r[k.SecurityNameTPAProvided], isin: null, ticker: null, gewicht: (Number(r[k.MarketValue]) / summe) * 100, land: null, sektor: null,
      klasse: r[k.MaturityDate] ? "Bond" : r[k.Coupon] ? "Fonds" : "Cash" })) };
  }
  const gm = rows.findIndex((r) => r.includes("Issuer Name") && r.includes("%"));
  if (gm >= 0) {
    const H = rows[gm], at = (n) => H.indexOf(n), z = rows.slice(gm + 1).filter((r) => r[at("Issuer Name")] && Number.isFinite(Number(r[at("%")] || NaN)));
    stand = rows.slice(0, gm).map((r) => excelDate(r[0])).find(Boolean) || null;
    return { stand, positionen: z.map((r) => ({ name: r[at("Issuer Name")], isin: ISIN_RE.test(r[at("ISIN")] || "") ? r[at("ISIN")] : null, ticker: null, gewicht: Number(r[at("%")]) * 100, land: r[at("Country Risk")] || null, sektor: null, klasse: "Geldmarkt" })) };
  }
  const hi = rows.findIndex((r) => r.some((c) => /^ISIN$/i.test(String(c))) && r.some((c) => /Weight/i.test(String(c))));
  const H = (rows[hi] || []).map(String), at = (re) => H.findIndex((c) => re.test(c));
  const iI = at(/^ISIN$/i), iN = at(/SecurityName|^Name$/i), iW = at(/Weight/i), iC = at(/^Country/i), iS = at(/Sector/i), iK = at(/Asset/i), iT = at(/Ticker/i);
  const dRow = rows.find((r) => /^Date$/i.test(String(r[0])));
  stand = dRow ? excelDate(dRow[1]) || isoDate(dRow[1]) : null;
  if (hi >= 0) positionen = rows.slice(hi + 1).filter((r) => r[iN]).map((r) => ({ name: String(r[iN]).trim(), isin: ISIN_RE.test(String(r[iI] || "")) ? r[iI] : null, ticker: iT >= 0 ? r[iT] || null : null, gewicht: typeof r[iW] === "number" ? r[iW] : num(r[iW]), land: iC >= 0 ? r[iC] || null : null, sektor: iS >= 0 ? r[iS] || null : null, klasse: iK >= 0 ? r[iK] || null : null }));
  return { stand, positionen };
}
const hsbc = {
  id: "hsbc",
  async index(http) {
    const out = new Map();
    for (let page = 1, pages = 1; page <= pages && page <= 10; page++) {
      const j = await hsPost(http, HS_NAV.dataUrl.url, HS_NAV.dataUrl.id, { appliedFilters: [], paging: { fundsPerPage: 100, currentPage: page }, view: "Prices", searchTerm: [], selectedValues: [], pageInformation: { ...HS_PAGE, ...HS_NAV, forceHttps: true } });
      pages = j?.paging?.totalPages || 1;
      for (const f of j?.funds || []) {
        if (!/\bETF\b/i.test(f.name || "")) continue;
        for (const sc of f.shareClasses || []) if (ISIN_RE.test(sc.isin || "")) {
          // Die Liste nennt Anteilswert und Stand jeder Klasse: ein Sammelabruf fuer den taeglichen Lauf.
          const z = (k) => String((sc.data || []).find((x) => x.columnId === k)?.value ?? "").trim();
          out.set(sc.isin, { id: sc.isin, name: f.name, klasse: sc.name, fundId: f.id, navWert: deNum(z("Nav")), navWaehrung: hsWaehrung(sc.data), stichtag: deTag(z("PriceDate")) });
        }
      }
    }
    return out;
  },
  async fund(http, isin, meta = {}) {
    const PI = { ...HS_PAGE, shareId: isin, forceHttps: true };
    // Detailseite lehnt manche Anteilsklassen ab (HTTP 400): dann ohne Kennzahlen weiter, die Bestandsdatei ist eigenstaendig.
    const pres = await hsPost(http, HS_DETAIL.presentation.url, HS_DETAIL.presentation.id, { pageInformation: PI }).catch(() => null);
    const ex = pres?.exchange?.items?.[0];
    const sel = { exchange: ex?.id || "nonetf", currency: ex?.selected || ex?.currency?.[0]?.options?.[0]?.id, performance: pres?.performance?.selected || pres?.performance?.items?.[0]?.id };
    const tabs = pres?.tabs || [];
    const wanted = [/^Überblick/i, /Kurse und Gebühren/i, /^Einzelheiten/i];
    const items = {}; let navLink = null;
    for (const t of tabs) {
      if (!wanted.some((re) => re.test(t.title || ""))) continue;
      const lists = (t.sections || []).filter((s) => s.type === "List");
      for (const s of /^Überblick/i.test(t.title) ? lists.slice(0, 1) : lists) {
        try {
          const l = await hsPost(http, s.requestUrl.url, s.requestUrl.id, { ...s.payload, ...sel, pageInformation: PI });
          for (const it of l?.items || []) {
            if (it.title && !(it.title in items)) items[it.title] = it.value;
            if (/fund-history/.test(it.link || "") && it.componentId) navLink = { id: it.link.match(/[?&]id=([^&]+)/)?.[1], component: it.componentId };
          }
        } catch { /* Abschnitt optional */ }
      }
    }
    const g = (re) => { const k = Object.keys(items).find((x) => re.test(x)); return k ? String(items[k]).replace(/<[^>]+>/g, " ").trim() : null; };
    const ter = deNum(g(/Laufende Kosten/i));
    const aum = g(/Verwaltetes Vermögen des Fonds|Fondsvolumen/i);
    const fakten = {
      name: pres?.fundInformation?.title || meta.name || null, ter, laufendeKosten: ter,
      auflage: deDate(g(/Auflegungsdatum der Anteilsklasse/i) || g(/Auflegungsdatum/i)),
      replikation: g(/Nachbildungsmethode|Replikation/i), ertragsverwendung: ertrag(g(/Behandlung von Dividenden|Ertragsverwendung/i)),
      fondsvolumen: deNum(aum), waehrung: g(/Basiswährung/i) || (aum || "").match(/[A-Z]{3}\s*$/)?.[0] || null,
    };
    // Bestaende (.xls BIFF8)
    let positionen = [], stand = null;
    try {
      const buf = await http.req(`${HS}/api/v1/download/document/${isin.toLowerCase()}/de/de/holdings`, { as: "buffer" });
      ({ stand, positionen } = hsbcBestand(buf.subarray(0, 2).toString("latin1") === "PK" ? xlsxRows(buf) : xlsRows(buf)));
    } catch { /* ohne Bestaende */ }
    // NAV-Historie (.xlsx ueber fund-history)
    let nav = null;
    if (navLink?.id) {
      try {
        const buf = await hsPost(http, "/api/v1/detail/fund-history", navLink.component, { id: navLink.id, ...sel, pageInformation: PI }, "buffer");
        const rows = xlsxLooseRows(buf);
        const hi = rows.findIndex((r) => /^Datum$|^Date$/i.test(r[0]) && r.some((c) => /^NAV$/i.test(c)));
        const iN = (rows[hi] || []).findIndex((c) => /^NAV$/i.test(c)), iC = (rows[hi] || []).findIndex((c) => /Währung|Currency/i.test(c));
        const mdy = (s) => { const m = String(s).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}` : null; };
        const reihe = hi < 0 ? [] : rows.slice(hi + 1).map((r) => [mdy(r[0]), deNum(r[iN])]).filter(([d, v]) => d && v != null).sort((a, b) => (a[0] < b[0] ? -1 : 1));
        if (reihe.length) nav = { art: "nav", reihe, waehrung: rows[hi + 1]?.[iC] || null };
      } catch { /* ohne NAV */ }
    }
    return { fakten, holdings: { stand, positionen: scaleToPercent(pctRows(positionen)) }, kidUrl: `${HS}/api/v1/download/document/${isin.toLowerCase()}/de/de/priips`, nav };
  },
};

/* ========================================================== Janus Henderson */
const JH = "https://www.janushenderson.com/de-de/investor";
const htmlText = (s) => String(s).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&#8217;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
/** Janus rechnet die Gewichte abgesicherter Klassen in deren Waehrung um (Summe 8 % bei SEK, 130 % bei GBP): auf 100 % zurueck. */
export const aufHundert = (rows) => {
  const sum = rows.reduce((s, p) => s + p.gewicht, 0);
  return sum > 1 && Math.abs(sum - 100) > 3 ? rows.map((p) => ({ ...p, gewicht: (p.gewicht / sum) * 100 })) : scaleToPercent(rows);
};
const janus = {
  id: "janus",
  async index(http) {
    const j = await http.req(`${JH}/wp-json/jhenderson/v1/product_filters/get_tab_data?content_name=filterEMEAetfs`, { headers: { accept: "application/json" } });
    const out = new Map();
    for (const p of j?.products || []) for (const sc of p.shareClasses || []) {
      if (!ISIN_RE.test(sc.isin || "") || /Non-ETF/i.test(sc.name || "")) continue;
      out.set(sc.isin, { id: sc.isin, name: `Janus Henderson ${p.productName} ${sc.name}`.trim(), url: sc.permalink || null, ticker: sc.ticker, klasse: sc.name, fondsvolumen: p.fundAumValue ?? null, aumWaehrung: p.fundAumCurrency || p.baseCurrency || null, waehrung: p.baseCurrency || p.currency || null, assetClass: (p.assetClasses || [])[0] || null,
        navWert: num(sc.nav), stichtag: ddmmyyyy(sc.navDate), navWaehrung: sc.currencyCode || sc.currency || null });
    }
    return out;
  },
  async fund(http, isin, meta = {}) {
    let url = meta.url;
    if (!url) { const m = (await this.index(http)).get(isin); if (!m) throw Error("JH: ISIN nicht in ETF-Liste"); Object.assign(meta, m); url = m.url; }
    const html = await http.req(url, { as: "text" });
    const body = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ");
    const lines = body.replace(/<[^>]+>/g, "\n").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&#8217;/g, "'").split("\n").map((l) => l.trim()).filter(Boolean);
    const after = (label, from = 0) => { const i = lines.findIndex((l, k) => k >= from && l === label); return i >= 0 ? lines[i + 1] : null; };
    const scStart = lines.findIndex((l) => l === "Fakten zur Anteilsklasse");
    const terRaw = after("Gesamtkostenquote (TER)", Math.max(0, scStart));
    const ocRaw = after("Laufende Gebühren");
    const fakten = {
      name: meta.name || null, ter: num(terRaw), laufendeKosten: num(ocRaw) ?? num(terRaw),
      auflage: ddmmyyyy(after("Auflegung der Anteilsklasse") || after("Auflegungsdatum")),
      replikation: after("Replikationsmethode") || (/aktiv gemanagt|aktiv verwaltet|actively managed/i.test(body) || /\bActive\b/i.test(meta.name || "") ? "Aktiv verwaltet" : /nachzubilden|nachbilden|Nachbildung/i.test(body) ? "Indexnachbildung" : null),
      ertragsverwendung: ertrag(after("Ausschüttungsart", Math.max(0, scStart)) || meta.klasse),
      fondsvolumen: meta.fondsvolumen ?? num(lines[lines.findIndex((l) => l === "Fund Assets") + 2]), // Fondsebene, Waehrung meta.aumWaehrung
      waehrung: meta.aumWaehrung || after("Basiswährung") || meta.waehrung || null,
    };
    // vollstaendige Bestaende: erste Tabelle mit data-key-ISIN-Zellen
    let positionen = [], stand = null;
    const tStart = html.search(/Vollst(ä|&auml;)ndige Portfoliopositionen/);
    if (tStart >= 0) {
      const tEnd = html.indexOf("</table>", tStart);
      const tbl = html.slice(tStart, tEnd > 0 ? tEnd : undefined);
      stand = ddmmyyyy((tbl.match(/\(Stand\s*<span[^>]*>([^<]+)</) || [])[1]);
      for (const tr of tbl.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
        const name = (tr[1].match(/<th[^>]*scope="row"[^>]*>([\s\S]*?)<\/th>/) || [])[1];
        if (!name) continue;
        const cell = (k) => { const m = tr[1].match(new RegExp(`class="data-key-${k.replace(/[()%]/g, "\\$&")}"[^>]*>([\\s\\S]*?)</td>`)); return m ? htmlText(m[1]) : null; };
        const is = cell("ISIN");
        positionen.push({ name: htmlText(name), isin: ISIN_RE.test(is || "") ? is : null, ticker: null, gewicht: num(cell("Weight (%)")), land: null, sektor: null, klasse: cell("Asset Class") || null });
      }
    }
    const kid = html.match(/data-name="KID"[^>]*href="([^"]+)"/) || html.match(/href="([^"]+)"[^>]*data-name="KID"/);
    return { fakten, holdings: { stand, positionen: aufHundert(pctRows(positionen)) }, kidUrl: kid ? kid[1] : null, nav: null };
  },
};

import { lg, firsttrust } from "./issuers-zielgruppe.mjs";
import { KLEIN_ADAPTERS } from "./issuers-klein.mjs";
export const EXTRA_ADAPTERS = { hsbc, janus, lg, firsttrust, ...KLEIN_ADAPTERS };
export { hsbc, janus };
