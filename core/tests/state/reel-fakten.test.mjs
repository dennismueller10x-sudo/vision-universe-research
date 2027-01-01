/* Core · Zustandstest: Reel-Inhalte gegen die SEC-Zahlen (Faktenprüfung des Bestands).

   Prüft NICHT Code, sondern ob zwei unabhängige Stände zueinander passen:

     Reel-Inhalte (aktie/reel-content/<T>.json, geschrieben über den Skill reel-inhalte)
        gegen
     SEC-Bündel (quant/data/sec/consumer, Erzeuger: sec-consumer-fundamentals.yml) über die CIK der
     Aktiendatei (discover/data/stocks/US_REAL, Erzeuger: build-discover-data.mjs)

   Regel (Owner 09.12.2026): Reels dürfen nicht falsch, veraltet oder doppelt sein. Datenstand, Geldquellen-Anteile, Beträge
   und Margen-Schätzfrage jeder Datei müssen zu den SEC-Zahlen passen (products/aktie/producer/reel-fakten.mjs#pruefe).

   Warum nicht in products/aktie/tests/reel.test.mjs (dort RL-10 bis 24.12.2026): Ein nachgereichter Bericht kommt mit dem
   SEC-Lauf direkt nach main (AIAI: später 10-Q vom 23.12.2026). Danach war jeder PR rot, auch die, die keine Aktie berühren
   (#3226, #3228). Das ist ein Datenbefund. Die Logik von pruefe() bleibt als Unit-Test mit festen Bündeln in RL-10.
   Entscheidung und Regeln: scripts/ci/state-gate.mjs und core/tests/state/manifest.json.

   Die Assertion ist unverändert aus RL-10 übernommen. */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const DIR = join(ROOT, "aktie", "reel-content");

test("Reel-Bestand · jede Inhaltsdatei passt zu den SEC-Zahlen (Datenstand, Beträge, Geldquellen, Schätzfrage)", async () => {
  const { pruefeTicker } = await import("../../../products/aktie/producer/reel-fakten.mjs");
  const dateien = readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json");
  assert.ok(dateien.length >= 1);
  const alle = dateien.map((f) => pruefeTicker(f.slice(0, -5))).filter((r) => r.fehler.length);
  assert.deepEqual(alle.map((r) => r.ticker + ": " + r.fehler.join("; ")), []);
});
