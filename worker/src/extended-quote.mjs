/* =========================================================================
   VISION UNIVERSE — worker/src/extended-quote.mjs

   KURS AUSSERHALB DER HAUPTSITZUNG (Owner-Auftrag 08.12.2026, 24x5)

   Seit 06.12.2026 handeln Nasdaq und NYSE Arca 23/5; Tiingo liefert den
   Feed "24x5 Consolidated Real-time" (So 20:00 ET - Fr 20:00 ET). Diese
   Datei beantwortet GET /quote?symbols=NVDA,AAPL mit dem jüngsten Stand
   aus diesem Feed - vorbörslich, nachbörslich, im Nachthandel und in der
   Hauptsitzung.

   Was sie NICHT ist:
     - kein Eingang in Schlusskurse, Tagesreihen, Scores oder Modelle
       (ADR-002). Die Antwort ist eine Anzeige mit Zeitstempel und Phase.
     - kein Ersatz für den Strom /live (Durable Object, IEX, reguläre
       Sitzung). Der läuft unverändert weiter; dieser Pfad ist zustandslos
       und berührt das Objekt nicht.

   Quelle und Rückfall:
     1. GET https://api.tiingo.com/tiingo/equity/intraday?tickers=...  (24x5)
     2. bei Fehler GET https://api.tiingo.com/iex?tickers=...           (IEX)
   Gemessen 08.12.2026 (maintenance Teil tiingo-24x5): Felder ticker,
   timestamp (ET-Offset), tngoLast, lqRefPrice, lqBid/AskPrice, prevClose,
   prevDate, open/high/low/volume.

   Kosten: Antworten liegen 20 s im Cache der Cloudflare-Kante (Cache API,
   kostenlos); viele Browser auf demselben Titel ergeben eine Anbieter-
   anfrage je 20 s. Der Schlüssel steht nur im Kopf der Anbieteranfrage.
   ========================================================================= */
import MarketHours from "../../quant/engines/realtime/market-hours.js";
import kalender from "../../quant/config/market-calendar.json" with { type: "json" };

export const QUOTE_SCHEMA = "vu-extended-quote-1.0.0";
export const MAX_SYMBOLS = 20;
export const CACHE_SECONDS = 20;
const SYMBOL = /^[A-Z][A-Z0-9.\-]{0,9}$/;
const BASE = "https://api.tiingo.com";

/** Symbolliste aus der Anfrage: gross, eindeutig, gueltig, hoechstens MAX_SYMBOLS. Sonst null. */
export function parseSymbols(text) {
  const liste = [...new Set(String(text || "").split(",").map((s) => s.trim().toUpperCase()).filter(Boolean))];
  if (!liste.length || liste.length > MAX_SYMBOLS || liste.some((s) => !SYMBOL.test(s))) return null;
  return liste.sort();
}

function zahl(v) { return typeof v === "number" && isFinite(v) && v > 0 ? v : null; }

/** Ein Anbietereintrag -> Anzeigeeintrag. Nichts ohne Kurs und Zeitstempel. */
export function normalize(row, source) {
  if (!row || typeof row !== "object") return null;
  const symbol = String(row.ticker || "").toUpperCase();
  const price = zahl(row.tngoLast) ?? zahl(row.lqRefPrice) ?? zahl(row.last);
  const ts = row.timestamp || row.lastSaleTimestamp || null;
  const at = ts ? Date.parse(ts) : NaN;
  if (!SYMBOL.test(symbol) || price === null || !isFinite(at)) return null;
  return {
    symbol,
    price,
    at: new Date(at).toISOString(),
    bid: zahl(row.lqBidPrice) ?? zahl(row.bidPrice),
    ask: zahl(row.lqAskPrice) ?? zahl(row.askPrice),
    prevClose: zahl(row.prevClose),
    prevDate: typeof row.prevDate === "string" ? row.prevDate.slice(0, 10) : null,
    phase: MarketHours.extendedPhaseAt(at, { calendar: kalender }).phase,
    source
  };
}

