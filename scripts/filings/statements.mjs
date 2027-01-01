/* Aussagen aus Unternehmensberichten: woertliche Saetze, die einen GRUND nennen ("due to", "driven by" ...), nach Thema geordnet.
 *
 * Grundsatz: Hier wird nichts formuliert und nichts zusammengefasst. Jede Aussage ist ein Satz, der genau so im Dokument steht
 * (nur Leerraum vereinheitlicht); `verbatim()` prueft das. Kein Netz, keine Uhr, kein Sprachmodell - reine Funktionen.
 * Abruf: build-statements.mjs (SEC). Mitschriften: scripts/firecrawl/fiscal-transcript-probe.mjs nutzt `pick()`. */

export const TOPICS = Object.freeze({
  margin: { label: "Marge", re: /\b(gross margins?|operating margins?|margin rate|cost of (?:revenues?|sales|goods sold)|cost of supply)\b/i },
  revenue: { label: "Umsatz", re: /\b(revenues?|net sales|sales|bookings|backlog|shipments|deliveries)\b/i },
  costs: { label: "Kosten", re: /\b(operating expenses?|research and development|R&D|selling, general|SG&A|general and administrative|marketing expenses?|headcount|compensation expenses?|restructuring)\b/i },
  profit: { label: "Gewinn", re: /\b(net income|operating income|earnings per share|EPS|net loss|operating loss|tax rate|provision for credit losses|net interest income)\b/i },
  cash: { label: "Geldfluss", re: /\b(cash flows?|(?:provided by|used in) (?:operating|investing|financing) activities|capital expenditures?|share repurchases?|repurchased|dividends?|purchase commitments?|inventor(?:y|ies))\b/i },
  customers: { label: "Kunden", re: /\b(customers? (?:accounted for|represented)|direct customers?|indirect customers?|customer concentration|hyperscale\w*)\b/i },
  outlook: { label: "Ausblick", re: /\b(outlook (?:for|considers|assumes|is)|(?:is|are) expected to|we (?:continue to |now )?expect|we anticipate|rais(?:e|ed|ing) our [\w ]{0,30}(?:outlook|guidance))\b/i },
  regulation: { label: "Regeln und Zölle", re: /\b(export controls?|tariffs?|licen[sc]e requirements?|China)\b/i },
});
const ORDER = ["outlook", "margin", "customers", "costs", "profit", "cash", "regulation", "revenue"];

export const CAUSE = /\b(due (?:primarily |mainly |largely |in part )?to|driven (?:primarily |mainly |largely |in part )?by|primarily (?:from|reflect\w*|related to|attributable to)|attributable to|as a result of|resulting from|reflect(?:s|ed|ing)|because(?: of)?|led by|offset by|benefit(?:ed|ing)? from|impacted by|thanks to|caused by|stemm(?:ed|ing) from)\b/i;
export const MOVE = /\b(increase[ds]?|decrease[ds]?|grew|growth|declin\w+|rose|fell|higher|lower|improv\w+|down|up|exceeded|doubled|tripled)\b/i;
export const NUMBER = /\d[\d.,]*\s?(?:%|percent|basis points|million|billion|thousand)|\$\s?\d/i;
/* Pflichttexte, die in jedem Bericht gleich klingen und nichts erklaeren. */
export const BOILERPLATE = /forward-looking|safe harbor|undertake no obligation|incorporated by reference|critical accounting|recently issued accounting|table of contents|see note|refer to|in accordance with|GAAP financial measures?|reconciliation of|webcast|conference call|risks and uncertainties|not necessarily indicative|constant currency (?:is|information)|fiscal year (?:is|ends)/i;
export const HYPOTHETICAL = /\b(could|may|might|would|if we|no assurance|cannot (?:predict|assure))\b/i;

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•", reg: "®", trade: "™", sect: "§", hellip: "…" };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) => {
  if (e[0] !== "#") return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
});
export const squash = (s) => String(s).replace(/[\s\u00a0\u200b]+/g, " ").trim();

/** HTML -> Absaetze. Zahlentabellen fallen weg; Text in Layout-Tabellen (Aufzaehlungen) bleibt. */
export function paragraphs(html) {
  const s = String(html).replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style|head|ix:header)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<\/(p|div|tr|td|li|h[1-6]|table)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
  return decode(s).split("\n").map(squash).filter(Boolean);
}

