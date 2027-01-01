#!/usr/bin/env node
/* Private Ablage der gelesenen Berichte im History-Bucket unter berichte/v1/ (eigener Praefix, ueberschreibt keine Kursdaten).
   texte:      text/<accn>.txt.gz (nur Fehlendes), lesen/, auswahl.json; legt einmalig ein Schluesselpaar an und schreibt
               den oeffentlichen Teil nach <ziel>/oeffentlich.pem. Damit kommen Auswertungen verschluesselt herein.
   auswertung: entschluesselt <datei> (encryptForOwner) und legt sie unter auswertung/<name>.json.gz ab.
   Aufruf: ablage.mjs texte --ziel=<ordner> | ablage.mjs auswertung --datei=<sealed.json> --name=<name> */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { createS3DriverFromEnv } from "../../market/storage/s3-driver.mjs";
import { decryptSealed } from "../../supertrader/validation/lib.mjs";

export const PRAEFIX = "berichte/v1/";
const gz = { contentType: "application/gzip" };
export async function schluessel(s3) {
  const k = PRAEFIX + "schluessel/privat.pem", da = await s3.get(k);
  if (da) return da.toString("utf8");
  const { privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 3072, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  await s3.put(k, Buffer.from(privateKey), { contentType: "application/x-pem-file" });
  return privateKey;
}
export async function texte(s3, ziel, zusatz = "") {
  const da = new Set((await s3.list(PRAEFIX + "text/")).map((x) => x.key)), stand = new Date().toISOString().slice(0, 10), q = [];
  for (const f of fs.readdirSync(path.join(ziel, "text"))) { const k = PRAEFIX + "text/" + f + ".gz"; if (!da.has(k)) q.push([k, path.join(ziel, "text", f)]); }
  for (const f of fs.readdirSync(path.join(ziel, "lesen"))) q.push([PRAEFIX + "lesen/" + stand + "/" + f + ".gz", path.join(ziel, "lesen", f)]);
  const nr = JSON.parse(fs.readFileSync(path.join(ziel, "auswahl.json"), "utf8")).firmen.length;
  q.push([PRAEFIX + "auswahl/" + stand + (zusatz ? "-" + zusatz : nr < 100 ? "-nachtrag" : "") + ".json.gz", path.join(ziel, "auswahl.json")]);
  let n = 0;
  await Promise.all(Array.from({ length: 12 }, async () => { for (let x; (x = q.pop()); n++) await s3.put(x[0], zlib.gzipSync(fs.readFileSync(x[1])), gz); }));
  const pem = await schluessel(s3);
  fs.writeFileSync(path.join(ziel, "oeffentlich.pem"), crypto.createPublicKey(pem).export({ type: "spki", format: "pem" }));
  return { neu: n, vorhanden: da.size };
}
export async function auswertung(s3, sealed, name) {
  if (!/^[a-z0-9-]{3,60}$/.test(name)) throw new Error("Name ungueltig");
  const klar = decryptSealed(await schluessel(s3), sealed), firmen = JSON.parse(klar.toString("utf8"));
  if (!Array.isArray(firmen) || !firmen.length || firmen.some((f) => !f.id || !Array.isArray(f.aussagen))) throw new Error("Auswertung hat nicht die erwartete Form");
  const k = PRAEFIX + "auswertung/" + name + ".json.gz", buf = zlib.gzipSync(klar);
  await s3.put(k, buf, gz);
  if (!(await s3.get(k))?.equals(buf)) throw new Error("Rueckpruefung fehlgeschlagen");
  return { firmen: firmen.length, aussagen: firmen.reduce((s, f) => s + f.aussagen.length, 0) };
}
const ART = /^(historie|kunden)$/, ordner = (art) => { if (!ART.test(art)) throw new Error("Art ungueltig"); return PRAEFIX + art + "/"; };
/* Messwerte der Berichtshistorie (historie.mjs): genau 12 Teile, sonst wird nicht geladen. */
export async function historie(s3, ziel, art = "historie") {
  const f = fs.readdirSync(ziel).filter((x) => /^teil-\d+\.json$/.test(x));
  for (const x of f) await s3.put(ordner(art) + x + ".gz", zlib.gzipSync(fs.readFileSync(path.join(ziel, x))), gz);
  return { teile: f.length };
}
export async function historieLaden(s3, ziel, art = "historie") {
  fs.mkdirSync(ziel, { recursive: true });
  for (let i = 0; i < 12; i++) { const b = await s3.get(ordner(art) + "teil-" + i + ".json.gz"); if (!b) throw new Error("Teil " + i + " fehlt"); fs.writeFileSync(path.join(ziel, "teil-" + i + ".json"), zlib.gunzipSync(b)); }
  return { teile: 12 };
}
/* Grosstafel (gross/tafel.mjs): lizenzierte Kursableitungen, nur privat; meta.json zuletzt, damit ein halber Stand nie gilt. */
const TAFEL = ["P.bin", "roh.bin", "R.bin", "S.bin", "rang.bin", "bps.bin", "meta.json"];
/* Haupttafel seit Nachtrag X: tafel-ergaenzt/ (mit den fehlenden Meldungen). Unter tafel/ bleibt der letzte Stand davor liegen. */
const tafelOrdner = (art) => { if (art && art !== "breit") throw new Error("Unbekannte Tafel: " + art); return PRAEFIX + (art ? "tafel-breit/" : "tafel-ergaenzt/"); };
export async function tafel(s3, ziel, art = "") { for (const x of TAFEL) await s3.put(tafelOrdner(art) + x + ".gz", zlib.gzipSync(fs.readFileSync(path.join(ziel, x)), { level: 4 }), gz); return { teile: TAFEL.length }; }
export async function tafelLaden(s3, ziel, art = "") { fs.mkdirSync(ziel, { recursive: true }); for (const x of TAFEL) { const b = await s3.get(tafelOrdner(art) + x + ".gz"); if (!b) throw new Error(x + " fehlt"); fs.writeFileSync(path.join(ziel, x), zlib.gunzipSync(b)); } return { teile: TAFEL.length }; }
/* Mitlauf (gross/kombi.mjs --mitlauf): je Monatsschluss eine Liste, einmal geschrieben und nie geaendert. */
export async function mitlauf(s3, ziel) { let neu = 0; for (const x of fs.readdirSync(ziel).filter((f) => /^\d{4}-\d\d-\d\d\.json$/.test(f))) { const k = PRAEFIX + "mitlauf/L1/" + x, b = fs.readFileSync(path.join(ziel, x)), alt = await s3.get(k); if (alt) { if (!alt.equals(b)) throw new Error(x + " weicht von der Ablage ab"); continue; } await s3.put(k, b, { contentType: "application/json" }); neu++; } return { neu }; }
export async function mitlaufLaden(s3, ziel, bis = new Date()) { fs.mkdirSync(ziel, { recursive: true }); let n = 0; for (let d = new Date(Date.UTC(2026, 10, 25)); d <= bis; d.setUTCDate(d.getUTCDate() + 1)) { if (d.getUTCDate() < 25) continue; const x = d.toISOString().slice(0, 10) + ".json", b = await s3.get(PRAEFIX + "mitlauf/L1/" + x); if (b) { fs.writeFileSync(path.join(ziel, x), b); n++; } } return { listen: n }; }
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3), s3 = createS3DriverFromEnv(process.env);
  if (process.argv[2] === "texte") console.log(JSON.stringify(await texte(s3, arg("ziel"), arg("zusatz"))));
  else if (process.argv[2] === "auswertung") console.log(JSON.stringify(await auswertung(s3, fs.readFileSync(arg("datei"), "utf8"), arg("name"))));
  else if (process.argv[2] === "historie") console.log(JSON.stringify(await historie(s3, arg("ziel"), arg("art") || "historie")));
  else if (process.argv[2] === "historie-laden") console.log(JSON.stringify(await historieLaden(s3, arg("ziel"), arg("art") || "historie")));
  else if (process.argv[2] === "tafel") console.log(JSON.stringify(await tafel(s3, arg("ziel"), arg("art"))));
  else if (process.argv[2] === "tafel-laden") console.log(JSON.stringify(await tafelLaden(s3, arg("ziel"), arg("art"))));
  else if (process.argv[2] === "mitlauf") console.log(JSON.stringify(await mitlauf(s3, arg("ziel"))));
  else if (process.argv[2] === "mitlauf-laden") console.log(JSON.stringify(await mitlaufLaden(s3, arg("ziel"))));
  else { console.error("texte, auswertung, historie oder historie-laden"); process.exit(2); }
}
