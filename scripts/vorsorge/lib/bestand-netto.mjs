/* Vorsorge · Bestandslisten der Anbieter bereinigen, bevor der Bau sie auswertet.

   Die Anbieter melden Buchungszeilen und beide Seiten eines Tauschgeschaefts. Bis 30.12.2026 fielen im Bau nur die
   Minuszeilen weg, die Pluszeilen blieben stehen: Beim HSBC FTSE 100 war "Capital Cash Ctrl" mit 22 % die groesste
   Position (Gegenbuchung -22 %), beim iShares MSCI ACWI IMI Swap standen Aktien aus dem Tauschkorb in der Liste,
   die sich mit derselben Zeile im Minus aufheben.

   1. Zeilen desselben Papiers (ISIN, sonst Name) werden verrechnet, sobald eine davon negativ ist. Gleiche Namen ohne
      Minuszeile bleiben getrennt: das sind verschiedene Anleihen eines Schuldners.
   2. Kasse, Forderungen, Margin, Devisen- und Terminzeilen ohne ISIN werden zu einer Zeile "Liquiditaet".
   3. Bleibt nur der Index selbst uebrig (Swap-ETF), gibt es keine eigene Liste; der Bau nimmt den Schwesterfonds. */
export const KASSE_RE = /\bcash(?=\b|_)|receivable|payable|\bmargin\b|settlement|spot fx|\bforwards?\b|\bfwd|\bfutures?\b|collateral|\bliquidit|\bkasse\b|bankguthaben|\bdeposit/i;
const DEVISEN_RE = /^[A-Z]{3}\s?\/\s?[A-Z]{3}$/;
const INDEX_RE = /\bindex\b|\bSOLACTIVE\b|\btotal return swap\b/i;
export const istKasse = (p) => !p.isin && (KASSE_RE.test(p.name || "") || DEVISEN_RE.test(String(p.name || "").trim()) || /^(cash|fx|foreign exchange|liabilities)$/i.test(p.klasse || ""));
/** Beide Seiten eines Kreditausfall-Swaps: "ICE CD CDXIG545 1.00 20Dec30 P" und "ICE CD CDXIG545 20Dec30 O". */
const schluessel = (p) => p.isin || "n:" + String(p.name || "").trim().toUpperCase().replace(/^(ICE CD \S+)(?: [\d.]+)? (\S+) [PO]$/, "$1 $2");

/** @returns Positionen mit Gewicht > 0, absteigend; leer, wenn nur der Index selbst uebrig bleibt. */
export function bestandNetto(positionen) {
  const alle = (positionen || []).filter((p) => p && Number.isFinite(p.gewicht) && p.gewicht !== 0);
  const kasse = [], gruppen = new Map();
  for (const p of alle) {
    if (istKasse(p) && !INDEX_RE.test(p.name || "")) { kasse.push(p); continue; }
    const k = schluessel(p); if (!gruppen.has(k)) gruppen.set(k, []); gruppen.get(k).push(p);
  }
  const out = [];
  for (const g of gruppen.values()) {
    if (!g.some((p) => p.gewicht < 0)) { out.push(...g); continue; }
    const summe = g.reduce((s, p) => s + p.gewicht, 0);
    if (summe > 0.005) out.push({ ...g.reduce((a, b) => (b.gewicht > a.gewicht ? b : a)), gewicht: summe });
  }
  const bar = kasse.reduce((s, p) => s + p.gewicht, 0);
  const rest = out.reduce((s, p) => s + p.gewicht, 0), index = out.filter((p) => !p.isin && INDEX_RE.test(p.name || "")).reduce((s, p) => s + p.gewicht, 0);
  if (index >= 80 && index >= (rest + Math.max(0, bar)) * 0.8) return [];
  if (!out.length && !kasse.some((p) => p.name)) return []; // Amundi Lifecycle: eine namenlose Zeile mit 100 %
  if (bar > 0.005) out.push({ name: "Liquidität", isin: null, ticker: null, gewicht: bar, land: null, sektor: null, klasse: "Cash" });
  return out.sort((a, b) => b.gewicht - a.gewicht);
}
