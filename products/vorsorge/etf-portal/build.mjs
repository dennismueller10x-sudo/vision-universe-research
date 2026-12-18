// Baut die Daten des internen ETF-Portals: ETF-Zeilen, Firmenverzeichnis (mit Quant-Faktoren und
// Geschaeftszahlen), Bestaende in Schards. Aufruf: node build.mjs <merged-dir> <out-dir>
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { land as normLand, sektor as normSektor } from "./norm.mjs";
const [dir, out] = process.argv.slice(2);
const R = "/home/user/vision-universe-research/";
const S = "/tmp/claude-0/s/118462973465/scratchpad/";
const J = (p) => JSON.parse(readFileSync(p, "utf8"));
const fonds = J(dir + "/fonds.json"), best = J(dir + "/bestaende.json"), navs = J(dir + "/nav.json");
const lsx = new Set(readFileSync(S + "broker/lsx_etf_isins.txt", "utf8").split(/\s+/).filter(Boolean));
const MAXPOS = 600;
export const shardOf = (isin) => { let h = 0; for (const c of isin) h = (h * 31 + c.charCodeAt(0)) >>> 0; return String(h % 64).padStart(2, "0"); };

/* FX fuer Volumen */
const ecb = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml").then((r) => r.text());
const FX = Object.fromEntries([...ecb.matchAll(/currency='([A-Z]{3})' rate='([\d.]+)'/g)].map((m) => [m[1], Number(m[2])])); FX.EUR = 1; FX.GBX = FX.GBP * 100;
const eur = (v, w) => (v == null || !FX[w || "EUR"] ? null : v / FX[w || "EUR"]);
const r2 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 100) / 100);

/* Firmen-Stammdaten: CUSIP -> Ticker, Europa-ISIN -> securityId */
const cusip = J(R + "hedgefonds/data/cusip-map.json");
const glob = J(R + "discover/data/search/GLOBAL.json").entries;
const euByIsin = new Map(glob.filter((e) => e.isin).map((e) => [e.isin, e]));
const usByTicker = new Map(glob.filter((e) => e.region === "US").map((e) => [e.ticker, e]));
const shardKey = (t) => { const k = String(t).toUpperCase().replace(/[^A-Z0-9]/g, "_"); return (k + "_").slice(0, 2); };
const fe = new Map();
const feSecurity = (t) => {
  const k = shardKey(t);
  if (!fe.has(k)) { const p = R + `quant/data/product/factor-evidence-v1/${k}.json.gz`; fe.set(k, existsSync(p) ? JSON.parse(gunzipSync(readFileSync(p))).securities || {} : {}); }
  return fe.get(k)[t] || null;
};
const FACT = ["quality", "growth", "momentum", "value", "profitability", "revisions", "risk"];
const comp = (rec, f, id) => rec?.factors?.[f]?.components?.find((c) => c.id === id)?.raw ?? null;
const stockFile = (t) => { const p = R + `discover/data/stocks/US_REAL/${t}.json`; if (!existsSync(p)) return null; try { return J(p); } catch { return null; } };

