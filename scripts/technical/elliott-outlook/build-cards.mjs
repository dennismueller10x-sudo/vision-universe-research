#!/usr/bin/env node
/* =========================================================================
   Elliott-Wochenausblick (Elliott-Neustart Schritt 6, Owner 22.11.2026): je Leitmarkt eine Bildkarte (1080 × 1350, SVG, optional PNG)
   und ein Bildtext aus dem veroeffentlichten Chartbild-Produkt (v3/markets). Rechnet nichts: Wellen, Elliott-Zone und Ungueltig-Marke
   stehen so im Produkt. Kein Anbieteraufruf, keine Kosten, keine Veroeffentlichung: die Dateien gehen nur nach --out; gepostet wird
   ausschliesslich ueber das Approval Center nach Freigabe des Owners (docs/studio/README.md, Regeln 1 und 6).
   Wortwahl (docs/legal/WORTWAHL.md): keine Kursziele, „Zone laut Methode“, „Modell, keine Prognose“.

     node scripts/technical/elliott-outlook/build-cards.mjs --out /tmp/ausblick [--only BTCUSD,SPY] [--png]
   ========================================================================= */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
/* Plan der Lesart wie im Elliott-Chart (Owner 23.11.2026): nur aus der Zaehlung, nie aus dem Szenario-Modell. */
const { planOf } = createRequire(import.meta.url)(join(ROOT, "elliott/engine/plan.js"));
const rolesLib = await import("../lib/ti-elliott-events.mjs");
const V3 = join(ROOT, "quant/data/technical-intelligence/v3");
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i >= 0 ? process.argv[i + 1] : d; };
const W = 1080, H = 1350, BG = "#08080a", INK = "#f4f5f1", MUTE = "#9a9b96", LIME = "#c8f531", RED = "#ff5a5f", PANEL = "#141416";
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const PATTERN = { IMPULSE: "Impuls", ZIGZAG: "Zickzack", FLAT: "Flache Korrektur", TRIANGLE: "Dreieck", WXY: "Doppelte Korrektur", DOUBLE_ZIGZAG: "Doppel-Zickzack", TRIPLE_ZIGZAG: "Dreifach-Zickzack", LEADING_DIAGONAL: "Anfangsdiagonale", ENDING_DIAGONAL: "Enddiagonale" };
const GRADE_TXT = { A: "Klarheit A · sehr klare Struktur", B: "Klarheit B · klare Struktur", C: "Klarheit C · mittlere Klarheit", D: "Klarheit D · mehrere Zählungen möglich" };

/** Preis deutsch, Stellen nach Groessenordnung. */
export function priceDe(v) {
  if (!Number.isFinite(v)) return "–";
  const d = v >= 1000 ? 0 : v >= 10 ? 2 : v >= 1 ? 2 : 4;
  return v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }) + " $";
}
export function gradeOf(app, cl) { const lv = app || "LOW"; return lv === "HIGH" && cl === "HIGH" ? "A" : lv === "HIGH" || (lv === "MODERATE" && cl === "HIGH") ? "B" : lv === "MODERATE" ? "C" : "D"; }
/** Zeilenumbruch nach Woertern (Bildkarte, ca. 27 Zeichen je Zeile bei 58 px). */
export function wrap(text, max) {
  const out = []; let cur = "";
  for (const w of String(text).split(" ")) { if (cur && (cur + " " + w).length > max) { out.push(cur); cur = w; } else cur = cur ? cur + " " + w : w; }
  if (cur) out.push(cur);
  return out;
}
const dateDe = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || "") ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4) : "–");

