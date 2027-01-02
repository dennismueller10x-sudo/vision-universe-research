#!/usr/bin/env node
/**
 * Baut das Artefakt der Seite /portfolios/rueckblick/ aus dem Forschungslauf `merkmale-strategien` (strategien.json und
 * strategie-kurven.json, docs/research/backtest2/PROTOKOLL.md §4af). Rechnet keine Strategie neu; die Vergleichslinien
 * (S&P 500 und Nasdaq-100 mit Dividenden) kommen aus vorsorge/data/series.
 *   node scripts/portfolios/rueckblick-export.mjs --lauf VERZEICHNIS --out rueckblick-v1.json [--depot momentum-depot.json] [--etf etf-kurven.json] [--vorschau DATEI.html]
 * --depot: Stand der laufenden Depots (§4ag): heutige Aktien und Rendite seit Start je Strategie. --etf: Ergebnis von rotation.mjs, fünfte Welt „ETFs“.
 * state bleibt INTERN; PUBLISHED setzt nur die Owner-Freigabe (öffentliche Renditeaussage). Ergebnis nicht committen, solange INTERN.
 * --vorschau schreibt zusätzlich eine einzelne HTML-Datei mit denselben Seitendateien (nur für den Owner).
 */
import fs from 'node:fs';
import path from 'node:path';
import { CATALOG } from '../research/backtest2/strategien.mjs';
import { loadBenchmarks } from '../research/backtest2/data.mjs';
import { valueAt } from '../research/backtest2/search.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
/** Ein Satz je Strategie, Form „Hält die Aktien, …“. */
export const RULES = {
  momentum: 'in den letzten zwölf Monaten am stärksten gestiegen sind. Der jüngste Monat zählt nicht mit', momentum9: 'in den letzten neun Monaten am stärksten gestiegen sind. Der jüngste Monat zählt nicht mit', momentum6: 'in den letzten sechs Monaten am stärksten gestiegen sind. Der jüngste Monat zählt nicht mit',
  'momentum-mix': 'über sechs, neun und zwölf Monate zusammen am stärksten gestiegen sind', 'momentum-risiko': 'gemessen an ihrer Schwankung am stärksten gestiegen sind', 'momentum-rest': 'am stärksten gestiegen sind, wenn man den Anteil des Gesamtmarkts herausrechnet', 'momentum-frueh': 'vor sieben bis zwölf Monaten am stärksten gestiegen sind',
  hoch52: 'am nächsten an ihrem höchsten Kurs der letzten 52 Wochen stehen', trendguete: 'in den letzten 90 Tagen am gleichmäßigsten und steilsten gestiegen sind', stetig: 'im letzten Jahr an den meisten Tagen gestiegen sind', 'momentum-stetig': 'zu den stärksten zehn Prozent gehören und dabei am stetigsten gestiegen sind',
  'momentum-trend': 'am stärksten gestiegen sind, aber nur solange der S&P 500 über seiner 200-Tage-Linie liegt. Sonst liegt das Geld bar', 'momentum-quartal': 'am stärksten gestiegen sind, neu gewählt nur alle drei Monate', 'momentum-halbjahr': 'am stärksten gestiegen sind, neu gewählt nur alle sechs Monate', 'momentum-ruhig': 'am stärksten gestiegen sind, ohne die Titel mit den wildesten Ausschlägen',
  branchen: 'in den stärksten Branchen am meisten gestiegen sind', 'in-branche': 'ihre eigene Branche am deutlichsten übertroffen haben', 'branche-aktie': 'selbst stark sind und aus einer starken Branche kommen',
  umkehr1m: 'im letzten Monat am meisten verloren haben', umkehr3j: 'in den drei Jahren davor am schlechtesten liefen', 'quality-dip': 'zu den besten Firmen gehören und zuletzt am meisten gefallen sind', 'trend-dip': 'im Jahresverlauf stark sind und im letzten Monat am meisten nachgegeben haben', saison: 'im jeweiligen Kalendermonat früher am besten liefen',
  quality: 'bei Gewinnkraft, Eigenkapital und Zahlungsfluss die besten Werte haben', gpa: 'den höchsten Bruttogewinn je Bilanzsumme erzielen', roic: 'auf das eingesetzte Kapital am meisten verdienen', piotroski: 'die meisten der neun Bilanztests nach Piotroski bestehen', 'stetige-gewinne': 'über Jahre die gleichmäßigsten Gewinne erzielen', margen: 'ihre Gewinnspannen am stärksten verbessert haben', cash: 'Gewinne am besten mit echtem Zahlungsfluss unterlegen', burggraben: 'hohe Margen, hohe Kapitalrendite und stetige Gewinne verbinden',
  value: 'gemessen an Gewinn, Zahlungsfluss und Buchwert am günstigsten sind', 'ev-ebit': 'gemessen am Betriebsgewinn am günstigsten sind', zauberformel: 'günstig sind und zugleich viel auf ihr Kapital verdienen (Joel Greenblatt)', 'zauberformel-jahr': 'günstig sind und viel auf ihr Kapital verdienen, neu gewählt nur einmal im Jahr', fcf: 'gemessen am freien Zahlungsfluss am günstigsten sind', umsatz: 'gemessen am Umsatz am günstigsten sind', 'gp-ev': 'den höchsten Bruttogewinn je Unternehmenswert haben', 'value-branche': 'deutlich günstiger sind als ihre eigene Branche', 'trending-value': 'zu den günstigsten zehn Prozent gehören und davon am stärksten steigen (James O’Shaughnessy)', 'value-piotroski': 'günstig sind und die meisten Bilanztests bestehen', garp: 'wachsen und trotzdem günstig bewertet sind',
  wachstum: 'über ein und drei Jahre den Umsatz am schnellsten steigern', rule40: 'Umsatzwachstum und Zahlungsfluss zusammen am besten verbinden', gewinnwachstum: 'den Gewinn im letzten Jahr am stärksten gesteigert haben', canslim: 'Gewinn, Umsatz und Kurs zugleich stark steigern (nach William O’Neil)', innovation: 'gemessen am Börsenwert am meisten für Forschung ausgeben', 'wachstum-momentum': 'schnell wachsen und deren Kurs stark steigt', 'wachstum-profitabel': 'schnell wachsen und dabei gut verdienen',
  rueckkauf: 'im letzten Jahr am meisten eigene Aktien eingezogen haben', dividende: 'die höchste Dividendenrendite haben', 'dividenden-wachstum': 'ihre Dividende am längsten Jahr für Jahr steigern', ausschuettung: 'über Dividende und Rückkäufe am meisten an ihre Besitzer zurückgeben', 'ausschuettung-momentum': 'viel zurückgeben und deren Kurs stark steigt', schuldenabbau: 'viel zurückgeben und zugleich Schulden abbauen',
  ruhig: 'im letzten Jahr am wenigsten geschwankt haben', beta: 'am wenigsten vom Gesamtmarkt abhängen', konservativ: 'ruhig sind, viel ausschütten und steigen (nach Pim van Vliet)', 'ruhig-quality': 'ruhig laufen und zu guten Firmen gehören', 'ruhig-momentum': 'ruhig laufen und trotzdem stark steigen',
  ueberraschung: 'beim Gewinn zuletzt am stärksten positiv überrascht haben', reaktion: 'nach den letzten Zahlen am stärksten gestiegen sind', 'ueberraschung-momentum': 'positiv überrascht haben und deren Kurs stark steigt', insider: 'im letzten halben Jahr von den meisten eigenen Führungskräften gekauft wurden', 'insider-value': 'von Führungskräften gekauft wurden und günstig sind', 'insider-momentum': 'von Führungskräften gekauft wurden und stark steigen', 'insider-quality': 'von Führungskräften gekauft wurden und zu guten Firmen gehören',
  'quality-momentum': 'bei Kursstärke und Firmenqualität zusammen am besten abschneiden', 'value-momentum': 'bei Kursstärke und günstiger Bewertung zusammen am besten abschneiden', 'quality-value': 'bei Firmenqualität und günstiger Bewertung zusammen am besten abschneiden', qvm: 'bei Qualität, Bewertung und Kursstärke zusammen am besten abschneiden', multifaktor: 'bei Kursstärke, Qualität, Bewertung und ruhigem Kurs zusammen am besten abschneiden', 'momentum-gpa': 'bei Kursstärke und Bruttogewinn zusammen am besten abschneiden', 'momentum-rueckkauf': 'bei Kursstärke und Aktienrückkäufen zusammen am besten abschneiden', ideen: 'bei Kursstärke, Bruttogewinn und Rückkäufen zusammen am besten abschneiden', 'momentum-roic': 'viel auf ihr Kapital verdienen und davon am stärksten steigen', 'gewinner-quality': 'stark gestiegen sind und davon zu den besten Firmen gehören',
  groesste: 'den höchsten Börsenwert haben', kleinste: 'den kleinsten Börsenwert der Liste haben',
};
export const ETF_NAMEN = { SPY: 'S&P 500', QQQ: 'Nasdaq-100', IWM: 'US-Nebenwerte', MDY: 'US-Mittelwerte', IWF: 'US-Wachstumswerte', IWD: 'US-Substanzwerte', DIA: 'Dow Jones', RSP: 'S&P 500 gleich gewichtet', PDP: 'Momentum (Invesco)', PKW: 'Aktienrückkäufe (Invesco)', VIG: 'Dividendenwachstum (Vanguard)',
  XLB: 'Grundstoffe', XLE: 'Energie', XLF: 'Finanzen', XLI: 'Industrie', XLK: 'Technologie', XLP: 'Basiskonsum', XLU: 'Versorger', XLV: 'Gesundheit', XLY: 'Zyklischer Konsum', SMH: 'Halbleiter', IBB: 'Biotechnologie', XBI: 'Biotechnologie gleich gewichtet', IGV: 'Software', KRE: 'Regionalbanken', ITB: 'Hausbau', XRT: 'Einzelhandel', XME: 'Bergbau und Metalle', GDX: 'Goldminen', VNQ: 'US-Immobilien',
  EFA: 'Industrieländer ohne USA', EEM: 'Schwellenländer', EWG: 'Deutschland', EWU: 'Großbritannien', EWC: 'Kanada', EWA: 'Australien', EWH: 'Hongkong', EWJ: 'Japan', EWS: 'Singapur', EWL: 'Schweiz', EWP: 'Spanien', EWI: 'Italien', EWQ: 'Frankreich', EWZ: 'Brasilien', EWT: 'Taiwan', EWY: 'Südkorea',
  TLT: 'US-Staatsanleihen, lang', IEF: 'US-Staatsanleihen, mittel', SHY: 'US-Staatsanleihen, kurz', AGG: 'US-Anleihen gesamt', LQD: 'US-Unternehmensanleihen', TIP: 'US-Anleihen mit Inflationsschutz', GLD: 'Gold', DBC: 'Rohstoffe' };
