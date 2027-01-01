/* Lesestoff je Firma: neue und weggefallene Saetze zweier 10-K, nach Wichtigkeit gekuerzt, dazu Schluesselsaetze beider Jahre.
   Auch Anhang (Item 8), 7A und 9A, weil dort Klagen, Kunden, Zusagen und Kontrollmaengel stehen. Reine Funktionen. */
import { neueSaetze, saetze } from "./text.mjs";

export const ITEMS = ["1", "1A", "1C", "3", "7", "7A", "8", "9A"];
const WICHTIG = [
  [/going concern|substantial doubt|material weakness|not effective|restate|delist|default|covenant|waiver/i, 6],
  [/investigation|subpoena|lawsuit|class action|complaint|settle|jury|verdict|indict|antitrust|recall/i, 4],
  [/(one|two|three|single|largest) (direct )?(customer|supplier|vendor)|accounted for (approximately )?\d|% of (our |total |net |consolidated )*(revenue|sales)|sole[- ]source|single[- ]source/i, 5],
  [/impairment|write-?down|write-?off|restructuring|goodwill|valuation allowance|unrealized loss|uninsured deposits/i, 3],
  [/purchase (obligations|commitments)|guarantee|backlog|remaining performance obligations|variable interest|related part/i, 3],
  [/tariff|export control|sanction|china|artificial intelligence|cyber(security)? incident|ransomware|shortage|bankrupt/i, 2],
  [/acqui(re|sition)|divest|spin-?off|merger|terminat|discontinu|suspend|clos(e|ure)|resign|appointed/i, 2],
  [/increase|decrease|decline|expect|anticipate|\$ ?\d/i, 1]];