/** Lesart als Text (Hook, Zeilen, Bildtext) aus einem Produkt-Payload. */
export function readingOf(p) {
  const E = p.pro && p.pro.elliott, c = E && E.primary;
  if (!c) return null;
  const pat = PATTERN[c.pattern] || c.patternName || c.pattern;
  const wave = c.complete ? null : (c.currentWave && c.currentWave.label) || null;
  const dir = c.complete ? c.nextMove : c.currentWave && c.currentWave.direction;
  const dirWord = dir === "UP" ? "aufwärts" : dir === "DOWN" ? "abwärts" : "seitwärts";
  const plan = planOf(p) || {}, inv = plan.invalidation || null;
  const app = E.applicability ? (E.applicability.abstain ? "LOW" : E.applicability.level) : "LOW";
  const grade = gradeOf(app, E.clarityLevel);
  const what = c.complete ? pat + " abgeschlossen" : pat + " · Welle " + wave + " läuft";
  const invTxt = inv ? "ungültig bei Wochenschluss " + (inv.direction === "above" ? "über " : "unter ") + priceDe(inv.price) : null;
  const name = p.market ? p.market.name : p.symbol;
  /* Hook nur aus der Zaehlung: abgeschlossen → „fertig – jetzt aufwärts?“ (Folgebewegung laut Muster), laufend → „Welle 3 aufwärts – ungültig
     erst unter …“, letzte Welle eines Musters → „Welle C läuft – danach aufwärts?“; ueberholt (alle Projektionszonen durchlaufen) → „Zählung überholt“. */
  const short = inv ? "ungültig erst " + (inv.direction === "above" ? "über " : "unter ") + priceDe(inv.price) : null;
  const hook = name + ": " + (plan.overtaken ? pat + " überholt – Neuzählung steht an" : c.complete ? pat + " fertig – jetzt " + dirWord + "?"
    : plan.next && plan.next !== dir ? "Welle " + wave + " läuft – danach " + (plan.next === "UP" ? "aufwärts" : "abwärts") + "?"
    : "Welle " + wave + " " + dirWord + (short ? " – " + short : ""));
  return { name, what, dir, dirWord, inv, invTxt, zone: plan.zone || null, overtaken: !!plan.overtaken, grade, gradeTxt: GRADE_TXT[grade], hook, close: p.price && p.price.close, asOf: p.asOf };
}

/* Zählung von oben (Owner 23.11.2026): gibt es sie, erzählt die Karte das Große Bild – Pfeil in die nächste Zone, Pfeil zur Zielzone –
   mit Prozentabstand. Rollen wie elliott/bigpicture.js#plan (ti-elliott-events.mjs#roles). Wortwahl der Karte neutral („Zielzone der
   Methode“, docs/legal/WORTWAHL.md: die Kursziel-Ausnahme gilt nur im Aktienbild). */
