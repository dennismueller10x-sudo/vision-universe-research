/* Bildschirmfotos der App mit englischer Oberfläche für Startseite, /willkommen/ und die Bereichsseiten: assets/en/{einstieg,bereich}/*.webp.
   node scripts/lang/bilder.mjs [--nur <anfang>] [--aus <ordner>]   (vorher: node scripts/ci/static-server.mjs --port=8765)
   assets/vu-lang.js zeigt sie auf Englisch anstelle der deutschen. Daten, die im Checkout fehlen, kommen von der öffentlichen Seite.
   Braucht Playwright und Python mit Pillow (WebP). */
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { ROOT } from "./lib.mjs";
const arg = (n) => { const i = process.argv.indexOf(n); return i < 0 ? null : process.argv[i + 1]; };
let chromium; try { ({ chromium } = createRequire(import.meta.url)("playwright")); } catch { ({ chromium } = createRequire("/opt/node-tools/x.js")("playwright")); }
const LOKAL = "http://localhost:8765", LIVE = "https://research.visionuniverse.de", AUS = arg("--aus") || ROOT + "assets/en", NUR = arg("--nur");
const REPORT = "/reports/#/b/eyJ3byI6ImFsbCIsIkwiOnt9LCJidyI6bnVsbCwibiI6MjUsInQiOiIifQ";
/* name: [Adresse, Kniff]. Kniffe: text:X scrollt zu einer Überschrift, klick:CSS tippt, warte:CSS wartet. */
const E = { aktie: ["/aktie/#/AAPL"], ai: ["/ask/"], discover: ["/discover/"], elliott: ["/elliott/"], fundamental: ["/fundamental/"], hedgefonds: ["/hedgefonds/"], portfolios: ["/portfolios/"], quant: ["/quant/"], reels: ["/reels/"], reports: ["/reports/"], screener: ["/screener/"], supertrader: ["/supertrader/"], technical: ["/technical/"] };
const B = {
  "discover-0": ["/discover/"], "discover-1": ["/discover/#/welten"], "discover-2": ["/discover/#/strategien"], "discover-3": ["/discover/#/einzeln/US_REAL"], "discover-4": ["/discover/#/maerkte"],
  "screener-0": ["/screener/"], "screener-1": ["/screener/?view=build"], "screener-2": ["/screener/", "klick:.sc-pre,[data-preset],.sc-idea"], "screener-3": ["/screener/?view=saved"],
  "reports-0": ["/reports/"], "reports-1": [REPORT], "reports-2": ["/reports/#/themen"], "reports-4": ["/reports/#/meine"],
  "reels-0": ["/reels/"], "reels-1": ["/reels/#beispiele"], "reels-2": ["/reels/#suche"], "reels-3": ["/reels/#finden"], "reels-4": ["/reels/", "klick:[data-reel],.re-play,main button"],
  "atlas-0": ["/ask/"], "atlas-1": ["/screener/", "klick:.sc-pre,[data-preset],.sc-idea"], "atlas-2": ["/quant/#/vergleich/NVDA,MSFT"],
  "fundamental-0": ["/fundamental/"], "fundamental-1": ["/fundamental/#/ranglisten"], "fundamental-2": ["/fundamental/#/branchen"], "fundamental-4": ["/fundamental/#/methodik"],
  "technical-0": ["/technical/"], "technical-1": ["/technical/#/lernen"], "technical-2": ["/technical/#/muster"], "technical-3": ["/technical/#/chart/NVDA"], "technical-4": ["/technical/#/screener"],
  "quant-0": ["/quant/"], "quant-1": ["/quant/#/stile"], "quant-2": ["/quant/#/aktien/rangliste"], "quant-3": ["/quant/#/screener"], "quant-4": ["/quant/#/meldungen"],
  "elliott-0": ["/elliott/"], "elliott-1": ["/elliott/#/?zaehlbar=1"], "elliott-2": ["/elliott/#/?richtung=auf"], "elliott-3": ["/elliott/#/?richtung=ab"],
  "supertrader-0": ["/supertrader/"], "supertrader-1": ["/supertrader/strategies/"], "supertrader-2": ["/supertrader/treffer/"], "supertrader-3": ["/supertrader/forschung/"], "supertrader-4": ["/portfolios/#/supertrader"],
  "hedgefonds-1": ["/hedgefonds/#/investoren"], "hedgefonds-2": ["/hedgefonds/#/aktien"], "hedgefonds-3": ["/hedgefonds/#/gruppen-kaeufe"], "hedgefonds-4": ["/hedgefonds/#/datenbank"],
  "portfolios-1": ["/portfolios/#/bericht"], "portfolios-2": ["/portfolios/#/supertrader"], "portfolios-3": ["/portfolios/#/quant"], "portfolios-4": ["/portfolios/#/ki"],
  "academy-1": ["/academy/experiences/follow-the-money/"], "academy-2": ["/technical/#/akademie"], "academy-3": ["/technical/#/lernen/chart-lesen/1"]
};
const jobs = [];
for (const [dir, list] of [["einstieg", E], ["bereich", B]]) for (const [name, [url, trick]] of Object.entries(list)) if (!NUR || name.startsWith(NUR)) for (const hell of [false, true]) jobs.push({ out: `${AUS}/${dir}/${name}${hell ? "-hell" : ""}`, url, trick, hell });
fs.mkdirSync(AUS + "/einstieg", { recursive: true }); fs.mkdirSync(AUS + "/bereich", { recursive: true });

const browser = await chromium.launch(); let i = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let j; (j = jobs[i++]);) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 540 / 390, isMobile: true, hasTouch: true, serviceWorkers: "block", reducedMotion: "reduce" });
    await c.addInitScript((hell) => { for (const [k, v] of [["vu-lang-v1", "en"], ["vu-nav-kopf-hinweis", "1"], ["vu-theme-default-v3", "1"], ["vu-discover-theme-v1", hell ? "light" : "dark"]]) localStorage.setItem(k, v); }, j.hell);
    await c.route(LOKAL + "/**", async (r) => { const u = new URL(r.request().url()); if (r.request().isNavigationRequest() || fs.existsSync(ROOT + decodeURIComponent(u.pathname).slice(1))) return r.continue(); try { await r.fulfill({ response: await r.fetch({ url: LIVE + u.pathname }) }); } catch { await r.continue().catch(() => {}); } });
    const p = await c.newPage();
    try {
      await p.goto(LOKAL + j.url); await p.waitForTimeout(5000);
      if (j.trick) { await p.locator(j.trick.slice(6)).first().click({ timeout: 3000 }); await p.waitForTimeout(3000); }
      await p.addStyleTag({ content: "#vu-dock,#vu-lang-note,.vu-dock{display:none!important}" });
      await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
      await p.screenshot({ path: j.out + ".png" });
    } catch (e) { console.log("FEHLER", j.out.split("/").pop(), e.message.split("\n")[0]); }
    await c.close();
  }
}));
await browser.close();
execFileSync("python3", ["-c", `import glob,os,sys
from PIL import Image
for f in glob.glob(sys.argv[1]+"/*/*.png"):
    Image.open(f).convert("RGB").resize((540,1168)).save(f[:-4]+".webp",quality=82,method=6); os.remove(f)`, AUS]);
console.log(jobs.length + " Bilder in " + AUS);