export const WELTEN = { usa1000: ['1.000 größte US-Firmen', 'USA 1.000', 'SPY', 'S&P 500', 20], sp500: ['S&P 500', 'S&P 500', 'SPY', 'S&P 500', 20], ndx: ['Nasdaq-100', 'Nasdaq', 'QQQ', 'Nasdaq-100', 10], neben: ['Nebenwerte (Platz 1.001 bis 2.500)', 'Nebenwerte', 'SPY', 'S&P 500', 20] };

/** src: strategien.json, curves: strategie-kurven.json, bench: { SPY: [[Datum, Wert]], QQQ: … } */
export function build(src, curves, bench, depot = null, nameOf = () => null, etf = null) {
  if (src?.schema !== 'backtest2-strategien-1.0.0' || src.smoke || curves?.smoke) throw new Error('LAUF_UNGUELTIG');
  const get = (w, id) => { const k = curves.kurven.find((x) => x.welt === w && x.id === id); if (!k) throw new Error(`KURVE_FEHLT ${w} ${id}`); return k.punkte; }, dates = get('usa1000', 'momentum').map((p) => p[0]), sig = (v) => +v.toPrecision(5), line = (k) => { const a = valueAt(bench[k], dates[0]); return dates.map((d) => sig(valueAt(bench[k], d) / a)); };
  const wahl = (w) => src.auswahl?.['K3-' + w], namen = {}, live = new Map((depot?.alle || []).map((x) => [x.welt + ':' + x.id, x])), nenne = (t, n) => { if (n && !namen[t]) namen[t] = n; return t; };
  const bestand = (w, id) => { const x = live.get(w + ':' + id); if (depot && !x) throw new Error(`BESTAND_FEHLT ${w} ${id}`); return x ? { bestand: x.liste.map((a) => [nenne(a.ticker, nameOf(a.ticker)), +a.gewicht.toFixed(4), x.monate.length && a.neu ? 1 : 0]), live: x.monate.map((a) => [a.bis, a.rendite, a.sp500]) } : {}; };
  const stand = depot ? { stand: depot.stichtag, start: depot.start } : {};
  return {
    schema: 'portfolio-rueckblick-1.2.0', state: 'INTERN', label: 'Forschung, nicht zertifiziert', window: src.window, dataFingerprint: src.dataFingerprint, dates,
    welten: Object.entries(WELTEN).map(([id, [name, kurz, etf, vname, n]]) => ({
      id, name, kurz, ...stand, vergleich: { name: vname, werte: line(etf) },
      depots: CATALOG.map((c) => { const p = get(id, c.id); if (p.length !== dates.length || p.some((x, i) => x[0] !== dates[i])) throw new Error(`TAGE_UNGLEICH ${id} ${c.id}`); return { id: c.id, name: c.name, familie: c.familie, rule: `Hält die ${n} Aktien, die ${RULES[c.id]}.`, werte: p.map((x) => sig(x[1])), ...bestand(id, c.id) }; }),
    })).concat(etf ? [{ id: 'etf', name: 'Börsengehandelte Fonds', kurz: 'ETFs', stand: etf.stand, vergleich: { name: 'S&P 500', werte: line('SPY') }, depots: etf.kurven.map((k) => { const a = valueAt(k.punkte, dates[0]); return { id: k.id, name: k.name, familie: k.familie, rule: k.regel, werte: dates.map((d) => sig(valueAt(k.punkte, d) / a)), bestand: k.bestand.map(([t, w]) => [nenne(t, ETF_NAMEN[t]), w, 0]) }; }) }] : []),
    namen,
    probe: { ab: 2016, depots: src.strategien.filter((x) => x.familie !== 'Kontrolle').length, gesichert: src.strategien.filter((x) => x.pKorrigiert < 0.05).length, welten: Object.fromEntries(Object.entries(WELTEN).filter(([w]) => wahl(w)).map(([w, x]) => [w, { rendite: wahl(w).cagr, verlust: wahl(w).maxDd, index: wahl(w)[x[2] === 'QQQ' ? 'qqq' : 'spy'] }])) },
    regeln: [
      'Jede Regel wählt aus der Liste, wie sie am jeweiligen Tag aussah. Beim S&P 500 und beim Nasdaq-100 sind das die damaligen Mitglieder laut Meldungen der Indexfonds an die US-Börsenaufsicht.',
      'Später verschwundene Firmen zählen mit, soweit ihre Kurse vorliegen. Ein Teil fehlt, die Werte können deshalb zu hoch sein.',
      'Alle Aktien mit gleichem Gewicht, einmal im Monat neu, zum nächsten Eröffnungskurs. Handelskosten sind abgezogen, Steuern nicht.',
      'Die Nebenwerte beginnen erst im Sommer 2011, weil vorher zu wenige kleine Firmen Zahlen in lesbarer Form gemeldet haben. Bis dahin liegt das Geld bar.',
      ...(etf ? ['Die ETF-Regeln sind auf Wochenbasis gerechnet, mit den Kosten der Fonds. Gezeigt wird je Anlagekorb die Regel „zwölf Monate, beste drei“, nicht die im Nachhinein beste.'] : []),
      'Dividenden sind bei allen Regeln und beim Vergleich eingerechnet. Die Linien zeigen Wochenwerte.',
      'Firmendaten zählen erst ab dem Tag, an dem sie veröffentlicht waren.',
    ],
    hinweis: 'Rückrechnung ohne echtes Geld. Die Regeln beschreiben eine Methode und sind keine Empfehlung. Frühere und simulierte Ergebnisse sind kein verlässlicher Hinweis auf die Zukunft; Aktien können bis zum Totalverlust fallen.',
  };
}
export function preview(doc) {
  const read = (f) => fs.readFileSync(path.join(ROOT, 'portfolios/rueckblick', f), 'utf8'), json = JSON.stringify(doc).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>\n<html lang="de">\n<head>\n<meta charset="utf-8">\n<title>Rückblick Musterdepots</title>\n<meta name="claude:search" content="Interne Vorschau mit Verlaufscharts: ${CATALOG.length} Aktien-Strategien in vier Aktienwelten (1.000 größte US-Firmen, S&amp;P 500, Nasdaq-100, Nebenwerte), zurückgerechnet gegen den Index. Welt und Strategie wählen, Verlauf, Verluste und Jahre vergleichen.">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<style>:root{color-scheme:dark}body{margin:0;background:#000}:root[data-theme=light]{color-scheme:light}:root[data-theme=light] body{background:#fff}\n${read('rueckblick.css')}</style>\n</head>\n<body>\n<main class="rb" id="rb-main" tabindex="-1"></main>\n<script>window.VU_RUECKBLICK_VORSCHAU=${json};</script>\n<script>${read('rueckblick.js')}</script>\n</body>\n</html>\n`;
}
const names = () => { const m = new Map(JSON.parse(fs.readFileSync(path.join(ROOT, 'quant/data/market/security-master/company-names.json'), 'utf8')).rows.map((r) => [r.ticker, r.displayName || r.companyName])); return (t) => m.get(t) || m.get(t.replace('_', '.')) || m.get(t.replace('_', '-')) || null; };
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = {}; for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].slice(2)] = process.argv[i + 1];
  if (!a.lauf || !a.out) throw new Error('--lauf und --out sind Pflicht');
  const read = (f) => JSON.parse(fs.readFileSync(path.join(a.lauf, f), 'utf8')), doc = build(read('strategien.json'), read('strategie-kurven.json'), loadBenchmarks(), a.depot ? JSON.parse(fs.readFileSync(a.depot, 'utf8')) : null, a.depot ? names() : undefined, a.etf ? JSON.parse(fs.readFileSync(a.etf, 'utf8')) : null); fs.writeFileSync(a.out, JSON.stringify(doc)); if (a.vorschau) fs.writeFileSync(a.vorschau, preview(doc));
}
