#!/usr/bin/env node
/* Vorsorge · Pruefung des Kursstands nach dem Bau (Workflow vorsorge-etf-welt.yml).

   --vorher <liste.json>  Schutz vor dem Schreiben: verliert der neue Stand mehr als 10 % der ETFs mit Wertentwicklung,
                          Exit 2 (EZB- oder Anbieterausfall); der bisherige Stand bleibt online.
   --alarm true           Kennzahl gegen die Schwelle (scripts/vorsorge/lib/frische.mjs, MIN_ANTEIL): darunter Exit 1.
                          Die Daten sind dann schon geschrieben; das Ergebnis oeffnet ein Issue, es blockiert keinen PR.
   Aufruf: node scripts/vorsorge/etf-frische-pruefen.mjs --liste vorsorge/data/ucits/liste.json [--vorher alt.json] [--alarm true] [--text datei] */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { MIN_ANTEIL } from "./lib/frische.mjs";

const prozent = (x) => (x == null ? "–" : (x * 100).toFixed(1).replace(".", ",") + " %");
export function urteil(liste, vorher = null) {
  const f = liste.frische, neu = liste.anzahl?.mitWertentwicklung ?? 0, alt = vorher?.anzahl?.mitWertentwicklung ?? 0;
  const geschrumpft = alt > 0 && neu < alt * 0.9;
  const alarm = !f || f.anteil == null || f.anteil < MIN_ANTEIL;
  const text = !f ? "Kennzahl frische fehlt in liste.json" : [
    `Stichtag ${f.stichtag}: ${f.frisch} von ${f.mitKurs} sichtbaren ETFs (${prozent(f.anteil)}) mit Kurs hoechstens ${f.handelstageMax} Handelstage alt; Schwelle ${prozent(MIN_ANTEIL)}.`,
    `NAV der Anbieter: ${f.nav.frisch}/${f.nav.mitKurs}, aeltester ${f.nav.aeltester ?? "–"} Handelstage. LS Exchange: ${f.kurs.frisch}/${f.kurs.mitKurs}, aeltester ${f.kurs.aeltester ?? "–"} Handelstage.`,
    `Mit Wertentwicklung: ${neu}${alt ? " (vorher " + alt + ")" : ""}. Verteilung in Handelstagen: ${JSON.stringify(f.verteilung)}`,
  ].join("\n");
  return { geschrumpft, alarm, text };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = Object.fromEntries(process.argv.slice(2).reduce((l, x, i, all) => (x.startsWith("--") ? [...l, [x.slice(2), all[i + 1]]] : l), []));
  const J = (p) => JSON.parse(readFileSync(p, "utf8"));
  const u = urteil(J(a.liste), a.vorher && existsSync(a.vorher) ? J(a.vorher) : null);
  console.log(u.text);
  if (a.text) writeFileSync(a.text, u.text + "\n");
  if (a.vorher && u.geschrumpft) { console.error("::error::Mehr als 10 % der ETFs haben ihre Wertentwicklung verloren; der bisherige Stand bleibt."); process.exit(2); }
  if (a.alarm === "true" && u.alarm) { console.error("::error::ETF-Kurse unter der Frische-Schwelle."); process.exit(1); }
}