/* Firmenverzeichnis aus den Bestaenden */
const firmen = [], firmIdx = new Map();
const tickerFor = (p) => {
  if (p.isin?.startsWith("US") && cusip[p.isin.slice(2, 11)]) return cusip[p.isin.slice(2, 11)].ticker;
  if (p.ticker && (!p.isin || p.isin.startsWith("US"))) { const t = String(p.ticker).split(/\s/)[0].toUpperCase(); if (usByTicker.has(t)) return t; }
  return null;
};
function firmKey(p) {
  const t = tickerFor(p);
  if (t) return "T:" + t;
  if (p.isin) return "I:" + p.isin;
  return "N:" + String(p.name || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
function firm(p) {
  const key = firmKey(p);
  if (firmIdx.has(key)) return firmIdx.get(key);
  const i = firmen.length; firmIdx.set(key, i);
  const f = { n: p.name, i: p.isin || null, l: normLand(p.land), s: normSektor(p.sektor), k: p.klasse || null };
  if (key.startsWith("T:")) {
    const t = key.slice(2), e = usByTicker.get(t), rec = feSecurity(t);
    f.t = t; f.n = e?.n || p.name; f.h = `/aktie/#/${t}`;
    if (rec) {
      f.q = rec.profileMean?.state === "AVAILABLE" ? r2(rec.profileMean.score) : null;
      f.qr = rec.profileMean?.place ? [rec.profileMean.place, rec.profileMean.of] : null;
      f.fx = FACT.map((x) => (rec.factors?.[x]?.score == null ? null : Math.round(rec.factors[x].score)));
      f.mc = rec.marketCap ? Math.round(rec.marketCap / 1e6) : null;
      const ey = comp(rec, "value", "earningsYield"); f.kgv = ey > 0 ? r2(1 / ey) : null;
      // Bewertung: Renditen aus dem Quant-Wert-Faktor (Kennzahl je Unternehmenswert bzw. Marktwert)
      f.y = { e: ey, s: comp(rec, "value", "salesYield"), b: comp(rec, "value", "ebitdaYield"), k: comp(rec, "value", "bookToMarket"), f: comp(rec, "value", "fcfYield") };
      const inv = (v) => (v > 0 ? r2(1 / v) : null);
      f.evs = inv(f.y.s); f.eve = inv(f.y.b); f.kbv = inv(f.y.k); f.fcf = f.y.f == null ? null : r2(f.y.f * 100);
      f.wg = r2((comp(rec, "growth", "revenueGrowthTtmYoy") ?? NaN) * 100);
      f.mg = r2((comp(rec, "profitability", "operatingMarginTtm") ?? NaN) * 100);
      f.asOf = rec.asOf;
    }
    const sf = stockFile(t);
    if (sf) {
      f.s = normSektor(sf.sectorLabel || sf.sector) || f.s; f.ind = sf.industry || null;
      const g = sf.geschaeftszahlen; if (g) { if (g.kgvStatus === "CALCULATED" && g.kgv) f.kgv = r2(g.kgv); f.dr = g.dividendenRendite != null ? r2(g.dividendenRendite * 100) : null; f.um = g.umsatzTTM ?? null; f.gw = g.gewinnTTM ?? null; }
    }
    f.l = "Vereinigte Staaten";
  } else if (p.isin && euByIsin.has(p.isin)) {
    const e = euByIsin.get(p.isin); f.h = e.href ? `/discover/${e.href}` : null; f.n = e.n || p.name;
  }
  firmen.push(f);
  return i;
}

/* Risiko aus der NAV-Reihe: Volatilitaet und groesster Verlust (3 Jahre) */
function risiko(nav) {
  if (!nav?.reihe?.length) return null;
  const s = nav.reihe.filter(([d, v]) => d && v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  if (s.length < 200) return null;
  const end = Date.parse(s.at(-1)[0]); const w = s.filter(([d]) => Date.parse(d) >= end - 3 * 365.25 * 864e5);
  const gap = (Date.parse(w[1]?.[0]) - Date.parse(w[0]?.[0])) / 864e5; if (!(gap < 6)) return null; // nur Tagesreihen
  let peak = 0, mdd = 0; const rets = [];
  for (let i = 0; i < w.length; i++) { peak = Math.max(peak, w[i][1]); mdd = Math.min(mdd, w[i][1] / peak - 1); if (i) { const r = w[i][1] / w[i - 1][1] - 1; if (Math.abs(r) < 0.25) rets.push(r); } }
  const m = rets.reduce((a, b) => a + b, 0) / rets.length; const sd = Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / rets.length);
  return { vol: r2(sd * Math.sqrt(252) * 100), mdd: r2(mdd * 100), jahre: r2((end - Date.parse(w[0][0])) / (365.25 * 864e5)) };
}

/* ETF-Zeilen und Bestaende */
const K = ["1T", "1W", "1M", "6M", "1J", "3J", "5J", "10J"];
const shards = {};
const rows = fonds.map((f) => {
  const z = f.wertentwicklung?.zeitraeume || {};
  const pos = (best[f.isin]?.positionen || []).filter((p) => p.gewicht > 0).sort((a, b) => b.gewicht - a.gewicht);
  const total = pos.reduce((s, p) => s + p.gewicht, 0);
  const keep = pos.slice(0, MAXPOS);
  const h = keep.map((p) => [firm(p), Math.round(p.gewicht * 100)]);
  const rest = Math.round(Math.max(0, total - keep.reduce((s, p) => s + p.gewicht, 0)) * 100);
  const sk = shardOf(f.isin);
  (shards[sk] ||= {})[f.isin] = { h, r: rest, n: pos.length, st: best[f.isin]?.stand || null };
  // ETF-Quant: gewichteter Mittelwert der Faktor-Mittelwerte ueber abgedeckte Positionen
  let qw = 0, qs = 0; for (const [fi, w] of h) { const q = firmen[fi].q; if (q != null) { qw += w; qs += q * w; } }
  let fw = 0; const ys = { e: [0, 0], s: [0, 0], b: [0, 0], k: [0, 0], f: [0, 0] };
  for (const [fi, w] of h) { const F = firmen[fi]; if (F.kgv != null || F.wg != null || F.mg != null || F.y) fw += w;
    if (F.y) for (const k of Object.keys(ys)) if (F.y[k] != null && isFinite(F.y[k])) { ys[k][0] += F.y[k] * w; ys[k][1] += w; } }
  const hm = (k) => { const [a, b] = ys[k]; const y = b ? a / b : null; return y > 0 ? r2(1 / y) : null; };
  const mult = { kgv: hm("e"), evs: hm("s"), eve: hm("b"), kbv: hm("k"), fcf: ys.f[1] ? r2(ys.f[0] / ys.f[1] * 100) : null, abd: total ? r2(ys.e[1] / 100 / total * 100) : null };
  const land = {}, sektor = {};
  // Laender/Branchen ueber alle Positionen (nicht nur die gespeicherten), Firmenstamm wo vorhanden
  pos.forEach((p, j) => { const F = j < h.length ? firmen[h[j][0]] : null; const w = p.gewicht * 100;
    const l = F?.l || normLand(p.land) || "Ohne Angabe", s = F?.s || normSektor(p.sektor) || "Ohne Angabe";
    land[l] = (land[l] || 0) + w; sektor[s] = (sektor[s] || 0) + w; });
  const topN = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [k, r2(v / 100)]);
  const vol = eur(f.fondsvolumen, f.waehrung);
  return {
    i: f.isin, k: f.kuerzel, n: f.name, e: f.emittent, g: f.gruppen || [], t: r2(f.ter), lk: r2(f.laufendeKosten), tk: r2(f.transaktionskosten),
    s: f.sri, av: f.avdGeeignet, sw: f.swap, rp: f.replikation, ev: f.ertragsverwendung, v: vol ? Math.round(vol / 1e6) : null, w: f.waehrung, au: f.auflage, x: f.xetraErsterHandel, kid: f.kidUrl,
    tr: lsx.has(f.isin) || !!f.nurTradeRepublic, nx: !!f.nurTradeRepublic,
    p: Object.fromEntries(K.map((k) => [k, z[k]?.prozent ?? null])), pa: { "3J": z["3J"]?.proJahr ?? null, "5J": z["5J"]?.proJahr ?? null, "10J": z["10J"]?.proJahr ?? null, sb: z.seitBeginn?.proJahr ?? null },
    sb: z.seitBeginn?.von || null, st: f.wertentwicklung?.stichtag || null, pi: f.wertentwicklung?.hinweis || null,
    hn: pos.length, q: qw ? r2(qs / qw) : null, qc: total ? r2((qw / 100) / total * 100) : null, fc: total ? r2((fw / 100) / total * 100) : null, mu: mult, top10: r2(pos.slice(0, 10).reduce((s, p) => s + p.gewicht, 0)),
    la: topN(land), se: topN(sektor), ri: risiko(navs[f.isin]),
  };
});
for (const f of firmen) { if (f.y) { f.y = Object.fromEntries(Object.entries(f.y).map(([k, v]) => [k, v == null ? null : Math.round(v * 1e5) / 1e5])); } }
mkdirSync(out + "/h", { recursive: true });
for (const [k, v] of Object.entries(shards)) writeFileSync(`${out}/h/${k}.json`, JSON.stringify(v));
writeFileSync(out + "/etfs.json", JSON.stringify({ stand: new Date().toISOString().slice(0, 10), xetra: 3160, nurTr: fonds.filter((f) => f.nurTradeRepublic).length, rows }));
writeFileSync(out + "/firmen.json", JSON.stringify({ faktoren: FACT, firmen }));
const mit = firmen.filter((f) => f.t).length, mitQ = firmen.filter((f) => f.q != null).length;
console.log("ETFs", rows.length, "Firmen", firmen.length, "mit Ticker", mit, "mit Quant", mitQ, "Schards", Object.keys(shards).length, "TR", rows.filter((r) => r.tr).length, "ETF mit Quant", rows.filter((r) => r.q != null).length);
