/* Wörterbuchdateien lesen und schreiben (ein Eintrag je Zeile, damit Änderungen lesbar bleiben). */
import fs from "node:fs";
export const ROOT = new URL("../../", import.meta.url).pathname;
export const COMMON = ROOT + "assets/lang/en.js";
export const moduleFile = (m) => `${ROOT}assets/lang/en/${m}.js`;
const lines = (o) => "{\n" + Object.entries(o).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}";
export function read(file) {
  const g = {}; if (!fs.existsSync(file)) return { texts: {} };
  new Function("globalThis", fs.readFileSync(file, "utf8"))(g);
  return g.VULangData || g.VULangMore[0];
}
export function writeCommon(d) { fs.writeFileSync(COMMON, `/* Gemeinsames Wörterbuch Deutsch -> Englisch (assets/vu-lang.js). firms: Aktien mit übersetzten Firmentexten (aktie/en/). */\nglobalThis.VULangData={"firms":${JSON.stringify(d.firms)},\n"texts":${lines(d.texts)}};\n`); }
export function writeModule(m, d) { fs.mkdirSync(ROOT + "assets/lang/en", { recursive: true }); fs.writeFileSync(moduleFile(m), `/* Wörterbuch Deutsch -> Englisch, Modul ${m} (assets/vu-lang.js). */\n(globalThis.VULangMore=globalThis.VULangMore||[]).push({"hide":${JSON.stringify(d.hide || [])},\n${d.ask ? `"ask":[\n${d.ask.map((r) => JSON.stringify(r)).join(",\n")}\n],\n` : ""}"texts":${lines(d.texts)}});\n`); }
/** Fehler eines Eintrags oder null. */
export function problem(de, en) {
  if (typeof en !== "string" || !en.trim()) return "leer";
  const n = de.split("{x}").length - 1, seq = (en.match(/\{x\}/g) || []).length, idx = [...en.matchAll(/\{(\d)\}/g)].map((m) => +m[1]);
  if (idx.length ? seq || idx.some((i) => i < 1 || i > n) : seq !== n) return "Platzhalter passen nicht";
  if (/^\s*(\{x\}\s*)+$/.test(de)) return "nur Platzhalter";
  return null;
}
