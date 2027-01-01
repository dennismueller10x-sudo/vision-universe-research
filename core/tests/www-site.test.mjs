// www.visionuniverse.de (Story-Website, Owner 17.11.2026): News, Aktienmagazin und Aktienreport auf www zeigen den
// aktuellen Insights-Stand. products/insights/build.mjs frischt landing/ im selben Lauf auf (scripts/website/www-news.mjs).
import test from "node:test";
import assert from "node:assert/strict";
import { syncWww, readState, regions, verkleinere, VARIANT_BUDGET, VARIANT_QUALITIES, VARIANT_SCALES, kodiereAvif, avifEncoder, AVIF_BUDGET, AVIF_QUALITIES } from "../../scripts/website/www-news.mjs";
import { readFileSync, existsSync, statSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

test("WWW-1 · www zeigt den neuesten Artikel, das neueste Heft und den neuesten Report", () => {
  const stale = syncWww({ check: true });
  assert.deepEqual(stale, [], "www veraltet: node scripts/website/www-news.mjs ausführen und landing/ mit committen");
});

test("WWW-2 · Startseite: Heft und Report als eigener Abschnitt, News-Bühne mit Aufmacher und mindestens drei Tagesnews", () => {
  const r = regions(readState())["index.html"];
  assert.equal((r.pubs.match(/class="pub[ "]/g) || []).length, 2);
  assert.match(r.tv, /class="vw-bill"/);
  assert.ok((r.tv.match(/class="vw-card"/g) || []).length >= 3);
  assert.doesNotMatch(r.pubs + r.tv, /src="https?:/, "Bilder liegen auf www selbst");
});

test("News-Seite: Bühnenbild mit srcset, Vorladen im Kopf vor der Schrift, hohe Priorität nur am ersten Bild", () => {
  const html = readFileSync(new URL("../../landing/news/index.html", import.meta.url), "utf8");
  const pre = html.indexOf('<link rel="preload" as="image"'), font = html.indexOf('as="font"');
  assert.ok(pre > 0 && font > pre, "Bild-Preload steht vor dem Schriften-Preload");
  assert.match(html, /<link rel="preload" as="image"[^>]*imagesrcset="[^"]*-800\.jpg 800w[^"]*"[^>]*fetchpriority="high"/);
  const hero = html.match(/<div class="ts-sl[^"]*"[^>]*><div class="ts-art">(?:<picture><source [^>]*>)?<img [^>]*>/g) || [];
  assert.equal(hero.length, 5);
  assert.match(hero[0], /<img [^>]*srcset="[^"]*800w[^"]*" sizes="[^"]*" width="1600" height="900" alt="" fetchpriority="high"/);
  for (const h of hero.slice(1)) { assert.match(h, /loading="lazy" fetchpriority="low" decoding="async"/); assert.doesNotMatch(h, /<picture>/, "AVIF nur am Aufmacher"); }
  // Ladezeit-Monitor 28.12.2026: mit AVIF-Fassung genau ein Preload je Breitenbereich (Handy AVIF, sonst JPEG) und das erste Bild.
  const avif = /<picture>/.test(hero[0]);
  if (avif) {
    assert.match(hero[0], /^<div class="ts-sl on"><div class="ts-art"><picture><source type="image\/avif" media="\(max-width: 899px\)" srcset="\.\.\/web\/img\/news\/art-[^"]+-[0-9a-f]{8}-800\.avif 800w" sizes="100vw"><img /);
    assert.match(html, /<link rel="preload" as="image" type="image\/avif" media="\(max-width: 899px\)" href="[^"]+-800\.avif" fetchpriority="high"><link rel="preload" as="image" media="\(min-width: 900px\)" href=/);
  }
  assert.equal((html.match(/fetchpriority="high"/g) || []).length, avif ? 3 : 2, "Preload(s) und erstes Bild, sonst nichts");
  // Alle Bilder der Buehne und der Regale ausser dem Aufmacher: im HTML mit src (Suchmaschinen, KI-Suche, ohne JS), aber niedrige Prioritaet,
  // damit sie dem Aufmacher auf langsamer Leitung keine Bandbreite nehmen (Ladezeit-Lauf 45369693746: Aufmacher 94 KB erst nach 3,1 s).
  const regale = (html.slice(html.indexOf('class="ts-hero"')).match(/<img [^>]*>/g) || []).filter((t) => /src="[^"]*web\/img\/news\//.test(t));
  const ohne = regale.slice(1).filter((t) => !/loading="lazy" fetchpriority="low" decoding="async"/.test(t));
  assert.ok(regale.length > 5 && ohne.length === 0, "Bilder ohne niedrige Prioritaet: " + ohne.slice(0, 3).join(" "));
  assert.ok(regale.slice(1).every((t) => /src="/.test(t)), "jedes Bild behaelt src");
  // Regal- und Listenbilder (24.11.2026): eine 640-px-Variante mit Hash des Originals, srcset+sizes, das Original bleibt als src/1600w.
  const karten = regale.slice(1).filter((t) => /web\/img\/news\/art-/.test(t) && !/srcset="[^"]*800w/.test(t)); // Artikelbilder; Magazin- und Report-Titel bleiben wie sie sind
  assert.ok(karten.length > 20, "Regal- und Listenbilder gefunden: " + karten.length);
  for (const t of karten) {
    const m = t.match(/src="\.\.\/web\/img\/news\/([^"]+\.jpg)" srcset="\.\.\/web\/img\/news\/([^ ]+-[0-9a-f]{8}-640\.jpg) 640w, \.\.\/web\/img\/news\/\1 1600w" sizes="\(min-width: 1000px\) 25vw, \(min-width: 640px\) 50vw, 75vw"/);
    assert.ok(m, "Bild mit 640w/1600w und sizes: " + t.slice(0, 160));
    const f = new URL("../../landing/web/img/news/" + m[2], import.meta.url);
    assert.ok(existsSync(f) && statSync(f).size < 120000, "Variante vorhanden und klein: " + m[2]);
  }
});

// Ladezeit (07.12.2026): Das LCP von /news/ folgt den Bytes des 800-px-Bühnenbilds; ein detailreiches Bild (Adobe-Collage,
// 69 KB bei Qualität 72) hob es live auf 1,67 s (4×) / 1,90 s (2×). Die Verkleinerung senkt die Qualität, bis das Budget passt.
test("WWW-LCP · Bildvarianten halten ihr Byte-Budget, Qualität nie unter 50, danach schmaler", (t) => {
  try { execFileSync("convert", ["-version"], { stdio: "ignore" }); } catch { t.skip("ImageMagick fehlt"); return; }
  assert.equal(VARIANT_BUDGET[800], 40000);
  const dir = mkdtempSync(path.join(os.tmpdir(), "www-budget-"));
  try {
    // Rauschen ist der ungünstigste Fall: passt bei 72 nicht ins Budget.
    const src = path.join(dir, "rausch.png"), dest = path.join(dir, "rausch-800.jpg");
    execFileSync("convert", ["-size", "1600x900", "xc:gray", "+noise", "Random", "-blur", "0x1.2", src]);
    const r = verkleinere(src, dest, 800);
    assert.equal(r.q, 50, "Qualität sinkt nie unter 50");
    assert.ok(r.width < 800 && r.width >= Math.round(800 * VARIANT_SCALES.at(-1)), "danach wird die Breite kleiner");
    assert.equal(Number(execFileSync("identify", ["-format", "%w", dest]).toString()), r.width);
    assert.ok(statSync(dest).size <= VARIANT_BUDGET[800] || r.width === Math.round(800 * VARIANT_SCALES.at(-1)));
    // Ein ruhiges Bild bleibt bei Qualität 72 und voller Breite.
    const glatt = path.join(dir, "glatt.png");
    execFileSync("convert", ["-size", "1600x900", "gradient:#123-#9ab", glatt]);
    assert.deepEqual(verkleinere(glatt, path.join(dir, "glatt-800.jpg"), 800), { q: VARIANT_QUALITIES[0], width: 800 });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Ladezeit-Monitor 28.12.2026 (www/news 1560 ms, Ziel 1550 ms): der Aufmacher hat fürs Handy eine AVIF-Fassung mit eigenem Budget.
test("WWW-LCP · AVIF-Fassung des Aufmachers: im Budget, nur am ersten Bild, Bild füllt den Rahmen wie ohne <picture>", (t) => {
  const css = readFileSync(new URL("../../landing/web/sub.css", import.meta.url), "utf8");
  assert.match(css, /\.ts-art picture\{display:contents\}/, "<picture> ändert die Größe des Bildes nicht");
  const state = readState();
  assert.ok(state.artikel.slice(1).every((a) => !a.img800avif), "nur der erste Artikel");
  const a0 = state.artikel[0];
  if (a0.img800avif) {
    assert.equal(a0.img800avif, a0.img800.replace(/\.jpg$/, ".avif"), "gleicher Hash wie die JPEG-Fassung");
    const f = new URL("../../landing/web/img/news/" + a0.img800avif, import.meta.url);
    assert.ok(existsSync(f) && statSync(f).size <= AVIF_BUDGET[800] * 1.6, "Fassung vorhanden und klein");
  }
  if (!avifEncoder()) { t.diagnostic("kein AVIF-Kodierer: Budgetprüfung übersprungen"); return; }
  const dir = mkdtempSync(path.join(os.tmpdir(), "www-avif-"));
  try {
    const src = path.join(dir, "glatt.png");
    try { execFileSync("convert", ["-size", "1600x900", "gradient:#123-#9ab", src]); } catch { t.skip("ImageMagick fehlt"); return; }
    const dest = path.join(dir, "glatt-800.avif"), r = kodiereAvif(src, dest, 800);
    assert.deepEqual(r, { q: AVIF_QUALITIES[0], width: 800 }, "ein ruhiges Bild bleibt bei der höchsten Stufe");
    assert.ok(statSync(dest).size <= AVIF_BUDGET[800]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
