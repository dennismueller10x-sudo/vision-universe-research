#!/usr/bin/env node
/**
 * Baut das Artefakt der Seite /portfolios/rueckblick/ aus den Wochenkurven des Forschungslaufs `merkmale-breit`
 * (kurven.json, docs/research/backtest2/PROTOKOLL.md §4ae). Rechnet nichts neu.
 *   node scripts/portfolios/rueckblick-export.mjs --kurven kurven.json --out rueckblick-v1.json [--vorschau DATEI.html]
 * state bleibt INTERN; PUBLISHED setzt nur die Owner-Freigabe (öffentliche Renditeaussage). Ergebnis nicht committen, solange INTERN.
 * --vorschau schreibt zusätzlich eine einzelne HTML-Datei mit denselben Seitendateien (nur für den Owner).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
export const RULES = {
  momentum: 'Hält die 20 Aktien, die in den letzten zwölf Monaten am stärksten gestiegen sind. Der jüngste Monat zählt nicht mit.',
  quality: 'Hält die 20 Firmen mit den besten Werten bei Gewinnkraft, Eigenkapital und Zahlungsfluss.',
  value: 'Hält die 20 Aktien, die gemessen an Gewinn, Zahlungsfluss und Buchwert am günstigsten sind.',
  wachstum: 'Hält die 20 Firmen, deren Umsatz über ein und drei Jahre am schnellsten gewachsen ist.',
  ruhig: 'Hält die 20 Aktien, deren Kurs im letzten Jahr am wenigsten geschwankt hat.',
  rueckkauf: 'Hält die 20 Firmen, die im letzten Jahr am meisten eigene Aktien eingezogen haben.',
  'quality-momentum': 'Hält die 20 Aktien, die bei Kursstärke und Firmenqualität zusammen am besten abschneiden.',
  'value-momentum': 'Hält die 20 Aktien, die bei Kursstärke und günstiger Bewertung zusammen am besten abschneiden.',
  multifaktor: 'Hält die 20 Aktien, die bei Kursstärke, Qualität, Bewertung und ruhigem Kurs zusammen am besten abschneiden.',
};
export function build(src) {
  if (src?.schema !== 'backtest2-kurven-1.0.0' || src.smoke) throw new Error('KURVEN_UNGUELTIG');
  const pick = (id) => { const s = src.kurven.find((x) => x.id === id); if (!s) throw new Error('KURVE_FEHLT ' + id); return s; }, spy = pick('spy');
  return {
    schema: 'portfolio-rueckblick-1.0.0', state: 'INTERN', label: 'Forschung, nicht zertifiziert', window: src.window, dataFingerprint: src.dataFingerprint,
    depots: Object.keys(RULES).map((id) => { const s = pick(id); return { id, name: s.name, rule: RULES[id], points: s.points }; }),
    vergleich: { id: 'spy', name: 'S&P 500', points: spy.points },
    regeln: [
      'Jede Regel wählt aus den 1.000 größten US-Firmen, so wie die Liste am jeweiligen Tag aussah.',
      'Später verschwundene Firmen zählen mit, soweit ihre Kurse vorliegen. Ein Teil fehlt vermutlich, die Werte können deshalb zu hoch sein.',
      '20 Aktien mit gleichem Gewicht, einmal im Monat neu, zum nächsten Eröffnungskurs. Handelskosten sind abgezogen, Steuern nicht.',
      'Dividenden sind bei allen Regeln und beim S&P 500 eingerechnet. Die Linien zeigen Wochenwerte.',
      'Firmendaten zählen erst ab dem Tag, an dem sie veröffentlicht waren.',
    ],
    hinweis: 'Rückrechnung ohne echtes Geld. Die Regeln beschreiben eine Methode und sind keine Empfehlung. Frühere und simulierte Ergebnisse sind kein verlässlicher Hinweis auf die Zukunft; Aktien können bis zum Totalverlust fallen.',
  };
}
export function preview(doc) {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'portfolios/rueckblick', f), 'utf8'), json = JSON.stringify(doc).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>\n<html lang="de">\n<head>\n<meta charset="utf-8">\n<title>Rückblick Musterdepots</title>\n<meta name="claude:search" content="Interne Vorschau eines Bereichs mit Verlaufscharts: neun einfache Aktien-Regeln zurückgerechnet gegen den S&amp;P 500. Regel antippen, Zeitraum wählen, Verlauf, Verluste und Jahre vergleichen.">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<style>:root{color-scheme:dark}body{margin:0;background:#000}:root[data-theme=light]{color-scheme:light}:root[data-theme=light] body{background:#fff}\n${read('rueckblick.css')}</style>\n</head>\n<body>\n<main class="rb" id="rb-main" tabindex="-1"></main>\n<script>window.VU_RUECKBLICK_VORSCHAU=${json};</script>\n<script>${read('rueckblick.js')}</script>\n</body>\n</html>\n`;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = {}; for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].slice(2)] = process.argv[i + 1];
  if (!a.kurven || !a.out) throw new Error('--kurven und --out sind Pflicht');
  const doc = build(JSON.parse(fs.readFileSync(a.kurven, 'utf8'))); fs.writeFileSync(a.out, JSON.stringify(doc)); if (a.vorschau) fs.writeFileSync(a.vorschau, preview(doc));
}