async function anbieter(pfad, key, fetchImpl) {
  const r = await fetchImpl(BASE + pfad, {
    headers: { Authorization: "Token " + key, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(8000)
  });
  if (!r.ok) throw new Error("HTTP_" + r.status);
  const body = await r.json();
  if (!Array.isArray(body)) throw new Error("KEINE_LISTE");
  return body;
}

/**
 * Antwort fuer eine Symbolliste. Erst 24x5, bei Fehler IEX, fuer fehlende
 * Titel ebenfalls IEX. Wirft nie; ohne Daten state UNAVAILABLE.
 */
export async function buildQuote(symbols, opts) {
  const key = opts.apiKey, fetchImpl = opts.fetchImpl || fetch, now = opts.now ? opts.now() : Date.now();
  const phase = MarketHours.extendedPhaseAt(now, { calendar: kalender });
  const out = { schemaVersion: QUOTE_SCHEMA, state: "UNAVAILABLE", generatedAt: new Date(now).toISOString(),
    phase: phase.phase, phaseLabel: phase.label, sessionDate: phase.sessionDate, closedReason: phase.closedReason,
    priceType: "REFERENCE", usage: "DISPLAY_ONLY", items: [], missing: [], sourceErrors: [] };
  if (!key) { out.sourceErrors.push("TIINGO_KEY_MISSING"); out.missing = symbols.slice(); return out; }
  const liste = encodeURIComponent(symbols.map((s) => s.toLowerCase()).join(","));
  const treffer = new Map();
  try {
    for (const row of await anbieter("/tiingo/equity/intraday?tickers=" + liste, key, fetchImpl)) {
      const n = normalize(row, "TIINGO_24X5");
      if (n && symbols.includes(n.symbol)) treffer.set(n.symbol, n);
    }
  } catch (e) { out.sourceErrors.push("TIINGO_24X5:" + String(e.message || e).slice(0, 40)); }
  const fehlt = symbols.filter((s) => !treffer.has(s));
  if (fehlt.length) {
    try {
      const l2 = encodeURIComponent(fehlt.map((s) => s.toLowerCase()).join(","));
      for (const row of await anbieter("/iex?tickers=" + l2, key, fetchImpl)) {
        const n = normalize(row, "TIINGO_IEX");
        if (n && fehlt.includes(n.symbol)) treffer.set(n.symbol, n);
      }
    } catch (e) { out.sourceErrors.push("TIINGO_IEX:" + String(e.message || e).slice(0, 40)); }
  }
  out.items = symbols.filter((s) => treffer.has(s)).map((s) => treffer.get(s));
  out.missing = symbols.filter((s) => !treffer.has(s));
  out.state = out.items.length ? "AVAILABLE" : "UNAVAILABLE";
  return out;
}

/**
 * GET /quote?symbols=... mit Kanten-Cache. `antworte(daten, status)` baut die
 * Response samt CORS (aus index.mjs, damit es eine Ursprungsliste bleibt).
 */
export async function handleQuote(request, env, ctx, antworte) {
  const url = new URL(request.url);
  const symbols = parseSymbols(url.searchParams.get("symbols"));
  if (!symbols) return antworte({ error: "badSymbols", message: "symbols=A,B (1-" + MAX_SYMBOLS + " Ticker)" }, 400);
  const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
  const schluessel = new Request("https://vu-live.cache/quote?symbols=" + symbols.join(","));
  if (cache) {
    const alt = await cache.match(schluessel);
    if (alt) return antworte(await alt.json(), 200, CACHE_SECONDS);
  }
  const daten = await buildQuote(symbols, {
    apiKey: env.TIINGO_API_KEY,
    fetchImpl: typeof env.__fetch === "function" ? env.__fetch : undefined,
    now: typeof env.__now === "function" ? env.__now : undefined
  });
  if (cache && daten.state === "AVAILABLE") {
    const speicher = new Response(JSON.stringify(daten), { headers: { "content-type": "application/json", "cache-control": "max-age=" + CACHE_SECONDS } });
    const p = cache.put(schluessel, speicher);
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p); else await p;
  }
  return antworte(daten, 200, CACHE_SECONDS);
}
