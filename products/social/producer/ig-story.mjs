#!/usr/bin/env node
/* =========================================================================
   Instagram-Story aus Marktbriefing und News (www.visionuniverse.de)

     node products/social/producer/ig-story.mjs build   --out <ordner> [--inhalt alle|briefing|news] [--news 2] [--date JJJJ-MM-TT]
     node products/social/producer/ig-story.mjs build   --out <ordner> --quelle karussell --briefing <archiv.json> --ausgabe <landing/marktbriefing/<sitzung>>
     node products/social/producer/ig-story.mjs prepare --out <ordner>
     node products/social/producer/ig-story.mjs approve --out <ordner>

   build    liest die LIVE-Seite (das, was Leser sehen): das juengste Marktbriefing
            und die juengsten News-Artikel, baut daraus Story-Bilder 1080x1920 (JPEG)
            und schreibt <ordner>/story.json. Veroeffentlicht nichts, ruft keinen
            Worker auf.
            Mit --quelle karussell (Owner 16.12.2026: die Marktbriefing-Folien als Story
            statt als Beitrag) baut build die Karussell-Folien des Marktbriefings
            (products/news/briefing/social.mjs, 1080x1350) und setzt jede Folie
            unveraendert mittig in ein Story-Bild 1080x1920; oben und unten steht die
            Hintergrundfarbe der Folie.
   prepare  schickt die Bilder an den Social-Worker (/social/story/prepare). Der
            legt eine Karte im Approval Center an. Veroeffentlicht nichts.
   approve  die Freigabe des Owners aus dem Claude-Chat: er hat die Bilder gesehen
            und "freigeben" gesagt. Ruft /social/story/approve mit Kandidat und dem
            Abdruck aus prepare.json (STORY_KANDIDAT, STORY_ABDRUCK, dazu
            STORY_BESTAETIGUNG=FREIGEBEN). Der Worker prueft wie beim Knopf im
            Approval Center: passt der Abdruck oder ein Bild nicht, geht nichts raus.
   Der Admin-Schluessel kommt aus der Umgebung (VU_SOCIAL_ADMIN_KEY), nie aus
   Datei oder Argument.

   Texte und Zahlen werden nur uebernommen, nie umformuliert oder ergaenzt:
   Titel, Einleitung und Kennzahlen-Chips des Briefings, Titel, Beschreibung und
   Bild der Artikel. Was die Seite nicht sagt, steht auch nicht auf der Story.

   Playwright: aus PLAYWRIGHT_MODULE (Pfad zu playwright/index.mjs) oder "playwright".
   ========================================================================= */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const HIER = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HIER, "../../..");
export const SITE = "https://www.visionuniverse.de";

/* ------------------------------------------------------------- Parser */

