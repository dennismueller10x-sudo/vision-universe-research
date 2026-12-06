/* =========================================================================
   MARKETINGPAKET 12/2026 – Bildposts (Instagram 1080×1350, LinkedIn 1200×1200)
   Stil: Instagram-Karussell des Marktbriefings (products/news/briefing/social.js):
   Lime #c8f531, Schwarz, Weiß, Inter 900, <mark>-Hervorhebung, Pille, Wischen-Kreis.
   Wortwahl beschreibend (docs/legal/WORTWAHL.md). Keine Renditezahlen, außer im
   Ordner freigabe-noetig/ (erscheint erst nach Owner-Freigabe).
   Aufruf: node brand-media/marketing-2026-12/build.mjs
   ========================================================================= */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

function playwright() {
  const require = createRequire(import.meta.url);
  try { return require("playwright"); } catch { /* global */ }
  const g = execSync("npm root -g").toString().trim();
  return createRequire(path.join(g, "x.js"))("playwright");
}
const { chromium } = playwright();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const u = (p) => pathToFileURL(path.join(ROOT, p)).href;
const FONT = u("assets/fonts/inter-latin.woff2");
const LOGO = u("docs/design/redesign-2027/img/vu-logo.png");
const ICONS = fs.readFileSync(path.join(ROOT, "assets/product-icons.svg"), "utf8").replace(/<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">');
const SCR = { kurs: u("insights/img/app/amzn-kurs-2026-12-03.jpg"), analyse: u("insights/img/app/amzn-analyse-2026-12-03.jpg"), geschaeft: u("insights/img/app/amzn-geschaeft-2026-12-03.jpg") };
const REPORT = u("insights/reports/take-two-gta-6/cover.jpg");

const CSS = `
@font-face{font-family:Inter;src:url(${FONT}) format("woff2");font-weight:100 900;font-display:block}
*{box-sizing:border-box}body{margin:0;font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}
.s{width:1080px;height:1350px;position:relative;overflow:hidden;padding:90px 84px;display:flex;flex-direction:column}
.s.li{width:1200px;height:1200px;padding:84px 84px}
.l{background:#c8f531;color:#000}.w{background:#fff;color:#000}.k{background:#000;color:#fff}
.top{display:flex;justify-content:space-between;align-items:center;font-size:24px;font-weight:900;letter-spacing:.14em}.top span{opacity:.55;font-weight:800}
.top img{height:26px}.k .top img{filter:invert(1)}
h1{font-size:112px;line-height:1.16;letter-spacing:-.055em;margin:0;font-weight:900}
h2{font-size:80px;line-height:1.12;letter-spacing:-.05em;margin:0 0 26px;font-weight:900}
.li h1{font-size:104px}.li h2{font-size:76px}.li .rows{gap:22px}.li .chip{font-size:31px;padding:14px 26px}.li .chips{gap:14px;margin-top:26px}.li .card{padding:26px 32px}.li .step i{font-size:96px}.li .step{grid-template-columns:130px 1fr}.li .tile{font-size:36px}
mark{background:#000;color:#c8f531;padding:.02em .14em .06em;border-radius:.12em;line-height:1;display:inline;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.k mark{background:#c8f531;color:#000}.w mark{background:#c8f531;color:#000}
.say{font-size:36px;line-height:1.3;font-weight:600;opacity:.8;margin:0}
.kick{display:inline-flex;align-self:flex-start;background:#000;color:#fff;border-radius:999px;padding:10px 22px;font-size:24px;font-weight:800;margin-bottom:34px}
.k .kick{background:#c8f531;color:#000}
.swipe{margin-top:auto;display:flex;align-items:center;gap:18px;font-size:32px;font-weight:900}
.swipe b{width:84px;height:84px;border-radius:50%;background:#000;display:grid;place-items:center}
.swipe svg{width:40px;height:40px;stroke:#c8f531;fill:none;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
.cta{margin-top:auto;display:grid;gap:22px}
.url{font-size:46px;font-weight:900;background:#c8f531;color:#000;border-radius:24px;padding:26px 30px}
.l .url{background:#000;color:#c8f531}
.sub{font-size:28px;font-weight:800;opacity:.7}
.phone{border-radius:40px;box-shadow:0 0 0 3px #333;display:block}
.phone.on{box-shadow:0 30px 60px -20px rgba(200,245,49,.35),0 0 0 3px #c8f531}
.rows{display:grid;gap:34px;margin-top:40px}
.row{display:grid;grid-template-columns:1fr 380px;align-items:center;gap:26px;font-size:44px;font-weight:800;letter-spacing:-.02em}
.bar{height:28px;border-radius:999px;background:#262626;position:relative}.bar i{position:absolute;inset:0 auto 0 0;border-radius:999px;background:#c8f531}
.w .bar{background:#e9e9e9}.w .bar i{background:#000}
.chips{display:flex;flex-wrap:wrap;gap:18px;margin-top:40px}
.chip{border-radius:999px;padding:20px 34px;font-size:38px;font-weight:800;background:#151515;color:#fff}
.l .chip{background:#000;color:#fff}.w .chip{background:#f4f4f4;color:#000}.chip.on{background:#c8f531;color:#000}.l .chip.on{background:#fff}
.vd{display:inline-flex;align-items:center;gap:14px;border-radius:999px;padding:20px 34px;font-weight:900;font-size:40px}
.vd.s1{background:#c8f531;color:#000}.vd.s2{background:#e9e9e9;color:#000}.vd.s3{background:#000;color:#fff}
.k .vd.s3{background:#fff;color:#000}.k .vd.s2{background:#262626;color:#fff}
.tri{width:0;height:0;border-left:11px solid transparent;border-right:11px solid transparent;border-bottom:18px solid currentColor}.tri.d{transform:rotate(180deg)}
.dia{width:16px;height:16px;background:currentColor;transform:rotate(45deg)}
.card{background:#151515;border-radius:28px;padding:34px 38px}.w .card{background:#f4f4f4}.l .card{background:rgba(0,0,0,.08)}
.card b{display:block;font-size:44px;font-weight:900;letter-spacing:-.02em}.card span{display:block;font-size:32px;font-weight:600;opacity:.72;margin-top:6px;line-height:1.3}
.g2{display:grid;grid-template-columns:1fr 1fr;gap:20px}
.big{font-size:230px;font-weight:900;letter-spacing:-.07em;line-height:.85}
.hud{width:96px;height:96px;border-radius:26px;background:#0e1013;color:#c8f531;display:grid;place-items:center}.hud svg{width:56px;height:56px}
.l .hud{background:#000}.hud.on{background:#c8f531;color:#000}
.tile{display:flex;align-items:center;gap:22px;font-size:40px;font-weight:900;letter-spacing:-.02em}
.tile small{display:block;font-size:27px;font-weight:600;opacity:.65;letter-spacing:0;margin-top:2px}
.scale{display:grid;grid-template-columns:25fr 20fr 30fr 15fr 10fr;gap:6px;margin-top:40px}
.scale div{height:110px;border-radius:14px;background:#e9e9e9}.scale div:nth-child(4){background:#000}.scale div:nth-child(5){background:#c8f531;box-shadow:inset 0 0 0 4px #000}
.scl{display:grid;grid-template-columns:25fr 20fr 30fr 15fr 10fr;gap:6px;margin-top:14px;font-size:24px;line-height:1.15;font-weight:800}
.li2{display:grid;gap:26px;margin-top:30px;font-size:42px;letter-spacing:-.02em;font-weight:800;line-height:1.25}
.li2 div{display:grid;grid-template-columns:52px 1fr;gap:22px;align-items:start}
.ok,.no{width:52px;height:52px;border-radius:50%;display:grid;place-items:center;margin-top:1px}
.ok{background:#c8f531}.no{background:#fff}.l .ok{background:#000}.w .no{background:#000}
.ok svg,.no svg{width:24px;height:24px;fill:none;stroke:#000;stroke-width:3.4;stroke-linecap:round;stroke-linejoin:round}.l .ok svg,.w .no svg{stroke:#c8f531}.w .no svg{stroke:#fff}
.step{display:grid;grid-template-columns:150px 1fr;gap:26px;align-items:center}
.step i{font-style:normal;font-size:112px;font-weight:900;letter-spacing:-.06em;color:#c8f531}.l .step i,.w .step i{color:#000}
.fine{font-size:22px;line-height:1.4;font-weight:600;opacity:.75}
.sent{font-size:66px;line-height:1.5;font-weight:900;letter-spacing:-.03em;margin-top:30px}
.sent em{font-style:normal;background:#c8f531;color:#000;border-radius:16px;padding:2px 16px;box-decoration-break:clone;-webkit-box-decoration-break:clone}
`;
const AR = '<svg viewBox="0 0 24 24"><path d="M4 12h16M13 5l7 7-7 7"/></svg>';
const OK = '<span class="ok"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>';
const NO = '<span class="no"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span>';
const ic = (id, on) => `<span class="hud${on ? " on" : ""}"><svg viewBox="0 0 24 24"><use href="#${id}"/></svg></span>`;
const swipe = `<div class="swipe"><b>${AR}</b>Wischen</div>`;
const cta = (t) => `<div class="cta"><div class="url">visionuniverse.de</div><div class="sub">${t || "Kostenlos starten. App bald verfügbar."}</div></div>`;
const rows = (a) => `<div class="rows">${a.map(([n, v]) => `<div class="row"><span>${n}</span><span class="bar"><i style="width:${v}%"></i></span></div>`).join("")}</div>`;
const chips = (a, on = []) => `<div class="chips">${a.map((x) => `<span class="chip${on.includes(x) ? " on" : ""}">${x}</span>`).join("")}</div>`;
const list = (a, m) => `<div class="li2">${a.map((x) => `<div>${m}<span>${x}</span></div>`).join("")}</div>`;
const fan = (h = 520) => { const c = Math.round(h * 0.46), d = Math.round(c * 0.9), o = Math.round(540 - c / 2 - 84 - d * 0.82);
  return `<div style="position:relative;height:${h}px;margin-top:30px">
<img class="phone" src="${SCR.geschaeft}" style="position:absolute;left:${o}px;top:${Math.round(h * 0.1)}px;width:${d}px;transform:rotate(-8deg)">
<img class="phone" src="${SCR.analyse}" style="position:absolute;right:${o}px;top:${Math.round(h * 0.1)}px;width:${d}px;transform:rotate(8deg)">
<img class="phone on" src="${SCR.kurs}" style="position:absolute;left:50%;margin-left:-${Math.round(c / 2)}px;top:0;width:${c}px;z-index:2"></div>`; };

const FAKTOREN = [["Momentum", 86], ["Profitabilität", 92], ["Qualität", 71], ["Wachstum", 64], ["Bewertung", 28], ["Risiko", 55], ["Analysten-Revisionen", 60]];
const METHODEN = ["Turtle S1", "Turtle S2", "Darvas", "Weinstein Investor", "Weinstein Trader", "Minervini SEPA", "Minervini Power Play", "Kullamägi Breakout", "Episodic Pivot", "Parabolic Short", "Pocket Pivot", "Buyable Gap-Up", "Holy Grail"];
const WELTEN = [["discover", "Discover", "Was die Börse bewegt"], ["fundamental", "Fundamental", "Das Geschäft in Zahlen"], ["technical", "Technical", "Der Chart in Worten"], ["quant", "Quant", "Sieben Faktoren im Vergleich"], ["supertrader", "Supertrader", "13 Methoden als Regeln"], ["screener", "Screener", "Filtern in einem Satz"], ["hedgefonds", "Hedgefonds", "Was Fonds gemeldet haben"], ["elliott", "Elliott", "Wellen im Chart"], ["vorsorge", "Vorsorge", "ETFs und Sparplan"], ["insights", "Insights", "Zwei Artikel am Tag"]];
const scale = `<div class="scale"><div></div><div></div><div></div><div></div><div></div></div><div class="scl"><span>Sehr schwach</span><span>Schwach</span><span>Mittel</span><span>Stark</span><span>Sehr stark</span></div>`;

/* ---- Sätze: {dir, name, slides:[{bg,label,html}]} ---- */
const SETS = [
  { dir: "instagram", name: "ig-a-was-ist-vision-universe", slides: [
    { bg: "l", html: `<div style="margin-top:120px"><h1>Aktien verstehen. In klaren <mark>Worten.</mark></h1><p class="say" style="margin-top:44px;font-size:44px;font-weight:800">Was Vision Universe kann. 4 Dinge in Folien.</p></div>${swipe}` },
    { bg: "k", label: "EINE AKTIE", html: `<div style="margin-top:60px"><span class="kick">Alles auf einer Seite</span><h2>Eine Aktie. <mark>Jede Perspektive.</mark></h2><p class="say">Geschäft, Chart, Quant, Supertrader und Fonds. Nebeneinander statt in fünf Apps.</p></div>${fan(720)}` },
    { bg: "w", label: "KLARE WORTE", html: `<div style="margin-top:60px"><span class="kick">Für jede Zahl eine Erklärung</span><h2>Ein Urteil in <mark>einem Wort.</mark></h2><p class="say">Jede Perspektive endet mit einer Einordnung, die man ohne Finanzstudium liest.</p></div>
      <div style="display:grid;gap:60px;margin-top:90px">
      <div class="tile" style="justify-content:space-between"><span>Geschäft<small>Umsatz, Gewinn, Cashflow</small></span><span class="vd s1"><i class="tri"></i>Sehr stark</span></div>
      <div class="tile" style="justify-content:space-between"><span>Eigenschaften<small>Quant-Profil im Vergleich</small></span><span class="vd s2"><i class="dia"></i>Gemischt</span></div>
      <div class="tile" style="justify-content:space-between"><span>Chart<small>Trend und Muster</small></span><span class="vd s3"><i class="tri d"></i>Abwärtstrend</span></div></div>
      <p class="say" style="margin-top:auto;font-size:30px">Beispielhafte Darstellung der drei Stufen.</p>` },
    { bg: "k", label: "QUANT", html: `<div style="margin-top:60px"><span class="kick">Quant</span><h2>Sieben Faktoren. <mark>Ein Profil.</mark></h2><p class="say">Jede Aktie im Vergleich zu allen anderen. Nach festen, veröffentlichten Regeln.</p></div>${rows(FAKTOREN)}<p class="say" style="margin-top:auto;font-size:28px">Beispielprofil zur Erklärung.</p>` },
    { bg: "l", label: "SUPERTRADER", html: `<div style="margin-top:60px"><span class="kick">Supertrader</span><h2>13 Methoden berühmter Trader. Als <mark>feste Regeln.</mark></h2><p class="say">Jeden Tag geprüft. Ohne echtes Geld.</p></div>${chips(METHODEN)}` },
    { bg: "k", label: "VISION UNIVERSE", html: `<div style="margin-top:60px"><h2>Ein Konto für <mark>alle Welten.</mark></h2><p class="say">Free kostet 0 €. Ohne Zahlungsdaten.</p></div>${fan(480)}${cta()}` },
  ] },
  { dir: "instagram", name: "ig-b-quant-score-lesen", slides: [
    { bg: "l", html: `<div style="margin-top:120px"><h1>Ein Score sagt nicht, welche Aktie <mark>steigt.</mark></h1><p class="say" style="margin-top:44px;font-size:44px;font-weight:800">Was er wirklich zeigt. In 4 Folien.</p></div>${swipe}` },
    { bg: "k", label: "QUANT · 1", html: `<div style="margin-top:60px"><span class="kick">Woraus er besteht</span><h2>Sieben Faktoren, <mark>ein Vergleich.</mark></h2></div>${rows(FAKTOREN)}<p class="say" style="margin-top:auto;font-size:30px">Jeder Faktor ist ein Rang unter allen bewerteten Aktien. Beispielprofil.</p>` },
    { bg: "w", label: "QUANT · 2", html: `<div style="margin-top:60px"><span class="kick">So liest du eine Zahl</span><h2>Fünf Stufen statt <mark>Bauchgefühl.</mark></h2><p class="say">Die Stufe sagt, wie viele Aktien schwächer abschneiden.</p></div>${scale}
      <div class="card" style="margin-top:80px;padding:50px"><b>„Sehr stark“ heißt:</b><span>besser als 90 % der bewerteten Aktien bei dieser Eigenschaft. Nicht mehr und nicht weniger.</span></div>` },
    { bg: "k", label: "QUANT · 3", html: `<div style="margin-top:50px"><h2>Was der Score <mark>kann.</mark></h2></div>${list(["Stärken und Schwächen im Vergleich zeigen", "Tausende Aktien nach denselben Regeln ordnen", "Melden, wenn sich eine Stufe ändert"], OK)}
      <h2 style="margin-top:90px">Und was <mark>nicht.</mark></h2>${list(["Kurse vorhersagen", "Dir eine Entscheidung abnehmen"], NO)}` },
    { bg: "l", label: "QUANT · 4", html: `<div style="margin-top:60px"><span class="kick">Modellpflege</span><h2>Gewichte folgen Belegen, nicht <mark>Moden.</mark></h2></div>
      <div style="display:grid;gap:50px;margin-top:40px">
      <div class="step"><i>2×</i><span class="say" style="opacity:1;font-weight:800">im Jahr wird nach fester Regel geprüft: Ende Juni und Ende Dezember.</span></div>
      <div class="step"><i>2</i><span class="say" style="opacity:1;font-weight:800">Prüfungen in Folge mit demselben Befund braucht jede Änderung.</span></div>
      <div class="step"><i>5</i><span class="say" style="opacity:1;font-weight:800">Prozentpunkte je Faktor sind das Maximum pro Prüfung.</span></div></div>${cta("Jede Version mit Nummer, Datum und Begründung.")}` },
  ] },
  { dir: "instagram", name: "ig-c-supertrader-erklaert", slides: [
    { bg: "l", html: `<div style="margin-top:120px"><h1>Was würde Darvas heute <mark>prüfen?</mark></h1><p class="say" style="margin-top:44px;font-size:44px;font-weight:800">13 Trader-Methoden als feste Regeln. So funktioniert Supertrader.</p></div>${swipe}` },
    { bg: "k", label: "SUPERTRADER · 1", html: `<div style="margin-top:60px"><span class="kick">Jeden Handelstag</span><h2>Drei Stufen. <mark>Ein Trichter.</mark></h2></div>
      <div style="display:grid;gap:30px;margin-top:40px">
      <div class="card" style="width:100%"><b>1 · Muster erkannt</b><span>Der Chart sieht aus wie das Muster der Methode.</span></div>
      <div class="card" style="width:82%"><b>2 · Regel erfüllt</b><span>Alle prüfbaren Regeln der Methode stimmen.</span></div>
      <div class="card" style="width:64%;background:#c8f531;color:#000"><b>3 · Plan fertig</b><span>Zone und Ungültig-Marke laut Methode stehen fest.</span></div></div>
      <p class="say" style="margin-top:auto;font-size:30px">Keine Order, kein Broker. Du siehst nur, was die Regel ergibt.</p>` },
    { bg: "w", label: "SUPERTRADER · 2", html: `<div style="margin-top:60px"><span class="kick">Die Methoden</span><h2>Von den Turtles bis <mark>Minervini.</mark></h2><p class="say">Jede Methode aus der Originalquelle nachgebaut. Die Quelle steht dabei.</p></div>${chips(METHODEN, ["Darvas"])}` },
    { bg: "k", label: "SUPERTRADER · 3", html: `<div style="margin-top:60px"><span class="kick">Forschung, nicht zertifiziert</span><h2 style="margin-top:60px">Regeln statt <mark>Tipps.</mark></h2>${list(["Rechenmodell ohne echtes Geld", "Für alle Nutzer dasselbe Ergebnis", "Keine Kauf- oder Verkaufsempfehlung"], OK)}</div>${cta()}` },
  ] },
  { dir: "instagram", name: "ig-d-discover", slides: [{ bg: "k", label: "DISCOVER", html: `<div style="margin-top:50px"><span class="kick">Discover</span><h2>Swipen statt <mark>suchen.</mark></h2><p class="say">54 Themen von KI bis Raumfahrt. Jeden Tag neu sortiert.</p></div>${fan(540)}${cta()}` }] },
  { dir: "instagram", name: "ig-e-screener", slides: [{ bg: "w", label: "SCREENER", html: `<div style="margin-top:50px"><span class="kick">Screener</span><h2>171 Filter. Ein <mark>Satz.</mark></h2><p class="say">Du baust keinen Filterkatalog. Du füllst Lücken.</p></div>
      <div class="sent">Zeig mir Aktien mit <em>Umsatzwachstum über 20 %</em>, <em>positivem Cashflow</em> und <em>Kurs über der 200‑Tage‑Linie</em>.</div>${cta("171 Felder in 11 Gruppen. Alle US-Aktien im Produkt.")}` }] },
  { dir: "instagram", name: "ig-f-technical", slides: [{ bg: "k", label: "TECHNICAL", html: `<div style="margin-top:50px"><span class="kick">Technical</span><h2>Was zeigt der <mark>Chart?</mark></h2></div>
      <div class="g2" style="margin-top:10px"><div class="card"><div class="big" style="font-size:190px;color:#c8f531">78</div><span>Indikatoren</span></div><div class="card"><div class="big" style="font-size:190px;color:#c8f531">58</div><span>Kerzenmuster</span></div><div class="card"><div class="big" style="font-size:190px;color:#c8f531">24</div><span>Formationen</span></div><div class="card" style="background:#c8f531;color:#000"><b style="font-size:46px;line-height:1.1">Und das Ergebnis in Worten.</b><span>Feste Regeln lesen jeden Tag die Charts aller US-Aktien.</span></div></div>${cta("Dazu: Chart lesen in 32 Lektionen.")}` }] },
  { dir: "instagram", name: "ig-g-insights", slides: [{ bg: "l", label: "INSIGHTS", html: `<div style="margin-top:50px"><span class="kick">Insights</span><h2>Zwei Artikel am Tag. Auch am <mark>Wochenende.</mark></h2><p class="say">Was die Börse bewegt. Und was die Daten dazu sagen.</p></div>
      <div style="display:grid;gap:20px;margin-top:30px"><div class="card" style="padding:26px 34px"><b>6 Uhr</b><span>Der große Wert des Tages</span></div><div class="card" style="padding:26px 34px"><b>12 Uhr</b><span>Nebenwert oder Zukunftsthema</span></div><div class="card" style="padding:26px 34px"><b>Frei lesbar</b><span>Ohne Konto, ohne Bezahlschranke</span></div></div>${cta("visionuniverse.de · Insights")}` }] },
  { dir: "instagram", name: "ig-h-aktienreport", slides: [{ bg: "k", label: "AKTIENREPORT", html: `<div style="display:grid;grid-template-columns:430px 1fr;gap:44px;margin-top:60px;align-items:center"><img src="${REPORT}" style="width:430px;border-radius:18px;box-shadow:0 30px 60px -20px rgba(200,245,49,.35),0 0 0 3px #c8f531">
      <div><span class="kick">Aktienreport</span><h2 style="font-size:72px">Eine Aktie. 20 <mark>Seiten.</mark></h2></div></div>
      ${list(["Geschäft, Zahlen und Chart in einem Heft", "Bulle und Bär nebeneinander", "Kein Kursziel"], OK)}${cta("Als PDF zum Blättern.")}` }] },
  { dir: "instagram", name: "ig-i-haltung", slides: [{ bg: "l", label: "HALTUNG", html: `<div style="margin-top:110px"><h1>Keine Tipps. Keine Kursziele. Nur <mark>Daten.</mark></h1><p class="say" style="margin-top:44px;font-size:42px;font-weight:800">Vision Universe ist Analyse-Software. Die Ergebnisse entstehen nach beschriebenen Regeln und sind für alle gleich.</p></div>${cta()}` }] },

  /* ---------------- LinkedIn 1200×1200 ---------------- */
  { dir: "linkedin", name: "li-1-analyse-software", li: 1, slides: [{ bg: "k", html: `<div style="margin-top:90px"><span class="kick">Was wir sind</span><h1>Analyse-Software statt <mark>Börsentipps.</mark></h1><p class="say" style="margin-top:40px;font-size:40px">Vision Universe rechnet für US-Aktien täglich dieselben Regeln. Jede Zahl bekommt eine Erklärung, jedes Ergebnis einen Datenstand.</p></div>${cta("Keine Anlageberatung. Keine Empfehlung. Kein Kursziel.")}` }] },
  { dir: "linkedin", name: "li-2-eine-aktie-jede-perspektive", li: 1, slides: [{ bg: "w", html: `<div style="display:grid;grid-template-columns:1fr 430px;gap:40px;margin-top:50px;flex:1"><div><span class="kick">Produkt</span><h2>Eine Aktie. Jede <mark>Perspektive.</mark></h2>
      <div style="display:grid;gap:24px;margin-top:40px">${[["fundamental", "Fundamental", "Umsatz, Gewinn, Cashflow"], ["technical", "Technical", "Trend und Muster in Worten"], ["quant", "Quant", "Sieben Faktoren im Vergleich"], ["supertrader", "Supertrader", "13 Methoden als Regeln"], ["hedgefonds", "Hedgefonds", "Meldungen großer Fonds (13F)"]].map(([i, n, t]) => `<div class="tile">${ic(i)}<span>${n}<small>${t}</small></span></div>`).join("")}</div></div>
      <div style="position:relative"><img class="phone" src="${SCR.analyse}" style="width:400px;position:absolute;top:0;right:0;box-shadow:0 0 0 3px #000,0 30px 60px -20px rgba(0,0,0,.4)"></div></div>` }] },
  { dir: "linkedin", name: "li-3-datenquellen", li: 1, slides: [{ bg: "l", html: `<div style="margin-top:60px"><span class="kick">Daten</span><h2>Echte Daten aus <mark>Pflichtberichten.</mark></h2><p class="say">Jede Kennzahl lässt sich auf eine Quelle zurückführen.</p></div>
      <div class="g2" style="margin-top:20px">${[["SEC EDGAR", "Geschäftszahlen, 13F"], ["Tiingo", "Schlusskurse, Splits, Dividenden"], ["FRED · EZB", "Zinsen und Konjunktur"], ["ESMA · GLEIF", "Fonds und Stammdaten"]].map(([a, b]) => `<div class="card"><b>${a}</b><span>${b}</span></div>`).join("")}</div>${cta("Aktualisiert an jedem Handelstag.")}` }] },
  { dir: "linkedin", name: "li-4-modellpflege", li: 1, slides: [{ bg: "k", html: `<div style="margin-top:50px"><span class="kick">Quant-Score · Modellpflege</span><h2>Gewichte folgen Belegen, nicht <mark>Moden.</mark></h2></div>
      <div style="display:grid;gap:26px;margin-top:20px">
      <div class="step"><i>7</i><span class="say" style="opacity:1;font-weight:800">Faktoren: Momentum, Profitabilität, Qualität, Wachstum, Bewertung, Risiko, Analysten-Revisionen.</span></div>
      <div class="step"><i>2×</i><span class="say" style="opacity:1;font-weight:800">im Jahr Prüfung nach fester Regel. Ein schwaches Jahr ändert nichts.</span></div>
      <div class="step"><i>5</i><span class="say" style="opacity:1;font-weight:800">Prozentpunkte je Faktor höchstens, und nur nach zwei Prüfungen mit demselben Befund.</span></div></div>
      <p class="say" style="margin-top:auto;font-size:30px">Eine Einordnung im Vergleich zu anderen Aktien. Keine Empfehlung, keine Prognose.</p>` }] },
  { dir: "linkedin", name: "li-5-supertrader", li: 1, slides: [{ bg: "w", html: `<div style="margin-top:50px"><span class="kick">Supertrader</span><h2>13 Trader-Methoden, als <mark>Regeln</mark> nachgebaut.</h2><p class="say">Täglich über alle US-Aktien geprüft. Rechenmodell ohne echtes Geld. Forschung, nicht zertifiziert.</p></div>${chips(METHODEN)}${cta("Keine Order, kein Broker. Für alle dasselbe Ergebnis.")}` }] },
  { dir: "linkedin", name: "li-6-alle-welten", li: 1, slides: [{ bg: "k", html: `<div style="margin-top:40px"><h2>Alle Welten. <mark>Ein Konto.</mark></h2></div>
      <div class="g2" style="gap:26px 40px;margin-top:10px">${WELTEN.map(([i, n, t], k) => `<div class="tile">${ic(i, k === 3)}<span>${n}<small>${t}</small></span></div>`).join("")}</div>${cta("Free kostet 0 €. Ohne Zahlungsdaten.")}` }] },

  /* ---------------- Erst nach Owner-Freigabe (Renditeaussage) ---------------- */
  { dir: "freigabe-noetig", name: "li-f1-score-stufen-rueckrechnung", li: 1, slides: [{ bg: "w", html: `<div style="margin-top:30px"><span class="kick">Forschung, nicht zertifiziert</span><h2 style="font-size:60px">Was der Quant-Score in der Rückrechnung <mark>getrennt hat.</mark></h2></div>
      <div class="g2" style="margin-top:4px"><div class="card"><div class="big" style="font-size:130px">4,9 %</div><span>p. a. · Score 0–20</span></div><div class="card" style="background:#c8f531"><div class="big" style="font-size:130px">15,8 %</div><span>p. a. · Score 80–100</span></div></div>
      <p class="fine" style="margin-top:22px;opacity:1;font-weight:700;font-size:25px">1.000 größte US-Aktien, 01/2017 bis 09/2026, gleich gewichtet, monatlich neu, vor Kosten; Näherung des Scores ohne Analysten-Revisionen.</p>
      <p class="fine" style="margin-top:14px;font-size:25px;opacity:1">Nach Kosten lag die oberste Gruppe bei 15,2 % p. a., der S&amp;P 500 (SPY) bei 15,0 %; der Vorsprung ist statistisch nicht gesichert. Die Gewichte wurden im November 2026 auf diesen Jahren festgelegt. Rückrechnung, keine Prognose, keine Empfehlung. Frühere und simulierte Wertentwicklungen sind kein verlässlicher Indikator für künftige Ergebnisse.</p>` }] },
];

const outRoot = path.join(HERE, "posts");
const browser = await chromium.launch();
let n = 0;
for (const set of SETS) {
  const W = set.li ? 1200 : 1080, H = set.li ? 1200 : 1350, N = set.slides.length;
  const html = `<!doctype html><meta charset=utf-8><style>${CSS}</style>${ICONS}` + set.slides.map((s, i) =>
    `<section class="s ${s.bg}${set.li ? " li" : ""}"><div class="top">${s.label ? s.label : `<img src="${LOGO}">`}${s.label ? "" : ""}<span>${N > 1 ? `${i + 1}/${N}` : (s.label ? `<img src="${LOGO}" style="opacity:1">` : "")}</span></div>${s.html}</section>`).join("\n");
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const tmp = path.join(HERE, ".tmp.html"); fs.writeFileSync(tmp, html);
  await page.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
  const bad = await page.evaluate(() => [...document.images].filter((i) => !i.naturalWidth).length);
  if (bad) throw new Error(bad + " Bilder nicht geladen");
  await page.evaluate(() => document.fonts.ready);
  const ok = await page.evaluate(() => document.fonts.check('900 40px Inter'));
  if (!ok) throw new Error("Inter nicht geladen");
  const over = await page.evaluate(() => [...document.querySelectorAll("section.s")].map((s, i) => [i + 1, s.scrollHeight - s.clientHeight, s.scrollWidth - s.clientWidth]).filter((x) => x[1] > 0 || x[2] > 0));
  if (over.length) console.warn("ÜBERLAUF", set.name, JSON.stringify(over));
  const dir = path.join(outRoot, set.dir); fs.mkdirSync(dir, { recursive: true });
  const secs = await page.$$("section.s");
  for (let i = 0; i < secs.length; i++) { await secs[i].screenshot({ path: path.join(dir, N > 1 ? `${set.name}-${i + 1}.png` : `${set.name}.png`) }); n++; }
  await page.close();
}
await browser.close();
fs.rmSync(path.join(HERE, ".tmp.html"), { force: true });
console.log(n + " Bilder");
