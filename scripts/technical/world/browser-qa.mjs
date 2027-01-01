#!/usr/bin/env node
import {navigate} from '../../quality/browser-navigation.mjs';
import { mountAaplFormation } from "./fixtures/aapl-formation/mount.mjs";
/* =========================================================================
   VISION UNIVERSE TECHNICAL — browser-qa.mjs
   BROWSER-PRUEFUNG DER PRODUKTWELT /technical/ (Chromium, 360, 390 und 1280 px,
   Hell und Dunkel)

   Prueft gegen das Repository (statischer Server, keine Auslieferung).
   Struktur nach dem Redesign 2027 (Folien T01–T06); Absicht der Checks unveraendert:
     Start        nach Prototyp #technical: Reiter im Inhalt, Kopfkachel (Frage, Anteile ueber/unter der
                  200-Tage-Linie, Balken), Heute neu, acht Muster, fertige Suchen, „Weiter“-Karte; Urteil mit
                  Ampel und Erklaersatz im Fenster der Kopfkachel,
                  Dock vorhanden
     Screener     Schnellsuche liefert Treffer mit Befund-Pille, Filter-Sheet: ein Chip
                  aendert Trefferzahl und Adresse, Trichter vorhanden; Profi-Tabelle
     Chart        Einsteiger: Urteil, Linie (keine Kerzen), drei Saetze, Preise, Signal-Sheet,
                  „Chart erklären“ (acht Schritte, EMA-Bänder, Fibonacci-Ebene, Kurz gesagt)
     Chart Studio (PRO, #/chart/<T>/studio) Kerzen gezeichnet, Zeitraum 3M zeichnet weniger Kerzen,
                  Abschnitt "Diese Aktie in Quant und Supertrader" (Stufen ohne
                  Zahl, Links, Research-Status),
                  RSI-Schicht legt den Indikatorbereich an, Befundkarten,
                  Aroon-Unterfenster, Ichimoku-Linien
     Assistent    Ziel waehlen, Zweck, Kriterium an/aus aendert Adresse und Treffer,
                  Begriffe, Abfrage -> Screener mit gleicher Trefferzahl, Treffer ->
                  Chart Studio mit Pruefleiste, vier Ebenen (Vorteil "nicht nachgewiesen")
     Suche        Suche in Worten: Vorschau (erkannt/nicht erkannt), Ausfuehren,
                  "Erkannt als" und Treffer
     Fokus        Befundkarte -> Chart nur mit dieser Formation
     Baukasten    Bedingung hinzufuegen, RSI waehlen, anwenden, speichern;
                  Gespeichert zeigt Beschreibung und heutige Trefferzahl
     Signale      Befunde und Erkennungshistorie
     Menue        eigene Gruppe nach Fundamental, Chart Studio aktiv
     Muster       Heute im Markt (9 Muster), Beleg-Karte; Regeln: Indikatorkatalog,
                  Evidenztabelle der Formationen (#/methodik zeigt dieselbe Seite)
   Kein Rot und kein Gruen: Kerzen, Pillen und Zonen nur in Schwarz, Weiss, Neongruen, Grau.
   Je Ansicht: keine Seitenfehler, keine Konsolenfehler (ausser den zwei
   Pfaden, die nur der Release-Bau schreibt), kein horizontales Scrollen.

   Aufruf: NODE_PATH=<playwright> node scripts/technical/world/browser-qa.mjs [--out DIR]
   Exit 1 bei einem Befund; Bericht als JSON auf stdout und in --out.
   ========================================================================= */
import { createServer } from "node:http";
import { readFile, stat, mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, normalize, extname } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const outArg = process.argv.indexOf("--out");
const out = outArg > 0 ? process.argv[outArg + 1] : null;

