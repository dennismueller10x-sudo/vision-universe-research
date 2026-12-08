/* Produktbereich Reels (/reels/, Owner 07.12.2026): Seite, Musterbeispiele, Kürzelsuche und Startseiten-Kachel. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const req = createRequire(import.meta.url);
const R = req(join(ROOT, "aktie", "reel.js"));
globalThis.VUReel = R;
const S = req(join(ROOT, "reels", "app.js"));

test("RS-1 Seite lädt Reel-Baustein vor der Seitenlogik, nennt den Hinweis und verlinkt die Beispiele auch ohne JavaScript", () => {
  const html = read("reels/index.html");
  assert.ok(html.indexOf("/aktie/reel.js") > 0 && html.indexOf("/aktie/reel.js") < html.indexOf("/reels/app.js"));
  assert.match(html, /keine Anlageberatung und keine Empfehlung/);
  for (const t of S.BEISPIELE) assert.match(html, new RegExp('href="/aktie/#/' + t + '/reel"'), t);
});

test("RS-2 jedes Musterbeispiel hat eine gültige recherchierte Inhaltsdatei; die Karte zeigt Hook und Geldquellen", () => {
  for (const t of S.BEISPIELE) {
    const p = "aktie/reel-content/" + t + ".json";
    assert.ok(existsSync(join(ROOT, p)), p);
    const c = JSON.parse(read(p));
    assert.deepEqual(R.validateContent(c), [], t);
    const html = S.card(c, t);
    assert.match(html, new RegExp('href="/aktie/#/' + t + '/reel"'));
    assert.match(html, /<mark>/);
    assert.match(html, /Woher das Geld kommt/);
  }
});

test("RS-3 Kürzelsuche: Großschreibung, Punkt wird Bindestrich, Unsinn abgelehnt", () => {
  assert.equal(S.kuerzel(" msft "), "MSFT");
  assert.equal(S.kuerzel("brk.b"), "BRK-B");
  assert.equal(S.kuerzel("<script>"), null);
  assert.equal(S.kuerzel(""), null);
  assert.equal(S.href("BRK-B"), "/aktie/#/BRK-B/reel");
});

test("RS-4 Startseite zeigt die Reels mit Amazon und Tesla und führt zu /reels/", () => {
  const home = read("index.html");
  assert.match(home, /href="\/reels\/"/);
  assert.match(home, /href="\/aktie\/#\/AMZN\/reel"/);
  assert.match(home, /href="\/aktie\/#\/TSLA\/reel"/);
});

test("RS-5 Reels stehen sichtbar in der App: große Karte auf der Aktienseite, Reel des Tages in Discover", () => {
  const css = read("aktie/reel.css"), app = read("aktie/app.js"), rh = read("discover/ui/reihen.js");
  /* .vsk button setzt Hintergrund zurück; die Karte trägt den Seitenrahmen mit, sonst verschwindet sie (Befund 07.12.2026). */
  assert.match(css, /\.vsk \.ak-rx\{[^}]*background:/);
  assert.match(app, /class="ak-rx k-tap" data-ak-reel/);
  assert.match(rh, /body\.appendChild\(reelSection\(\)\)/);
  assert.match(rh, /href="\/reels\/"/);
  assert.match(rh, /href="\/aktie\/#\/' \+ t \+ '\/reel"/);
});