const ENT = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " " };
export function entity(text) {
  return String(text || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => (n.toLowerCase() in ENT ? ENT[n.toLowerCase()] : m));
}
const ohneTags = (html) => entity(String(html || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export function meta(html, name) {
  const re = new RegExp(`<meta\\s+(?:property|name)="${name.replace(/[.:]/g, "\\$&")}"\\s+content="([^"]*)"`, "i");
  const m = String(html).match(re);
  return m ? entity(m[1]) : null;
}

/** Links auf Artikel in der Reihenfolge der News-Seite, ohne Doppelte. */
export function newsLinks(html) {
  const out = [];
  for (const m of String(html).matchAll(/href="(\/news\/[a-z0-9][a-z0-9-]*\/)"/g)) {
    if (!out.includes(m[1])) out.push(m[1]);
  }
  return out;
}

/** Links auf Briefing-Ausgaben (JJJJ-MM-TT), juengste zuerst. */
export function briefingDates(html) {
  const out = new Set();
  for (const m of String(html).matchAll(/marktbriefing\/(\d{4}-\d{2}-\d{2})\/|href="(\d{4}-\d{2}-\d{2})\/"/g)) out.add(m[1] || m[2]);
  return [...out].sort().reverse();
}

/** Der Kopf einer Briefing-Ausgabe: Zeile, Titel, Einleitung, Chips. */
export function parseBriefing(html) {
  const s = String(html);
  const eye = (s.match(/<p class="mb-eye">([\s\S]*?)<\/p>/) || [])[1];
  const h1 = (s.match(/<h1 class="mb-claim[^"]*">([\s\S]*?)<\/h1>/) || [])[1];
  const say = (s.match(/<p class="mb-say">([\s\S]*?)<\/p>/) || [])[1];
  const chipsHtml = (s.match(/<div class="mb-chips">([\s\S]*?)<\/div><div class="mb-acts">/) || [])[1] || "";
  const chips = [...chipsHtml.matchAll(/<div class="mb-chip">([\s\S]*?)<b[^>]*>([\s\S]*?)<\/b><\/div>/g)]
    .map((m) => ({ label: ohneTags(m[1]), value: ohneTags(m[2]), negativ: /^[−-]/.test(ohneTags(m[2])) }));
  if (!h1 || !say) return null;
  const einleitung = ohneTags(say);
  /* Saetze an ". " + Grossbuchstabe trennen - "1,3 %" oder "S&P 500" bleiben ganz, ebenso
     Datumsangaben wie "vom 20. November" (Ordinalzahl vor dem Punkt ist kein Satzende). */
  const saetze = einleitung.split(/(?<=(?<!\b\d{1,2})\.)\s+(?=[A-ZÄÖÜ])/).map((x) => x.trim()).filter(Boolean);
  return {
    zeile: ohneTags(eye).replace(/^Marktbriefing\s*·\s*/i, "").replace(/\s+\d{4}$/, ""),
    titel: ohneTags(h1), saetze, chips: chips.slice(0, 4)
  };
}

/** Ein Artikel aus seinen eigenen Meta-Angaben. */
export function parseArticle(html, path) {
  const titel = meta(html, "og:title");
  if (!titel) return null;
  /* "Dell faellt um fast 9 Prozent: Was ..." -> Marke "Dell faellt um fast 9 Prozent", Titel "Was ...".
     Nur wenn der Teil vor dem Doppelpunkt kurz ist; sonst bleibt der Titel ganz. */
  const i = titel.indexOf(": ");
  const geteilt = i > 2 && i <= 42;
  return {
    path, url: SITE + path,
    marke: geteilt ? titel.slice(0, i) : null,
    titel: geteilt ? titel.slice(i + 2) : titel,
    teaser: meta(html, "og:description") || meta(html, "description") || "",
    bild: meta(html, "og:image"),
    veroeffentlicht: meta(html, "article:published_time")
  };
}

export function contentIdFor(datum, teile) {
  const h = createHash("sha256").update(JSON.stringify(teile)).digest("hex").slice(0, 8);
  return "story_" + datum + "_" + h;
}

/* ------------------------------------------------------------- Seite holen */

async function holen(url) {
  const r = await fetch(url, { headers: { "user-agent": "VisionUniverse-Story/1.0" }, redirect: "follow" });
  if (!r.ok) throw new Error("HTTP " + r.status + " fuer " + url);
  return await r.text();
}

async function bildAlsDataUrl(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Bild HTTP " + r.status + ": " + url);
  const typ = r.headers.get("content-type") || "image/jpeg";
  return "data:" + typ + ";base64," + Buffer.from(await r.arrayBuffer()).toString("base64");
}

/** Das Briefing kommt genau EINMAL in die Story: am Tag nach seinem Boersenschluss
 *  (Owner 14.12.2026). Freitag laeuft am Samstag; Sonntag und Montag ohne Briefing,
 *  statt dasselbe noch einmal zu posten. Datum nach Berliner Kalender. */
export function briefingFuerTag(briefingDatum, heute = new Date()) {
  const tag = new Date(heute.toLocaleString("en-US", { timeZone: "Europe/Berlin" }));
  tag.setDate(tag.getDate() - 1);
  const gestern = tag.getFullYear() + "-" + String(tag.getMonth() + 1).padStart(2, "0") + "-" + String(tag.getDate()).padStart(2, "0");
  return String(briefingDatum) === gestern;
}

export const newsLabel = (a) => (a.marke ? a.marke + ": " : "") + a.titel;
const norm = (t) => String(t || "").replace(/\s+/g, " ").trim().slice(0, 120).toLowerCase();

/** Die News fuer diese Story (Owner 15.12.2026: drei Storys am Tag, jede mit dem, was
 *  noch in keiner Story war): neueste zuerst, hoechstens 48 Stunden alt, ohne alles,
 *  was laut Worker schon in einer veroeffentlichten Story lief (Adresse oder Titel). */
export function neueNews(kandidaten, gepostet, heute = new Date(), anzahl = 4, maxStunden = 48) {
  const quellen = new Set((gepostet || []).map((g) => g && g.quelle).filter(Boolean));
  const titel = new Set((gepostet || []).map((g) => g && norm(g.titel)).filter(Boolean));
  return (kandidaten || []).filter((a) => {
    const t = Date.parse(a.veroeffentlicht || "");
    if (!Number.isFinite(t) || heute - t > maxStunden * 3600000 || t - heute > 3600000) return false;
    return !quellen.has(a.url) && !titel.has(norm(newsLabel(a)));
  }).slice(0, anzahl);
}

/** Was schon in einer Story lief, vom Worker (Admin). Ohne Schluessel: nichts bekannt. */
async function schonGepostet() {
  const key = process.env.VU_SOCIAL_ADMIN_KEY;
  if (!key) { console.error("::warning::Ohne VU_SOCIAL_ADMIN_KEY ist unbekannt, was schon lief."); return []; }
  const base = String(process.env.VU_SOCIAL_WORKER_URL || "https://social.visionuniverse.de").replace(/\/+$/, "");
  const r = await fetch(base + "/social/story/posted", { headers: { authorization: "Bearer " + key } });
  /* 404: Worker noch ohne diese Route (vor dem Deploy) - dann gilt nur die Anzahl. */
  if (r.status === 404) { console.error("::warning::Worker kennt /social/story/posted noch nicht."); return []; }
  if (!r.ok) throw new Error("Worker /social/story/posted: HTTP " + r.status);
  return (await r.json()).posted || [];
}

export async function sammeln({ anzahlNews = 2, heute = new Date(), gepostet = [] } = {}) {
  const index = await holen(SITE + "/news/");
  const kandidaten = [];
  for (const p of newsLinks(index).slice(0, 8)) {
    try { const a = parseArticle(await holen(SITE + p), p); if (a) kandidaten.push(a); } catch (err) { /* naechster */ }
  }
  kandidaten.sort((a, b) => String(b.veroeffentlicht || "").localeCompare(String(a.veroeffentlicht || "")));
  const news = neueNews(kandidaten, gepostet, heute, anzahlNews);

  let briefing = null;
  const daten = briefingDates(await holen(SITE + "/marktbriefing/"));
  if (daten.length) {
    if (briefingFuerTag(daten[0], heute)) {
      const b = parseBriefing(await holen(SITE + "/marktbriefing/" + daten[0] + "/"));
      if (b) briefing = Object.assign(b, { datum: daten[0], url: SITE + "/marktbriefing/" + daten[0] + "/" });
    }
  }
  return { briefing, news };
}

/* ------------------------------------------------------------- Gestaltung */

const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]));
/* "4,8 %" nicht umbrechen. */
const nb = (t) => esc(t).replace(/(\d) %/g, "$1&nbsp;%");

