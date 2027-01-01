import fs from "fs"; import path from "path"; import { createRequire } from "module"; import { pathToFileURL } from "url";
/* In der Cloud-Sitzung liegt Playwright global, lokal reicht playwright-core. */
const { chromium } = await import("playwright-core").catch(() => createRequire("/")("playwright"));
const a = Object.fromEntries(process.argv.slice(2).map(x => x.split("=")));
const out = a.out || "frames"; const fps = 30; const T = JSON.parse(fs.readFileSync(a.timing || "timing.json", "utf8"));
const times = a.times ? a.times.split(",").map(Number) : null;
fs.mkdirSync(out, { recursive: true });
/* Chromium der Sitzung: chrome=<Pfad>, sonst das erste vorhandene unter /opt/pw-browsers (Version wechselt mit dem Abbild). */
const chrome = a.chrome || (fs.existsSync("/opt/pw-browsers") ? fs.readdirSync("/opt/pw-browsers").filter(d => /^chromium-\d+$/.test(d)).sort().reverse()
  .flatMap(d => ["chrome-linux/chrome", "chrome-linux64/chrome"].map(x => path.join("/opt/pw-browsers", d, x))).find(x => fs.existsSync(x)) : undefined);
const b = await chromium.launch({ executablePath: chrome, args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
const DATA = a.data ? JSON.parse(fs.readFileSync(a.data, "utf8")) : {};
await p.addInitScript(`window.TM=${JSON.stringify(T.TM)};window.SUBS=${JSON.stringify(T.SUBS)};window.DATA=${JSON.stringify(DATA)};`);
await p.goto(pathToFileURL(path.resolve("composition.html")).href + (a.ovl === "0" ? "" : "?ovl=1"));
await p.waitForFunction("window.__ready===true");
const n = Math.round(T.TOTAL * fps);
const i0 = Number(a.i0 || 0), i1 = Number(a.i1 || n);
const list = times || Array.from({ length: i1 - i0 }, (_, i) => (i + i0) / fps);
const t0 = Date.now();
for (let i = 0; i < list.length; i++) {
  await p.evaluate(t => window.render(t), list[i]);
  const name = times ? `t${String(list[i]).replace(".", "_")}.png` : `f${String(i + (times ? 0 : i0)).padStart(5, "0")}.png`;
  for (let k = 0; ; k++) { try { await p.screenshot({ path: path.join(out, name), omitBackground: a.ovl !== "0", timeout: 90000 }); break; } catch (e) { if (k >= 3) throw e; await p.evaluate(t => window.render(t), list[i]); } }
}
console.log(`${list.length} Bilder in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await b.close();
