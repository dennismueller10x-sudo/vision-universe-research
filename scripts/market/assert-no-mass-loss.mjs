#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE - assert-no-mass-loss.mjs

   EIN LAUF, DER HUNDERTE AKTIEN VERLIERT, WIRD NICHT VEROEFFENTLICHT.

   Vorfall 30.12.2026: Lauf 52686743544 (9bbf7293e2) sperrte 386 statt 6
   Titel (unexplained_adjustment_step) und verlor 394 Faktorzeilen, 366
   Peer-Zeilen und 361 Aktienseiten. Alle Pruefungen vor dem Commit waren
   gruen, weil keine den neuen Stand mit dem vorigen verglich. Der folgende
   Lauf (fc00bdb989) veroeffentlichte golden-preview ohne Herkunft.

   Teil von Gate B (POST_FETCH_DATA_INTEGRITY), vor 'Commit und Push':

   1. VERLUST  Titel mit Faktorzeile, Peer-Zeile bzw. Aktienseite im
      Vergleichsstand (git HEAD), die weiter im Produktumfang sind, jetzt
      aber fehlen. Wen der Eignungslauf aus dem Umfang nimmt, zaehlt nicht
      (Aktienseiten: auch nicht, wer keine Unternehmensgattung mehr ist).
   2. HERKUNFT Jede golden-preview-Reihe traegt Boerse, Waehrung,
      Bereinigungsstand und Abrufzeiten.

   Schwelle 50 je Bestand (massLoss.maxLostInScope): in 55 von 57 Laeufen
   vom 17.10. bis 30.12.2026 verlor kein Bestand mehr als 13 Titel im
   Umfang; darueber liegen nur der Vorfall (394) und der 16.11. (234 auf
   einmal als veraltet gesperrt).

   Ein GEWOLLTER Massenabgang (neue Qualitaetsregel) braucht einen Eintrag
   massLoss.exception in quant/config/eod-publish-gates.json:
   { "until": "JJJJ-MM-TT", "maxLostInScope": n, "reason": "..." }.

   Der Vergleichsstand kommt aus git HEAD; das genuegt auch im flachen
   Checkout. Jeder Git- oder Lesefehler bricht hart ab (Exit 2).

     node scripts/market/assert-no-mass-loss.mjs [--root=<dir>] [--base=<rev>]
   ========================================================================= */
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { resolveProductUniverse } from "./universe-source.mjs";

export const FACTORS = "quant/data/market/factors/factors-FULL_UNIVERSE.json";
export const PEERS = "quant/data/product/sic-peer-taxonomy-v1.json";
export const PAGES = "discover/data/stocks/US_REAL";
export const GOLDEN = "quant/data/market/golden-preview/daily";
export const CONFIG = "quant/config/eod-publish-gates.json";
const HERKUNFT = ["exchange", "currency", "adjustmentStatus", "fetchedAt", "updatedAt"];

const factorTickers = (doc) => (doc.securities || []).map((s) => s.ticker);
const peerTickers = (doc) => {
  const i = (doc.rowColumns || []).indexOf("ticker");
  if (i < 0) throw new Error(PEERS + ": Spalte ticker fehlt");
  return (doc.rows || []).map((r) => r[i]);
};
const pageTickers = (names) => names.filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5));

/** Titel aus `vorher`, die noch im Umfang sind und jetzt fehlen. */
export function lostInScope(vorher, jetzt, umfang) {
  const da = new Set(jetzt);
  return [...new Set(vorher)].filter((t) => umfang.has(t) && !da.has(t)).sort();
}

/** Erlaubte Zahl: die Schwelle oder eine befristete, begruendete Ausnahme. */
export function allowedLoss(cfg, heute) {
  if (!cfg || !Number.isInteger(cfg.maxLostInScope) || cfg.maxLostInScope < 1) throw new Error(CONFIG + ": massLoss.maxLostInScope fehlt");
  const a = cfg.exception;
  if (!a) return cfg.maxLostInScope;
  if (!/^\d{4}-\d\d-\d\d$/.test(a.until || "") || !Number.isInteger(a.maxLostInScope) || !a.reason) {
    throw new Error(CONFIG + ": massLoss.exception braucht until, maxLostInScope und reason");
  }
  return heute <= a.until ? a.maxLostInScope : cfg.maxLostInScope;
}

/**
 * @param vorher/jetzt { factors, peers, pages }: Tickerlisten
 * @param umfang  Set der Titel im Produktumfang; umfangSeiten: davon mit Aktienseite
 */
