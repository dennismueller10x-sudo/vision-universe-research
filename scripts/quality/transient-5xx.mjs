/* Vorübergehende 5xx vom Rand (GitHub Pages schaltet bei jeder Auslieferung das Paket um) sind kein Befund einer Live-Prüfung.
   Messung 23.11.–07.12.2026 (BV, Steuerung): 59 % der 503 lagen bis 5 min nach einer Auslieferung (zufällig 26 %); betroffen waren
   alle Arten von Dateien. Regel (Steuerung 07.12.2026): Nur 502, 503 und 504 werden wiederholt, höchstens zweimal, nach 5 s und
   nach 15 s. Was danach noch 5xx liefert, bleibt ein Befund; 4xx und 500 bleiben immer ein Befund. Status und Pfad gehören ins
   Protokoll (Zeile "vorübergehend 503 /pfad, beim Nachladen ok"), damit der nächste Befund nicht erschlossen werden muss.
   Genutzt von scripts/technical/world/live-qa.mjs, scripts/technical/world/academy-browser-qa.mjs und
   scripts/supertrader/browser-qa.mjs. */
export const VORUEBERGEHEND = [502, 503, 504];
export const ABSTAENDE_MS = [5000, 15000];
const schlafen = (ms) => new Promise((r) => setTimeout(r, ms));
export const istVoruebergehend = (status) => VORUEBERGEHEND.includes(Number(status));
const KONSOLE_5XX = /Failed to load resource.*status of 50[234]\b/;
export const istKonsole5xx = (text) => KONSOLE_5XX.test(String(text));

/** failed: Einträge "503 /pfad". Jeder vorübergehende Eintrag wird nach 5 s und 15 s erneut geholt (holen(pfad) -> Status).
 *  Rückgabe: failed (bleibt Befund), errs (Konsolenfehler ohne die Meldungen der erholten Anfragen), erholt (Einträge). */
export async function ohneVorubergehende5xx({ failed, errs, holen, abstaende = ABSTAENDE_MS, warten = schlafen }) {
  const bleibt = [], erholt = [];
  for (const f of failed) {
    const m = /^(\d{3}) (\S+)$/.exec(f);
    if (!m || !istVoruebergehend(m[1])) { bleibt.push(f); continue; }
    let ok = false;
    for (const ms of abstaende) {
      await warten(ms);
      try { ok = (await holen(m[2])) < 400; } catch { ok = false; }
      if (ok) break;
    }
    (ok ? erholt : bleibt).push(f);
  }
  /* Die Konsolenmeldung zum erholten 5xx ("Failed to load resource ... status of 503") verschwindet mit ihm, je erholter Anfrage eine. */
  const fehler = [...errs];
  for (let i = 0; i < erholt.length; i++) {
    const k = fehler.findIndex(istKonsole5xx);
    if (k >= 0) fehler.splice(k, 1);
  }
  return { failed: bleibt, errs: fehler, erholt };
}

/** Eine Szene wird nur wiederholt, wenn in ihr vorher ein 502/503/504 beobachtet wurde: höchstens zweimal, nach 5 s und 15 s,
 *  jeweils nach neuLaden(). Ohne vorübergehenden 5xx (auch bei 4xx oder 500) bleibt ein Fehler sofort rot.
 *  lauf: die Szene (wirft bei Fehler). fuenfxx: die in dieser Szene beobachteten Einträge ("503 /pfad").
 *  Rückgabe: fehler (null = ok), wiederholt (Anzahl), code (erster beobachteter Status), erster (erster Fehler). */
export async function szeneMitWiederholung({ lauf, fuenfxx, neuLaden = async () => {}, abstaende = ABSTAENDE_MS, warten = schlafen }) {
  let erster = null, code = null, wiederholt = 0;
  for (let versuch = 0; ; versuch++) {
    try { await lauf(); return { fehler: null, wiederholt, code, erster }; }
    catch (e) {
      if (!erster) erster = e;
      const beobachtet = fuenfxx().filter((f) => istVoruebergehend(String(f).slice(0, 3)));
      if (!beobachtet.length || versuch >= abstaende.length) return { fehler: e, wiederholt, code, erster };
      if (!code) code = beobachtet[0].slice(0, 3);
      await warten(abstaende[versuch]);
      await neuLaden();
      wiederholt++;
    }
  }
}

/** Holt eine Adresse; bei 502/503/504 bis zu zweimal erneut (5 s, 15 s). Rückgabe: { response, versuche: ["503 /pfad", ...] }. */
export async function holeMitWiederholung(url, { holen = fetch, abstaende = ABSTAENDE_MS, warten = schlafen } = {}) {
  const versuche = [];
  let response = await holen(url);
  for (const ms of abstaende) {
    if (!istVoruebergehend(response.status)) break;
    versuche.push(response.status + " " + new URL(url).pathname);
    await warten(ms);
    response = await holen(url);
  }
  return { response, versuche };
}

/** Entscheidung für eine ganze Prüfung (z. B. einen Seitenaufruf der Supertrader-QA): codes = beobachtete HTTP-Status ab 400.
 *  Liefert die Wartezeit vor der nächsten Wiederholung, oder null (kein 502/503/504 dabei oder schon zweimal wiederholt). */
export function wiederholungNach(codes, versuch, abstaende = ABSTAENDE_MS) {
  if (versuch >= abstaende.length || !codes.some(istVoruebergehend)) return null;
  return abstaende[versuch];
}