export function slidesHtml({ briefing, news }, assets) {
  const n = (briefing ? 1 : 0) + news.length;
  const prog = (k) => `<div class="prog">${Array.from({ length: n }, (_, i) => `<i class="${i <= k ? "on" : ""}"></i>`).join("")}</div>`;
  const slides = [];
  if (briefing) {
    slides.push(`<div class="s lime">${prog(slides.length)}<div class="logo"><img src="${assets.logo}" alt=""></div>
 <div class="inhalt"><div class="kick">Marktbriefing</div><div class="date">${esc(briefing.zeile)}</div>
 <h1>${nb(briefing.titel)}</h1>
 <div class="pills">${briefing.chips.map((c) => `<div class="pill">${esc(c.label)}<b class="${c.negativ ? "neg" : ""}">${nb(c.value)}</b></div>`).join("")}</div>
 <ul>${briefing.saetze.slice(0, 4).map((x) => `<li>${nb(x)}</li>`).join("")}</ul></div>
 <div class="cta">Briefing · Link in Bio <span>visionuniverse.de/marktbriefing</span></div></div>`);
  }
  news.forEach((a) => {
    slides.push(`<div class="s dark">${prog(slides.length)}<div class="logo"><img src="${assets.logo}" alt=""></div>
 <div class="inhalt"><div class="kick">News</div>
 ${a.bildData ? `<div class="img" style="background-image:url(${a.bildData})"></div>` : ""}
 ${a.marke ? `<div class="big${a.marke.length > 18 ? " lang" : ""}">${nb(a.marke)}</div>` : ""}
 <h1>${nb(a.titel)}</h1><p class="teaser">${nb(a.teaser)}</p></div>
 <div class="cta">Artikel lesen · Link in Bio <span>visionuniverse.de/news</span></div></div>`);
  });
  return `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><style>
@font-face{font-family:Inter;src:url(${assets.font}) format("woff2");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}body{font-family:Inter,sans-serif;background:#222}
.s{width:1080px;height:1920px;position:relative;overflow:hidden;padding:250px 80px 0}
.lime{background:#c8f531;color:#000}.dark{background:#000;color:#fff}
/* Die Logodatei hat breiten Rand (Inhalt 1052x85 von 1086x362): ausgeschnitten statt verkleinert. */
.logo{position:absolute;top:150px;left:80px;height:42px;width:520px;overflow:hidden}
.logo img{height:179px;margin:-60px 0 0 -8px}.dark .logo img{filter:invert(1)}
.prog{position:absolute;top:110px;left:80px;right:80px;display:flex;gap:10px}
.prog i{flex:1;height:6px;border-radius:3px;background:rgba(0,0,0,.2)}.dark .prog i{background:rgba(255,255,255,.25)}
.prog i.on{background:#000}.dark .prog i.on{background:#c8f531}
.kick{display:flex;align-items:center;gap:16px;font-weight:800;font-size:34px;letter-spacing:.12em;text-transform:uppercase;margin-top:60px}
.kick:before{content:"";width:20px;height:20px;border-radius:50%;background:currentColor}.dark .kick{color:#c8f531}
.date{font-weight:600;font-size:36px;opacity:.7;margin-top:22px}
h1{font-weight:900;font-size:112px;line-height:.98;letter-spacing:-.035em;margin-top:44px}.dark h1{font-size:84px}
.pills{display:flex;flex-wrap:wrap;gap:20px;margin-top:48px}
.pill{background:#000;color:#fff;border-radius:999px;padding:22px 34px;font-weight:700;font-size:40px}
.pill b{color:#c8f531;font-weight:800;margin-left:10px}.pill b.neg{color:#fff}
ul{list-style:none;margin-top:44px}
li{font-size:38px;line-height:1.3;font-weight:500;padding:20px 0 20px 50px;border-top:3px solid rgba(0,0,0,.15);position:relative}
li:before{content:"";position:absolute;left:0;top:36px;width:18px;height:18px;border-radius:50%;background:#000}
.img{width:100%;height:430px;border-radius:44px;background-size:cover;background-position:center;margin-top:60px}
.big{display:inline-block;margin-top:48px;background:#c8f531;color:#000;font-weight:900;font-size:76px;line-height:1.05;letter-spacing:-.03em;border-radius:28px;padding:10px 34px}
.big.lang{font-size:60px}
p.teaser{font-size:38px;line-height:1.36;margin-top:36px;color:#d6d6d6}
.cta{position:absolute;left:80px;right:80px;bottom:220px;border-radius:44px;padding:32px 48px;display:flex;flex-direction:column;align-items:flex-start;gap:8px;font-weight:800;font-size:42px}
.lime .cta{background:#000;color:#fff}.dark .cta{background:#c8f531;color:#000}
.cta span{font-weight:600;opacity:.75;font-size:36px;white-space:nowrap}
</style></head><body>${slides.join("\n")}</body></html>`;
}

