// Namen bezahlter Datenlieferanten gehören in nichts, was ein Besucher, Leser, Zuschauer oder Follower sieht
// (Owner 29.12.2026, docs/legal/WORTWAHL.md Regel 5a). Dieses Werkzeug sucht sie:
//   - in JS/MJS nur in Zeichenketten (Kommentare und Bezeichner sind interner Code),
//   - in JSON in allen Textwerten (Schlüssel nicht),
//   - in HTML/XML/TXT im ganzen Text ohne HTML-Kommentare; Inline-Skripte wie JS.
// Interne Kennungen in Zeichenketten (TIINGO_EOD, tiingo-eod, Pfade, API-Hosts in JS/JSON) zählen nicht.
//
//   node scripts/quality/supplier-names.mjs            Treffer in den geprüften Quellen (Exit 1 bei unerlaubten)
//   node scripts/quality/supplier-names.mjs --all      auch erlaubte Treffer zeigen
//   node scripts/quality/supplier-names.mjs <Datei...> nur diese Dateien
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const ALLOW_FILE = "core/registry/supplier-names.json";

/** Bezahlte Lieferanten (Daten, Inhalte, Medienwerkzeuge). Öffentliche Stellen (SEC, ESMA, EZB, FRED, GLEIF, Börsen) stehen bewusst nicht hier. */
export const SUPPLIERS = Object.freeze([
  ["Tiingo", "tiingo"],
  ["Marketstack", "marketstack|apilayer"],
  ["Twelve Data", "twelve[ -]?data"],
  ["Finnhub", "finnhub"],
  ["Financial Modeling Prep", "financial ?modeling ?prep|fmp"],
  ["Benzinga", "benzinga"],
  ["Fiscal.ai", "fiscal\\.?ai|fiscal ai"],
  ["Firecrawl", "firecrawl"],
  ["Apify", "apify"],
  ["HeyGen", "heygen|hyperframes"],
  ["Higgsfield", "higgsfield"],
  ["EODHD", "eodhd"],
  ["Intrinio", "intrinio"],
  ["Polygon", "polygon\\.io"],
  ["OpenFIGI", "openfigi"]
]);
const RX = new RegExp("(?<![A-Za-z0-9])(" + SUPPLIERS.map((s) => s[1]).join("|") + ")(?![A-Za-z0-9])", "gi");
export function supplierOf(match) {
  const m = String(match).toLowerCase();
  for (const [name, rx] of SUPPLIERS) if (new RegExp("^(" + rx + ")$", "i").test(m)) return name;
  return match;
}

/** Zeichenketten eines klassischen Skripts (ohne Kommentare, ohne Code). Regex-Literale werden übersprungen. */
export function jsStrings(src) {
  const out = [];
  let i = 0, line = 1, prev = "";
  const n = src.length;
  const regexAllowed = () => prev === "" || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /(?:^|[^A-Za-z0-9_$.])(?:return|typeof|case|in|of|do|else|void|delete|throw|new)$/.test(src.slice(Math.max(0, i - 12), i).replace(/\s+$/, ""));
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === "\n") { line++; i++; continue; }
    if (c === "/" && d === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); const end = e < 0 ? n : e + 2; for (let k = i; k < end; k++) if (src[k] === "\n") line++; i = end; continue; }
    if (c === '"' || c === "'") {
      const start = line; let j = i + 1, s = "";
      while (j < n && src[j] !== c) { if (src[j] === "\\") { s += src[j + 1] === "n" ? " " : src[j + 1] || ""; j += 2; continue; } if (src[j] === "\n") break; s += src[j]; j++; }
      out.push({ line: start, text: s }); i = j + 1; prev = c; continue;
    }
    if (c === "`") {
      const start = line; let j = i + 1, s = "", depth = 0;
      while (j < n) {
        const ch = src[j];
        if (ch === "\\") { s += src[j + 1] || ""; j += 2; continue; }
        if (ch === "\n") line++;
        if (depth === 0 && ch === "`") break;
        if (ch === "$" && src[j + 1] === "{") { depth++; s += " "; j += 2; continue; }
        if (depth > 0 && ch === "{") depth++;
        if (depth > 0 && ch === "}") { depth--; s += " "; j++; continue; }
        s += ch; j++;
      }
      out.push({ line: start, text: s }); i = j + 1; prev = "`"; continue;
    }
    if (c === "/" && regexAllowed()) {
      let j = i + 1, cls = false, ok = false;
      while (j < n && src[j] !== "\n") { const ch = src[j]; if (ch === "\\") { j += 2; continue; } if (ch === "[") cls = true; else if (ch === "]") cls = false; else if (ch === "/" && !cls) { ok = true; break; } j++; }
      if (ok) { i = j + 1; while (i < n && /[a-z]/.test(src[i])) i++; prev = "/"; continue; }
    }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out;
}

