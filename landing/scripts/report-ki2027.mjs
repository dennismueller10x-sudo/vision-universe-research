// Aktienreport-Spezial „KI-Beben 2027“ (Owner 19.12.2026): eigene Seite unter /report/ki-trends-2027/ mit PDF.
// Inhalt: landing/report-inhalt/ki-2027/body.html (Hauptteil, Stil web/report.css + web/ki-report.css) und start.json
// (Titel, Beschreibung, strukturierte Daten, PDF-Name). Rahmen, Menü und Fuß kommen aus seite() wie beim Magnificent-7-Report.
// Sichtbar für Suchmaschinen mit "oeffentlich": true in start.json.
import {readFileSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {seite, root} from './ratgeber.mjs';

export const KI_PFAD = 'report/ki-trends-2027/index.html';
const KOPF = (pre) => `<link rel="stylesheet" href="${pre}web/report.css"><link rel="stylesheet" href="${pre}web/ki-report.css"><script src="${pre}web/report.js" defer></script><script src="${pre}web/ki-report.js" defer></script>\n`;

export function kiReport(base = root) {
  const dir = resolve(base, 'report-inhalt/ki-2027');
  const start = JSON.parse(readFileSync(resolve(dir, 'start.json'), 'utf8'));
  const body = readFileSync(resolve(dir, 'body.html'), 'utf8');
  const newsHtml = readFileSync(resolve(base, 'news/index.html'), 'utf8');
  const pre = '../../', bild = 'assets/share/report-ki-trends-2027.jpg';
  const html = seite({pfad: KI_PFAD, titel: start.titel, beschreibung: start.beschreibung, ld: start.ld, body, newsHtml, aktiv: 'report', kopf: KOPF(pre),
    bild: existsSync(resolve(base, bild)) ? `https://www.visionuniverse.de/${bild}` : undefined});
  // Hinweis oben auf /report/ (braucht web/ki-report.css im Kopf der Seite).
  // Zwei Wege (Owner 20.12.2026): Report im Web lesen oder PDF laden; daneben bzw. darunter das PDF aufgefächert wie beim Take-Two-Heft (.m3 aus site.css).
  const pdf = (p) => `${p}report/ki-trends-2027/${start.pdf}`, img = (p, n) => `${p}web/img/report/ki-2027/pdf-${n}.jpg`;
  const teaser = (p) => `<section class="full mr7 ki-teaser" aria-labelledby="ki27-h"><div class="mr7-k"><div class="mr7-txt"><span class="mr7-t">Neu · Spezial · Web und PDF</span><b id="ki27-h">KI-Beben 2027: <mark><span style="white-space:nowrap">10-mal</span> schneller.</mark></b><span class="mr7-p">Was Top-Investor Elad Gil für KI 2027 erwartet und was das für deine Aktien heißt: Blasen-Gefahr, Anthropic im Aktien-Check, Agenten-Armeen und Hacker-Alarm. Kostenlos im Web und als PDF mit 19 Seiten.</span><span class="ki-btns"><a class="mr7-btn" href="${p}report/ki-trends-2027/">Report im Web lesen <i aria-hidden="true">→</i></a><a class="mr7-btn ki-btn2" href="${pdf(p)}">PDF laden <i aria-hidden="true">↓</i></a></span></div><a class="ki-fan" href="${pdf(p)}" aria-label="PDF mit 19 Seiten öffnen"><span class="m3 pvm" aria-hidden="true"><span class="pg p1"><img src="${img(p, 's07')}" alt="" loading="lazy"></span><span class="pg p2"><img src="${img(p, 's02')}" alt="" loading="lazy"></span><span class="cv"><img src="${img(p, 'cover')}" alt=""><i class="shine"></i></span></span><span class="pvnow"><small>PDF · 19 Seiten · kostenlos</small><b>KI-Beben 2027</b></span></a></div></section>`;
  return {seiten: [{pfad: KI_PFAD, stand: start.stand, html}], pdf: `report/ki-trends-2027/${start.pdf}`, oeffentlich: start.oeffentlich === true, teaser,
    kopfReport: (p) => `<link rel="stylesheet" href="${p}web/ki-report.css">`};
}
