#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE - scripts/quality/day-chart-qa.mjs

   1T „VARIANTE G“ IN JEDER WELT (Owner-Entscheidung 12.12.2026).

   Je Welt (Aktienseite, Vorschau, Quant, Technical, Discover, Supertrader, Fundamental, Hedgefonds) und je Zeitpunkt
   (vorbörslich, Hauptsitzung, nachbörslich, Wochenende; Uhr über Playwright) prüft sie:
     - der 1T-Chart ist der gemeinsame (assets/vu-day-chart.js: .vu-day-svg) mit Achse 07:30 ... 23:00 und Sitzungsfläche,
     - der Punkt pulsiert genau dann, wenn der Tag läuft,
     - die Box unter dem Kurs heißt „Vorbörse“ bzw. „Nachbörse“, in der Hauptsitzung gibt es keine,
     - kein gestrichelter Kasten „Vor-/Nachbörse, Nachthandel“ mehr, keine Zeile „… · zum Vortag“ im 1T,
     - Live-Ticks: ein simulierter Strom (live.visionuniverse.de/quote, /quote/bars) verlängert die Linie,
     - kein horizontales Scrollen, keine Seitenfehler, kein 404 auf einen Tagesverlauf.
   Screenshots (390 px) je Welt und Zeitpunkt nach --out.

   Aufruf: node scripts/quality/day-chart-qa.mjs [--alter-worker] [--worlds aktie,vorschau,quant,technical,discover,supertrader,fundamental,hedgefonds]
           [--times vor,sitzung,nach,wochenende] [--ticker NVDA] [--width 390] [--out DIR] [--ticks]
   Exit 1 bei einem Befund.
   ========================================================================= */
import { createServer } from "node:http";
import { readFile, stat, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, normalize, extname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const WORLDS = arg("worlds", "aktie,vorschau,quant,technical,discover,supertrader,fundamental,hedgefonds").split(",");
const TIMES = arg("times", "vor,sitzung,nach,wochenende").split(",");
const T = arg("ticker", "NVDA"), WIDTH = Number(arg("width", "390")), out = arg("out", null), TICKS = process.argv.includes("--ticks");
/* --alter-worker: der ausgelieferte Kursdienst kennt /quote/bars?day= noch nicht (Rueckfall des Frontends pruefen). */
const ALT = process.argv.includes("--alter-worker");
const Identity = require("../../core/identity.js");

/* Simulierte Zeitpunkte (UTC) rund um die letzte Sitzung im Repository. */
const SESSION = arg("session", "2026-12-11");
const AT = {
  vor: SESSION + "T09:40:00Z",        // 10:40 Uhr deutsche Zeit: Vorbörse
  sitzung: SESSION + "T18:00:00Z",    // 19:00 Uhr: Hauptsitzung
  nach: SESSION + "T21:40:00Z",       // 22:40 Uhr: Nachbörse
  wochenende: "2026-12-12T12:00:00Z"  // Samstag
};
const ROUTE = {
  aktie: "/aktie/#/" + T, vorschau: "/aktie/#/" + T, quant: "/quant/#/aktie/" + T, technical: "/technical/#/chart/" + T,
  discover: "/discover/#/s/US_REAL/" + T, supertrader: "/supertrader/stock/" + T + "/", fundamental: "/fundamental/#/" + T, hedgefonds: "/hedgefonds/#/aktie/" + T
};
/* Welten ohne 1T-Chart zeigen nur Kopf und Box. */
const HEAD_ONLY = { fundamental: 1, hedgefonds: 1, supertrader: 1 };

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".svg": "image/svg+xml", ".gz": "application/gzip", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2" };
function serve(dir) {
  const server = createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p.endsWith("/")) p += "index.html";
      const file = normalize(join(dir, p));
      if (!file.startsWith(dir)) { res.writeHead(403).end(); return; }
      const s = await stat(file);
      if (!s.isFile()) throw new Error("not a file");
      res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" });
      res.end(await readFile(file));
    } catch { res.writeHead(404).end("not found"); }
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok(server)));
}

