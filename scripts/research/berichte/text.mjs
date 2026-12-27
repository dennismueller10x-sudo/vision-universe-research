/* Geschaeftsberichte: Klartext, Abschnitte (Items), Vorjahresvergleich und Zitatpruefung. Reine Funktionen. */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ldquo: '"', rdquo: '"', lsquo: "'", rsquo: "'", mdash: "-", ndash: "-", bull: "*" };
export function normal(s) {
  return s.replace(/[\u2018\u2019\u201b]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015]/g, "-")
    .replace(/[\u00a0\u2000-\u200a\u202f]/g, " ").replace(/[\u200b\u00ad\ufeff]/g, "");
}
export function klartext(roh) {
  let s = roh;
  /* Alte Sammeldatei (.txt): nur das erste Dokument, also der Bericht selbst ohne Anlagen. */
  const d = /<DOCUMENT>([\s\S]*?)<\/DOCUMENT>/i.exec(s);
  if (d) s = d[1].replace(/^[\s\S]*?<TEXT>/i, "").replace(/<\/TEXT>[\s\S]*$/i, "");
  if (/<(html|div|p|table|font)\b/i.test(s)) {
    s = s.replace(/<ix:header>[\s\S]*?<\/ix:header>/gi, "").replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, "");
    s = s.replace(/[\r\n]+/g, " ").replace(/<\/t[dh]>/gi, " ").replace(/<(br|hr)\b[^>]*>/gi, "\n")
      .replace(/<\/?(p|div|tr|table|h[1-6]|li|ul|ol)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "");
  } else s = s.replace(/<[^>\n]{1,40}>/g, "").replace(/\r/g, "").replace(/([^\n])\n(?=[^\n])/g, "$1 ");
  s = s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
  return normal(s).split("\n").map((z) => z.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
}
/* Items: je Nummer das laengste Stueck zwischen zwei Ueberschriften (das Inhaltsverzeichnis ist immer kuerzer). */
export function abschnitte(text) {
  /* Auch "Item 1.Business", "ITEM 1A-RISK", "Items 1. and 2." (zaehlt als Item 1) und eine Seitenzahl direkt davor ("0ITEM 7"). */
  const re = /(?:^|\n)[ *\d]{0,4}items?\s*(1a|1b|1c|1|2|3|4|5|6|7a|7|8|9a|9b|9c|9|10|11|12|13|14|15)(?:\s*[.:\-]|(?=\s))/gi, k = [];
  for (let m; (m = re.exec(text)); ) k.push({ item: m[1].toUpperCase(), pos: m.index });
  /* Alte Textdateien (1990er) ohne Zeilenumbruch vor der Ueberschrift: "... PART I ITEM 1. BUSINESS ...". */
  if (k.length < 8 && text.length > 1000 * text.split("\n").length) {
    const alt = /\b(?:ITEM|Item)\s+(1|2|3|4|5|6|7A|7a|7|8|9|10|11|12|13|14)\.\s*(?=[A-Z]{4}|Business |Properties |Legal Pro|Submission |Market for|Selected |Management's |Quantitative |Financial |Changes in|Directors |Executive |Security |Certain |Exhibits)/g;
    k.length = 0;
    for (let m; (m = alt.exec(text)); ) k.push({ item: m[1].toUpperCase(), pos: m.index });
  }
  const o = {};
  k.forEach((x, i) => {
    const s = text.slice(x.pos, k[i + 1]?.pos ?? text.length).trim();
    if (!o[x.item] || s.length > o[x.item].length) o[x.item] = s;
  });
  return o;
}
const worte = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
export const saetze = (s) => s.split(/\n|(?<=[.;?!])(?<!\b(?:U\.S|Inc|Corp|Co|Ltd|No|vs|Mr|Ms|Dr|St)\.)\s+(?=[A-Z"(])/).map((x) => x.trim()).filter((x) => worte(x).length >= 6);
const schindeln = (w) => { const r = new Set(); for (let i = 0; i + 3 <= w.length; i++) r.add(w.slice(i, i + 3).join(" ")); return r; };
/* Saetze aus a ohne nahes Gegenstueck in b: Anteil gemeinsamer Dreiwortfolgen mit dem aehnlichsten Satz < schwelle. */
export function neueSaetze(a, b, schwelle = 0.6) {
  const index = new Map(), sb = saetze(b).map((x) => schindeln(worte(x)));
  sb.forEach((r, i) => r.forEach((g) => { if (!index.has(g)) index.set(g, []); index.get(g).push(i); }));
  return saetze(a).filter((satz) => {
    const r = schindeln(worte(satz)), treffer = new Map();
    for (const g of r) for (const i of index.get(g) || []) treffer.set(i, (treffer.get(i) || 0) + 1);
    let best = 0;
    for (const [i, n] of treffer) best = Math.max(best, n / Math.max(1, Math.min(r.size, Math.max(sb[i].size, r.size * 0.5))));
    return best < schwelle;
  });
}
const flach = (s) => normal(s).toLowerCase().replace(/\s+/g, " ").trim();
/* Woertlich im Bericht, nur Leerraum, Gross-/Kleinschreibung und Anfuehrungszeichen egal; mindestens 20 Zeichen. */
export function zitatPruefer(text) { const t = flach(text); return (z) => typeof z === "string" && flach(z).length >= 20 && t.includes(flach(z)); }
