/* =========================================================================
   Short-Daten je Aktie (Datenart shortData): reine Rechenteile, ohne Netz.

   Drei öffentliche Quellen, kein Schlüssel, kein Anbieterkontingent:
     1. FINRA Reg SHO Daily Short Sale Volume (cdn.finra.org/equity/regsho/daily/CNMSshvol<JJJJMMTT>.txt):
        je Handelstag und Aktie das als Leerverkauf gemeldete Volumen der FINRA-Meldestellen (TRF/ADF/ORF).
        Enthält Market-Maker-Geschäfte; ein Anteil um 40-50 % ist üblich und für sich keine Aussage.
     2. FINRA Consolidated Short Interest (api.finra.org, Datensatz consolidatedShortInterest): offene
        Short-Position je Aktie zum Stichtag (zweimal im Monat), mit Durchschnittsvolumen und Days to Cover.
     3. Reg-SHO-Threshold-Listen der Börsen (Nasdaq, NYSE, NYSE American, NYSE Arca): Aktien mit anhaltenden
        Lieferausfällen. Eine Aktie, deren Börse keine dieser Listen führt, bekommt keinen Listenstand
        (nicht „nicht gelistet“).

   Short-Quote = offene Short-Position / ausstehende Aktien. Die Aktienzahl kommt aus der Discover-Aktiendatei
   (fundamentals.valuation.marketCap.shares: geprüfte, split-bestätigte Aktienbasis, scripts/discover/build-discover-data.mjs#shareBasis).
   Liegt nach dem Stichtag der Aktienzahl ein Split, den Discover nicht bestätigt hat, bleibt die Quote leer.

   Kein Score und keine Wertung der Aktie: Die Stufe (gering … sehr hoch) ordnet nur die Höhe der Short-Quote ein.
   ========================================================================= */

export const SCHEMA = "short-data-1.1.0";
export const OUT_DIR = "quant/data/market/short";
export const VOLUME_DAYS = 20;
export const THRESHOLD_DAYS = 10;
export const SI_POINTS = 6;
/* Stufen der Short-Quote (Anteil der ausstehenden Aktien). Übliche Lesart am US-Markt; nur Einordnung der Höhe. */
export const LEVELS = [
  { min: 0.20, id: "VERY_HIGH", label: "Sehr hoch" },
  { min: 0.10, id: "HIGH", label: "Hoch" },
  { min: 0.05, id: "ELEVATED", label: "Erhöht" },
  { min: 0, id: "LOW", label: "Gering" }
];
/* Börsen (FINRA marketClassCode), deren Threshold-Liste gelesen wird. */
export const THRESHOLD_MARKETS = { NNM: "nasdaq", SC: "nasdaq", NCM: "nasdaq", NGM: "nasdaq", NYSE: "nyse", AMEX: "american", ARCA: "arca" };

const finite = (v) => typeof v === "number" && Number.isFinite(v);
const round = (v, d) => (finite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);

/** Kürzel der Quellen in unsere Schreibweise: "BRK/B", "BRK.B", "BRK B" -> "BRK-B". */
export function normalizeSymbol(s) {
  const t = String(s || "").trim().toUpperCase().replace(/[/. ]/g, "-");
  return /^[A-Z0-9][A-Z0-9-]{0,11}$/.test(t) ? t : null;
}

/** FINRA Daily Short Sale Volume (Pipe-getrennt). -> { date: "JJJJ-MM-TT", rows: Map<Kürzel, {short, total}> } */
export function parseShortVolume(text) {
  const rows = new Map();
  let date = null;
  for (const line of String(text || "").split(/\r?\n/)) {
    const p = line.split("|");
    if (p.length < 5 || !/^\d{8}$/.test(p[0])) continue;
    const t = normalizeSymbol(p[1]), short = Number(p[2]), total = Number(p[4]);
    if (!t || !(short >= 0) || !(total > 0)) continue;
    date = date || p[0].slice(0, 4) + "-" + p[0].slice(4, 6) + "-" + p[0].slice(6, 8);
    rows.set(t, { short, total });
  }
  return { date, rows };
}

/** Threshold-Liste (Nasdaq/NYSE, Pipe-getrennt, Kopfzeile "Symbol|…", Schlusszeile nur Ziffern). -> Set<Kürzel> mit Flag Y. */
export function parseThreshold(text) {
  const out = new Set();
  const lines = String(text || "").split(/\r?\n/);
  if (!lines.length || !/^Symbol\|/i.test(lines[0])) return null;
  for (const line of lines.slice(1)) {
    const p = line.split("|");
    if (p.length < 4) continue;
    const t = normalizeSymbol(p[0]);
    if (t && String(p[3]).trim().toUpperCase() === "Y") out.add(t);
  }
  return out;
}

export function levelOf(pct) {
  if (!finite(pct) || pct < 0) return null;
  return LEVELS.find((l) => pct >= l.min) || null;
}

