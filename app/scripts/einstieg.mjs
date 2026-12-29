// Einstieg der App: setzt das gemeinsame Markup (scripts/home/einstieg.mjs) in www/index.html und kopiert Stil, Skript, Bilder, Logo und
// Schrift nach www/einstieg/ (nicht eingecheckt, entsteht bei jedem Build ueber build-www.mjs).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {einstieg, BILDER} from '../../scripts/home/einstieg.mjs';
const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), repo = path.resolve(app, '..');
export const markup = () => einstieg({bild: 'einstieg/', logo: 'einstieg/logo.png', menue: false, ue: 'h2', dunkel: false});
export const withMarkup = html => html.replace(/<!-- einstieg:start -->[\s\S]*?<!-- einstieg:ende -->/, () => `<!-- einstieg:start -->\n${markup()}\n<!-- einstieg:ende -->`);
export function build() {
  const index = path.join(app, 'www/index.html'), out = path.join(app, 'www/einstieg'), src = path.join(repo, 'assets/einstieg');
  fs.writeFileSync(index, withMarkup(fs.readFileSync(index, 'utf8')));
  fs.rmSync(out, {recursive: true, force: true}); fs.mkdirSync(out, {recursive: true});   // keine Reste früherer Builds
  for (const b of BILDER) fs.copyFileSync(path.join(src, b + '-hell.webp'), path.join(out, b + '-hell.webp'));
  fs.copyFileSync(path.join(src, 'einstieg.js'), path.join(out, 'einstieg.js'));
  fs.writeFileSync(path.join(out, 'einstieg.css'), fs.readFileSync(path.join(src, 'einstieg.css'), 'utf8').replaceAll('/assets/fonts/inter-latin.woff2', 'inter-latin.woff2'));
  fs.copyFileSync(path.join(repo, 'assets/fonts/inter-latin.woff2'), path.join(out, 'inter-latin.woff2'));
  fs.copyFileSync(path.join(repo, 'assets/vision-universe-logo-web.png'), path.join(out, 'logo.png'));
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { build(); console.log('Einstieg in www/ eingesetzt'); }
