/* =========================================================================
   VISION UNIVERSE — worker/src/extended-bars.mjs

   VERLAUF AUSSERHALB DER HAUPTSITZUNG (Owner-Auftrag 10.12.2026, Schritt 3)

   GET /quote/bars?symbol=NVDA liefert die 5-Minuten-Balken aus dem Tiingo-
   Feed "24x5 Consolidated" seit dem letzten Schluss der Hauptsitzung:
   Nachboerse, Nachthandel, Vorboerse - ohne die Balken der Hauptsitzung.
   Die Seite zeichnet daraus einen eigenen, gestrichelten Teil unter dem
   1T-Chart (assets/vu-stock-sheet.js).

   NUR ANZEIGE (ADR-002): kein Eingang in Schlusskurse, Tagesreihen,
   Renditen, Scores oder Modelle. Nichts wird gespeichert ausser 60 s im
   Kanten-Cache.

   Quelle: GET https://api.tiingo.com/tiingo/equity/intraday/<t>/prices
           ?startDate=<NY-Datum>&resampleFreq=5min&afterHours=true
   Gemessen 10.12.2026 (maintenance Teil tiingo-24x5): Felder date (UTC),
   open, high, low, close; durchgehend 04:00-20:00 und Nachthandel.
   Kein IEX-Rueckfall: IEX kennt keinen Nachthandel.
   ========================================================================= */
import MarketHours from "../../quant/engines/realtime/market-hours.js";
import kalender from "../../quant/config/market-calendar.json" with { type: "json" };

export const BARS_SCHEMA = "vu-extended-bars-1.0.0";
export const BARS_CACHE_SECONDS = 60;
const SYMBOL = /^[A-Z][A-Z0-9.\-]{0,9}$/;
const BASE = "https://api.tiingo.com";
const ERWEITERT = { PRE_MARKET: 1, AFTER_HOURS: 1, OVERNIGHT: 1 };

export function parseSymbol(text) {
  const s = String(text || "").trim().toUpperCase();
  return SYMBOL.test(s) ? s : null;
}

/** NY-Kalenderdatum (YYYY-MM-DD) zu einem Zeitpunkt. */
function nyDatum(ms) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));
}

/**
 * Balken -> Punkte seit dem letzten Schluss der Hauptsitzung.
 * Massgeblich ist die Sitzung S: in Nachboerse/geschlossen die juengste Hauptsitzung,
 * sonst (Nachthandel, Vorboerse, Hauptsitzung) die Sitzung davor.
 * @returns {{afterSession:string|null, points:Array<[string, number, string]>}}
 */
export function extendedPoints(rows, now) {
  const jetzt = MarketHours.extendedPhaseAt(now, { calendar: kalender });
  const bars = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const t = r && Date.parse(r.date), c = r && r.close;
    if (!isFinite(t) || typeof c !== "number" || !isFinite(c) || c <= 0 || t > now) continue;
    const ph = MarketHours.extendedPhaseAt(t, { calendar: kalender });
    bars.push({ t, c, phase: ph.phase, session: ph.sessionDate });
  }
  bars.sort((a, b) => a.t - b.t);
  const regulaer = bars.filter((b) => b.phase === "REGULAR");
  const nachSchluss = jetzt.phase === "AFTER_HOURS" || jetzt.phase === "CLOSED" || jetzt.phase === "PAUSE";
  const kandidaten = nachSchluss ? regulaer : regulaer.filter((b) => b.session && jetzt.sessionDate && b.session < jetzt.sessionDate);
  const letzter = kandidaten[kandidaten.length - 1];
  if (!letzter) return { afterSession: null, points: [] };
  const points = bars.filter((b) => b.t > letzter.t && ERWEITERT[b.phase])
    .map((b) => [new Date(b.t).toISOString(), b.c, b.phase]);
  return { afterSession: letzter.session, points };
}

export async function buildBars(symbol, opts) {
  const key = opts.apiKey, fetchImpl = opts.fetchImpl || fetch, now = opts.now ? opts.now() : Date.now();
  const jetzt = MarketHours.extendedPhaseAt(now, { calendar: kalender });
  const out = { schemaVersion: BARS_SCHEMA, state: "UNAVAILABLE", generatedAt: new Date(now).toISOString(), symbol,
    phase: jetzt.phase, phaseLabel: jetzt.label, priceType: "REFERENCE", usage: "DISPLAY_ONLY", source: "TIINGO_24X5",
    resolution: "5min", afterSession: null, points: [], sourceErrors: [] };
  if (!key) { out.sourceErrors.push("TIINGO_KEY_MISSING"); return out; }
  /* Vier Kalendertage zurueck decken Wochenende und einen Feiertag. */
  const start = nyDatum(now - 4 * 864e5);
  try {
    const r = await fetchImpl(BASE + "/tiingo/equity/intraday/" + encodeURIComponent(symbol.toLowerCase()) +
      "/prices?startDate=" + start + "&resampleFreq=5min&afterHours=true&columns=open,high,low,close", {
      headers: { Authorization: "Token " + key, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) throw new Error("HTTP_" + r.status);
    const body = await r.json();
    if (!Array.isArray(body)) throw new Error("KEINE_LISTE");
    const p = extendedPoints(body, now);
    out.afterSession = p.afterSession; out.points = p.points;
    out.state = p.points.length ? "AVAILABLE" : "EMPTY";
  } catch (e) { out.sourceErrors.push("TIINGO_24X5:" + String(e.message || e).slice(0, 40)); }
  return out;
}

export async function handleBars(request, env, ctx, antworte) {
  const url = new URL(request.url);
  const symbol = parseSymbol(url.searchParams.get("symbol"));
  if (!symbol) return antworte({ error: "badSymbol", message: "symbol=NVDA" }, 400);
  const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
  const schluessel = new Request("https://vu-live.cache/quote/bars?symbol=" + symbol);
  if (cache) {
    const alt = await cache.match(schluessel);
    if (alt) return antworte(await alt.json(), 200, BARS_CACHE_SECONDS);
  }
  const daten = await buildBars(symbol, {
    apiKey: env.TIINGO_API_KEY,
    fetchImpl: typeof env.__fetch === "function" ? env.__fetch : undefined,
    now: typeof env.__now === "function" ? env.__now : undefined
  });
  if (cache && daten.state !== "UNAVAILABLE") {
    const speicher = new Response(JSON.stringify(daten), { headers: { "content-type": "application/json", "cache-control": "max-age=" + BARS_CACHE_SECONDS } });
    const p = cache.put(schluessel, speicher);
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p); else await p;
  }
  return antworte(daten, 200, BARS_CACHE_SECONDS);
}