/**
 * Schlüssel des FINRA-Short-Interest für ein Kürzel. FINRA schreibt Aktienklassen zusammen ("BRK-B" -> "BRKB").
 * Ist das zusammengeschriebene Kürzel selbst eine eigene Aktie unseres Universums, ist die Zuordnung nicht eindeutig -> null.
 */
export function siKey(ticker, universe) {
  if (!ticker.includes("-")) return ticker;
  const k = ticker.replace(/-/g, "");
  return universe.has(k) ? null : k;
}

/** Eindeutiger Split (2:1, 25:1, 1:10), wie scripts/discover/build-discover-data.mjs#glatterSplit. */
export function cleanSplit(f) {
  if (!finite(f) || f <= 0 || f === 1) return false;
  const r = f >= 1 ? f : 1 / f;
  return r >= 1.99 && Math.abs(r - Math.round(r)) < 0.002;
}

/**
 * Aktienbasis der Quote. stock: {shares, sharesEnd, splitFactorApplied, splits: [[Tag, Faktor], …]}.
 * Ein eindeutiger Split nach dem Stichtag der Aktienzahl, den Discover nicht eingerechnet hat, macht die Basis ungültig.
 */
export function shareBasis(stock) {
  if (!stock || !finite(stock.shares) || stock.shares <= 0 || !stock.sharesEnd) return { ok: false, reason: "NO_SHARE_COUNT" };
  if (!stock.splitFactorApplied) {
    const after = (stock.splits || []).some(([tag, f]) => String(tag) > String(stock.sharesEnd) && cleanSplit(f));
    if (after) return { ok: false, reason: "SPLIT_AFTER_SHARE_COUNT" };
  }
  return { ok: true, shares: stock.shares, end: stock.sharesEnd };
}

/**
 * Baut die Zeilen je Aktie.
 *   universe: Map<Kürzel, {shares, sharesEnd, splitFactorApplied, splits}>   (alle Aktien der Aktienseite)
 *   volume:   [{date, rows}]   jüngster Tag zuerst (parseShortVolume)
 *   threshold:[{date, lists: {nasdaq: Set|null, nyse: Set|null, american: Set|null, arca: Set|null}}]   jüngster zuerst
 *   si:       [{date, rows: [FINRA-Zeilen]}]   jüngster Stichtag zuerst
 * -> { rows: {Kürzel: Zeile}, counts }
 */
export function buildRows({ universe, volume, threshold, si }) {
  const tickers = new Set(universe.keys());
  const siByDate = si.map((s) => ({ date: s.date, map: new Map(s.rows.map((r) => [String(r.symbolCode || "").toUpperCase(), r])) }));
  const rows = {};
  const counts = { universe: tickers.size, withVolume: 0, withShortInterest: 0, withQuote: 0, onThresholdList: 0, quoteWithheld: {} };
  for (const t of [...tickers].sort()) {
    const row = {};
    /* 1. Short-Volumen-Anteil (täglich) */
    const days = volume.map((d) => ({ date: d.date, x: d.rows.get(t) })).filter((d) => d.x);
    if (days.length && days[0].date === volume[0].date) {
      const ratio = (xs) => { const s = xs.reduce((a, d) => a + d.x.short, 0), n = xs.reduce((a, d) => a + d.x.total, 0); return n > 0 ? s / n : null; };
      row.vol = { d: days[0].date, r: round(ratio(days.slice(0, 1)), 4), r5: days.length >= 5 ? round(ratio(days.slice(0, 5)), 4) : null,
        r20: days.length >= Math.min(VOLUME_DAYS, volume.length) ? round(ratio(days.slice(0, VOLUME_DAYS)), 4) : null, n: Math.min(days.length, VOLUME_DAYS) };
      counts.withVolume++;
    }
    /* 2. Short Interest (zweimal im Monat) */
    const key = siKey(t, tickers);
    const pts = key ? siByDate.map((s) => ({ date: s.date, x: s.map.get(key) })).filter((p) => p.x) : [];
    if (pts.length && pts[0].date === si[0].date) {
      const cur = pts[0].x, sh = Number(cur.currentShortPositionQuantity), prev = Number(cur.previousShortPositionQuantity);
      if (sh >= 0) {
        const basis = shareBasis(universe.get(t));
        const pct = basis.ok ? sh / basis.shares : null;
        row.si = { d: pts[0].date, sh, prev: prev >= 0 ? prev : null, chg: prev > 0 ? round(sh / prev - 1, 4) : null,
          dtc: finite(Number(cur.daysToCoverQuantity)) ? round(Number(cur.daysToCoverQuantity), 2) : null,
          adv: finite(Number(cur.averageDailyVolumeQuantity)) ? Number(cur.averageDailyVolumeQuantity) : null,
          mkt: cur.marketClassCode || null,
          hist: pts.slice(0, SI_POINTS).map((p) => [p.date, Number(p.x.currentShortPositionQuantity)]).reverse() };
        if (basis.ok && pct <= 1) {
          row.si.pct = round(pct, 4);
          row.si.base = { sh: basis.shares, end: basis.end };
          row.lvl = levelOf(pct).id;
          counts.withQuote++;
        } else {
          const why = basis.ok ? "IMPLAUSIBLE_ABOVE_SHARES" : basis.reason;
          row.si.pctReason = why;
          counts.quoteWithheld[why] = (counts.quoteWithheld[why] || 0) + 1;
        }
        counts.withShortInterest++;
      }
    }
    /* 3. Reg-SHO-Threshold-Liste: nur, wenn die Börse der Aktie eine gelesene Liste führt. */
    const list = row.si && THRESHOLD_MARKETS[row.si.mkt];
    if (list && threshold.length && threshold[0].lists[list]) {
      let run = 0;
      for (const d of threshold) { const s = d.lists[list]; if (s && s.has(t)) run++; else break; }
      row.sho = { on: run > 0, days: run, d: threshold[0].date };
      if (run > 0) counts.onThresholdList++;
    }
    if (Object.keys(row).length) rows[t] = row;
  }
  counts.withPressure = addPressure(rows);
  return { rows, counts };
}