/* Nur der Release-Bau schreibt diese Ausschnitte; lokal greift der Rueckfall (Scherbe bzw. neutraler Navigator). */
export const RELEASE_ONLY = [/\/quant\/data\/product\/technical-signals-v1\/by-ticker\//, /\/core\/data\/stock-availability\//];
/* Aktienkopf (assets/stock-navigator.js#head): fehlt ein Logo, faellt der Kopf auf das Monogramm zurueck (gewollt, kein Fehler). */
export const OPTIONAL = [/\/discover\/logos\/files\/[^/]+\.png$/];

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

async function main() {
  const { chromium } = require("playwright");
  const server = await serve(root), base = "http://127.0.0.1:" + server.address().port + "/technical/";
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined});
  const results = [];
  async function check(name, fn) {
    const t0 = Date.now();
    try { await fn(); results.push({ name, pass: true, ms: Date.now() - t0 }); }
    catch (e) { results.push({ name, pass: false, ms: Date.now() - t0, error: String(e && e.message || e).slice(0, 400) }); }
  }
  function assert(ok, msg) { if (!ok) throw new Error(msg); }

  for (const theme of ["light", "dark"]) for (const width of [360, 390, 1280]) {
    const key = width + "-" + theme;
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    await ctx.addInitScript((t) => { try { localStorage.setItem("vu-discover-theme-v1", t); } catch (e) { /* privat */ } }, theme);
    /* Live-Relay (quant/api/live-relay-client.js, wss://live.visionuniverse.de/live) nicht aus der QA erreichen: der echte Server
       lehnt den Handshake vom lokalen Prueforigin mit 403 ab, und die Pruefung soll nicht vom Zustand eines externen Dienstes abhaengen.
       Playwright beantwortet die Verbindung selbst (ohne connectToServer): sie oeffnet, nimmt subscribe/ping an und sendet nichts,
       der Client bleibt in WAITING_FOR_TRADE wie bei einem ruhigen Markt. Andere Konsolenfehler zaehlen weiter. */
    await ctx.routeWebSocket(/^wss?:\/\/live\.visionuniverse\.de\//, (ws) => { ws.onMessage(() => { /* Stub: keine Kurse */ }); });
    const page = await ctx.newPage(), errors = [];
    page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
    page.on("response", (r) => { if (r.status() >= 400 && !RELEASE_ONLY.concat(OPTIONAL).some((re) => re.test(r.url()))) errors.push("HTTP " + r.status() + " " + new URL(r.url()).pathname); });
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push("CONSOLE " + m.text()); });
    async function clean(view) {
      const sw = await page.evaluate(() => document.documentElement.scrollWidth);
      assert(sw <= width + 1, view + ": horizontales Scrollen (" + sw + " > " + width + ")");
      assert(await page.evaluate((t) => document.documentElement.getAttribute("data-theme") === t, theme), view + ": Farbschema nicht gesetzt");
      const errs = errors.splice(0);
      assert(!errs.length, view + ": " + errs.join(" | "));
    }

    await check(key + " Start", async () => {
      /* App-Konzept 2 nach Prototyp #technical (Owner 14./15.11.2026): Reiter im Inhalt, Kopfkachel mit zwei Anteilen und Balken,
         Heute neu als Karten, Muster (alle acht der Musterseite) als Schiene; darunter die fertigen Suchen des bisherigen Starts,
         „Weiter“-Karte und „Daten & Hinweise“. Urteil mit Ampel und Erklärsatz stehen im Fenster der Kopfkachel. */
      await navigate(page,base + "#/");
      await page.waitForSelector(".tk-scr", { timeout: 30000 });
      /* Die Frage steht als Dachzeile der Kopfkachel (Versalien per CSS), deshalb ohne Groß-/Kleinschreibung. */
      assert(/Was zeigt\s*der Chart/i.test(await page.locator("h1").innerText()), "Titel als Frage fehlt");
      assert(await page.evaluate(() => document.documentElement.getAttribute("data-vu-tabs")) === "inhalt", "Start zeigt seine Reiter nicht im Inhalt");
      /* Menü im Kopf (Owner 22.11.2026): die Reiter im Inhalt sind ausgeblendet; oben links steht „Technical · Start“. */
      assert(await page.evaluate(() => { const t = document.querySelector("main .tk-tabs"), r = document.querySelector("vu-navigation").shadowRoot; return (!t || getComputedStyle(t).display === "none") && r.querySelector(".world-name").textContent.trim() === "Technical" && r.querySelector(".world-area").textContent.trim() === "Übersicht"; }), "Kopf zeigt nicht Technical · Übersicht oder Reiter im Inhalt noch sichtbar");
      assert(await page.locator(".tk-scr").count() === 5, "fünf fertige Suchen fehlen");
      await page.waitForSelector(".tk-markt .tk-seg2", { timeout: 30000 });
      assert(/über 200-Tage-Linie/.test(await page.locator(".tc-ms").innerText()), "Markt heute in der Kopfkachel fehlt");
      await page.waitForSelector(".tk-forms .tk-form", { timeout: 30000 });
      assert(await page.locator(".tk-forms .tk-form").count() === 8, "Muster-Schiene fehlt");
      assert(await page.locator(".tk-forms .tk-form svg.tk-form-ic").count() === 8, "Musterbilder der Schiene fehlen");
      assert(await page.locator("#tc-main a.tk-next").count() === 1, "„Weiter“-Karte fehlt");
      await page.locator(".tk-markt .tk-cover").click(); await page.waitForSelector("#tc-about-pop:not([hidden])");
      assert(/Jeden Tag lesen feste Regeln/.test(await page.locator("#tc-about-pop").innerText()), "Erklärsatz im Fenster fehlt");
      assert(await page.locator("#tc-about-pop .tc-ampel i.is-on").count() === 1, "Fenster der Kopfkachel ohne Ampel");
      await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.getElementById("tc-about-pop"));
      assert(await page.locator(".tc-tiles3, .tc-ranks, .tc-tcard, [data-quiz]").count() === 0, "alte Zahlen- oder Bestenlisten-Kacheln oder Quiz");
      await page.waitForSelector(".tk-rail .tk-nc, .tk-rail .tk-note", { timeout: 30000 });
      if (await page.locator(".tk-nc").count()) assert(/^\/aktie\/#\/[A-Z0-9.-]+$/.test(await page.locator(".tk-nc").first().getAttribute("href")) && await page.locator(".tk-nc[data-vu-stock]").count() === await page.locator(".tk-nc").count(), "Heute neu: Aktien-Ziel fehlt");
      await page.waitForFunction(() => !!document.getElementById("vu-dock"), null, { timeout: 10000, polling: 100 }); /* fester Takt: der Standard wartet auf neue Bilder, und ohne Bewegung zeichnet der Browser keine */
      await clean("Start");
      /* Ein anderer Bereich zeigt wieder die Reiterzeile des Rahmens. */
      await navigate(page,base + "#/screener");
      await page.waitForFunction(() => document.documentElement.getAttribute("data-vu-tabs") !== "inhalt", null, { timeout: 10000 });
    });

    await check(key + " Screener", async () => {
      await navigate(page,base + "#/screener?preset=breakout");
      await page.waitForSelector(".tc-hit .tc-befund", { timeout: 30000 });
      await navigate(page,base + "#/screener?trend=sma200");
      await page.waitForSelector(".tc-countcard");
      const before = await page.locator(".tc-countcard b").innerText();
      await page.locator(".tc-filter-btn").click();
      await page.waitForSelector("#tc-filter-sheet:not([hidden])");
      const cta0 = await page.locator(".tc-sheet-cta").innerText();
      await page.getByRole("button", { name: "Dreiecksformation", exact: true }).click();
      await page.waitForFunction((b) => document.querySelector(".tc-sheet-cta").innerText !== b, cta0);
      await page.locator(".tc-sheet-cta").click();
      await page.waitForFunction(() => /muster=dreieck/.test(location.hash));
      await page.waitForFunction((b) => document.querySelector(".tc-countcard b") && document.querySelector(".tc-countcard b").innerText !== b, before);
      assert(await page.locator(".tc-funnel li").count() >= 2, "Trichter ohne Filterschritt");
      await navigate(page,base + "#/screener?trend=sma200&muster=dreieck&ansicht=tabelle");
      await page.waitForSelector(".tc-ptable tbody tr", { timeout: 30000 });
      await clean("Screener");
    });

    await check(key + " Vorlagen", async () => {
      await navigate(page,base + "#/screener?reiter=vorlagen");
      await page.waitForSelector(".tc-tpl-group .tc-row", { timeout: 30000 });
      assert(await page.locator(".tc-tpl-group .tc-row").count() >= 12, "Vorlagen fehlen");
      const counts = await page.locator(".tc-tpl-group .tc-row-count").allTextContents();
      assert(counts.every((t) => /\d/.test(t)), "Vorlage ohne Trefferzahl: " + counts.join(","));
      await clean("Vorlagen-Auswahl");
      await navigate(page,base + "#/vorlagen/uptrendBasic");
      await page.waitForSelector(".tc-hit .tc-ticks", { timeout: 30000 });
      assert(await page.locator(".tc-hit").first().locator(".tc-ticks li").count() === 5, "Checkliste ohne 5 Kriterien");
      assert(await page.locator(".tc-tpl-seg a", { hasText: "Fast erfüllt" }).count() === 1, "Fast erfüllt fehlt");
      assert(await page.locator(".tc-tpl-crit .tc-crit").count() === 5, "Regelliste unvollstaendig");
      await page.locator("summary", { hasText: "Trendfilter dazunehmen" }).click();
      await page.getByRole("button", { name: "Langfristiger Trend (Woche)", exact: true }).click();
      await page.waitForFunction(() => /plus=lang/.test(location.hash));
      await page.waitForFunction(() => document.querySelector(".tc-hit .tc-ticks") && document.querySelectorAll(".tc-hit .tc-ticks")[0].children.length === 6);
      await page.locator(".tc-tpl-seg a", { hasText: "Fast erfüllt" }).click();
      await page.waitForSelector(".tc-hit .tc-miss");
      await page.locator(".tc-hit").first().click();
      await page.waitForFunction(() => /[?&]v=uptrendBasic/.test(location.hash));
      await page.waitForSelector(".tc-tpl-panel .tc-crit-why", { timeout: 30000 });
      assert(/fast erfüllt/.test(await page.locator(".tc-tpl-panel summary").innerText()), "Pruefleiste nennt den Status nicht");
      await page.waitForSelector(".tc-chart svg, .qc-chart svg", { timeout: 45000 });
      await clean("Vorlage und Chart");
    });

    await check(key + " Assistent", async () => {
      /* Entscheidung 8: #/assistent leitet auf „Lernen“; dort stehen die Ziele als Fragen, die den Screener öffnen. */
      await navigate(page,base + "#/assistent");
      await page.waitForFunction(() => /#\/lernen$/.test(location.hash), null, { timeout: 15000 });
      await page.waitForSelector(".tc-asks .vu-chip", { timeout: 30000 });
      assert(await page.locator(".tc-asks .vu-chip").count() === 7, "Fragen an den Chart fehlen");
      assert(/screener\?z=trendfolge/.test(await page.locator(".tc-asks .vu-chip").first().getAttribute("href")), "Frage öffnet nicht den Screener");
      await clean("Lernen-Fragen");
      await navigate(page,base + "#/assistent/trendfolge");
      await page.waitForSelector(".tc-hit .tc-ticks", { timeout: 30000 });
      /* Menü im Kopf (Owner 22.11.2026): oben links steht „Lernen“ als Bereich; das Fenster der Bereiche führt zu allen früheren Reitern. */
      const strip = await page.evaluate(() => { const r = document.querySelector("vu-navigation").shadowRoot; return { old: document.querySelectorAll(".tc-tabs").length, current: r.querySelector(".world-area").textContent.trim() }; });
      assert(strip.old === 0 && strip.current === "Lernen", "Assistent: Reiter doppelt oder „Lernen“ nicht als Bereich: " + JSON.stringify(strip));
      await page.locator("vu-navigation").locator("button.world").click(); await page.waitForTimeout(500);
      const hrefs = await page.evaluate(() => [...document.querySelector("vu-navigation").shadowRoot.querySelectorAll(".areas-list a")].map((a) => a.getAttribute("href")));
      for (const href of ["/technical/#/", "/technical/#/screener", "/technical/#/screener?reiter=vorlagen", "/technical/#/lernen", "/technical/#/muster"]) assert(hrefs.includes(href), "Ziel fehlt in den Bereichen: " + href);
      await page.keyboard.press("Escape"); await page.waitForTimeout(400);
      assert(await page.locator(".tc-hit").first().locator(".tc-ticks li").count() === 4, "Checkliste ohne 4 Kriterien");
      assert((await page.locator(".tc-step-n").allTextContents()).join(",") === "1,2,3,4,5,6", "Schritte 1–6 nicht vollstaendig");
      await page.locator(".tc-goal-jumps a", { hasText: "Treffer" }).click();
      await page.waitForFunction(() => document.getElementById("tc-treffer").getBoundingClientRect().top < 200, null, { timeout: 5000 });
      assert(await page.locator(".tc-level").count() === 4, "vier Ebenen fehlen");
      assert(/Nicht nachgewiesen/.test(await page.locator(".tc-level.is-fail").innerText()), "Vorteil nicht als nicht nachgewiesen ausgewiesen");
      const full = await page.locator(".tc-tpl-seg a", { hasText: "Erfüllt" }).first().innerText();
      await page.locator(".tc-term summary", { hasText: "Begriff: ADX" }).click();
      assert(/Trend/.test(await page.locator(".tc-term[open] p").first().innerText()), "Begriff nicht erklaert");
      await page.locator(".tc-opt", { hasText: "RS-Rang mindestens 70" }).locator("input").check();
      await page.waitForFunction(() => /k=.*rsRank70/.test(location.hash));
      await page.waitForFunction(() => document.querySelector(".tc-hit .tc-ticks") && document.querySelector(".tc-hit .tc-ticks").children.length === 5, null, { timeout: 30000 });
      const full2 = await page.locator(".tc-tpl-seg a", { hasText: "Erfüllt" }).first().innerText();
      assert(full2 !== full, "Treffer aendern sich nicht mit dem Kriterium");
      const n = Number(full2.replace(/\D/g, ""));
      // Datenqualitaet: Hinweis nennt genau die gekennzeichneten Treffer der Liste (Datensatz-abhaengig, daher nur Konsistenz)
      const dq = await page.evaluate(() => { const nt = document.querySelector(".tc-dq-note"); return { note: nt ? Number(nt.textContent.replace(/\D.*$/, "")) : 0 }; });
      assert(dq.note <= n, "Datenqualitaets-Hinweis zaehlt mehr Treffer (" + dq.note + ") als die Liste hat (" + n + ")");
      await clean("Analyseziel");
      await page.locator("a", { hasText: "Im Screener bearbeiten" }).click();
      await page.waitForFunction(() => /#\/screener\?z=trendfolge/.test(location.hash));
      await page.waitForSelector(".tc-countcard", { timeout: 30000 });
      assert(/Analyse-Assistenten/.test(await page.locator(".tc-preset").first().innerText()), "Herkunft im Screener fehlt");
      const cta = Number((await page.locator(".tc-countcard b").innerText()).replace(/\D/g, ""));
      assert(cta === n, "Screener " + cta + " != Assistent " + n);
      await page.goBack();
      await page.waitForSelector(".tc-hit .tc-ticks", { timeout: 30000 });
      await page.locator(".tc-hit").first().click();
      await page.waitForFunction(() => /[?&]z=trendfolge/.test(location.hash));
      await page.waitForSelector(".tc-tpl-panel .tc-crit-why", { timeout: 30000 });
      assert(/Trendfolge/.test(await page.locator(".tc-tpl-panel summary").innerText()), "Pruefleiste ohne Analyseziel");
      await page.waitForSelector(".tc-chart svg, .qc-chart svg", { timeout: 45000 });
      await clean("Analyseziel und Chart");
      await navigate(page,base + "#/assistent/ausbruch?k=");
      await page.waitForSelector(".tc-state", { timeout: 15000 });
      assert(/Kein Kriterium/.test(await page.locator(".tc-state").innerText()), "leere Auswahl ohne Zustand");
      await navigate(page,base + "#/assistent/gibtsnicht");
      await page.waitForSelector(".tc-title");
      assert(/nicht gefunden/.test(await page.locator(".tc-title").innerText()), "unbekanntes Ziel ohne Zustand");
      await clean("Assistent-Zustaende");
    });

    await check(key + " Suche in Worten", async () => {
      await navigate(page,base + "#/screener");
      await page.waitForSelector("#tc-ts-input", { timeout: 30000 });
      await page.fill("#tc-ts-input", "Dreieck über der SMA 200 mit Mondphase");
      await page.waitForSelector(".tc-ts-preview .tc-mini.is-warn");
      assert(await page.locator(".tc-ts-preview .tc-mini.is-ok").count() === 2, "Vorschau: erkannte Bausteine fehlen");
      await page.fill("#tc-ts-input", "Dreieck über der SMA 200");
      await page.locator(".tc-textsearch button[type=submit]").click();
      await page.waitForFunction(() => /q=Dreieck/.test(location.hash));
      await page.waitForSelector(".tc-preset");
      const txt = await page.locator(".tc-preset p").textContent();
      assert(/Dreieck/.test(txt) && /200-Tage-Linie|SMA 200/.test(txt), "Erkannt als: " + txt);
      assert(await page.locator(".tc-hit").count() >= 1, "keine Treffer fuer Dreieck ueber SMA 200");
      await clean("Suche in Worten");
    });

    await check(key + " Baukasten und Gespeichert", async () => {
      await navigate(page,base + "#/screener");
      await page.waitForSelector(".tc-filter-btn", { timeout: 30000 });
      await page.locator(".tc-filter-btn").click();
      await page.waitForSelector(".tc-builder summary", { timeout: 30000 });
      await page.locator(".tc-builder summary").click();
      await page.locator(".tc-builder .tc-bgroup .tc-btn-ghost").first().click();
      const sel = page.locator(".tc-builder .tc-bgroup .tc-brow").nth(1).locator("select").first();
      await sel.selectOption("rsi14");
      const val = page.locator(".tc-builder .tc-bgroup .tc-brow").nth(1).locator("input.tc-num-in").first();
      await val.fill("45"); await val.dispatchEvent("change");
      await page.locator(".tc-builder").getByRole("button", { name: "Anwenden", exact: true }).click();
      await page.waitForFunction(() => /q=/.test(location.hash) && /rsi14/.test(decodeURIComponent(location.hash)));
      await page.waitForSelector(".tc-preset");
      assert(/RSI 14/.test(await page.locator(".tc-preset p").textContent()), "Baukasten-Abfrage nicht erkannt");
      await page.locator(".tc-save-btn").click();
      await page.fill(".tc-save-form input", "QA Baukasten");
      await page.locator(".tc-save-form button[type=submit]").click();
      await navigate(page,base + "#/screener?reiter=gespeichert");
      await page.waitForSelector(".tc-saved");
      await page.waitForFunction(() => /\d/.test(document.querySelector(".tc-saved .tc-hit-score b").textContent));
      assert(/RSI 14/.test(await page.locator(".tc-saved .tc-row-text span").first().innerText()), "Beschreibung fehlt");
      await clean("Baukasten und Gespeichert");
    });

    await check(key + " Chart einfach", async () => {
      await navigate(page,base + "#/chart/NVDA");
      await page.waitForSelector(".tk-ak .tk-say [data-verdict]", { timeout: 45000 });
      /* Seit 13.11.2026 zeichnet die Einsteigeransicht den gemeinsamen Aktienchart (quant/app/chart.js, assets/vu-chart.js). */
      await page.waitForSelector(".tc-simple-chart .qc-chart svg .vu-chart-line", { timeout: 45000 });
      assert(await page.locator(".tc-chart .tc-up rect, .tc-chart .tc-down rect").count() === 0, "Kerzen in der Einsteigeransicht");
      const leiste = await page.locator(".tc-simple-chart .qc-ranges button:not([hidden])").allInnerTexts();
      assert(leiste.join(",") === "1T,1W,1M,6M,1J,3J,5J,Max,Mehr", "Zeitraumleiste nicht 1T 1W 1M 6M 1J 3J 5J Max: " + leiste.join(","));
      /* Klickentwurf Modul-Aktienseiten (Owner 17.11.2026): gemeinsamer Kopf ohne Reiterzeile, Pillen der anderen Module vor der Fußzeile. */
      assert(await page.locator(".vu-shead.vu-shead--k2").count() === 1, "gemeinsamer Aktienkopf fehlt");
      assert(await page.evaluate(() => document.documentElement.getAttribute("data-vu-tabs") === "inhalt" && document.querySelector("vu-navigation").shadowRoot.querySelector("nav.tabs").hidden), "Aktienseite zeigt die Reiterzeile des Rahmens");
      assert(await page.evaluate(() => { const o = document.querySelector("#tc-main .vu-sothers"), f = document.querySelector("#tc-main .tc-foot"); return !!o && !!f && !!(o.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING); }), "Pillen der anderen Module nicht vor der Fußzeile");
      assert(await page.locator(".tk-story .tk-story-c [data-verdict]").count() === 3, "drei Saetze (Karussell) mit Urteil fehlen");
      assert(await page.locator(".tk-zc .tk-zc-s").count() === 2, "Zonen-Karte fehlt");
      assert(await page.locator(".tk-kap .tk-krow").count() === 4, "Kapitel-Liste (drei Kapitel und Datenqualität) fehlt");
      assert(await page.locator(".tk-story-c .tk-num").count() === 3 && await page.locator(".tk-story-c .vu-ring").count() === 1, "Zahl je Satz und Ring zum Schwung fehlen");
      await page.waitForSelector(".tk-verlauf .tk-tl li, .tk-verlauf:empty", { timeout: 15000 }).catch(() => {});
      await page.locator(".tc-dqbtn").click(); await page.waitForSelector("#tc-dq-pop:not([hidden])");
      assert(/Kursreihe/.test(await page.locator("#tc-dq-pop").innerText()), "Datenqualität im Fenster fehlt");
      await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.getElementById("tc-dq-pop"));
      assert(await page.locator(".tc-worlds").count() === 0, "Quant-/Supertrader-Block (Entscheidung 6)");
      if (await page.locator(".tc-bf").count()) {
        await page.locator(".tc-bf").first().click(); await page.waitForSelector("#tc-signal-sheet:not([hidden])");
        assert(/Erkannt/.test(await page.locator("#tc-signal-sheet").innerText()), "Befund-Sheet ohne Erkannt");
        await page.keyboard.press("Escape");
      }
      /* „Chart erklären“ (engine/chart-explain.js): acht Schritte, je Schritt die passende Ebene, am Ende „Kurz gesagt“.
         Die Karte bleibt offen, damit die Farbpruefung unten auch sie erfasst. */
      await page.locator(".tc-explain-btn").click();
      await page.waitForSelector(".tc-guide .tc-guide-t");
      assert(/Schritt 1 von 8/i.test(await page.locator(".tc-guide").innerText()), "Chart erklären: Schritt 1 fehlt");
      await page.waitForSelector(".tc-simple-chart .tc-layers .tc-avg");
      await page.locator(".tc-guide-nav .vu-btn--ink").click(); await page.locator(".tc-guide-nav .vu-btn--ink").click();
      assert(/Linien/i.test(await page.locator(".tc-guide h3").innerText()), "Chart erklären: Schritt 3 ist nicht das Linienbündel");
      assert(await page.locator('.tc-togs [data-layer="ema"][aria-pressed="true"]').count() === 1, "EMA-Bänder nicht eingeschaltet");
      assert(await page.locator(".tc-simple-chart .tc-layers .tc-ema--fast").count() === 1 && await page.locator(".tc-simple-chart .tc-layers .tc-ema--slow").count() === 1, "EMA-Bänder nicht gezeichnet");
      /* EMA-Faecher: sechs schnelle und sechs langsame Linien (Owner 18.11.2026). */
      assert(await page.locator(".tc-simple-chart .tc-ema-line--fast").count() === 6 && await page.locator(".tc-simple-chart .tc-ema-line--slow").count() === 6, "EMA-Fächer: nicht 6 + 6 Linien");
      /* Fingerzoom (nur Technical): + verkleinert den Ausschnitt, Zurücksetzen zeigt wieder den ganzen Zeitraum. */
      const nPts = () => page.evaluate(() => (document.querySelector(".tc-simple-chart svg").__vuGeometry || {}).pts.length);
      const full = await nPts();
      await page.locator(".tc-simple-chart .qc-zoom-btn", { hasText: "+" }).click();
      await page.waitForFunction((n) => (document.querySelector(".tc-simple-chart svg").__vuGeometry || {}).pts.length < n, full);
      assert(/im Ausschnitt/.test(await page.locator(".tc-simple-chart .qc-head").innerText()), "Zoom: Kopf nennt keinen Ausschnitt");
      await page.locator(".tc-simple-chart .qc-zoom-reset").click();
      await page.waitForFunction((n) => (document.querySelector(".tc-simple-chart svg").__vuGeometry || {}).pts.length === n, full);
      /* Linien, Katalog-Indikatoren und Boersenwaehrung (Owner 18.11.2026). */
      for (const k of ["sma20", "sma50", "stage", "avg"]) assert(await page.locator('.tc-togs [data-layer="' + k + '"]').count() === 1, "Chip fehlt: " + k);
      assert(await page.locator(".tc-simple-chart .qc-fx button, .tc-simple-chart .qc-fx select").count() === 0, "Währungsumschalter im Technical-Chart");
      /* RSI ist von Anfang an da (Owner 20.12.2026): im Fenster ab- und wieder anschalten, × blendet ihn aus. */
      await page.waitForSelector('.tc-pane-box[data-ind="rsi"]');
      await page.locator(".tc-ind-open").click();
      await page.waitForSelector(".tc-ind-row");
      assert(await page.locator(".tc-ind-row").count() === 92, "Indikatoren-Fenster: nicht 92 Einträge");
      await page.locator(".tc-ind-search").fill("Relative Strength Index");
      await page.locator(".tc-ind-row").first().click();
      await page.waitForFunction(() => !document.querySelector('.tc-pane-box[data-ind="rsi"]'));
      await page.locator(".tc-ind-row").first().click();
      await page.keyboard.press("Escape");
      await page.waitForSelector('.tc-pane-box[data-ind="rsi"]');
      await page.locator('.tc-pane-box[data-ind="rsi"] .tc-pane-x').click();
      await page.waitForFunction(() => !document.querySelector('.tc-pane-box[data-ind="rsi"]'));
      /* Wochenchart (5J): Baender aus der langen Wochenreihe ueber die ganze Breite; Ebenen fangen keine Klicks ab. */
      await page.locator('.tc-simple-chart .qc-ranges button[data-range="5Y"]').click();
      await page.waitForFunction(() => { const f = document.querySelector(".tc-simple-chart .tc-ema--fast"), s = f && f.ownerSVGElement; return f && s && f.getBBox().width > s.getBBox().width * 0.8; }, null, { timeout: 15000 });
      /* Fibonacci auf dem sichtbaren Ausschnitt in jedem Zeitraum (Owner 19.11.2026): 0 % bis 100 %, auch im Wochenchart. */
      const fibWasOn = await page.locator('.tc-togs [data-layer="fib"][aria-pressed="true"]').count() === 1;
      if (!fibWasOn) await page.locator('.tc-togs [data-layer="fib"]').click();
      for (const r of ["5Y", "1M"]) {
        await page.locator('.tc-simple-chart .qc-ranges button[data-range="' + r + '"]').click();
        await page.waitForFunction(() => document.querySelectorAll(".tc-simple-chart svg .tc-fib").length >= 5, null, { timeout: 15000 });
      }
      if (!fibWasOn) await page.locator('.tc-togs [data-layer="fib"]').click();
      await page.locator('.tc-simple-chart .qc-ranges button[data-range="1Y"]').click();
      for (let i = 3; i < 6; i++) await page.locator(".tc-guide-nav .vu-btn--ink").click();
      assert(/Fibonacci/i.test(await page.locator(".tc-guide h3").innerText()), "Chart erklären: Schritt 5 ist nicht Fibonacci");
      assert(await page.locator('.tc-togs [data-layer="fib"][aria-pressed="true"]').count() === 1, "Fibonacci-Ebene nicht eingeschaltet");
      for (let i = 6; i < 9; i++) await page.locator(".tc-guide-nav .vu-btn--ink").click();
      await page.waitForSelector(".tc-guide-sum");
      assert(await page.locator(".tc-guide-sum li").count() === 8, "Kurz gesagt: nicht acht Zeilen");
      assert(/keine Vorhersage und keine Handlungsempfehlung/i.test(await page.locator(".tc-guide").innerText()), "Kurz gesagt: Einordnung fehlt");
      /* Kein Rot und kein Gruen auf der Seite (Regel 1): alle sichtbaren Hintergruende und Schriften.
         Einzige Ausnahme: die Tagesveraenderung im gemeinsamen Aktienkopf (Owner 06.11.2026, #1493/#1520, alle Aktien:
         Minus rot, Plus gruen). Sie ist kein Teil von Chart oder Urteil und traegt Pfeil und Vorzeichen, Farbe ist
         nicht das einzige Signal - das prueft dieser Schritt eigens. */
      const pills = await page.evaluate(() => [...document.querySelectorAll("#tc-main .vu-shead .vu-shead-change")]
        .map((e) => ({ dir: (e.closest("[data-direction]") || {}).dataset?.direction || "", text: e.textContent })));
      for (const p of pills) if (p.dir === "up" || p.dir === "down")
        assert((p.dir === "up" ? /\u25b2/ : /\u25bc/).test(p.text) && /\d/.test(p.text), "Tagesveraenderung ohne Pfeil und Zahl: " + p.text);
      const bad = await page.evaluate(() => [...document.querySelectorAll("#tc-main *")].filter((e) => !e.closest(".vu-shead .vu-shead-change")).map((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor, e.getAttribute && e.tagName === "rect" ? getComputedStyle(e).fill : ""]).flat()
        .filter((c) => { const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c || ""); if (!m) return false; const [r, g, b] = m.slice(1).map(Number); return (r > 150 && g < 90 && b < 90) || (g > 120 && r < 110 && b < 110); }).slice(0, 3));
      assert(!bad.length, "Rot oder Gruen: " + bad.join(" "));
      await clean("Chart einfach");
    });

    await check(key + " Chart Studio", async () => {
      await navigate(page,base + "#/chart/NVDA/studio");
      await page.waitForSelector(".tc-chart svg", { timeout: 45000 });
      const candles = () => page.locator(".tc-chart .tc-up rect, .tc-chart .tc-down rect").count();
      const year = await candles();
      assert(year > 200, "Tageschart mit zu wenigen Kerzen: " + year);
      await page.getByRole("radio", { name: "3M", exact: true }).click();
      await page.waitForFunction((n) => document.querySelectorAll(".tc-chart .tc-up rect, .tc-chart .tc-down rect").length < n, year);
      const q = await candles();
      assert(q >= 55 && q <= 70, "3M zeichnet " + q + " Kerzen");
      await page.getByRole("button", { name: "RSI", exact: true }).click();
      await page.waitForSelector(".tc-chart .tc-pane");
      assert(await page.locator(".tc-signals .tc-bf").count() >= 2, "Befunde unter dem Studio fehlen");
      assert(await page.locator(".tc-zt").count() === 2, "Zonen unter dem Studio fehlen");
      await page.getByRole("button", { name: "Aroon", exact: true }).click();
      await page.waitForFunction(() => /Aroon/.test((document.querySelector(".tc-chart .tc-pane-title") || {}).textContent || ""));
      const before = await page.locator(".tc-chart .tc-overlay").count();
      await page.getByRole("button", { name: "Ichimoku", exact: true }).click();
      await page.waitForFunction((n) => document.querySelectorAll(".tc-chart .tc-overlay").length >= n + 3, before);
      /* Kerzenmuster (AP5): Marken erscheinen, hoechstens je Richtung eine Beschriftung, Schicht wieder abschaltbar. */
      const marks = () => page.locator(".tc-chart circle.tc-marker").count();
      const m0 = await marks();
      await page.getByRole("button", { name: "Kerzenmuster", exact: true }).click();
      await page.waitForFunction((n) => document.querySelectorAll(".tc-chart circle.tc-marker").length > n, m0, { timeout: 15000 });
      assert(await page.locator(".tc-legend", { hasText: "Kerzenmuster nach oben" }).count() === 1, "Legende Kerzenmuster fehlt");
      await page.getByRole("button", { name: "Kerzenmuster", exact: true }).click();
      await page.waitForFunction((n) => document.querySelectorAll(".tc-chart circle.tc-marker").length === n, m0);
      /* AP5b: jedes Screener-Indikatorfeld hat eine Darstellung; neue Unterfenster und Schichten zeichnen. */
      for (const [btn, title] of [["Vortex", /Vortex/], ["ROC", /ROC 21/], ["Elder Impulse", /Elder/], ["Connors RSI", /Connors/], ["Ulcer", /Ulcer/]]) {
        await page.getByRole("button", { name: btn, exact: true }).click();
        await page.waitForFunction((src) => new RegExp(src).test((document.querySelector(".tc-chart .tc-pane-title") || {}).textContent || ""), title.source);
      }
      const ov = await page.locator(".tc-chart .tc-overlay").count();
      await page.getByRole("button", { name: "Hull MA 20", exact: true }).click();
      await page.getByRole("button", { name: "Chandelier-Stop", exact: true }).click();
      await page.waitForFunction((n) => document.querySelectorAll(".tc-chart .tc-overlay").length >= n + 2, ov);
      assert(await page.locator(".tc-worlds").count() === 0, "Quant-/Supertrader-Block (Entscheidung 6)");
      await clean("Chart Studio");
    });

    await check(key + " Formationsfokus", async () => {
      /* Eingefrorene Vorlage statt Live-Stand (fixtures/aapl-formation/README.md): Ob AAPL heute eine Formation hat, entscheidet der
         Markt; die Pruefung braucht eine. Die Vorlage gilt nur in dieser Pruefung. Frisches Dokument, damit der Instrument-Cache
         der App (fetchGz) keinen Live-Stand aus einer frueheren Ansicht liefert. */
      const fixture = await mountAaplFormation(page);
      try {
        await page.goto("about:blank");
        await navigate(page,base + "#/chart/" + fixture.ticker + "/signale");
        await page.waitForSelector(".tc-history", { timeout: 45000 });
        assert(await page.locator("details.tc-signal").count() >= 1, "Vorlage zeigt keine Formation (Befundkarte mit Regeln fehlt)");
        assert(await page.locator(".tc-detail dt", { hasText: "Historisch" }).count() >= 1, "Evidenzzeile in der Befundkarte fehlt");
        const href = await page.locator(".tc-detail a[href*='/studio?f=']").first().getAttribute("href");
        assert(href, "kein Fokus-Link in den Befundkarten");
        await navigate(page,base + href);
        await page.waitForSelector(".tc-focus b", { timeout: 45000 });
        await page.waitForSelector(".tc-chart svg");
        /* Das Fenster beginnt am ersten Formationspunkt, also liegt der Erkennungstag darin. */
        assert(await page.locator(".tc-chart text.tc-badge-text", { hasText: "Erkannt" }).count() === 1, "Erkennungsmarke im Fokus fehlt");
        const overlap = await page.evaluate(() => {
          const r = [...document.querySelectorAll(".tc-chart rect.tc-badge")].map((e) => e.getBBox());
          return r.some((a, i) => r.some((b, j) => j > i && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
        });
        assert(!overlap, "Beschriftungen im Chart ueberdecken sich");
        await clean("Formationsfokus");
      } finally { await fixture.unmount(); await page.goto("about:blank"); /* folgende Pruefungen wieder mit Live-Stand */ }
    });

    await check(key + " Signale", async () => {
      await navigate(page,base + "#/chart/AAPL/signale");
      await page.waitForSelector(".tc-history", { timeout: 45000 });
      assert(await page.locator(".tc-signal").count() >= 1, "keine Befunde");
      assert(await page.locator(".tc-history .tc-tl-r").count() >= 1, "Verlauf als Zeitleiste fehlt");
      assert(await page.locator(".tc-worlds").count() === 0, "Quant-/Supertrader-Block (Entscheidung 6)");
      await clean("Signale");
    });

    await check(key + " Menue", async () => {
      await navigate(page,base + "#/chart/NVDA");
      await page.waitForFunction(() => !!document.getElementById("vu-dock"), null, { timeout: 10000, polling: 100 }); /* fester Takt: der Standard wartet auf neue Bilder, und ohne Bewegung zeichnet der Browser keine */
      await page.locator("#vu-dock button.menu").click();
      await page.waitForFunction(() => { const p = document.querySelector("vu-navigation").shadowRoot.querySelector(".panel"); return getComputedStyle(p).visibility === "visible"; }, null, { timeout: 3000 });
      /* Zwei Menue-Generationen: das Akkordeon (bis 11/2026) und das Raster des Redesigns (Mockup N3: Kacheln,
         darunter "In <Welt>" mit den Unterseiten der aktuellen Welt). Gepruefte Absicht bleibt: Technical ist eine
         eigene Welt, ihre fuenf Unterseiten sind erreichbar, Chart Studio ist auf der Chart-Route markiert. */
      const m = await page.evaluate(() => {
        const root = document.querySelector("vu-navigation").shadowRoot, g = root.querySelector(".group[data-group=technical]");
        if (g) return { kind: "accordion", heads: [...root.querySelectorAll(".group h2")].map((h) => h.textContent),
          links: [...g.querySelectorAll(".links a")].map((a) => a.getAttribute("href")),
          open: g.querySelector(".disclosure").getAttribute("aria-expanded"),
          current: (g.querySelector(".links a[aria-current=page]") || {}).textContent };
        const here = root.querySelector(".here"), tile = root.querySelector(".tile.is-current");
        return { kind: "grid", heads: [...root.querySelectorAll(".tile b")].map((h) => h.textContent), tile: tile && tile.dataset.group,
          links: [...root.querySelectorAll(".here-links a")].map((a) => a.getAttribute("href")),
          open: here && !here.hidden ? "true" : "false",
          current: ((root.querySelector(".here-links a[aria-current=page]") || {}).textContent || "").trim() };
      });
      if (m.kind === "accordion") {
        const i = m.heads.indexOf("Technical");
        assert(i > 0 && m.heads[i - 1] === "Fundamental", "Technical-Gruppe nicht nach Fundamental: " + m.heads.join("|"));
      } else {
        assert(m.heads.includes("Technical") && m.heads.includes("Fundamental") && m.tile === "technical", "Technical-Kachel fehlt oder nicht aktiv: " + JSON.stringify(m));
      }
      /* App-Konzept 2: „Vorlagen“ und „Lernen“ stehen als Unterpunkte (und damit als Reiter des Rahmens) neben den früheren fünf. */
      assert(m.links.join(",") === "/willkommen/bereich/#/technical,/technical/#/,/technical/#/screener,/technical/ideen/,/technical/#/chart,/technical/#/screener?reiter=vorlagen,/technical/#/screener/gespeichert,/technical/#/muster,/technical/#/lernen", "Unterpunkte: " + m.links.join(","));
      assert(m.open === "true" && m.current === "Chart Studio", "Chart Studio nicht aktiv: " + JSON.stringify(m));
      await page.keyboard.press("Escape");
      await clean("Menue");
    });

    await check(key + " Muster", async () => {
      await navigate(page,base + "#/muster");
      await page.waitForSelector(".tc-mgrid .tc-mg", { timeout: 30000 });
      assert(await page.locator(".tc-mgrid .tc-mg").count() === 8, "Heute im Markt: 8 Muster mit Bild erwartet");
      assert(await page.locator(".tc-mgrid .tc-mg svg.tc-shape").count() === 8, "Musterbilder fehlen");
      await page.waitForSelector(".tc-hilft .tc-kvrow [data-verdict]", { timeout: 15000 });
      await clean("Muster");
      await navigate(page,base + "#/methodik?reiter=regeln");
      await page.waitForSelector(".tc-defs dt", { timeout: 30000, state: "attached" });
      assert(await page.locator(".tc-defs dt").count() >= 18, "Indikatorkatalog unvollstaendig");
      await page.waitForSelector(".tc-table tbody tr", { timeout: 15000, state: "attached" });
      assert(await page.locator(".tc-table tbody tr").count() >= 10, "Evidenztabelle unvollstaendig");
      await clean("Muster Regeln");
    });
    await ctx.close();
  }
  await browser.close();
  server.close();
  const report = { checks: results.length, passed: results.filter((r) => r.pass).length, failed: results.filter((r) => !r.pass), results };
  if (out) { await mkdir(out, { recursive: true }); await writeFile(join(out, "technical-browser-qa.json"), JSON.stringify(report, null, 1)); }
  console.log(JSON.stringify({ checks: report.checks, passed: report.passed, failed: report.failed }, null, 1));
  if (report.failed.length) process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e); process.exit(1); });
