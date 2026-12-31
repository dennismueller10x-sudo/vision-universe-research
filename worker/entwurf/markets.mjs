/* =========================================================================
   VISION UNIVERSE — worker/src/markets.mjs      Seite „Markt auf einen Blick“

   GET /markets                       Stand aller Märkte der Seite
   GET /markets/bars?coin=&range=     Verlauf eines Marktes (T, W, M, J)
   GET /markets/bars?symbol=&range=    Verlauf einer US-Aktie oder von DIA (T, W; Tiingo 24x5)

   Warum hier und nicht im Browser (Messung 29.12.2026,
   docs/VU_FREE_DATA_SOURCE_MAP.md §23): Hyperliquid begrenzt je IP-Adresse,
   treasury.gov erlaubt keinen Browserabruf, Marketstack braucht einen
   Schlüssel - und so erfährt keine fremde Stelle die Adresse des Besuchers.

   Quellen: Hyperliquid (Indizes, Rohstoffe, EUR/USD, Krypto),
   Marketstack indexinfo (DAX, Dow Jones; verzögert, ohne Uhrzeit),
   US-Finanzministerium und Deutsche Bundesbank (Renditen, Tageswerte).
   Jede Quelle hat ihren eigenen Zwischenspeicher. Fällt sie aus, gilt der
   letzte Stand mit seiner Zeit weiter, höchstens `keep` lang; danach fehlt
   der Wert. Es wird nichts geschätzt.

   ENTWURF: liegt absichtlich außerhalb von worker/src. deploy.yml rollt
   jeden Push von worker/src/** auch von claude/**-Zweigen sofort aus. Einschalten
   (erst nach Owner-Freigabe): Datei nach worker/src/ und Test nach worker/tests/
   verschieben, dann `git apply worker/entwurf/einschalten.patch` (Route in
   index.mjs, Secret MARKETSTACK_API_KEY in deploy.yml).

   Der Marketstack-Schlüssel kommt nur aus dem Secret MARKETSTACK_API_KEY
   und steht in keiner Antwort und keiner Fehlermeldung.
   ========================================================================= */

export const SCHEMA = "vu-markets-1.0.0", BARS_SCHEMA = "vu-market-bars-1.0.0";
const HL = "https://api.hyperliquid.xyz/info";
const MIN = 60000, STD = 60 * MIN, TAG = 24 * STD;

/* Nur diese Märkte. Alles andere wird abgelehnt, der Dienst ist kein offener Umweg zu Hyperliquid. */
export const COINS = ["xyz:XYZ100", "xyz:SP500", "xyz:JP225", "xyz:GOLD", "xyz:SILVER", "xyz:BRENTOIL", "xyz:EUR", "BTC", "ETH"];
export const INDICES = ["de40", "us30"];
export const RANGES = {
  T: { interval: "15m", back: 4 * TAG, ttl: MIN },          // 4 Tage: der Bezug (letzter Schluss) liegt am Wochenende weit zurück
  W: { interval: "1h", back: 7 * TAG, ttl: 10 * MIN },
  M: { interval: "4h", back: 31 * TAG, ttl: 30 * MIN },
  J: { interval: "1d", back: 372 * TAG, ttl: 3 * STD }
};

const zahl = (x) => { const v = typeof x === "number" ? x : parseFloat(String(x ?? "").replace(/[,%\s]/g, "")); return Number.isFinite(v) ? v : null; };