/* Text verkleinern, bis er ueber dem Hinweis unten endet. Laeuft im Browser. */
function passeAn() {
  const fertig = [];
  for (const s of document.querySelectorAll(".s")) {
    const inhalt = s.querySelector(".inhalt");
    const cta = s.querySelector(".cta");
    const grenze = () => cta.getBoundingClientRect().top - s.getBoundingClientRect().top - 40;
    const unten = () => inhalt.getBoundingClientRect().bottom - s.getBoundingClientRect().top;
    const stufen = [["h1", 6, 56], [".teaser", 2, 28], ["li", 2, 30], [".big", 4, 48], [".img", 30, 240]];
    let runde = 0;
    while (unten() > grenze() && runde < 200) {
      runde += 1;
      let geaendert = false;
      for (const [sel, schritt, min] of stufen) {
        for (const el of s.querySelectorAll(sel)) {
          const prop = sel === ".img" ? "height" : "fontSize";
          const wert = parseFloat(getComputedStyle(el)[prop]);
          if (wert - schritt >= min) { el.style[prop] = (wert - schritt) + "px"; geaendert = true; }
        }
        if (unten() <= grenze()) break;
      }
      if (!geaendert) break;
    }
    fertig.push(unten() <= grenze());
  }
  return fertig;
}