export function massLoss({ vorher, jetzt, umfang, umfangSeiten = umfang, erlaubt }) {
  return [["Faktorzeilen", "factors", umfang], ["Peer-Taxonomie", "peers", umfang], ["Aktienseiten", "pages", umfangSeiten]]
    .map(([name, k, scope]) => {
      /* Ein leerer Vergleichsstand macht jeden Verlust unsichtbar. */
      if (!vorher[k].length) throw new Error(name + ": Vergleichsstand ist leer");
      const lost = lostInScope(vorher[k], jetzt[k], scope);
      return { name, vorher: vorher[k].length, jetzt: jetzt[k].length, lost, rot: lost.length > erlaubt };
    });
}

/** Fehlende Herkunftsfelder je golden-preview-Reihe. */
export function missingProvenance(reihen) {
  return reihen.map((r) => ({ ticker: r.ticker, fehlt: HERKUNFT.filter((k) => !r[k]) })).filter((r) => r.fehlt.length);
}

function git(root, args) {
  const r = spawnSync("git", ["-C", root, ...args], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
  if (r.error || r.status !== 0) throw new Error("git " + args.join(" ") + ": " + (r.error ? r.error.message : r.stderr.trim()));
  return r.stdout;
}

export function pruefe(root, base, heute) {
  const lies = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
  const alt = (p) => JSON.parse(git(root, ["show", base + ":" + p]));
  const factorsJetzt = lies(FACTORS);
  const vorher = { factors: factorTickers(alt(FACTORS)), peers: peerTickers(alt(PEERS)),
                   pages: pageTickers(git(root, ["ls-tree", "--name-only", base + ":" + PAGES]).split("\n")) };
  const jetzt = { factors: factorTickers(factorsJetzt), peers: peerTickers(lies(PEERS)),
                  pages: existsSync(join(root, PAGES)) ? pageTickers(readdirSync(join(root, PAGES))) : [] };
  const titel = resolveProductUniverse(root).securities;
  const erlaubt = allowedLoss(lies(CONFIG).massLoss, heute);
  const bestaende = massLoss({ vorher, jetzt, erlaubt, umfang: new Set(titel.map((s) => s.ticker)),
                               umfangSeiten: new Set(titel.filter((s) => s.consumer).map((s) => s.ticker)) });
  const golden = readdirSync(join(root, GOLDEN)).filter((n) => n.endsWith(".json"));
  if (!golden.length) throw new Error(GOLDEN + ": keine Reihe");
  const gruende = {};
  const weg = new Set(bestaende[0].lost);
  for (const s of factorsJetzt.skipped || []) if (weg.has(s.ticker)) { const g = s.message || s.reason; gruende[g] = (gruende[g] || 0) + 1; }
  return { erlaubt, bestaende, gruende, herkunft: missingProvenance(golden.map((n) => lies(GOLDEN + "/" + n))) };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (n, d) => { const h = process.argv.find((a) => a.startsWith(n + "=")); return h ? h.slice(n.length + 1) : d; };
  let r;
  try {
    r = pruefe(arg("--root", join(dirname(fileURLToPath(import.meta.url)), "..", "..")), arg("--base", "HEAD"), new Date().toISOString().slice(0, 10));
  } catch (e) {
    console.log("::error title=Titelbestand nicht pruefbar::" + e.message);
    process.exit(2);
  }
  let rot = false;
  for (const b of r.bestaende) {
    console.log(`${b.name}: ${b.vorher} -> ${b.jetzt}, im Umfang verloren ${b.lost.length} (erlaubt ${r.erlaubt})`);
    if (!b.rot) continue;
    rot = true;
    console.log(`::error title=Massenverlust ${b.name}::${b.lost.length} Titel im Umfang verloren (erlaubt ${r.erlaubt}): ${b.lost.slice(0, 20).join(", ")}`);
  }
  if (Object.keys(r.gruende).length) console.log("Gruende im Faktorlauf: " + JSON.stringify(r.gruende));
  for (const h of r.herkunft) {
    rot = true;
    console.log(`::error title=golden-preview ohne Herkunft::${h.ticker}: ${h.fehlt.join(", ")} fehlt`);
  }
  if (!r.herkunft.length) console.log("golden-preview: Herkunft vollstaendig");
  if (rot) console.log("Keine Veroeffentlichung; der bisherige Stand bleibt online.");
  process.exit(rot ? 1 : 0);
}
