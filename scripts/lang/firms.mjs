/* Firmentexte der Aktienseite auf Englisch (aktie/en/<KÜRZEL>.json).
   node scripts/lang/firms.mjs open <datei.txt> <KÜRZEL …>   schreibt alle noch nicht übersetzten Texte, je Zeile „Nr|Text“
   node scripts/lang/firms.mjs pack <deutsch.txt> <englisch.txt>   prüft die Übersetzung (gleiche Nummern) und legt sie ab
   node scripts/lang/firms.mjs stale [KÜRZEL …]   zählt je Aktie, was nach einer Änderung auf Deutsch zurückgefallen ist
   Geändertes Deutsch verliert seine Übersetzung von selbst (der Schlüssel ist der deutsche Text). */
import fs from "node:fs";
import { createRequire } from "node:module";
import { ROOT, COMMON, read, writeCommon } from "./lib.mjs";
const L = createRequire(import.meta.url)(ROOT + "assets/vu-lang.js");
const SKIP = new Set(["schema", "ticker", "icon", "url", "u", "z", "zitate", "d", "stand", "datenstand", "datum", "art", "k", "n", "g", "t", "w", "q", "form", "eingereicht", "periode", "fall", "arten", "bereich", "original", "einheit", "name_en"]);
const json = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null);
const enFile = (t) => `${ROOT}aktie/en/${t}.json`;
export function texts(t) {
  const out = new Set();
  const walk = (o, key) => {
    if (Array.isArray(o)) o.forEach((v) => walk(v, key));
    else if (o && typeof o === "object") { for (const [k, v] of Object.entries(o)) if (!SKIP.has(k)) walk(v, k); }
    else if (typeof o === "string" && /\p{L}{2}/u.test(o) && !/^https?:/.test(o)) out.add(o.replace(/\s+/g, " ").trim());
  };
  for (const d of ["reel-content", "reel-content/europa", "berichte", "netz"]) walk(json(`${ROOT}aktie/${d}/${t}.json`));
  return [...out];
}
const common = read(COMMON), base = L.translator(); base.add(common.texts);
/* Wortschatz aller Wörterbücher: Wörter, die nur in deutschen Schlüsseln stehen. So fallen auch halb übersetzte Texte auf. */
const WORD = /\p{L}{3,}/gu, de = new Set(), en = new Set();
const learn = (d) => { for (const k in d) { (k.match(WORD) || []).forEach((w) => de.add(w)); (d[k].match(WORD) || []).forEach((w) => en.add(w)); } };
const dir = (d) => fs.readdirSync(ROOT + d).filter((f) => /\.js(on)?$/.test(f));
learn(common.texts); dir("assets/lang/en").forEach((f) => learn(read(ROOT + "assets/lang/en/" + f).texts)); dir("aktie/en").forEach((f) => learn(json(`${ROOT}aktie/en/${f}`).texts));
const german = (s) => (s.match(WORD) || []).some((w) => de.has(w) && !en.has(w));
/* Nur was ein Muster oder Name nicht schon abdeckt. */
const open = (t) => { const have = (json(enFile(t)) || { texts: {} }).texts; return texts(t).filter((s) => { if (s in have || s.replace(/\*/g, "") in have) return false; const r = base.say(s); return r == null || german(r) || /\*/.test(s); }); };
const nums = (s) => new Set((s.match(/\d+/g) || []).map(Number));
export function check(de, en) {
  if (!en || !en.trim()) return "leer";
  if (de.split("*").length !== en.split("*").length) return "*Marker* fehlt";
  const a = nums(L.numbers(de)), b = nums(en);
  for (const n of a) if (!b.has(n)) return "Zahl " + n + " fehlt";
  for (const n of b) if (!a.has(n)) return "Zahl " + n + " zu viel";
  if (/(^|[^\p{L}])(und|der|die|das|mit|für|nicht|Umsatz|Gewinn|wird|eine?r?)(?![\p{L}])/u.test(en)) return "noch deutsch";
  return null;
}
const [cmd, f1, ...rest] = process.argv.slice(2);
if (cmd === "open") {
  let n = 0; const out = [];
  for (const t of rest) { const o = open(t); if (!o.length) continue; out.push("### " + t); o.forEach((s, i) => out.push(i + 1 + "|" + s)); n += o.length; }
  fs.writeFileSync(f1, out.join("\n") + "\n"); console.log(`${n} Texte in ${f1}`);
} else if (cmd === "pack") {
  const parse = (f) => { const m = new Map(); let t = ""; for (const l of fs.readFileSync(f, "utf8").split("\n")) { const h = /^### (\S+)/.exec(l); if (h) { t = h[1]; if (!m.has(t)) m.set(t, new Map()); continue; } const x = /^(\d+)\|(.*)$/.exec(l); if (x) m.get(t).set(+x[1], x[2].trim()); } return m; };
  const de = parse(f1), en = parse(rest[0]); let ok = 0, bad = 0;
  fs.mkdirSync(ROOT + "aktie/en", { recursive: true });
  for (const [t, lines] of de) {
    const cur = new Set(texts(t)), old = (json(enFile(t)) || { texts: {} }).texts, add = {};
    for (const [i, s] of lines) {
      const e = en.get(t) && en.get(t).get(i), p = check(s, e || "");
      if (p) { bad++; console.log(`${t} ${i}: ${p} | ${s} -> ${e || ""}`); continue; }
      ok++;
      if (/\*/.test(s)) { const y = e.split("*"); s.split("*").forEach((q, k) => { if (q.trim().replace(/[.!?]/g, "")) add[q.trim()] = y[k].trim(); }); }
      add[s.replace(/\*/g, "")] = e.replace(/\*/g, "");
    }
    const all = { ...old, ...add };
    fs.writeFileSync(enFile(t), JSON.stringify({ schema: "vu-aktie-en-1", ticker: t, texts: all }, null, 0).replace(/","/g, '",\n"') + "\n");
    void cur;
  }
  console.log(`${ok} übernommen, ${bad} abgelehnt`);
} else if (cmd === "list") {
  common.firms = fs.readdirSync(ROOT + "aktie/en").filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort(); writeCommon(common); console.log(common.firms.length + " Aktien");
} else if (cmd === "stale") {
  const ts = [f1, ...rest].filter(Boolean), list = ts.length ? ts : common.firms; let n = 0;
  for (const t of list) { const o = open(t).length; if (o) { n++; console.log(t, o); } } console.log(n + " von " + list.length + " mit offenen Texten");
}
