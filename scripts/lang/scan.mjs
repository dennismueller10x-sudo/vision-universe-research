/* Zeigt, was auf Englisch noch deutsch ist.
   node scripts/lang/scan.mjs [--base http://localhost:8765] [--wide] [--all] [--click "<css>"] [--shot <präfix>] /discover/ '/aktie/#/NKE' …
   --click (mehrfach): Elemente nacheinander antippen, damit auch Fenster und Reiter geprüft werden. --all: auch Texte, die Namen sein können. */
import { createRequire } from "node:module";
const { chromium } = createRequire("/opt/node-tools/x.js")("playwright");
const a = process.argv.slice(2), urls = [], clicks = []; let base = "http://localhost:8765", wide = false, all = false, shot = "";
for (let i = 0; i < a.length; i++) { if (a[i] === "--base") base = a[++i]; else if (a[i] === "--wide") wide = true; else if (a[i] === "--all") all = true; else if (a[i] === "--click") clicks.push(a[++i]); else if (a[i] === "--shot") shot = a[++i]; else urls.push(a[i]); }
const b = await chromium.launch(), found = new Map(); let next = 0;
await Promise.all(Array.from({ length: Math.min(3, urls.length) }, async () => {
  while (next < urls.length) {
    const i = next++, u = urls[i], c = await b.newContext({ viewport: wide ? { width: 1280, height: 900 } : { width: 390, height: 844 }, serviceWorkers: "block" });
    await c.addInitScript(() => localStorage.setItem("vu-lang-v1", "en"));
    const p = await c.newPage(); p.on("pageerror", (e) => console.log("FEHLER", u, e.message));
    try {
      await p.goto(base + u, { waitUntil: "load", timeout: 30000 }); await p.waitForTimeout(3500);
      const roll = async () => { for (let y = 0; y < 12; y++) { await p.mouse.wheel(0, 900); await p.waitForTimeout(90); } };
      await roll();
      for (const s of clicks) { const n = Math.min(await p.locator(s).count(), 12); for (let k = 0; k < n; k++) { await p.locator(s).nth(k).click({ timeout: 1200 }).catch(() => {}); await p.waitForTimeout(450); } await roll(); }
      if (shot) await p.screenshot({ path: `${shot}${i}.png`, fullPage: true });
      const r = await p.evaluate((x) => (window.VULang && VULang.missing ? VULang.missing(x) : ["!! vu-lang nicht geladen"]), all);
      r.forEach((t) => { if (!found.has(t)) found.set(t, u); });
    } catch (e) { console.log("FEHLER", u, e.message.split("\n")[0]); }
    await c.close();
  }
}));
await b.close();
for (const [t, u] of found) console.log(u + "\t" + t);
console.log(found.size + " offen");