const NEXT_ITEM = /^(?:part ii\b|item\s*(?:3|4|7a|8)\s*[.:])/i;
/** Lagebericht (MD&A): vom Kopf "Item 2/7 Management's Discussion" bis zum naechsten Item; das laengste Stueck gewinnt (Inhaltsverzeichnis). */
export function mdna(paras) {
  let best = [];
  paras.forEach((p, i) => {
    const near = squash(p + " " + (paras[i + 1] || "")).slice(0, 160);
    if (!/^item\s*(?:2|7)\s*[.:]?\s*management.s discussion/i.test(near)) return;
    let j = i + 1; while (j < paras.length && !NEXT_ITEM.test(paras[j])) j++;
    if (j - i > best.length) best = paras.slice(i + 1, j);
  });
  return best;
}

const ABBR = /(?:\b(?:Inc|Corp|Co|Ltd|vs|No|approx|U\.S|U\.K|e\.g|i\.e|Dr|Mr|Ms|St|Jan|Feb|Aug|Sept|Oct|Nov|Dec|Mio|Mrd|Tsd|rd|ca|bzw|Nr|inkl|exkl)|(?<!&)\b[A-Z])\.$/;
export function sentences(paragraph) {
  const out = []; let cur = "";
  for (const part of squash(paragraph).split(/(?<=[.!?][”"’)]?)\s+(?=[A-Z“"$•])/)) {
    cur = cur ? cur + " " + part : part;
    if (ABBR.test(cur)) continue;
    out.push(cur); cur = "";
  }
  if (cur) out.push(cur);
  return out.map((s) => s.replace(/^[•●▪–—\-*]\s*/, ""));
}

/* Das Thema nennt der Satzanfang (worum geht es), nicht die Begruendung dahinter:
   "Gross margin increased due to higher revenue" ist Marge, nicht Umsatz. */
export function topicOf(sentence) {
  const cause = sentence.search(CAUSE), head = cause > 15 ? sentence.slice(0, cause) : sentence;
  for (const part of [head, sentence]) {
    if (TOPICS.outlook.re.test(part)) return "outlook";
    let hit = null, at = Infinity;
    for (const t of ORDER) { const i = part.search(TOPICS[t].re); if (i >= 0 && i < at) { at = i; hit = t; } }
    if (hit) return hit;
  }
  return null;
}

/* Worum geht es beim Ausblick? Ein Umsatz- und ein Margen-Ausblick verdraengen sich nicht gegenseitig. */
export function subjectOf(sentence) {
  let hit = null, at = Infinity;
  for (const t of ORDER) { if (t === "outlook") continue; const i = sentence.search(TOPICS[t].re); if (i >= 0 && i < at) { at = i; hit = t; } }
  return hit;
}

export function score(sentence) {
  const s = squash(sentence);
  if (s.length < 50 || s.length > 480 || !/[.!?][”"’)]?$/.test(s) || !/^[A-Z“"$]/.test(s) || BOILERPLATE.test(s)) return 0;
  const cause = CAUSE.test(s), number = NUMBER.test(s), move = MOVE.test(s), outlook = TOPICS.outlook.re.test(s);
  if (!cause && !(outlook && number)) return 0;
  if ((!number && !move) || !subjectOf(s)) return 0;
  let n = (cause ? 3 : 0) + (number ? 2 : 0) + (move ? 1 : 0) + (outlook ? (number ? 2 : 1) : 0);
  if (HYPOTHETICAL.test(s)) n -= 3;
  if (s.length > 320) n -= 1;
  return Math.max(0, n);
}

const key = (s) => s.toLowerCase().replace(/[^a-z0-9%$]+/g, " ").trim();
const tokens = (s) => new Set(key(s).split(" ").filter((w) => w.length > 3));
function similar(a, b) { const x = tokens(a), y = tokens(b); let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.max(1, Math.min(x.size, y.size)); }

/** Die besten Aussagen aus Absaetzen. Hoechstens `perTopic` je Thema, keine Fast-Doppel. Reihenfolge: Punktzahl, dann Fundstelle. */
export function pick(paras, { perTopic = 4, max = 24, min = 4, extra = {} } = {}) {
  const found = [];
  paras.forEach((p, i) => sentences(p).forEach((text) => {
    const n = score(text), topic = n >= min ? topicOf(text) : null;
    if (topic) found.push({ topic, text, score: n, at: i, ...extra });
  }));
  found.sort((a, b) => b.score - a.score || a.at - b.at);
  const out = [], count = {}, cap = (f) => (f.topic === "outlook" ? Math.ceil(perTopic / 2) : perTopic);
  for (const f of found) {
    if (out.length >= max) break;
    const slot = f.topic === "outlook" ? "outlook:" + subjectOf(f.text) : f.topic;
    if ((count[slot] || 0) >= cap(f) || out.some((o) => similar(o.text, f.text) > 0.7)) continue;
    count[slot] = (count[slot] || 0) + 1; out.push(f);
  }
  return out;
}