const SCHLUESSEL = /going concern|material weakness|not effective|(one|two|three|no|single|largest) (single |direct )?(customer|supplier|vendor)s? .{0,80}(accounted|represent|exceed|more than)|\d+ ?% (or more )?of (our |the Company's |total |net |consolidated )*(revenue|sales|accounts receivable)|purchase (obligations|commitments) .{0,60}\$|backlog .{0,60}\$|remaining performance obligations .{0,60}\$|uninsured deposits|unrealized loss.{0,60}\$|maximum (potential|exposure)/i;
const punkte = (s) => WICHTIG.reduce((n, [re, p]) => n + (re.test(s) ? p : 0), 0);
/* Tabellenreste, Inhaltsverzeichnis und Verweise sind kein Lesestoff. */
const brauchbar = (s) => { const b = s.replace(/[^A-Za-z]/g, "").length; return s.length >= 45 && b / s.length > 0.6 && !/^(see|refer to) /i.test(s); };
const eindeutig = (l) => { const da = new Set(); return l.filter((s) => { const k = s.toLowerCase().replace(/[^a-z]+/g, "").slice(0, 120); return !da.has(k) && da.add(k); }); };
export const kurz = (s, n = 520) => (s.length > n ? s.slice(0, n) + " [gekuerzt]" : s);
/* Nach Punkten waehlen, in Berichtsreihenfolge ausgeben. */
export function auswahl(liste, zeichen) {
  const l = eindeutig(liste.filter(brauchbar)).map((s, i) => ({ s: kurz(s), i, p: punkte(s) })), o = [];
  let rest = zeichen;
  for (const x of [...l].sort((a, b) => b.p - a.p || a.i - b.i)) { if (x.s.length + 3 > rest) continue; rest -= x.s.length + 3; o.push(x); }
  return { text: o.sort((a, b) => a.i - b.i).map((x) => "- " + x.s).join("\n"), gewaehlt: o.length, gesamt: l.length };
}
/* Saetze mit namentlich genannten Geschaeftspartnern (fuer das Feld netz, LESEREGELN Punkt 8). */
const PARTNER = /accounted for (approximately |more than |over |about )?\d|\d+(\.\d+)?% of (our|the company|total|consolidated|net) [a-z ]*(revenue|sales|rent|purchases)|(largest|major|significant|principal|key|sole|primary) (customer|supplier|tenant|vendor|manufactur|client|licensee)|joint venture|equity method|(own|hold)s? (approximately |an? |about )?\d+(\.\d+)?%|(supply|purchase|license|offtake|management|franchise|services?|manufacturing|distribution|collaboration|transportation|charter|commercial) agreement with|contract with|(tenants|customers|suppliers) (include|such as|are)|warrants? issued/i;
const NAME = /(?<=[a-z,(] )(?!(?:Company|Item|Note|Form|United|States|January|February|March|April|May|June|July|August|September|October|November|December|Board|SEC|GAAP|Section|Annual|Report|Part)\b)[A-Z][A-Za-z&.-]{2,}/g;
export function partnerSaetze(t, zeichen) {
  const l = eindeutig(saetze(t).filter((s) => brauchbar(s) && PARTNER.test(s))).map((s, i) => ({ s: kurz(s, 380), i, p: Math.min(4, new Set(s.match(NAME) || []).size) + (/\d ?%/.test(s) ? 2 : 0) + (/customer|supplier|tenant|joint venture|equity method|agreement with/i.test(s) ? 1 : 0) })).filter((x) => x.p > 1);
  const o = []; let rest = zeichen;
  for (const x of l.sort((a, b) => b.p - a.p || a.i - b.i)) { if (x.s.length + 3 > rest) continue; rest -= x.s.length + 3; o.push(x); }
  return o.sort((a, b) => a.i - b.i).map((x) => "- " + x.s).join("\n");
}
const PLATZ = { 1: [5000, 1800], "1A": [9000, 2500], "1C": [800, 0], 3: [1500, 500], 7: [9000, 2000], "7A": [1200, 300], 8: [8000, 1500], "9A": [1200, 500] };
export function lesestoff(f, neu, alt, a, b, textNeu, textAlt, { faktor = 1, partner = 0 } = {}) {
  let o = "# " + f.name + " (" + (f.ticker || "CIK" + Number(f.cik)) + ")\nBranche: " + (f.branche || "") + "\nNEU: " + neu.accn + ", Geschaeftsjahr bis " + neu.periode + ", eingereicht " + neu.eingereicht +
    (alt ? "\nALT: " + alt.accn + ", Geschaeftsjahr bis " + alt.periode + ", eingereicht " + alt.eingereicht : "\nALT: keiner, nur ein Bericht (Form " + neu.form + "); kein Vorjahresvergleich ueber den Text moeglich") + "\n";
  const zahl = {};
  for (const k of alt ? ITEMS : []) {
    if (!a[k] || !b[k]) { o += "\n## Item " + k + ": nicht in beiden Berichten erkannt\n"; continue; }
    const d = auswahl(neueSaetze(a[k], b[k]), PLATZ[k][0] * faktor), w = PLATZ[k][1] ? auswahl(neueSaetze(b[k], a[k]), PLATZ[k][1] * faktor) : { text: "", gewaehlt: 0, gesamt: 0 };
    zahl[k] = [d.gewaehlt, d.gesamt, w.gewaehlt, w.gesamt];
    if (d.text) o += "\n## Item " + k + " neu (" + d.gewaehlt + " von " + d.gesamt + ")\n" + d.text + "\n";
    if (w.text) o += "\n## Item " + k + " weggefallen (" + w.gewaehlt + " von " + w.gesamt + ")\n" + w.text + "\n";
  }
  /* Freier Aufbau (GE, Intel, Banken): fehlt Risiko- oder Lageteil, zaehlt der Vergleich ueber den ganzen Bericht. */
  if (["1A", "7"].some((k) => !(a[k]?.length > 3000) || !(b[k]?.length > 3000))) {
    const d = auswahl(neueSaetze(textNeu, textAlt), 24000 * faktor), w = auswahl(neueSaetze(textAlt, textNeu), 6000 * faktor);
    zahl.ganz = [d.gewaehlt, d.gesamt, w.gewaehlt, w.gesamt];
    o += "\n## Ganzer Bericht neu (" + d.gewaehlt + " von " + d.gesamt + ")\n" + d.text + "\n\n## Ganzer Bericht weggefallen (" + w.gewaehlt + " von " + w.gesamt + ")\n" + w.text + "\n";
  }
  for (const [n, t] of [["NEU", textNeu], ["ALT", textAlt]].slice(0, alt ? 2 : 1)) o += "\n## Schluesselsaetze im Bericht " + n + "\n" + auswahl(saetze(t).filter((s) => SCHLUESSEL.test(s)), 3000 * faktor).text + "\n";
  if (partner) o += "\n## Saetze mit genannten Partnern im Bericht NEU\n" + partnerSaetze(textNeu, partner) + "\n";
  return { text: o, zahl };
}
