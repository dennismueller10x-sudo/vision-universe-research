// Handybilder der eigenen App für Reels (dunkel, 390 px, 3-fach): Aktienseite in ganzer Länge ohne Kopfzeile und die Kopfzeile einzeln.
// Die Live-Seite ist gesperrt, darum aus einer lokal gebauten Ausgabe. Aufruf: node app-bilder.mjs <ausgabe-ordner> <ziel-ordner> TICKER [TICKER …]
// Ergebnis: <TICKER>-lang.png, <TICKER>-kopf.png, <TICKER>-story-0..7.png (Szenen der Story, vor Verwendung ansehen).
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
const { chromium } = createRequire("/")("playwright");
const [seite, ziel, ...ticker] = process.argv.slice(2);
const port = 8700 + process.pid % 200, sv = spawn("python3", ["-m", "http.server", String(port), "--directory", seite], { stdio: "ignore" });
await new Promise(r => setTimeout(r, 700));
const b = await chromium.launch();
const auf = async u => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, colorScheme: "dark", locale: "de-DE" });
  await c.addInitScript(() => { try { localStorage.setItem("vu-discover-theme-v1", "dark"); localStorage.setItem("vu-theme-v1", "dark"); } catch {} });
  const p = await c.newPage(); await p.goto(`http://localhost:${port}${u}`, { waitUntil: "load", timeout: 40000 }).catch(() => {}); await p.waitForTimeout(6000); return p;
};
const lang = async t => {
  const p = await auf(`/aktie/#/${t}`);
  for (let y = 0; y < 2600; y += 400) { await p.evaluate(y => scrollTo(0, y), y); await p.waitForTimeout(350); }
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500);
  await p.screenshot({ path: `${ziel}/${t}-kopf.png`, clip: { x: 0, y: 0, width: 390, height: 62 } });
  await p.evaluate(() => { const w = r => r.querySelectorAll("*").forEach(e => { if (e.shadowRoot) w(e.shadowRoot); if (getComputedStyle(e).position === "fixed") e.style.setProperty("visibility", "hidden", "important"); }); w(document); document.querySelectorAll("vu-navigation").forEach(e => { e.style.visibility = "hidden"; }); });
  await p.waitForTimeout(300); await p.screenshot({ path: `${ziel}/${t}-lang.png`, fullPage: true });
};
const story = async t => {
  const p = await auf(`/aktie/#/${t}/reel`);
  for (let i = 0; i < 8; i++) { await p.waitForTimeout(1500); await p.screenshot({ path: `${ziel}/${t}-story-${i}.png` }); await p.touchscreen.tap(330, 500); }
};
try { await Promise.all(ticker.flatMap(t => [lang(t), story(t)])); } finally { await b.close(); sv.kill(); }
console.log("fertig:", ticker.join(", "));