/** Steht der Satz woertlich im Dokument? */
export function verbatim(text, paras) { const t = squash(text); return paras.some((p) => p.includes(t)); }

/** Link direkt auf die Stelle im Original (Text-Fragment; Browser ohne Unterstuetzung oeffnen das Dokument oben). */
export function deepLink(url, text) {
  const w = squash(text).split(" "), enc = (a) => encodeURIComponent(a.join(" ")).replace(/-/g, "%2D");
  return url + "#:~:text=" + (w.length <= 10 ? enc(w) : enc(w.slice(0, 5)) + "," + enc(w.slice(-5)));
}

/* ---- Gruende fuer die Szene "Warum?" der Aktienanalyse-Story (stories.mjs) ----
 * Im Lagebericht steht der Gegenstand oft nur in der Ueberschrift ("Cost of revenue" ... "The increase was primarily due to ...").
 * Darum je Fundsatz: naechste kurze Ueberschrift (`kopf`) und, wenn der Satz zurueckverweist, der Satz davor (`davor`). */
/* Deutsche Mitteilungen (Europa-Stories, europa.mjs) */
const CAUSE_DE = /\b(?:aufgrund|wegen|bedingt|getrieben|infolge|dank|belastet\w*|zurückzuführen|beigetragen|trug\w*|resultier\w+|profitier\w+|ursächlich|geprägt|getragen|Gründe? (?:dafür|hierfür)|durch)\b/i;
const MOVE_DE = /(?:stieg\w*|gestiegen\w*|sank\w*|gesunken\w*|erhöh\w*|verringer\w*|rückgang|rückgänge|anstieg\w*|wachstum\w*|zuwachs|zuwächse|verbesser\w*|verschlechter\w*|zurückgegangen|ging\w* \S+(?: \S+){0,12} zurück|reduzier\w*|wuchs\w*|höhere\w*|niedriger\w*|geringer\w*|rückläufig\w*|steigerung\w*|legte\w*)/i;
const TOPICS_DE = [["margin", /marge|rohertrag|bruttoergebnis|materialaufwand/i], ["costs", /kosten|aufwand|aufwendungen|personal/i], ["profit", /ergebnis|gewinn|verlust|EBIT|überschuss|fehlbetrag/i], ["cash", /cash ?flow|mittelzufluss|mittelabfluss|verschuld|investition|liquid|vorräte/i], ["revenue", /umsatz|umsätze|erlöse|auftragseingang|absatz|gesamtleistung|prämien|mieterträge|zinsüberschuss|provision/i]];
const topicDe = (x) => { let hit = null, at = Infinity; for (const [t, re] of TOPICS_DE) { const i = x.search(re); if (i >= 0 && i < at) { at = i; hit = t; } } return hit; };
const RUECKVERWEIS = /^(?:The|This|These|Such|Both)\b.{0,60}\b(?:increases?|decreases?|declines?|changes?|improvements?|growth|reductions?|variance)\b|^(?:It|They|This|These)\b/;
const RUECKVERWEIS_DE = /^(?:Der|Die|Das|Dies\w*|Hier\w*|Grund|Ursächlich|Ausschlaggebend|Damit|Dabei|Sie|Er|Es)\b.{0,50}(?:Anstieg|Rückgang|Zuwachs|Verbesserung|Verschlechterung|Veränderung|Erhöhung|Verringerung|Reduzierung|Steigerung|Entwicklung|Abweichung|resultier|ist|sind|war|waren|beruh)/;
const istKopf = (p) => !/table of contents/i.test(p) && p.length >= 4 && p.length <= 90 && !/[.;,]$/.test(p) && /[A-Za-z]{4}/.test(p) && !/\$|\d{3}|%/.test(p);
const NUR_LANG = /\b(?:six|nine)[- ]months?\b/i, QUARTAL = /\b(?:three[- ]months?|quarter|thirteen weeks|twelve weeks|twelve months|fiscal (?:year )?20\d\d|year ended)\b/i;
/* Zahlen der ganzen Firma vor Zahlen einer Sparte. */
const GESAMT = /\b(?:total (?:net )?(?:revenues?|sales)|net (?:sales|revenues?|income|loss|interest income)|revenues? (?:increased|decreased|was|were)|gross (?:profit|margin)|operating (?:income|loss|profit)|research and development|provision for credit losses|cash (?:used in|provided by) operating)\b/i;
/* Mitteilungen aus PDF (vor allem 6-K) brechen jeden Satz nach der Druckzeile um: Zeile ohne Satzende + Zeile, die klein oder mit einer
   Zahl weitergeht = ein Absatz. */