const pctDe = (v, base) => { const p = Math.round((v / base - 1) * 100); return (p > 0 ? "+" : p < 0 ? "−" : "±") + Math.abs(p) + " %"; };
export function readingTD(p) {
  const td = p.elliottTopDown; if (!td || td.status !== "OK" || !td.primary || !(td.path || []).length) return null;
  const ro = rolesLib.roles(td.path, td.primary && td.primary.cur), name = p.market ? p.market.name : p.symbol, c = td.close, P = td.primary;
  const sub = td.sub && td.sub.waves.length ? "(" + td.sub.cur + ")" : "[" + P.cur + "]";
  const tz = ro.target, ez = ro.entry;
  const hook = name + ": " + (ez && tz ? "erst " + priceDe(ez.hi).replace(" $", "") + "–" + priceDe(ez.lo) + ", dann " + priceDe(tz.lo).replace(" $", "") + "–" + priceDe(tz.hi) + "?"
    : tz ? "Welle " + sub + " läuft – Zielzone " + priceDe(tz.lo).replace(" $", "") + "–" + priceDe(tz.hi) + " (" + pctDe(tz.dir === "UP" ? tz.lo : tz.hi, c) + ")" : "Welle " + sub + " läuft");
  const inv = P.inv ? { price: P.inv.p, direction: P.inv.d } : null;
  return { name, td, ez, tz, hook, inv, invTxt: inv ? "ungültig bei Wochenschluss " + (inv.direction === "above" ? "über " : "unter ") + priceDe(inv.price) : null,
           what: (P.kind === "IMPULSE" ? "Impuls " : "Korrektur ") + (P.dir === "UP" ? "aufwärts" : "abwärts") + " seit " + String(P.waves[0].ft).slice(0, 4) + " · Welle [" + P.cur + "]" + (td.sub ? " · darin " + sub : ""),
           grade: null, gradeTxt: "Zählung von oben seit " + String((td.monthly[0] || [])[0]).slice(0, 4), close: c, asOf: p.asOf, fromTop: true };
}
export function cardSvgTD(p, r) {
  const M = (r.td.monthly || []).slice(-72), X0 = 70, X1 = 760, XF = 1010, Y0 = 470, Y1 = 1060;
  const steps = (r.td.path || []).slice(0, 3);
  const vals = M.map((m) => m[1]).concat(steps.flatMap((s) => s.tiers.slice(0, 2).flatMap((z) => [z.lo, z.hi]))).filter((v) => v > 0);
  let lo = Math.min(...vals) * 0.9, hi = Math.max(...vals) * 1.08;
  const invIn = r.inv && r.inv.price >= lo / 1.5 && r.inv.price <= hi * 1.5;   // weit entfernte Marke nur im Text, sonst wird das Bild flach
  if (invIn) { lo = Math.min(lo, r.inv.price * 0.95); hi = Math.max(hi, r.inv.price * 1.05); }
  const L = Math.log, y = (v) => Y1 - (L(Math.max(v, lo)) - L(lo)) / (L(hi) - L(lo)) * (Y1 - Y0), x = (i) => X0 + (i / Math.max(1, M.length - 1)) * (X1 - X0);
  let g = "";
  if (invIn) g += `<line x1="${X0}" x2="${XF}" y1="${y(r.inv.price).toFixed(1)}" y2="${y(r.inv.price).toFixed(1)}" stroke="${RED}" stroke-width="3" stroke-dasharray="12 10"/><text x="${XF}" text-anchor="end" y="${(y(r.inv.price) + (r.inv.direction === "above" ? -14 : 36)).toFixed(1)}" font-size="26" fill="${RED}">Ungültig ${r.inv.direction === "above" ? "über" : "unter"} ${esc(priceDe(r.inv.price))}</text>`;
  g += `<path d="${M.map((m, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(m[1]).toFixed(1)).join("")}" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
  let px = X1, py = y(r.close);
  steps.forEach((s, k) => {
    const z = s.tiers.find((t) => !t.done) || s.tiers[s.tiers.length - 1], sx = X1 + (XF - X1) * ((k + 1) / (steps.length + 0.4)), sy = y(s.point), up = s.dir === "UP";
    g += `<rect x="${(sx - 34).toFixed(1)}" y="${y(z.hi).toFixed(1)}" width="68" height="${Math.max(6, y(z.lo) - y(z.hi)).toFixed(1)}" rx="10" fill="${up ? LIME : MUTE}" opacity="${up ? 0.5 : 0.35}"/>`;
    g += `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${sx.toFixed(1)}" y2="${sy.toFixed(1)}" stroke="${up ? LIME : MUTE}" stroke-width="6" stroke-linecap="round"${up ? "" : ' stroke-dasharray="14 10"'}/>`;
    g += `<text x="${sx.toFixed(1)}" y="${(up ? y(z.hi) - 14 : y(z.lo) + 38).toFixed(1)}" text-anchor="middle" font-size="28" font-weight="800" fill="${INK}">${esc(s.disp)}</text>`;
    px = sx; py = sy;
  });
  g += `<circle cx="${X1}" cy="${y(r.close).toFixed(1)}" r="10" fill="${LIME}"/>`;
  const hook = wrap(r.hook, 27).slice(0, 3);
  const tz = r.tz ? `Zielzone der Methode ${priceDe(r.tz.lo).replace(" $", "")}–${priceDe(r.tz.hi)} (${pctDe(r.tz.dir === "UP" ? r.tz.lo : r.tz.hi, r.close)})` : r.what;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, Helvetica, Arial, sans-serif">
