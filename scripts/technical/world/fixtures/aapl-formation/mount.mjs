// Haengt die eingefrorene AAPL-Vorlage (README.md) in eine Playwright-Seite: Die beiden Adressen, unter denen
// technical/app.js (loadInstrument, model.js#technicalPaths) das Instrument sucht, liefern fuer die Dauer der
// Pruefung die Vorlage statt des Live-Stands. Alles andere (Code, Evidenz, Kopfkurs) kommt weiter aus dem Repository.
// Rueckgabe: unmount() nimmt die Umleitung wieder weg.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const FILE = new URL("./instrument.json.gz", import.meta.url);

export function fixtureMeta() {
  return JSON.parse(gunzipSync(readFileSync(FILE)).toString("utf8")).fixture;
}

export async function mountAaplFormation(page) {
  const body = readFileSync(FILE), { ticker } = fixtureMeta();
  const shard = (ticker + "_").slice(0, 2);
  const re = new RegExp("/quant/data/product/technical-signals-v1/(by-ticker/" + ticker + "|" + shard + ")\\.json\\.gz$");
  const handler = (route) => route.fulfill({ status: 200, contentType: "application/gzip", body });
  await page.route(re, handler);
  return { ticker, unmount: () => page.unroute(re, handler) };
}