export function verbinde(paras) {
  const out = []; for (const p of paras) { const v = out[out.length - 1];
    if (v && v.length > 30 && v.length < 1500 && !/[.:;!?][”"’)]?$/.test(v) && /^(?:[a-z(]|\$?\d|[A-Z][\w’'.,-]* [a-z])/.test(p) && /[a-z]{3}/.test(p) && p.length > 12 && / [a-z]{2,} /.test(v)) out[out.length - 1] = v + " " + p; else out.push(p); }
  return out;
}
export function gruende(roh, { max = 14, perTopic = 4 } = {}) {
  const paras = verbinde(roh);
  const found = []; let kopf = "", pfad = [];
  paras.forEach((p, at) => {
    if (istKopf(p)) { kopf = p; if (/[a-z]{3}/.test(p)) pfad = [...pfad.filter((x) => x !== p.slice(0, 70)), p.slice(0, 70)].slice(-4); return; }
    const ss = sentences(p);
    /* "... was driven by:" - die Gruende stehen als Aufzaehlung darunter; die ersten drei gehoeren dazu. */
    if (/:$/.test(p) && CAUSE.test(ss[ss.length - 1])) {
      const rest = []; for (let j = at + 1; j < paras.length && j < at + 9 && rest.length < 3; j++) { const q = paras[j].replace(/^[•●▪–—\-*]\s*/, ""); if (q.length < 12) continue; if (!/[a-z]{3}/.test(q) || /:$/.test(q)) break; rest.push(q.slice(0, 170)); if (/\.$/.test(q)) break; }
      if (rest.length) ss[ss.length - 1] += " " + rest.join(" ");
    }
    ss.forEach((text, k) => {
      if (text.length < 40 || text.length > 600 || BOILERPLATE.test(text) || !(CAUSE.test(text) && MOVE.test(text)) && !(CAUSE_DE.test(text) && MOVE_DE.test(text))) return;
      const rueck = RUECKVERWEIS.test(text) || RUECKVERWEIS_DE.test(text), davor = rueck && k > 0 ? ss[k - 1].slice(-300) : "";
      const topic = topicOf(text) || topicOf((kopf + ". " + davor).trim()) || (CAUSE_DE.test(text) ? topicDe(text) || topicDe(kopf + " " + davor) : null); if (!topic || topic === "outlook") return;
      let n = 3 + (NUMBER.test(text + " " + davor) ? 2 : 0) + (/\b(?:primarily|mainly|largely|principally|driven)\b/i.test(text) ? 1 : 0) + (QUARTAL.test(text + davor) ? 1 : 0);
      if (GESAMT.test(text.slice(0, 90)) || (rueck && GESAMT.test(kopf + " " + davor.slice(0, 90)))) n += 1;
      if (/\bsegment\b/i.test(text.slice(0, 120) + davor.slice(0, 120))) n -= 1;
      if (HYPOTHETICAL.test(text)) n -= 3;
      if (NUR_LANG.test(text) && !QUARTAL.test(text)) n -= 2;
      if (text.length > 420) n -= 1;
      if (n >= 3) {
        /* `pfad`: die letzten Ueberschriften davor, `umfeld`: der Text davor - damit auffaellt, ob eine Sparte gemeint ist. */
        const i = p.indexOf(text.slice(0, 50)), umfeld = (paras.slice(Math.max(0, at - 3), at).join(" / ").slice(-200) + " / " + (i > 0 ? p.slice(Math.max(0, i - 200), i) : "")).trim();
        found.push({ topic, text, kopf: kopf.slice(0, 90), pfad: pfad.slice(0, -1).join(" › "), umfeld, davor, n, at });
      }
    });
  });
  found.sort((a, b) => b.n - a.n || a.at - b.at);
  const out = [], count = {};
  for (const f of found) {
    if (out.length >= max) break;
    if ((count[f.topic] || 0) >= perTopic || out.some((o) => o.text === f.text || (o.kopf === f.kopf && similar(o.text, f.text) > 0.8))) continue;
    count[f.topic] = (count[f.topic] || 0) + 1; out.push(f);
  }
  return out.sort((a, b) => a.at - b.at);
}