<style>text{paint-order:stroke;stroke:${BG};stroke-width:8px;stroke-linejoin:round}</style>
<rect width="${W}" height="${H}" fill="${BG}"/>
<text x="70" y="110" font-size="30" font-weight="700" fill="${LIME}">Elliott-Wochenausblick · ${esc(dateDe(r.asOf))}</text>
${hook.map((h, i) => `<text x="70" y="${180 + i * 66}" font-size="58" font-weight="800" fill="${INK}">${esc(h)}</text>`).join("")}
<text x="70" y="${180 + hook.length * 66 + 10}" font-size="32" fill="${MUTE}">${esc(r.what)}</text>
${g}
<rect x="70" y="1110" width="940" height="120" rx="24" fill="${PANEL}"/>
<text x="104" y="1162" font-size="32" font-weight="700" fill="${INK}" style="stroke:${PANEL}">${esc(tz)}</text>
<text x="104" y="1206" font-size="28" fill="${MUTE}" style="stroke:${PANEL}">${esc(r.invTxt ? "Zählung " + r.invTxt : "Zählung ohne feste Ungültig-Marke")}</text>
<text x="70" y="1290" font-size="26" fill="${MUTE}">Vision Universe · Modell, keine Prognose</text>
</svg>`;
}

/** Bildkarte als SVG (Kursverlauf der letzten 156 Wochen, Wellen der Hauptlesart, Elliott-Zone, Ungueltig-Marke). */
export function cardSvg(p, r) {
  const ch = p.chart || {}, n = (ch.close || []).length, from = Math.max(0, n - 156);
  const ts = (ch.timestamps || []).slice(from), cl = (ch.close || []).slice(from);
  const ov = p.overlays || {}, waves = ((ov.waves && ov.waves.primary) || []).filter((w) => w.time >= ts[0]);
  const zone = r.zone, path = null;   // kein Szenario-Pfad: der Plan kommt nur aus der Zaehlung
  const X0 = 70, X1 = 840, XF = 1010, Y0 = 470, Y1 = 1060;
  const vals = cl.concat(waves.map((w) => w.price), r.inv ? [r.inv.price] : [], zone ? [zone.low, zone.high] : [], path ? path.points.map((q) => q.price) : []).filter(Number.isFinite);
  let lo = Math.min(...vals), hi = Math.max(...vals); const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
  const x = (i) => X0 + (i / Math.max(1, cl.length - 1)) * (X1 - X0), y = (v) => Y1 - ((v - lo) / (hi - lo)) * (Y1 - Y0);
  const idx = (t) => { const k = ts.indexOf(t); return k >= 0 ? k : ts.findIndex((d) => d >= t); };
  const line = cl.map((v, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1)).join("");
  let g = "";
  if (zone) g += `<rect x="${X1 - 120}" y="${y(zone.high).toFixed(1)}" width="${XF - X1 + 120}" height="${Math.max(4, y(zone.low) - y(zone.high)).toFixed(1)}" rx="8" fill="${LIME}" opacity=".22"/><text x="${XF}" y="${(y(zone.low) + 36).toFixed(1)}" text-anchor="end" font-size="26" fill="${LIME}">Zone laut Elliott-Projektion</text>`;
  if (r.inv) g += `<line x1="${X0}" x2="${XF}" y1="${y(r.inv.price).toFixed(1)}" y2="${y(r.inv.price).toFixed(1)}" stroke="${RED}" stroke-width="3" stroke-dasharray="12 10"/><text x="${X0}" y="${(y(r.inv.price) + (r.inv.direction === "above" ? -14 : 36)).toFixed(1)}" font-size="28" fill="${RED}">Ungültig ${r.inv.direction === "above" ? "über" : "unter"} ${esc(priceDe(r.inv.price))}</text>`;
  g += `<path d="${line}" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>`;
  if (path && path.points.length > 1) {
    const steps = path.points.length - 1, px = (k) => X1 + (k / steps) * (XF - X1);
    g += `<path d="${path.points.map((q, k) => (k ? "L" : "M") + px(k).toFixed(1) + " " + y(q.price).toFixed(1)).join("")}" fill="none" stroke="${LIME}" stroke-width="5" stroke-dasharray="14 12" stroke-linecap="round"/>`;
  }
  const placed = [];
  waves.forEach((w, k) => {
    const i = idx(w.time); if (i < 0) return;
    const up = k > 0 ? w.price > waves[k - 1].price : (w.fromPrice !== undefined ? w.price > w.fromPrice : true);
    let yy = y(w.price) + (up ? -34 : 54);
    /* Marken weichen einander aus: liegt eine schon gesetzte Marke naeher als 56 px, eine Stufe weiter weg vom Kurs */
    for (let tries = 0; tries < 4 && placed.some((q) => Math.abs(q[0] - x(i)) < 56 && Math.abs(q[1] - yy) < 56); tries++) yy += up ? -58 : 58;
    placed.push([x(i), yy]);
    const last = k === waves.length - 1;
    g += `<circle cx="${x(i).toFixed(1)}" cy="${y(w.price).toFixed(1)}" r="8" fill="${last ? LIME : INK}"/><circle cx="${x(i).toFixed(1)}" cy="${(yy - 10).toFixed(1)}" r="26" fill="${last ? LIME : PANEL}" stroke="${last ? LIME : INK}" stroke-width="2"/><text x="${x(i).toFixed(1)}" y="${yy.toFixed(1)}" text-anchor="middle" font-size="28" font-weight="800" fill="${last ? BG : INK}" style="stroke:none">${esc(w.label)}</text>`;
  });
  const hook = wrap(r.hook, 27).slice(0, 3);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, Helvetica, Arial, sans-serif">
<style>text{paint-order:stroke;stroke:${BG};stroke-width:8px;stroke-linejoin:round}</style>
<rect width="${W}" height="${H}" fill="${BG}"/>
<text x="70" y="110" font-size="30" font-weight="700" fill="${LIME}">Elliott-Wochenausblick · ${esc(dateDe(r.asOf))}</text>
${hook.map((h, i) => `<text x="70" y="${180 + i * 66}" font-size="58" font-weight="800" fill="${INK}">${esc(h)}</text>`).join("")}
<text x="70" y="${180 + hook.length * 66 + 10}" font-size="32" fill="${MUTE}">${esc(r.what)} · Wochenschluss ${esc(priceDe(r.close))}</text>
${g}
<rect x="70" y="1110" width="940" height="120" rx="24" fill="${PANEL}"/>
<text x="104" y="1162" font-size="32" font-weight="700" fill="${INK}" style="stroke:${PANEL}">${esc(r.gradeTxt)}</text>
<text x="104" y="1206" font-size="28" fill="${MUTE}" style="stroke:${PANEL}">${esc(r.invTxt ? "Lesart " + r.invTxt : "Lesart ohne Ungültig-Marke")}</text>
<text x="70" y="1290" font-size="26" fill="${MUTE}">Vision Universe · Modell, keine Prognose</text>
</svg>`;
}

