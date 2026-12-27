import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { auswahl } from "./lesestoff.mjs";
import { auswertung, schluessel, PRAEFIX } from "./ablage.mjs";
import { encryptForOwner } from "../../supertrader/validation/lib.mjs";

test("Wichtiges gewinnt den Platz, die Reihenfolge des Berichts bleibt", () => {
  const a = "We offer a broad range of pleasant products to people in many places.", b = "There is substantial doubt about our ability to continue as a going concern.";
  assert.equal(auswahl([a, b], 90).text, "- " + b);
  assert.equal(auswahl([a, b, a], 900).text, "- " + a + "\n- " + b);
  assert.equal(auswahl(["1,234 5,678 9,101 1,213 1,415 1,617 1,819 2,021 Total net 33"], 900).gewaehlt, 0);
});
test("Auswertung kommt verschluesselt herein und liegt nur unter dem eigenen Praefix", async () => {
  const m = new Map(), s3 = { get: async (k) => m.get(k) || null, put: async (k, b) => void m.set(k, b) };
  const oeff = crypto.createPublicKey(await schluessel(s3)).export({ type: "spki", format: "pem" }), daten = [{ id: "AAPL", aussagen: [{ titel: "x" }] }];
  assert.deepEqual(await auswertung(s3, encryptForOwner(oeff, Buffer.from(JSON.stringify(daten))), "breit-001"), { firmen: 1, aussagen: 1 });
  assert.deepEqual(JSON.parse(zlib.gunzipSync(m.get(PRAEFIX + "auswertung/breit-001.json.gz"))), daten);
  assert.ok([...m.keys()].every((k) => k.startsWith("berichte/v1/")));
  await assert.rejects(auswertung(s3, encryptForOwner(oeff, Buffer.from("[]")), "breit-002"));
  await assert.rejects(auswertung(s3, "{}", "../x"));
});
