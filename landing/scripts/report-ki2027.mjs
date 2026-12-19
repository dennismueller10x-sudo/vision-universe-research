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
  const teaser = (p) => `<section class="full mr7 ki-teaser" aria-labelledby="ki27-h"><a class="mr7-k" href="${p}report/ki-trends-2027/"><span class="mr7-txt"><span class="mr7-t">Neu · Spezial · Web und PDF</span><b id="ki27-h">KI-Beben 2027: <mark><span style="white-space:nowrap">10-mal</span> schneller.</mark></b><span class="mr7-p">Was Top-Investor Elad Gil für KI 2027 erwartet und was das für deine Aktien heißt: Blasen-Gefahr, Anthropic im Aktien-Check, Agenten-Armeen und Hacker-Alarm. Kostenlos im Web und als PDF mit 18 Seiten.</span><span class="mr7-btn">Zum Report <i aria-hidden="true">→</i></span></span><span class="ki-teaser-bild"><img src="${p}web/img/report/ki-2027/explosion.jpg" alt="" width="1800" height="1029" loading="lazy"></span></a></section>`;
  return {seiten: [{pfad: KI_PFAD, stand: start.stand, html}], pdf: `report/ki-trends-2027/${start.pdf}`, oeffentlich: start.oeffentlich === true, teaser,
    kopfReport: (p) => `<link rel="stylesheet" href="${p}web/ki-report.css">`};
}