/** Simulierter 24x5-Strom: Balken außerhalb der Hauptsitzung und ein Kurs, der bei jedem Abruf ein wenig weiterläuft. */
function initScript({ prevClose, close, alt }) {
  window.__qaAltWorker = !!alt;
  const FIVE = 300000;
  const phaseOf = (ms) => {
    const f = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hourCycle: "h23", hour: "2-digit", minute: "2-digit", weekday: "short" });
    const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value])), m = (+p.hour % 24) * 60 + +p.minute;
    if (p.weekday === "Sat" || (p.weekday === "Sun" && m < 1200) || (p.weekday === "Fri" && m >= 1200)) return "CLOSED";
    return m < 240 || m >= 1200 ? "OVERNIGHT" : m < 570 ? "PRE_MARKET" : m < 960 ? "REGULAR" : "AFTER_HOURS";
  };
  let n = 0;
  const wave = (ms, base) => base * (1 + 0.003 * Math.sin(ms / 5.1e6) + 0.0008 * Math.sin(ms / 1.3e6));
  const fake = (url) => {
    const u = new URL(url), now = Date.now(), sym = (u.searchParams.get("symbol") || u.searchParams.get("symbols") || "").toUpperCase();
    if (u.pathname === "/quote/bars" && window.__qaAltWorker) {
      /* Alter Worker ohne Tagesmodus: Balken ausserhalb der Hauptsitzung seit dem letzten Schluss, ohne Feld day. */
      let t0 = now; while (t0 > now - 5 * 864e5 && phaseOf(t0) !== "REGULAR") t0 -= FIVE;
      const pts = [];
      for (let t = Math.ceil(t0 / FIVE) * FIVE + FIVE; t <= now; t += FIVE) { const ph = phaseOf(t); if (ph !== "REGULAR" && ph !== "CLOSED") pts.push([new Date(t).toISOString(), +wave(t, close).toFixed(2), ph]); }
      return { schemaVersion: "vu-extended-bars-1.0.0", state: "AVAILABLE", symbol: sym, usage: "DISPLAY_ONLY", afterSession: "x", points: pts };
    }
    if (u.pathname === "/quote/bars") {
      const day = u.searchParams.get("day"), pts = [];
      const from = Date.parse(day + "T00:00:00Z") - 4 * 3600e3, to = Date.parse(day + "T23:59:00Z") + 6 * 3600e3;
      for (let t = from; t <= Math.min(now, to); t += FIVE) {
        const ph = phaseOf(t);
        if (ph === "REGULAR" || ph === "CLOSED") continue;
        const ny = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(t));
        const sessionDate = ph === "OVERNIGHT" && new Date(t).getUTCHours() >= 22 ? null : ny;
        if (ph === "AFTER_HOURS" ? ny !== day : sessionDate !== day) continue;
        pts.push([new Date(t).toISOString(), +wave(t, ph === "AFTER_HOURS" ? close : prevClose).toFixed(2), ph]);
      }
      return { schemaVersion: "vu-extended-bars-1.0.0", state: "AVAILABLE", symbol: sym, usage: "DISPLAY_ONLY", day, points: pts };
    }
    if (u.pathname === "/quote") {
      const ph = phaseOf(now); n++;
      const lastPh = ph === "CLOSED" ? "AFTER_HOURS" : ph, at = ph === "CLOSED" ? Date.parse("2026-12-12T00:55:00Z") : now;
      const base = lastPh === "AFTER_HOURS" || lastPh === "OVERNIGHT" ? close : lastPh === "REGULAR" ? close : prevClose;
      return { schemaVersion: "vu-extended-quote-1.0.0", state: "AVAILABLE", items: [{ symbol: sym, price: +(wave(at, base) + n * 0.03).toFixed(2), at: new Date(at).toISOString(), phase: lastPh }] };
    }
    return null;
  };
  const orig = window.fetch.bind(window);
  const wrapped = (url, o) => {
    const s = String(url && url.url || url);
    if (/^https:\/\/live\.visionuniverse\.de\//.test(s)) { const d = fake(s); window.__qaLive = (window.__qaLive || 0) + 1; return Promise.resolve(new Response(JSON.stringify(d), { status: d ? 200 : 404 })); }
    return orig(url, o);
  };
  window.fetch = wrapped;
  let dc;
  Object.defineProperty(window, "VUDayChart", { configurable: true, get() { return dc; }, set(v) { dc = v; if (v && v.configure) v.configure({ fetch: wrapped }); } });
}

