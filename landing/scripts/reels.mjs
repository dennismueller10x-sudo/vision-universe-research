// Reels auf www (Startseite, /produkte/reels/): derselbe Player und dieselben Szenen wie in der App.
// Erzeugt landing/web/reel/{reel.js,reel.css,data.js}: Player und Stil als Kopie von aktie/reel.js und aktie/reel.css,
// die Szenen mit VUReel.compose aus der Discover-Aktiendatei und aktie/reel-content/<T>.json, wie die Aktienseite im Browser.
// Die Landing-Prüfung und der Cloudflare-Bau sehen nur landing/, darum liegen die Dateien dort.
// Nicht von Hand ändern: node landing/scripts/reels.mjs   (Tests: --out=<Ordner>)
// core/tests/www-reels.test.mjs prüft, dass Player und Stil gleich sind und der Reel-Inhalt zum aktuellen Stand passt.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const REEL_TICKERS = ['AMZN', 'TSLA'];
export const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
export const defaultOut = resolve(repoRoot, 'landing/web/reel');

export async function composeReels(root = repoRoot) {
  const src = p => resolve(root, p);
  const R = createRequire(import.meta.url)(src('aktie/reel.js'));
  const reels = {};
  for (const t of REEL_TICKERS) {
    const detail = JSON.parse(await readFile(src(`discover/data/stocks/US_REAL/${t}.json`), 'utf8'));
    const content = JSON.parse(await readFile(src(`aktie/reel-content/${t}.json`), 'utf8'));
    const errors = R.validateContent(content);
    if (errors.length) throw new Error(`Reel-Inhalt ${t} ungültig: ${errors.join('; ')}`);
    const reel = R.compose(detail, content);
    if (!reel || !reel.scenes || reel.scenes.length < 5) throw new Error(`Reel ${t} hat zu wenige Szenen.`);
    reels[t] = reel;
  }
  return reels;
}

export function dataFile(reels) {
  return '/* Erzeugt von landing/scripts/reels.mjs. Nicht von Hand ändern. */\nglobalThis.VUWwwReels = ' + JSON.stringify(reels) + ';\n';
}

export async function writeReels(out = defaultOut, root = repoRoot) {
  const reels = await composeReels(root);
  await mkdir(out, { recursive: true });
  await writeFile(resolve(out, 'reel.js'), await readFile(resolve(root, 'aktie/reel.js'), 'utf8'));
  await writeFile(resolve(out, 'reel.css'), await readFile(resolve(root, 'aktie/reel.css'), 'utf8'));
  await writeFile(resolve(out, 'data.js'), dataFile(reels));
  return reels;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outArg = process.argv.slice(2).find(a => a.startsWith('--out='))?.slice(6);
  const reels = await writeReels(outArg ? resolve(outArg) : defaultOut);
  console.log(JSON.stringify(Object.fromEntries(Object.entries(reels).map(([t, r]) => [t, r.scenes.length]))));
}