export async function rendern(daten, outDir) {
  const mod = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright";
  const { chromium } = await import(mod);
  const assets = {
    logo: "data:image/png;base64," + readFileSync(join(ROOT, "assets/vision-universe-logo-web.png")).toString("base64"),
    font: "data:font/woff2;base64," + readFileSync(join(ROOT, "assets/fonts/inter-latin.woff2")).toString("base64")
  };
  const html = slidesHtml(daten, assets);
  writeFileSync(join(outDir, "story.html"), html);
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const passt = await page.evaluate(passeAn);
    const dateien = [];
    const slides = await page.$$(".s");
    for (let i = 0; i < slides.length; i += 1) {
      const datei = join(outDir, `story-${i + 1}.jpg`);
      await slides[i].screenshot({ path: datei, type: "jpeg", quality: 90 });
      dateien.push(datei);
    }
    return { dateien, passt };
  } finally { await browser.close(); }
}

/* ------------------------------------------------------------- Befehle */

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a.startsWith("--")) out[a.slice(2)] = argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    else out._.push(a);
  }
  return out;
}

/** Welche Inhalte in diese Story kommen (Owner 15.12.2026): "briefing" morgens, sobald das
 *  Marktbriefing da ist; "news" mittags nur die News; "alle" wie bisher beides. */
export function inhaltWaehlen(daten, inhalt = "alle") {
  if (inhalt === "briefing") return { briefing: daten.briefing || null, news: [] };
  if (inhalt === "news") return { briefing: null, news: daten.news || [] };
  if (inhalt === "alle") return { briefing: daten.briefing || null, news: daten.news || [] };
  throw new Error("Unbekannter Inhalt: " + inhalt + " (alle | briefing | news)");
}

/** Story-Rahmen 1080x1920 fuer eine Karussell-Folie 1080x1350: Folie mittig, Rand in ihrer Hintergrundfarbe. */
export function rahmenHtml(dataUrl) {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;width:1080px;height:1920px;display:flex;align-items:center;justify-content:center;background:#000"><img id="folie" src="${dataUrl}" style="display:block;width:1080px;height:1350px"></body></html>`;
}

async function buildKarussell(args) {
  const out = resolve(String(args.out || "story-out"));
  mkdirSync(out, { recursive: true });
  if (!args.briefing || !existsSync(String(args.briefing))) throw new Error("--quelle karussell braucht --briefing <archiv.json> (data/live news/marktbriefing/data/archive).");
  const b = JSON.parse(readFileSync(String(args.briefing), "utf8"));
  if (!b.session || !Array.isArray(b.cards)) throw new Error("Briefing ohne session oder cards: " + args.briefing);
  const { writeSocial } = await import(pathToFileURL(join(ROOT, "products/news/briefing/social.mjs")).href);
  const ordner = join(out, "karussell");
  const folien = (await writeSocial(b, ordner, { ausgabe: args.ausgabe ? resolve(String(args.ausgabe)) : null })).filter((f) => f.endsWith(".png"));
  if (!folien.length) throw new Error("Keine Karussell-Folien gebaut.");
  const mod = process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright";
  const { chromium } = await import(mod);
  const browser = await chromium.launch();
  const dateien = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
    for (let i = 0; i < folien.length; i += 1) {
      await page.setContent(rahmenHtml("data:image/png;base64," + readFileSync(folien[i]).toString("base64")), { waitUntil: "load" });
      await page.evaluate(() => {
        const img = document.getElementById("folie");
        const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
        const x = c.getContext("2d"); x.drawImage(img, 0, 0);
        const d = x.getImageData(4, 4, 1, 1).data;
        document.body.style.background = `rgb(${d[0]},${d[1]},${d[2]})`;
      });
      const datei = join(out, `story-${i + 1}.jpg`);
      await page.screenshot({ path: datei, type: "jpeg", quality: 90 });
      dateien.push(datei);
    }
  } finally { await browser.close(); }
  const datum = (args.date ? String(args.date) : new Date().toISOString().slice(0, 10));
  const url = SITE + "/marktbriefing/" + b.session + "/";
  const story = {
    contentId: contentIdFor(datum, [url].concat(dateien.map((d) => createHash("sha256").update(readFileSync(d)).digest("hex")))),
    datum, title: "Story " + datum + ": Marktbriefing " + b.session + " (" + dateien.length + " Folien)",
    frames: dateien.map((d, i) => ({ file: d.split("/").pop(), label: "Marktbriefing " + b.session + " · Folie " + (i + 1) + "/" + dateien.length, source: url })),
    textFits: dateien.map(() => true)
  };
  writeFileSync(join(out, "story.json"), JSON.stringify(story, null, 2) + "\n");
  console.log(JSON.stringify(story, null, 2));
}

