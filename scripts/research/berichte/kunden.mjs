/* Grosskunden aus Jahresberichten, ohne KI (Forschung, Protokoll DOMINO.md): Saetze und Tabellenzeilen mit Prozentzahl und
   Kundenbezug (kundenStellen), Namensverzeichnis der boersennotierten Firmen (verzeichnis) und Zuordnung (finden). Reine Funktionen. */
import { saetze } from "./text.mjs";

const PROZENT = /(\d{1,3}(?:\.\d+)?) ?(?:%|percent\b)/, NAME = /[A-Z][A-Za-z&'.-]+/;
const SATZ = /accounted for|represent(?:ed|ing|s)|compris(?:ed|es|ing)|constitut|contribut|sales to|revenues? from|sold to|derived from|attributable to|% of (?:our|the company's|total|net|consolidated|its)|percent of (?:our|the company's|total|net|consolidated|its)/i;
const KUNDE = /customers?\b|wholesalers?\b|distributors?\b|retailers?\b|licensees?\b|partners?\b|sales to|revenues? from|sold to/i;
const KOPF = /customers?\b|wholesalers?\b|distributors?\b|licensees?\b/i, KOPF2 = /percent|%|accounted|concentration|significant|major|largest|10/i;
const NICHT = /interest rate|tax rate|income tax|common stock|shares outstanding|voting|notes due|coupon/i;
/** Hoechstens max Stellen je Bericht: ["s", Satz] oder ["t", Tabellenzeile]. */
export function kundenStellen(text, max = 40) {
  const o = [], da = new Set(), nimm = (art, s) => { const k = s.toLowerCase().replace(/[^a-z0-9]+/g, " "); if (!da.has(k)) { da.add(k); o.push([art, s]); } };
  let kopf = 0;
  for (const zeile of text.split("\n")) {
    const kurz = zeile.length < 170;
    if (kopf > 0 && kurz) {
      kopf--;
      if (/^[A-Z]/.test(zeile) && PROZENT.test(zeile) && !NICHT.test(zeile) && !/^(total|other|all other|percent|years?|fiscal|net|cost|gross|income|operating)\b/i.test(zeile) && NAME.test(zeile)) nimm("t", zeile.slice(0, 160));
    }
    if (KOPF.test(zeile) && KOPF2.test(zeile)) kopf = 14;
    if (!PROZENT.test(zeile)) continue;
    for (const s of saetze(zeile)) {
      const m = PROZENT.exec(s);
      if (!m || !SATZ.test(s) || !KUNDE.test(s) || NICHT.test(s)) continue;
      if (!/[a-z,(] [A-Z][a-z]|[A-Z]{2,}|^(?!(?:In|Our|The|For|During|No|One|Two|Three|Sales|Net|Revenue|Revenues|We|As|These|Customers?)\b)[A-Z]/.test(s)) continue;
      const p = m.index; nimm("s", s.length > 420 ? s.slice(Math.max(0, p - 280), p + 140) : s);
    }
  }
  return o.slice(0, max);
}

const FORM = /\b(inc|incorporated|corp|corporation|company|companies|co|ltd|limited|plc|group|holdings?|ag|se|sa|nv|the|llc|lp|new|de|class [ab]|international|technologies|technology|stores|laboratories|pharmaceuticals?|industries|systems|enterprises|partners|brands|communications|worldwide|global|com)\b/g;
export const kern = (s) => s.toLowerCase().replace(/&amp;|&/g, " and ").replace(/\.com\b/g, " com").replace(/['.]/g, "").replace(/\/[a-z]{2,3}\/?$/i, " ").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
const ohneForm = (s) => s.replace(FORM, " ").replace(/\s+/g, " ").trim();
/* Woerter, die allein keine Firma benennen. */
const GEWOEHNLICH = new Set("target gap general first american united national state global standard energy power capital financial health medical data digital network media life home best office city southern northern western eastern pacific atlantic central premier select progress progressive apple visa discover express block square unity match core key world universal public union service services trust bank banks insurance resources water gas oil steel auto parts foods food air express dollar ball crown sun ross post brinks campbell mosaic charter frontier liberty pool range patterson lear chase primo trinity plains delta alliance advance advanced applied innovative vista summit genesis cardinal republic allied century continental dominion eagle phoenix pioneer regal noble hope nelson heritage guess limited limit buckle finish target macys sears dell".split(" "));
/* Uebliche Kurznamen und Marken, die nicht im amtlichen Namen stehen (vorab festgelegt). */
const KURZNAME = { "wal mart": "walmart", "wal mart stores": "walmart", walmart: "walmart", "sams club": "walmart", "home depot": "home depot", lowes: "lowes", "best buy": "best buy", ibm: "international business machines", hp: "hp", "hewlett packard": "hewlett packard", gm: "general motors", "general motors": "general motors", ge: "general electric", ford: "ford motor", att: "at and t", "at and t": "at and t", "u p s": "united parcel service", ups: "united parcel service", google: "alphabet", facebook: "meta platforms", meta: "meta platforms", cvs: "cvs", "cvs caremark": "cvs", caremark: "cvs", amerisourcebergen: "cencora", "amerisource bergen": "cencora", "j and j": "johnson and johnson", "p and g": "procter and gamble", kohls: "kohls", macys: "macys", "taiwan semiconductor": "taiwan semiconductor manufacturing", tsmc: "taiwan semiconductor manufacturing", "bristol myers": "bristol myers squibb", bms: "bristol myers squibb", "eli lilly": "eli lilly and", lilly: "eli lilly and", verizon: "verizon", "verizon wireless": "verizon", "t mobile": "t mobile us", "sprint nextel": "sprint", comcast: "comcast", "time warner cable": "time warner cable", "lockheed": "lockheed martin", "cardinal health": "cardinal health", mckesson: "mckesson", "target corporation": "target", "apple inc": "apple", "dollar general": "dollar general", "dollar tree": "dollar tree", "family dollar": "family dollar", "dell inc": "dell", "dell technologies": "dell", costco: "costco wholesale", exxonmobil: "exxon mobil", "exxon mobil": "exxon mobil", exxon: "exxon mobil", chevron: "chevron", target: "target", apple: "apple", amazon: "amazon com", "amazon com": "amazon com", microsoft: "microsoft", cisco: "cisco systems", intel: "intel", boeing: "boeing", cencora: ["cencora", "amerisourcebergen"], "asd specialty healthcare": ["cencora", "amerisourcebergen"], walgreens: ["walgreens boots alliance", "walgreen"], walgreen: ["walgreens boots alliance", "walgreen"], kroger: "kroger", "ingram micro": ["ingram micro holding", "ingram micro"], block: "block", nvidia: "nvidia", qualcomm: "qualcomm", netflix: "netflix", spotify: "spotify technology", unitedhealth: "unitedhealth group", unitedhealthcare: "unitedhealth group", occidental: "occidental petroleum", conocophillips: "conocophillips", caterpillar: "caterpillar", deere: "deere and", "john deere": "deere and", paccar: "paccar", starbucks: "starbucks", nike: "nike", disney: ["walt disney", "disney walt"], "walt disney": ["walt disney", "disney walt"], merck: "merck and", pfizer: "pfizer", novartis: "novartis", glaxosmithkline: ["gsk", "glaxosmithkline"], sanofi: "sanofi", astrazeneca: "astrazeneca", express: "express scripts holding", "express scripts": "express scripts holding", humana: "humana", fedex: "fedex", northrop: "northrop grumman", raytheon: ["rtx", "raytheon"], honeywell: "honeywell international", motorola: ["motorola solutions", "motorola"], autozone: "autozone", "o reilly": "o reilly automotive", "advance auto parts": "advance auto parts", "bed bath and beyond": "bed bath and beyond", staples: "staples", "office depot": "office depot", "rite aid": "rite aid", sears: "sears holdings", kmart: "sears holdings", "j c penney": "j c penney", jcpenney: "j c penney", nordstrom: "nordstrom", "tech data": "tech data", "arrow electronics": "arrow electronics", avnet: "avnet", synnex: ["td synnex", "synnex"], "td synnex": ["td synnex", "synnex"], halliburton: "halliburton", schlumberger: ["slb", "schlumberger"], micron: "micron technology", "applied materials": "applied materials", "lam research": "lam research" };
/** firmen: [{cik, namen: [amtlicher und fruehere Namen]}] → Map Schluessel → cik; mehrdeutige Schluessel entfallen. */
export function verzeichnis(firmen, alltag = new Set()) {
  const voll = new Map(), kurz = new Map(), setze = (m, k, c) => { if (!k || k.length < 3 || !/[a-z]{2}/.test(k)) return; if (!m.has(k)) m.set(k, c); else if (m.get(k) !== c) m.set(k, null); };
  for (const f of firmen) for (const n of f.namen) {
    const a = kern(n), b = ohneForm(a);
    setze(voll, a, f.cik); setze(voll, a.replace(/ (inc|corp|corporation|co|company|ltd|plc|llc|lp)$/, ""), f.cik);
    if (b.length >= 4 && !(b.split(" ").length === 1 && GEWOEHNLICH.has(b))) setze(kurz, b, f.cik);
  }
  const o = new Map();
  const gut = (k) => !GEWOEHNLICH.has(k) && !alltag.has(k);
  for (const [k, c] of kurz) if (c && gut(k)) o.set(k, c);
  for (const [k, c] of voll) if (c && gut(k)) o.set(k, c); else if (c === null) o.delete(k);
  const hole = (z) => (Array.isArray(z) ? z.map(hole).find(Boolean) : null) || voll.get(z) || voll.get(z + " inc") || voll.get(z + " corp") || voll.get(z + " co") || kurz.get(z) || null;
  for (const [k, z] of Object.entries(KURZNAME)) { const c = hole(z); if (c) o.set(k, c); }
  return o;
}
/** Firmen eines Texts: laengste Treffer zuerst, nur grossgeschriebene Woerter. → [{cik, von, bis}] im Worttext. */
export function namenIn(satz, V, maxWorte = 6) {
  const w = [...satz.matchAll(/[A-Za-z0-9&][A-Za-z0-9&'.-]*/g)].map((m) => ({ t: kern(m[0]), gross: /^[A-Z0-9]/.test(m[0]), i: m.index, e: m.index + m[0].length })), o = [];
  for (let i = 0; i < w.length; i++) {
    if (!w[i].gross) continue;
    for (let n = Math.min(maxWorte, w.length - i); n > 0; n--) {
      const c = V.get(w.slice(i, i + n).map((x) => x.t).filter(Boolean).join(" "));
      if (c && w[i + n - 1].gross) { o.push({ cik: c, i: w[i].i, e: w[i + n - 1].e }); i += n - 1; break; }
    }
  }
  return o;
}
/* Bezugsgroessen, die kein Umsatz sind. */
const FALSCH = /receivable|purchases (?:from|of)|cost of (?:sales|goods|revenue)|raw material|supplier|vendor|square f|unitholders?|equity interest|ownership|interest in|outstanding|headcount|employees|backlog|decreas|increas|grew|growth|decline|\b(?:up|down) \d|\bDoW\b|procured|commissions?/i;
const GEMEINSAM = /collectively|in the aggregate|aggregated?\b|combined|together|(?:top|largest) (?:two|three|four|five|six|seven|eight|nine|ten|\d+)|(?:two|three|four|five|six|seven|eight|nine|ten|\d+) largest/i;
/** Grosskunden eines Berichts: [[cik, Prozent]], ab min Prozent, ohne die Firma selbst; je Kunde der hoechste belegte Anteil des juengsten Jahres. */
export function kunden(stellen, V, selbst, min = 10) {
  const o = new Map(), setze = (c, p) => { if (c !== selbst && p >= min && p <= 100) o.set(c, Math.max(o.get(c) || 0, p)); };
  for (const [art, roh] of stellen) {
    /* Angehaengter Forderungsanteil („… und 27 % der Forderungen“) gehoert nicht zum Umsatzanteil. */
    const s = roh.replace(/,? (?:and|as well as) (?:represented |accounted for )?(?:approximately |about )?\d[^;]{0,120}receivable.*$/i, "");
    const N = namenIn(s, V); if (!N.length) continue;
    const P = [...s.matchAll(/(\d{1,3}(?:\.\d+)?) ?(?:%|percent\b)/g)].filter((m) => !/(?:less than|below|under|not exceed|no more than) (?:approximately )?$/i.test(s.slice(0, m.index))).map((m) => ({ p: +m[1], i: m.index }));
    if (!P.length) continue;
    if (art === "t") { if (N.length === 1 && N[0].i < 15 && !/segment|capacity/i.test(s) && !FALSCH.test(s)) setze(N[0].cik, P[0].p); continue; }
    if (FALSCH.test(s) || /segment|capacity/i.test(s)) continue;
    /* „Walmart, Target und Kroger 24 %, 12 % und 10 %“ (gleich viele): der Reihe nach; sonst nur bei genau einem Namen dessen erste Zahl. */
const eins = [...new Set(N.map((x) => x.cik))], jeder = /\beach\b/i.test(s);
    if (eins.length === 1) { if (!GEMEINSAM.test(s) || /respectively/i.test(s) && P.length > 1) setze(eins[0], (P.find((x) => x.i > N[0].e) || P[0]).p); continue; }
    if (P.length === 1) { if (jeder) for (const c of eins) setze(c, P[0].p); continue; }
    if (P.length === eins.length && P[0].i > N[0].e && /respectively/i.test(s)) { eins.forEach((c, k) => setze(c, P[k].p)); continue; }
    if (/respectively/i.test(s)) continue;
    /* „A 38 %, B 12 %“ oder „38 % an A, 12 % an B“: Zahl direkt hinter dem Namen, vor dem naechsten Namen. */
    if (!GEMEINSAM.test(s)) for (const x of N) { const q = P.find((y) => y.i > x.e && y.i - x.e < 90), z = N.find((y) => y.i > x.e && y.cik !== x.cik); if (q && (!z || z.i > q.i)) setze(x.cik, q.p); }
  }
  return [...o].sort((a, b) => b[1] - a[1]);
}