/** Interne Kennung statt Anzeige: Konstante, Schlüssel, Pfad, Host. Die Anzeigeform (Tiingo, Fiscal.ai) zählt immer. */
function internalToken(token, match, wholeText) {
  if (/^https?:\/\//i.test(token)) return true;                                   // URL in Code oder Daten
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$/.test(token)) return true;                        // camelCase-Schlüssel (twelveData)
  const rest = token.replace(match, "");
  if (match === match.toLowerCase()) return /[/_\-.:=]/.test(rest) || wholeText.trim() === token; // tiingo-eod, tiingo:NYSE:…, scripts/tiingo/…, 'tiingo'
  if (match === match.toUpperCase()) return /[_\-:=]/.test(rest) || (wholeText.trim() === token && /^[A-Z0-9_.:-]+$/.test(token)); // TIINGO_EOD, 'FMP'
  return false;
}

const DELIM = /[\s<>"'(),;]/;
function hitsInText(text, line, strict) {
  const hits = [];
  RX.lastIndex = 0;
  let m;
  while ((m = RX.exec(text))) {
    let a = m.index, b = m.index + m[0].length;
    while (a > 0 && !DELIM.test(text[a - 1])) a--;
    while (b < text.length && !DELIM.test(text[b])) b++;
    const token = text.slice(a, b);
    if (!strict && internalToken(token, m[0], text)) continue;
    hits.push({ line, supplier: supplierOf(m[0]), match: m[0], context: text.slice(Math.max(0, m.index - 50), m.index + m[0].length + 50).replace(/\s+/g, " ") });
  }
  return hits;
}

/** Namen bezahlter Lieferanten in einem fertigen Text (Bildtext, Sprechtext, Artikel, Karte): Liste der Namen, leer = sauber. */
export function supplierHits(text) {
  return [...new Set(hitsInText(String(text === null || text === undefined ? "" : text), 0, true).map((h) => h.supplier))];
}
/** Quellenliste eines Artikels oder Radars: Lieferanten als Medium, im Titel oder als Link (Host) - auch wenn der Lieferant zugleich Medium ist. */
export function supplierSources(quellen) {
  return (Array.isArray(quellen) ? quellen : []).filter((q) => scanSource("x.json", JSON.stringify(q || {}), { strict: true }).length)
    .map((q) => (q && (q.medium || q.source || q.url)) || "?");
}
/** Ersetzt jeden Lieferantennamen in einem fertigen Text durch die neutrale Bezeichnung (Quellenzeile einer Karte). */
export function neutralizeSuppliers(text, label = "Datenanbieter") {
  RX.lastIndex = 0;
  return String(text === null || text === undefined ? "" : text).replace(RX, label);
}
/** Dasselbe für eine Inhaltsdatei (alle Textwerte; Links und interne Schlüssel zählen nicht). */
export function supplierHitsInDoc(doc) {
  return [...new Set(scanSource("x.json", JSON.stringify(doc), { strict: true }).map((h) => h.supplier))];
}

function lineOf(src, index) { let l = 1; for (let i = 0; i < index; i++) if (src.charCodeAt(i) === 10) l++; return l; }

/** Treffer einer Datei nach Art (Endung). */
export function scanSource(path, src, opts = {}) {
  const hits = [], strict = !!opts.strict; // strict: Quellenlisten von Artikeln - auch Link und Medium zählen
  if (/\.(js|mjs|cjs)$/.test(path)) {
    for (const s of jsStrings(src)) hits.push(...hitsInText(s.text, s.line, false));
  } else if (/\.json$/.test(path)) {
    let doc; try { doc = JSON.parse(src); } catch { return hitsInText(src, 1, false); }
    const walk = (v, where) => {
      if (typeof v === "string") hits.push(...hitsInText(v, where, strict));
      else if (Array.isArray(v)) v.forEach((x, k) => walk(x, where + "[" + k + "]"));
      else if (v && typeof v === "object") for (const k of Object.keys(v)) walk(v[k], where ? where + "." + k : k);
    };
    walk(doc, "");
  } else {
    // HTML, XML, TXT, Markdown-Entwürfe: alles ohne HTML-Kommentare; Inline-Skripte als JS
    let rest = src.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " ")).replace(/data:[a-z0-9.+/-]+;base64,[A-Za-z0-9+/=]+/g, "data:");
    rest = rest.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (all, open, body, close, off) => {
      if (/type=["']application\/(ld\+)?json["']/i.test(open)) return all;
      const base = lineOf(src, off + open.length) - 1;
      for (const s of jsStrings(body)) hits.push(...hitsInText(s.text, base + s.line, false));
      return open + body.replace(/[^\n]/g, " ") + close;
    });
    const lines = rest.split("\n");
    lines.forEach((l, k) => hits.push(...hitsInText(l, k + 1, true)));
  }
  return hits;
}

