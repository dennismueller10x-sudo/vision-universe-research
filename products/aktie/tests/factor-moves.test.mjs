/* Stufenwechsel der Quant-Eigenschaften (products/aktie/producer/build-factor-moves.mjs): Stufen wie die Live-Seite, Regel der
   bestätigten Wechsel, Lesart "seit" und ein Lauf über die committete Historie (Ausgabe nur in ein temporäres Verzeichnis). */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import * as FM from "../producer/build-factor-moves.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const FE = require(join(ROOT, "quant/engines/factor-evidence.js"));

const d = (i) => "2026-11-" + String(10 + i).padStart(2, "0");
const days = (bands) => bands.map((b, i) => [d(i), b]);

test("FM-1 · seit: letzte ununterbrochene Folge, vorige Stufe; ohne Wechsel seit dem ersten Tag", () => {
  assert.deepEqual(FM.track(days(["NEUTRAL", "NEUTRAL", "STRONG", "STRONG"])).s, d(2));
  assert.equal(FM.track(days(["NEUTRAL", "NEUTRAL", "STRONG", "STRONG"])).p, "NEUTRAL");
  const t = FM.track(days(["WEAK", "WEAK", "WEAK"]));
  assert.equal(t.s, d(0));
  assert.equal(t.p, null);
  assert.equal(FM.track(days([null, null])), null);
});

test("FM-2 · Pendeln an der Grenze erzeugt keinen Wechsel; drei Tage auf derselben Seite schon", () => {
  assert.deepEqual(FM.track(days(["STRONG", "STRONG", "STRONG", "NEUTRAL", "STRONG", "NEUTRAL", "STRONG"])).events, []);
  assert.deepEqual(FM.track(days(["STRONG", "STRONG", "STRONG", "NEUTRAL", "NEUTRAL", "NEUTRAL"])).events, [[d(3), "STRONG", "NEUTRAL"]]);
});

test("FM-3 · gemischte Tage unter der Stufe: Wechsel zur nächstgelegenen Stufe, datiert auf den ersten Tag", () => {
  const t = FM.track(days(["VERY_STRONG", "VERY_STRONG", "VERY_STRONG", "NEUTRAL", "STRONG", "NEUTRAL", "NEUTRAL", "NEUTRAL"]));
  assert.deepEqual(t.events[0], [d(3), "VERY_STRONG", "STRONG"]);
  assert.equal(t.events.length, 2, "danach bestätigt sich NEUTRAL");
  assert.deepEqual(t.events[1].slice(1), ["STRONG", "NEUTRAL"]);
});

test("FM-4 · fehlende Werte unterbrechen nicht und sind kein Wechsel", () => {
  const t = FM.track(days(["WEAK", "WEAK", null, "WEAK", "STRONG", null, "STRONG", "STRONG"]));
  assert.deepEqual(t.events, [[d(4), "WEAK", "STRONG"]]);
  assert.equal(t.b, "STRONG");
});

test("FM-5 · Stufen des jüngsten Tagesstands = Stufen der Live-Datei (gleiche Methodik und gleicher Tag)", () => {
  const index = JSON.parse(readFileSync(join(ROOT, FM.HISTORY_DIR, "index.json"), "utf8"));
  const [series, list] = FM.latestSeries(index);
  const live = join(ROOT, "quant/data/product/factor-evidence-v1");
  const sample = readdirSync(live).filter((f) => f.endsWith(".json.gz")).slice(0, 40);
  const first = JSON.parse(gunzipSync(readFileSync(join(live, sample[0]))));
  const day = list.includes(first.asOf) ? first.asOf : null;
  if (!day || first.methodologyVersion !== series) return; /* Historie und Live-Datei auf anderem Stand: nichts zu vergleichen */
  const snap = JSON.parse(gunzipSync(readFileSync(join(ROOT, FM.HISTORY_DIR, series, day + ".json.gz"))));
  /* Ein veroeffentlichter Tagesstand wird nie ueberschrieben (build-factor-evidence.mjs). Rechnet ein spaeterer Lauf denselben
     Stichtag anders (neues Produktuniversum oder neue Fundamentaldaten verschieben die Perzentile; 05.12.2026: Eignungslauf 15:48,
     4635 von 5727 Zeilen), weicht die Live-Datei bewusst ab und der Erzeuger weist das als recomputationDrift aus. Dann gilt: die
     Abweichung ist ausgewiesen und betrifft genau diesen Tagesstand - Gleichheit der Stufen gilt erst wieder ab dem naechsten Stichtag. */
  const drift = JSON.parse(readFileSync(join(live, "summary.json"), "utf8")).snapshotHistory?.recomputationDrift;
  if (drift && drift.asOf === day) {
    assert.equal(drift.publishedHash, snap.contentHash, "ausgewiesene Abweichung bezieht sich auf den committeten Tagesstand");
    assert.notEqual(drift.recomputedHash, snap.contentHash);
    assert.ok(drift.rowsDiffering > 0 && drift.rowsDiffering <= drift.rowsTotal);
    return;
  }
  const bands = FM.bandsOf(snap);
  let n = 0;
  for (const f of sample) {
    const j = JSON.parse(gunzipSync(readFileSync(join(live, f))));
    for (const [t, rec] of Object.entries(j.securities || {})) for (const id of FM.FACTORS) {
      const p = rec.factors[id] && rec.factors[id].position;
      if (p == null) continue;
      assert.equal(bands[t] && bands[t][id], FE.bandForPosition(p).id, t + " " + id);
      n++;
    }
  }
  assert.ok(n > 100, "zu wenige Vergleiche: " + n);
});

test("FM-6 · Lauf über die committete Historie schreibt meta, feed und Scherben nur ins --out-Verzeichnis", () => {
  const out = mkdtempSync(join(tmpdir(), "vu-moves-"));
  try {
    const meta = FM.write({ out, log: () => {} });
    assert.equal(meta.schemaVersion, FM.SCHEMA);
    assert.ok(meta.counts.tickers > 1000);
    const feed = JSON.parse(readFileSync(join(out, "feed.json"), "utf8"));
    const top = new Set(["STRONG", "VERY_STRONG"]);
    assert.ok(feed.rows.every((r) => top.has(r[3]) !== top.has(r[4]) && r[0] >= feed.from));
    const shard = JSON.parse(readFileSync(join(out, readdirSync(out).find((f) => /^[A-Z0-9_]{1,2}\.json$/.test(f))), "utf8"));
    assert.equal(shard.firstDay, meta.firstDay);
    for (const row of Object.values(shard.rows)) for (const [id, x] of Object.entries(row.f)) {
      assert.ok(FM.FACTORS.includes(id));
      assert.ok(x.s >= meta.firstDay && x.s <= meta.asOf);
    }
  } finally { rmSync(out, { recursive: true, force: true }); }
});