/** Kurse aus metaAndAssetCtxs; eingestellte und leere Märkte fehlen. */
export function coinPrices(meta) {
  const out = {};
  if (!Array.isArray(meta) || !Array.isArray(meta[0]?.universe) || !Array.isArray(meta[1])) return out;
  meta[0].universe.forEach((u, i) => { const v = zahl(meta[1][i]?.markPx); if (COINS.includes(u.name) && !u.isDelisted && v > 0) out[u.name] = v; });
  return out;
}
/** Marketstack indexinfo -> {price, day, week, month, year, date}; ohne Stand oder Tag: null. */
export function indexInfo(body, name) {
  const x = (Array.isArray(body) ? body : Array.isArray(body?.data) ? body.data : [body]).flat()[0];
  const price = zahl(x?.price);
  if (!(price > 0) || !/^\d{4}-\d\d-\d\d/.test(x.date || "") || (x.benchmark && x.benchmark !== name)) return null;
  return { price, day: zahl(x.percentage_day), week: zahl(x.percentage_week), month: zahl(x.percentage_month), year: zahl(x.percentage_year), date: x.date.slice(0, 10) };
}
/** Tageswerte des US-Finanzministeriums -> {"2Y": {value, prev, date, line}, ...}; line: bis zu 60 Tageswerte, ältester zuerst. */
export function treasury(csv) {
  const z = String(csv).trim().split(/\r?\n/).map((l) => l.replace(/"/g, "").split(",")), kopf = z.shift() || [], out = {};
  const tage = z.filter((r) => /^\d\d\/\d\d\/\d{4}$/.test(r[0])).map((r) => [r[0].slice(6) + "-" + r[0].slice(0, 2) + "-" + r[0].slice(3, 5), r]).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  for (const [id, name] of [["2Y", "2 Yr"], ["10Y", "10 Yr"], ["30Y", "30 Yr"]]) {
    const s = kopf.indexOf(name), w = s < 0 ? [] : tage.filter(([, r]) => zahl(r[s]) != null);
    if (w.length) out[id] = { value: zahl(w[0][1][s]), prev: w[1] ? zahl(w[1][1][s]) : null, date: w[0][0], line: w.slice(0, 60).map(([, r]) => zahl(r[s])).reverse() };
  }
  return out;
}
/** Bundesbank-CSV (Semikolon) -> {value, prev, date, line} oder null. */
export function bund(csv) {
  const z = String(csv).trim().split(/\r?\n/).map((l) => l.split(";")), h = z.shift() || [], d = h.indexOf("TIME_PERIOD"), v = h.indexOf("OBS_VALUE");
  if (d < 0 || v < 0) return null;
  const w = z.filter((x) => /^\d{4}-\d\d-\d\d$/.test(x[d]) && zahl(x[v]) != null).sort((a, b) => (a[d] < b[d] ? 1 : -1));
  return w.length ? { value: zahl(w[0][v]), prev: w[1] ? zahl(w[1][v]) : null, date: w[0][d], line: w.slice(0, 60).map((x) => zahl(x[v])).reverse() } : null;
}
/** Marketstack: werktags 8 bis 22:30 Uhr deutscher Zeit alle 15 Minuten, sonst alle 3 Stunden. */
export function indexTtl(ms) {
  const o = {}; for (const p of new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms))) o[p.type] = p.value;
  const m = Number(o.hour) * 60 + Number(o.minute);
  return o.weekday !== "Sat" && o.weekday !== "Sun" && m >= 480 && m < 1350 ? 15 * MIN : 3 * STD;
}

const cacheStore = () => (typeof caches !== "undefined" && caches.default ? caches.default : null);
const laufend = new Map();
/* Ein Eintrag bleibt `keep` lang liegen, gilt aber nur `ttl` als frisch. Scheitert der neue Abruf, kommt der alte Stand mit
   seiner Zeit zurück; der nächste Versuch folgt frühestens nach einer Minute, damit ein Ausfall keine Abrufe verbrennt. */