async function build(args) {
  if (args.quelle === "karussell") return buildKarussell(args);
  const out = resolve(String(args.out || "story-out"));
  mkdirSync(out, { recursive: true });
  const heute = args.date ? new Date(args.date + "T12:00:00Z") : new Date();
  const inhalt = String(args.inhalt || process.env.STORY_INHALT || "alle");
  const anzahl = Math.min(Math.max(Number(args.news || process.env.STORY_NEWS || 4) || 4, 1), 9);
  const gepostet = await schonGepostet();
  const daten = inhaltWaehlen(await sammeln({ anzahlNews: inhalt === "briefing" ? 0 : anzahl, heute, gepostet }), inhalt);
  if (!daten.briefing && !daten.news.length) {
    /* Kein Fehler: morgens ist das Briefing evtl. schon gelaufen oder (So/Mo) gar nicht faellig. */
    const grund = inhalt === "briefing" ? "Kein Marktbriefing von gestern." : "Keine News gefunden.";
    writeFileSync(join(out, "leer.json"), JSON.stringify({ leer: true, inhalt, grund }, null, 2) + "\n");
    console.log("Nichts zu bauen: " + grund);
    return;
  }
  for (const a of daten.news) a.bildData = a.bild ? await bildAlsDataUrl(a.bild).catch(() => null) : null;
  const { dateien, passt } = await rendern(daten, out);
  const datum = heute.toISOString().slice(0, 10);
  const quellen = [daten.briefing && daten.briefing.url, ...daten.news.map((a) => a.url)].filter(Boolean);
  const labels = [daten.briefing && ("Marktbriefing: " + daten.briefing.titel), ...daten.news.map(newsLabel)].filter(Boolean);
  const story = {
    contentId: contentIdFor(datum, quellen.concat(dateien.map((d) => createHash("sha256").update(readFileSync(d)).digest("hex")))),
    datum, title: "Story " + datum + ": " + (daten.briefing ? "Marktbriefing + " : "") + daten.news.length + " News",
    frames: dateien.map((d, i) => ({ file: d.split("/").pop(), label: labels[i] || null, source: quellen[i] || null })),
    textFits: passt
  };
  writeFileSync(join(out, "story.json"), JSON.stringify(story, null, 2) + "\n");
  console.log(JSON.stringify(story, null, 2));
  if (passt.some((p) => !p)) console.error("::warning::Auf mindestens einem Bild passt der Text auch verkleinert nicht ganz.");
}