async function main() {
  const { chromium } = require("playwright");
  const server = await serve(root), origin = "http://127.0.0.1:" + server.address().port;
  const browser = await chromium.launch();
  const snap = JSON.parse(await readFile(join(root, "quant/data/market/intraday", SESSION, Identity.securityIdForTicker(T) + ".json"), "utf8"));
  const data = { prevClose: snap.previousClose, close: snap.points[snap.points.length - 1][1], alt: ALT };
  if (out) await mkdir(out, { recursive: true });
  const results = [];
  for (const time of TIMES) for (const world of WORLDS) {
    const name = `${world} ${time}`, ctx = await browser.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 2, colorScheme: "dark" });
    await ctx.routeWebSocket(/^wss?:\/\/live\.visionuniverse\.de\//, (ws) => { ws.onMessage(() => { /* keine Kurse aus dem Relay */ }); });
    await ctx.addInitScript(initScript, data);
    const page = await ctx.newPage(), errors = [];
    await page.clock.setFixedTime(new Date(AT[time]));
    page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|WebSocket/.test(m.text())) errors.push("CONSOLE " + m.text()); });
    /* Kein blinder Abruf eines Tagesverlaufs (404 in Konsole und QA der Welten, Hinweis CB 12.12.2026). */
    page.on("response", (r) => { const u = new URL(r.url()); if (r.status() === 404 && /^\/quant\/data\/market\/intraday\/\d{4}-/.test(u.pathname)) errors.push("404 " + u.pathname); });
    const fails = [];
    try {
      await page.goto(origin + ROUTE[world], { waitUntil: "load" });
      if (world === "vorschau") {
        await page.waitForSelector("#ak-price", { timeout: 60000 });
        await page.evaluate((t) => window.VUStockSheet.open(t, {}), T);
      }
      const scope = world === "vorschau" ? "[data-vsk-ticker] " : "";
      /* 1T wählen, wo die Welt eine Leiste hat. */
      if (!HEAD_ONLY[world]) {
        /* Klicken, sobald 1T bedienbar ist, und wiederholen, bis der 1T-Chart steht (die Welt kann die Leiste nach dem Laden neu bauen). */
        await page.waitForFunction((s) => {
          if (document.querySelector(s + ".vu-day-svg")) return true;
          const b = [...document.querySelectorAll(s + "button")].find((x) => x.textContent.trim() === "1T" && !x.disabled && x.offsetParent);
          if (b && b.getAttribute("aria-pressed") !== "true") b.click();
          return false;
        }, scope, { timeout: 90000, polling: 500 });
      }
      await page.waitForTimeout(4000);
      if (TICKS && time !== "wochenende" && !HEAD_ONLY[world]) {
        const before = await page.evaluate((s) => +(document.querySelector(s + ".vu-day")?.getAttribute("data-points") || 0), scope);
        await page.clock.setFixedTime(new Date(Date.parse(AT[time]) + 35000));
        await page.waitForTimeout(17000);
        const after = await page.evaluate((s) => +(document.querySelector(s + ".vu-day")?.getAttribute("data-points") || 0), scope);
        if (!(after > before)) fails.push("Live-Tick verlängert die Linie nicht (" + before + " -> " + after + ") " + await page.evaluate((T) => { const F = window.VUDayChart && window.VUDayChart.feed(T); return F ? JSON.stringify({ ticks: F.ticks.slice(-3).map((p) => [new Date(p[0]).toISOString(), p[1]]), live: F.st && F.st.live, lastQuote: new Date(F.lastQuote).toISOString(), now: new Date().toISOString(), qa: window.__qaLive, tail: (F.model() || { points: [] }).points.slice(-2).map((p) => new Date(p[0]).toISOString()) }) : "kein Feed"; }, T));
      }
      /* Kopf tickt mit (Steuerung 14.12.2026): in der Hauptsitzung zeigt der Kopf der Aktienseite den Wert am Chartende. */
      if (TICKS && time === "sitzung" && (world === "aktie" || world === "vorschau")) {
        const kc = await page.evaluate((s) => {
          const zahl = (t) => Number(String(t || "").replace(/[^0-9,]/g, "").replace(",", "."));
          const end = document.querySelector(s + ".vu-day-label-live, " + s + ".vu-day-label-last"), kopf = document.querySelector(s + (s ? "[data-vsk-price]" : "#ak-price"));
          /* Die Bühne der Aktienseite zeichnet keinen Wert am Linienende; er steht als data-last am Chart. */
          const last = document.querySelector(s + ".vu-day")?.getAttribute("data-last");
          return { end: end ? zahl(end.textContent) : last ? Number(last) : null, kopf: kopf ? zahl(kopf.textContent) : null };
        }, scope);
        if (!(kc.end > 0) || Math.abs(kc.kopf - kc.end) > 0.005) fails.push("Kopfkurs " + kc.kopf + " ungleich Chartende " + kc.end);
      }
      const m = await page.evaluate((s) => {
        const day = document.querySelector(s + ".vu-day"), svg = day && day.querySelector("svg");
        const ticks = svg ? [...svg.querySelectorAll(".vu-day-tick")].map((e) => e.textContent) : [];
        const boxes = [...document.querySelectorAll(s + ".vu-day-box")].filter((b) => !b.hidden && b.offsetParent);
        const txt = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetParent).map((e) => e.textContent.trim()).join(" | ");
        return { chart: !!svg, ticks, session: !!(svg && svg.querySelector(".vu-day-session")), pulse: !!(svg && svg.querySelector(".vu-day-pulse")),
          points: day ? +day.getAttribute("data-points") : 0, boxes: boxes.map((b) => b.textContent.trim()),
          oldPart: document.querySelectorAll(".vu-ext:not([hidden]),.vsk-ext:not([hidden]),.dx-erweitert-teil:not([hidden])").length,
          zumVortag: /1 Tag · |vorläufig · Stand/.test(txt(s ? s + "[data-vsk-since]" : "#ak-since,.vu-shead-when,.dx-chart-hero-meta")),
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
      }, scope);
      if (!HEAD_ONLY[world]) {
        if (!m.chart) fails.push("kein gemeinsamer 1T-Chart");
        if (m.ticks.join(" ") !== "07:30 11:30 15:30 19:15 23:00") fails.push("Achse " + m.ticks.join(" "));
        if (!m.session) fails.push("keine Sitzungsfläche");
        const live = time !== "wochenende";
        if (m.pulse !== live) fails.push(live ? "Punkt pulsiert nicht" : "Punkt pulsiert am Wochenende");
        if (m.points < 2) fails.push("Linie mit " + m.points + " Punkten");
      }
      const want = time === "vor" ? "Vorbörse" : time === "sitzung" ? null : "Nachbörse";
      if (want === null && m.boxes.length) fails.push("Box in der Hauptsitzung: " + m.boxes.join(" / "));
      if (want && !(m.boxes.length === 1 && m.boxes[0].startsWith(want))) fails.push("Box erwartet „" + want + "“: " + (m.boxes.join(" / ") || "keine"));
      if (m.oldPart) fails.push("alter Kasten Vor-/Nachbörse sichtbar");
      if (m.zumVortag) fails.push("Zeile „1 Tag · … zum Vortag“ sichtbar");
      if (m.overflow > 1) fails.push("horizontales Scrollen " + m.overflow + " px");
      if (errors.length) fails.push(errors.slice(0, 3).join(" | "));
      /* Bildausschnitt: Kurs, Box und (wo vorhanden) der 1T-Chart. */
      await page.evaluate((s) => { const n = document.querySelector(s + ".vu-day") || document.querySelector(s + ".vu-day-box") || document.querySelector(".vu-shead-pricebox"); if (n) n.scrollIntoView({ block: "center" }); }, scope);
      await page.waitForTimeout(300);
      if (out) await page.screenshot({ path: join(out, `${world}-${time}.png`), fullPage: false });
      results.push({ name, pass: !fails.length, ...(fails.length ? { error: fails.join("; ") } : {}), boxes: m.boxes, points: m.points });
    } catch (e) {
      results.push({ name, pass: false, error: String(e.message || e).slice(0, 300) });
      if (out) await page.screenshot({ path: join(out, `${world}-${time}-fehler.png`) }).catch(() => {});
    }
    await ctx.close();
  }
  await browser.close(); server.close();
  const report = { checkedAt: new Date().toISOString(), ticker: T, width: WIDTH, results, pass: results.every((r) => r.pass) };
  if (out) await writeFile(join(out, "day-chart-qa.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.pass ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