async function gepuffert(name, ttl, keep, now, ctx, holen) {
  const c = cacheStore(), key = new Request("https://vu-live.cache/markets/" + name);
  const hit = c ? await c.match(key) : null, alt = hit ? await hit.json() : null;
  if (alt && now - Math.max(alt.at, alt.tried || 0) < (alt.tried > alt.at ? MIN : ttl)) return alt;
  if (laufend.has(name)) return laufend.get(name);
  const p = (async () => {
    let neu = null, fehler = "";
    try { neu = await holen(); } catch (e) { fehler = String(e?.message || "").replace(/[^A-Za-z0-9_ ]/g, "").slice(0, 30); }
    const leer = neu == null || (typeof neu === "object" && !Object.keys(neu).length);
    const e = leer ? { at: alt ? alt.at : 0, tried: now, data: alt && now - alt.at < keep ? alt.data : null, error: fehler || "LEER" } : { at: now, data: neu };
    if (c) { const w = c.put(key, new Response(JSON.stringify(e), { headers: { "content-type": "application/json", "cache-control": "max-age=" + Math.round(keep / 1000) } })); if (ctx?.waitUntil) ctx.waitUntil(w); else await w; }
    return e;
  })();
  laufend.set(name, p);
  try { return await p; } finally { laufend.delete(name); }
}