/* Short-Druck (ab short-data-1.1.0): ein Wert 0–99, beschreibend, kein Quant-Faktor und nicht im Gesamtwert.
   Bausteine je Aktie als Rang unter allen Aktien mit diesem Baustein (Mittelrang, 0–1):
     q Short-Quote (Anteil der ausstehenden Aktien)  Gewicht 0,40
     d Days to Cover                                  Gewicht 0,30
     g Veränderung zum Stichtag davor                 Gewicht 0,20
     v Short-Anteil am Umsatz, Ø 20 Tage              Gewicht 0,10
   Pflicht sind q und d; fehlt g oder v, verteilen sich die Gewichte auf die vorhandenen. Der Wert ist der Rang der
   gewichteten Summe unter allen Aktien mit Wert (×100, abgerundet, 0–99): 80 heißt höher als rund 80 % der US-Aktien mit Short-Daten. */
export const PRESSURE_WEIGHTS = { q: 0.4, d: 0.3, g: 0.2, v: 0.1 };
export const PRESSURE_BANDS = [
  { id: "VERY_HIGH", min: 90, label: "Sehr hoch" },
  { id: "HIGH", min: 75, label: "Hoch" },
  { id: "MID", min: 45, label: "Mittel" },
  { id: "LOW", min: 0, label: "Niedrig" }
];
export function pressureBand(score) { return finite(score) ? PRESSURE_BANDS.find((b) => score >= b.min) : null; }
/** Mittelrang 0–1 je Wert: (Anzahl kleiner + halbe Anzahl gleich) / n. */
export function midRanks(values) {
  const sorted = [...values].sort((a, b) => a - b), n = sorted.length, out = new Map();
  for (let i = 0; i < n;) { let j = i; while (j < n && sorted[j] === sorted[i]) j++; out.set(sorted[i], (i + (j - i) / 2) / n); i = j; }
  return out;
}
export function addPressure(rows) {
  const parts = {
    q: (r) => r.si && finite(r.si.pct) ? r.si.pct : null,
    d: (r) => r.si && finite(r.si.dtc) ? r.si.dtc : null,
    g: (r) => r.si && finite(r.si.chg) ? r.si.chg : null,
    v: (r) => r.vol && finite(r.vol.r20) ? r.vol.r20 : null
  };
  const ranks = {};
  for (const [k, f] of Object.entries(parts)) ranks[k] = midRanks(Object.values(rows).map(f).filter((x) => x != null));
  const raw = {};
  for (const [t, r] of Object.entries(rows)) {
    if (parts.q(r) == null || parts.d(r) == null) continue;
    let sum = 0, w = 0; const c = {};
    for (const [k, f] of Object.entries(parts)) { const x = f(r); if (x == null) continue; c[k] = round(ranks[k].get(x), 3); sum += c[k] * PRESSURE_WEIGHTS[k]; w += PRESSURE_WEIGHTS[k]; }
    raw[t] = { x: sum / w, c };
  }
  const final = midRanks(Object.values(raw).map((x) => x.x));
  for (const [t, x] of Object.entries(raw)) {
    const s = Math.floor(final.get(x.x) * 100);
    rows[t].sp = { s, b: pressureBand(s).id, c: x.c };
  }
  return Object.keys(raw).length;
}

/** Teilt die Zeilen nach shardKey (core/identity.js). */
export function shard(rows, shardKey) {
  const out = {};
  for (const [t, r] of Object.entries(rows)) (out[shardKey(t)] ||= {})[t] = r;
  return out;
}