function walkDir(root, dir, out) {
  const abs = join(root, dir);
  if (!existsSync(abs)) return out;
  for (const e of readdirSync(abs, { withFileTypes: true })) {
    const p = dir + "/" + e.name;
    if (e.isDirectory()) walkDir(root, p, out); else out.push(p);
  }
  return out;
}

export function loadAllow(root = ROOT) { return JSON.parse(readFileSync(join(root, ALLOW_FILE), "utf8")); }

/** Geprüfte Dateien: Auslieferung der App (build-release#permitted), Quellen der Inhalte, www-Quellen, Texte der Worker. */
export async function scannedFiles(root = ROOT, allow = loadAllow(root)) {
  const { permitted } = await import(join(root, "scripts/vu2/build-release.mjs"));
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).split("\0").filter(Boolean);
  const text = /\.(js|mjs|json|html|xml|txt|webmanifest|svg)$/;
  const skip = allow.skip.map((s) => new RegExp(s.pattern));
  const extra = allow.extraSources.map((s) => new RegExp(s.pattern));
  return tracked.filter((p) => text.test(p) && !skip.some((r) => r.test(p)) && (permitted(p) || extra.some((r) => r.test(p))));
}

/** Volle Prüfung: {hits:[{file,line,supplier,context,allowed}], unexpected:[...], stale:[...]} */
export async function scanRepo(root = ROOT, files = null) {
  const allow = loadAllow(root);
  const list = files || await scannedFiles(root, allow);
  const allowed = new Map(allow.allowed.map((a) => [a.file, a]));
  const hits = [], unexpected = [], perFile = new Map(), strictRx = (allow.strictSources || []).map((s) => new RegExp(s.pattern));
  for (const file of list) {
    const abs = join(root, file);
    if (!existsSync(abs) || statSync(abs).size > 24 * 1024 * 1024) continue;
    const found = scanSource(file, readFileSync(abs, "utf8"), { strict: strictRx.some((r) => r.test(file)) });
    if (!found.length) continue;
    perFile.set(file, found.length);
    const a = allowed.get(file);
    for (const h of found) hits.push({ file, ...h, allowed: !!a });
    if (!a) unexpected.push(...found.map((h) => ({ file, ...h })));
    else if (found.length > a.max) unexpected.push({ file, line: 0, supplier: "", context: "mehr Treffer als erlaubt: " + found.length + " > " + a.max });
  }
  const stale = files ? [] : allow.allowed.filter((a) => !perFile.has(a.file)).map((a) => a.file);
  return { hits, unexpected, stale, files: list.length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), all = args.includes("--all"), raw = args.includes("--raw"), files = args.filter((a) => !a.startsWith("--"));
  if (raw) {
    for (const f of files) for (const h of scanSource(f, readFileSync(resolve(f), "utf8"))) console.log(f + ":" + h.line + ": [" + h.supplier + "] " + h.context);
  } else {
    const r = await scanRepo(ROOT, files.length ? files : null);
    for (const h of all ? r.hits : r.unexpected) console.log(h.file + ":" + h.line + ": [" + h.supplier + "] " + h.context);
    console.error(r.files + " Dateien geprüft, " + r.hits.length + " Treffer, " + r.unexpected.length + " unerlaubt" + (r.stale.length ? ", erledigte Ausnahmen: " + r.stale.join(", ") : ""));
    process.exit(r.unexpected.length ? 1 : 0);
  }
}