async function prepare(args) {
  const out = resolve(String(args.out || "story-out"));
  const key = process.env.VU_SOCIAL_ADMIN_KEY;
  if (!key) { console.error("VU_SOCIAL_ADMIN_KEY ist nicht gesetzt (Umgebung, nicht Datei)."); process.exit(3); }
  if (!existsSync(join(out, "story.json")) && existsSync(join(out, "leer.json"))) {
    const leer = JSON.parse(readFileSync(join(out, "leer.json"), "utf8"));
    const antwort = { prepared: false, nothingNew: true, reason: leer.grund };
    console.log(JSON.stringify(antwort, null, 2));
    writeFileSync(join(out, "prepare.json"), JSON.stringify(antwort, null, 2) + "\n");
    return;
  }
  if (!existsSync(join(out, "story.json"))) throw new Error("Zuerst build: " + join(out, "story.json") + " fehlt.");
  const story = JSON.parse(readFileSync(join(out, "story.json"), "utf8"));
  const base = String(process.env.VU_SOCIAL_WORKER_URL || "https://social.visionuniverse.de").replace(/\/+$/, "");
  const body = { contentId: story.contentId, title: story.title,
    frames: story.frames.map((f) => ({ label: f.label, source: f.source || undefined, jpegBase64: readFileSync(join(out, f.file)).toString("base64") })) };
  const res = await fetch(base + "/social/story/prepare", { method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify(body) });
  const antwort = await res.json().catch(() => ({}));
  console.log(JSON.stringify(antwort, null, 2));
  writeFileSync(join(out, "prepare.json"), JSON.stringify(antwort, null, 2) + "\n");
  if (process.env.GITHUB_STEP_SUMMARY && antwort.prepared) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, [
      "## Story wartet auf Freigabe", "",
      "Freigeben: " + antwort.approvalUrl, "",
      ...antwort.imageUrls.map((u, i) => `${i + 1}. ${story.frames[i].label || ""}  \n   ![Bild ${i + 1}](${u})`), ""
    ].join("\n"), { flag: "a" });
  }
  if (!res.ok) process.exit(1);
}

/** Freigabe aus dem Chat: der Owner hat die Bilder gesehen und "freigeben" gesagt.
 *  Kandidat und Abdruck kommen aus der Umgebung (Workflow-Eingaben nur ueber env). */
export function freigabeEingaben(env) {
  const candidateId = String(env.STORY_KANDIDAT || "").trim();
  const contentHash = String(env.STORY_ABDRUCK || "").trim().toLowerCase();
  if (String(env.STORY_BESTAETIGUNG || "").trim() !== "FREIGEBEN") return { fehler: "Zum Freigeben exakt FREIGEBEN eintippen." };
  if (!/^cand_story_[A-Za-z0-9_.-]{1,120}$/.test(candidateId)) return { fehler: "Kandidat fehlt oder ist keine Story (cand_story_...)." };
  if (!/^[a-f0-9]{64}$/.test(contentHash)) return { fehler: "Abdruck fehlt (contentHash aus prepare.json, 64 Hex-Zeichen)." };
  return { candidateId, contentHash };
}

async function approve(args) {
  const out = resolve(String(args.out || "story-out"));
  const key = process.env.VU_SOCIAL_ADMIN_KEY;
  if (!key) { console.error("VU_SOCIAL_ADMIN_KEY ist nicht gesetzt (Umgebung, nicht Datei)."); process.exit(3); }
  const e = freigabeEingaben(process.env);
  if (e.fehler) { console.error(e.fehler); process.exit(2); }
  const base = String(process.env.VU_SOCIAL_WORKER_URL || "https://social.visionuniverse.de").replace(/\/+$/, "");
  const res = await fetch(base + "/social/story/approve", { method: "POST",
    headers: { authorization: "Bearer " + key, "content-type": "application/json" },
    body: JSON.stringify({ candidateId: e.candidateId, contentHash: e.contentHash }) });
  const antwort = await res.json().catch(() => ({}));
  console.log(JSON.stringify(antwort, null, 2));
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "approve.json"), JSON.stringify(antwort, null, 2) + "\n");
  if (process.env.GITHUB_STEP_SUMMARY) {
    writeFileSync(process.env.GITHUB_STEP_SUMMARY, antwort.published
      ? "## Story ist online\n\n" + (antwort.permalink || "") + "\n"
      : "## Story nicht gesendet\n\n" + (antwort.error || antwort.lastError || res.status) + "\n", { flag: "a" });
  }
  if (!antwort.published) process.exit(1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (cmd === "build") return build(args);
  if (cmd === "prepare") return prepare(args);
  if (cmd === "approve") return approve(args);
  console.error("Befehle: build | prepare | approve");
  process.exit(2);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => { console.error(err && err.message ? err.message : err); process.exit(1); });
}