function abruf(env) {
  const f = typeof env.__fetch === "function" ? env.__fetch : fetch;
  return async (url, init, text) => {
    const r = await f(url, Object.assign({ signal: AbortSignal.timeout(8000) }, init));
    if (!r.ok) throw new Error("HTTP " + r.status);
    return text ? r.text() : r.json();
  };
}
/* Bei Überlast antwortet Hyperliquid mit 429 oder schlicht `null` (gemessen 30.12.2026): einmal kurz warten, dann ein zweiter Versuch. */
async function hl(hole, body) {
  const frage = () => hole(HL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const a = await frage().catch(() => null); if (a != null) return a;
  await new Promise((ok) => setTimeout(ok, 1200)); return frage();
}

export async function handleMarkets(request, env, ctx, antworte) {
  const now = typeof env.__now === "function" ? env.__now() : Date.now(), hole = abruf(env), key = env.MARKETSTACK_API_KEY;
  const jahr = new Date(now).getUTCFullYear();
  const ust = (j) => hole("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/" + j + "/all?type=daily_treasury_yield_curve&field_tdr_date_value=" + j + "&page&_format=csv", undefined, true);
  const [xyz, main, us, de, ...idx] = await Promise.all([
    gepuffert("xyz", 10000, 15 * MIN, now, ctx, async () => coinPrices(await hl(hole, { type: "metaAndAssetCtxs", dex: "xyz" }))),
    gepuffert("haupt", 30000, 15 * MIN, now, ctx, async () => coinPrices(await hl(hole, { type: "metaAndAssetCtxs" }))),
    gepuffert("ust", 3 * STD, 7 * TAG, now, ctx, async () => {
      /* Anfang Januar stehen im neuen Jahr noch keine zwei Tage: dann das Vorjahr dazu. */
      const a = treasury(await ust(jahr).catch(() => "")); if (a["10Y"]?.prev != null) return a;
      const b = treasury(await ust(jahr - 1)); if (!a["10Y"]) return b;
      for (const k of Object.keys(a)) if (b[k]) { a[k].prev = b[k].value; a[k].line = b[k].line.concat(a[k].line).slice(-60); }
      return a;
    }),
    gepuffert("bund", 3 * STD, 7 * TAG, now, ctx, async () => bund(await hole("https://api.statistiken.bundesbank.de/rest/data/BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A?lastNObservations=90&format=sdmx_csv", undefined, true))),
    ...INDICES.map((n) => gepuffert("idx-" + n, indexTtl(now), 4 * TAG, now, ctx, async () => {
      if (!key) throw new Error("KEIN SCHLUESSEL");
      return indexInfo(await hole("https://api.marketstack.com/v2/indexinfo?index=" + n + "&access_key=" + encodeURIComponent(key)), n);
    }))
  ]);
  const zeit = (e) => (e.data && e.at ? new Date(e.at).toISOString() : null), indices = {};
  INDICES.forEach((n, i) => { if (idx[i].data) indices[n] = Object.assign({ fetchedAt: zeit(idx[i]), delayed: true }, idx[i].data); });
  const alle = { HYPERLIQUID_XYZ: xyz, HYPERLIQUID: main, US_TREASURY: us, BUNDESBANK: de };
  INDICES.forEach((n, i) => { alle["MARKETSTACK_" + n.toUpperCase()] = idx[i]; });
  return antworte({
    schemaVersion: SCHEMA, generatedAt: new Date(now).toISOString(), usage: "DISPLAY_ONLY",
    coins: Object.assign({}, main.data, xyz.data), coinsAt: zeit(xyz),
    indices, yields: Object.assign({}, us.data, de.data ? { DE10Y: de.data } : null),
    sourceErrors: Object.entries(alle).filter(([, e]) => e.error).map(([k, e]) => k + ":" + e.error)
  }, 200, 10);
}

/* US-Aktien und DIA: Tag und Woche. Monat und Jahre hat die Seite schon aus vorhandenen Dateien. */
async function handleStockBars(symbol, range, env, ctx, antworte) {
  const now = typeof env.__now === "function" ? env.__now() : Date.now(), hole = abruf(env), R = RANGES[range];
  const e = await gepuffert("aktie-" + symbol + "-" + range, R.ttl, 6 * STD, now, ctx, async () => {
    if (!env.TIINGO_API_KEY) throw new Error("KEIN SCHLUESSEL");
    const c = await hole("https://api.tiingo.com/tiingo/equity/intraday/" + symbol.toLowerCase() + "/prices?startDate=" + new Date(now - R.back).toISOString().slice(0, 10) +
      "&resampleFreq=" + (range === "T" ? "15min" : "1hour") + "&afterHours=true&columns=open,high,low,close", { headers: { Authorization: "Token " + env.TIINGO_API_KEY } });
    return (Array.isArray(c) ? c : []).map((k) => [Date.parse(k?.date), zahl(k?.close)]).filter((p) => p[0] >= now - R.back && p[0] <= now && p[1] > 0);
  });
  return antworte({ schemaVersion: BARS_SCHEMA, symbol, range, interval: R.interval, state: e.data ? "AVAILABLE" : "UNAVAILABLE", fetchedAt: e.data ? new Date(e.at).toISOString() : null, points: e.data || [] }, 200, 30);
}

export async function handleMarketBars(request, env, ctx, antworte) {
  const aktie = new URL(request.url).searchParams;
  if (aktie.has("symbol")) return /^[A-Z][A-Z0-9.-]{0,9}$/.test(aktie.get("symbol")) && /^[TW]$/.test(aktie.get("range")) ? handleStockBars(aktie.get("symbol"), aktie.get("range"), env, ctx, antworte) : antworte({ error: "badRequest", message: "symbol=NVDA, range=T oder W" }, 400);
  const q = new URL(request.url).searchParams, coin = q.get("coin"), range = q.get("range"), R = Object.hasOwn(RANGES, range || "") ? RANGES[range] : null;
  if (!COINS.includes(coin) || !R) return antworte({ error: "badRequest", message: "coin aus der Liste, range = T, W, M oder J" }, 400);
  const now = typeof env.__now === "function" ? env.__now() : Date.now(), hole = abruf(env);
  const e = await gepuffert("bars-" + encodeURIComponent(coin) + "-" + range, R.ttl, 6 * STD, now, ctx, async () => {
    const c = await hl(hole, { type: "candleSnapshot", req: { coin, interval: R.interval, startTime: now - R.back, endTime: now } });
    return (Array.isArray(c) ? c : []).map((k) => [k.t, zahl(k.c)]).filter((p) => Number.isFinite(p[0]) && p[1] > 0);
  });
  return antworte({ schemaVersion: BARS_SCHEMA, coin, range, interval: R.interval, state: e.data ? "AVAILABLE" : "UNAVAILABLE", fetchedAt: e.data ? new Date(e.at).toISOString() : null, points: e.data || [] }, 200, 30);
}