/** Bildtext (max. 2200 Zeichen; Quellen und Hinweise stehen hier, nicht im Bild). */
export function captionOf(p, r) {
  // Der Kursdatenanbieter wird im Bildtext nicht genannt (Owner 29.12.2026, docs/legal/WORTWAHL.md Regel 5a); öffentliche Stellen bleiben.
  const att = p.market && p.market.source && /^Quelle: /.test(p.market.source.attribution || "") ? p.market.source.attribution.replace(/^Quelle: /, "") : "";
  const src = p.market && p.market.via ? p.market.via + (att ? " · " + att : "") : p.symbol;
  return [r.hook, "",
    "Hauptlesart: " + r.what + ". " + (r.invTxt ? "Die Lesart ist " + r.invTxt + "." : ""),
    (r.fromTop ? "Zählung von oben auf Wochenschlusskursen (Frost & Prechter). Zonen ohne Zeitangabe" : r.gradeTxt) + "." + (r.zone ? " Die Zone laut Elliott-Projektion hat keine Zeitangabe." : "") + (r.overtaken ? " Der Kurs ist über alle Zonen hinausgelaufen, die diese Zählung zulässt." : ""), "",
    "Alle Märkte und Aktien mit Wellen, Zonen und Ungültig-Marken: Vision-Universe-App (bald verfügbar).", "",
    "Modell, keine Prognose, keine Anlageberatung. Quelle: " + src + ", Wochenschluss " + dateDe(r.asOf) + "."].join("\n").slice(0, 2200);
}

async function main() {
  const OUT = arg("out", null); if (!OUT) { console.error("--out fehlt"); process.exit(2); }
  const idxF = join(V3, "markets", "index.json");
  if (!existsSync(idxF)) { console.error("v3/markets/index.json fehlt (Chartbild-Build mit Leitmärkten)"); process.exit(1); }
  const only = arg("only", null) ? new Set(arg("only").split(",")) : null;
  mkdirSync(OUT, { recursive: true });
  const rows = JSON.parse(readFileSync(idxF, "utf8")).rows.filter((x) => !x.withheld && (!only || only.has(x.t)));
  const made = [];
  for (const row of rows) {
    const doc = JSON.parse(gunzipSync(readFileSync(join(V3, "markets", row.t + ".json.gz"))).toString("utf8")), p = doc.instruments[row.t];
    const r = p && (readingTD(p) || readingOf(p)); if (!r) continue;
    writeFileSync(join(OUT, row.t + ".svg"), r.fromTop ? cardSvgTD(p, r) : cardSvg(p, r));
    writeFileSync(join(OUT, row.t + ".txt"), captionOf(p, r) + "\n");
    made.push({ id: row.t, hook: r.hook, grade: r.grade, asOf: r.asOf });
  }
  if (process.argv.includes("--png") && made.length) {
    const { chromium } = createRequire(import.meta.url)("playwright");
    const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: W, height: H } });
    for (const m of made) { await pg.setContent(`<html><body style="margin:0">${readFileSync(join(OUT, m.id + ".svg"), "utf8")}</body></html>`); await pg.screenshot({ path: join(OUT, m.id + ".png") }); }
    await b.close();
  }
  writeFileSync(join(OUT, "ausblick.json"), JSON.stringify({ schema: "vu-elliott-ausblick-1", generatedAt: new Date().toISOString(), cards: made }, null, 1));
  console.log(made.length + " Karten nach " + OUT);
}
if (process.argv[1] && process.argv[1].endsWith("build-cards.mjs")) main().catch((e) => { console.error(e); process.exit(1); });
