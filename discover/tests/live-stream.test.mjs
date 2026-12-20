/* =========================================================================
   Der Strom auf der Aktienseite (Zero-Cost Realtime V1, Variante C).

   Die eine Zusage, an der alles haengt: der Strom darf nichts
   verschlechtern. Faellt er aus, ist abgeschaltet, wird abgelehnt oder
   ist das kostenlose Kontingent erschoepft, bleibt genau der Zustand
   zurueck, den es vorher gab - Snapshot, Beschriftung, Uhrzeit.

   Geprueft in Node mit gefaelschtem Fenster, gefaelschtem WebSocket,
   gestellter Uhr und gezaehlten Abrufen.
   ========================================================================= */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");
const CAL = JSON.parse(src("quant/config/market-calendar.json"));

/* ------------------------------------------------------------- Attrappen */

function macheFabrik(protokoll) {
  function FakeSocket(url) {
    this.url = url;
    this.gesendet = [];
    this.geschlossen = false;
    this.onopen = null; this.onmessage = null; this.onerror = null; this.onclose = null;
    protokoll.sockets.push(this);
    protokoll.opens++;
  }
  FakeSocket.prototype.send = function (daten) { this.gesendet.push(JSON.parse(daten)); };
  FakeSocket.prototype.close = function (code) {
    if (this.geschlossen) return;
    this.geschlossen = true;
    if (this.onclose) this.onclose({ code: code || 1000 });
  };
  /* Von aussen: der Worker meldet sich. */
  FakeSocket.prototype.oeffnen = function () { if (this.onopen) this.onopen({}); };
  FakeSocket.prototype.sagt = function (objekt) { if (this.onmessage) this.onmessage({ data: JSON.stringify(objekt) }); };
  FakeSocket.prototype.abbruch = function () {
    this.geschlossen = true;
    if (this.onclose) this.onclose({ code: 1006 });
  };
  FakeSocket.prototype.befehle = function (op) { return this.gesendet.filter((n) => n.op === op); };
  return FakeSocket;
}

function fenster(antworten, now, stream) {
  const calls = [];
  const timers = [];
  const protokoll = { sockets: [], opens: 0 };
  const w = {
    document: { visibilityState: "visible", addEventListener(typ, fn) { (this._h = this._h || {})[typ] = fn; } },
    addEventListener(typ, fn) { (this._h = this._h || {})[typ] = fn; },
    setInterval: (fn, ms) => { timers.push({ fn, ms, kind: "interval" }); return timers.length; },
    clearInterval: (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
    setTimeout: (fn, ms) => { timers.push({ fn, ms, kind: "timeout" }); return timers.length; },
    clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; },
    fetch: (url, init) => {
      calls.push({ url, cache: init && init.cache });
      const a = typeof antworten[url] === "function" ? antworten[url]() : antworten[url];
      return Promise.resolve({ ok: !!a, status: a ? 200 : 404, json: () => Promise.resolve(a) });
    }
  };
  w.WebSocket = macheFabrik(protokoll);
  for (const f of ["quant/engines/realtime/market-hours.js", "quant/engines/realtime/trading-session.js",
                   "quant/engines/realtime/intraday-snapshot.js", "quant/engines/realtime/freshness.js"]) {
    new Function("window", "module", src(f).replace('typeof window !== "undefined" ? window : globalThis', "window"))(w, undefined);
  }
  new Function("window", src("discover/ui/live-hub.js"))(w);
  const Hub = w.VUDiscover.LiveHub;
  let jetzt = new Date(now);
  Hub.init({
    realtime: { available: true, intraday: { index: "/idx.json", refreshMinutes: 10 }, stream: stream || null },
    calendar: CAL, now: () => jetzt, fetch: w.fetch
  });
  return { Hub, calls, timers, w, protokoll, sockets: protokoll.sockets,
           vor(ms) { jetzt = new Date(jetzt.getTime() + ms); },
           feuere(kind) { timers.filter((t) => !t.cleared && t.kind === kind).forEach((t) => { t.cleared = true; t.fn(); }); } };
}

const STROM = { available: true, url: "wss://live.visionuniverse.de/live", freshSeconds: 90,
                maxSymbolsPerClient: 5, priceType: "REALTIME_REFERENCE", source: "TIINGO_IEX_LEVEL6" };

const uhr = (i) => { const m = 570 + i * 5; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
const snap = (sym, punkte, complete) => ({
  schemaVersion: "intraday-snapshot-1.0.0", symbol: sym, instrumentId: sym, securityId: "ref_" + sym,
  provider: "tiingo", venue: "IEX", dataMode: "real", interval: "5min", sessionDate: "2026-09-17",
  sessionOpenLocal: "09:30", sessionCloseLocal: "16:00", timezone: "America/New_York",
  asOf: "2026-09-17T14:00:00.000Z", asOfLocal: uhr(punkte - 1),
  regularComplete: !!complete, isComplete: !!complete, previousClose: 100, publishBasis: "Test",
  points: Array.from({ length: punkte }, (_, i) => [uhr(i), 100 + i])
});
const idx = (entries, display) => ({ entries, displaySession: display, sessions: {} });
const eintrag = (sym, s) => ({ securityId: "ref_" + sym, sessionDate: s.sessionDate, asOf: s.asOf, asOfLocal: s.asOfLocal,
                               points: s.points.length, regularComplete: s.regularComplete, path: "/snap/" + sym + ".json" });
const ruhe = () => new Promise((r) => setTimeout(r, 5));

/* Donnerstag, 17.09.2026, 10:00 New York. */
const OFFEN = "2026-09-17T14:00:00Z";
const SAMSTAG = "2026-09-19T14:00:00Z";

function welt(now, stream, symbole) {
  const antworten = { };
  const eintraege = {};
  (symbole || ["AAPL"]).forEach((sym) => {
    const s = snap(sym, 7, false);
    antworten["/snap/" + sym + ".json"] = s;
    eintraege[sym] = eintrag(sym, s);
  });
  antworten["/idx.json"] = idx(eintraege, { sessionDate: "2026-09-17", isComplete: false });
  return fenster(antworten, now, stream);
}

async function aufAktienseite(h, sym) {
  await h.Hub.loadIndex();
  const got = [];
  const kuendigen = h.Hub.live(sym || "AAPL", (p) => got.push(p));
  await ruhe(); await ruhe();
  return { got, kuendigen, letzte: () => got[got.length - 1] };
}

/* ------------------------------------------------------------------ Tests */

test("LS-1 ohne eingeschalteten Strom ist live() genau subscribe()", async () => {
  const h = welt(OFFEN, null);
  const a = await aufAktienseite(h);
  assert.equal(h.protokoll.opens, 0, "eine nicht ausgerollte Adresse darf nicht angewaehlt werden");
  assert.equal(a.letzte().snapshot.points.length, 7);
  assert.equal(a.letzte().label.label, "Heute · Stand 10:00");
  assert.equal(a.letzte().live.available, false);
  assert.equal(a.letzte().live.price, null);
  assert.equal(h.Hub.liveState().state, "IDLE");
});

test("LS-2 zuerst der Snapshot, dann der Strom - nie umgekehrt", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  /* Der erste Rueckruf traegt schon Daten: der Chart ist nie leer. */
  assert.equal(a.got[0].snapshot.points.length, 7);
  assert.equal(a.got[0].live.price, null, "zum Zeitpunkt des Snapshots gibt es noch keinen Tick");
  assert.equal(h.protokoll.opens, 1);
  assert.equal(h.sockets[0].url, STROM.url);
  h.sockets[0].oeffnen();
  assert.deepEqual(h.sockets[0].befehle("subscribe")[0].symbols, ["AAPL"]);
  assert.equal(h.Hub.liveState().state, "OPEN");
});

test("LS-3 ein frischer Tick fuehrt die Zahl und die Beschriftung nach", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "hello", priceType: "REALTIME_REFERENCE", source: "TIINGO_IEX_LEVEL6" });
  h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 123.45, Date.parse(OFFEN), 120, 124, 119, 123.45]] });

  const p = a.letzte();
  assert.equal(p.live.price, 123.45);
  assert.equal(p.live.fresh, true);
  assert.equal(p.live.priceType, "REALTIME_REFERENCE");
  assert.equal(p.live.source, "TIINGO_IEX_LEVEL6");
  assert.equal(p.live.high, 124);
  assert.equal(p.snapshot.points.length, 7, "der Snapshot selbst bleibt unangetastet");
  assert.equal(p.freshness.freshnessState, "LIVE");
  assert.equal(!!p.snapshotFreshness, true, "die urspruengliche Bewertung bleibt einsehbar");
});

test("LS-4 ein alter Tick bestimmt die Beschriftung nicht", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 123.45, Date.parse(OFFEN)]] });
  const vorher = a.letzte().label.label;
  assert.equal(vorher, "Markt geöffnet · Live",
    "bei frischem Strom ist das die Zusage, die der Nutzer liest");

  /* Fuenf Minuten ohne Tick. Das Etikett widerruft sich selbst - dafuer
     gibt es den Verfall-Zeitgeber; ohne ihn bliebe "Live" stehen, bis der
     Snapshot-Pfad das naechste Mal nachfragt. */
  h.vor(5 * 60000);
  h.feuere("timeout");
  const p = a.letzte();
  assert.equal(p.live.fresh, false, "ein Titel, der nicht handelt, ist kein Ausfall - aber auch nicht live");
  assert.equal(p.live.price, 123.45, "die letzte bekannte Zahl bleibt sichtbar, mit ihrem Alter");
  assert.equal(p.live.ageMs, 300000);
  assert.equal(p.label.label, "Heute · Stand 10:00",
    "das Etikett faellt auf die Beschriftung des Snapshots zurueck - mit dessen Uhrzeit");
  assert.notEqual(p.label.label, vorher, "und es widerruft sich wirklich");
});

test("LS-5 bei geschlossener Boerse wird gar nicht erst verbunden", async () => {
  const h = welt(SAMSTAG, STROM);
  const a = await aufAktienseite(h);
  assert.equal(h.protokoll.opens, 0);
  assert.equal(h.Hub.liveWanted(), false);
  assert.equal(a.letzte().live.available, true, "eingerichtet ist er - nur gerade nicht sinnvoll");
  assert.equal(a.letzte().live.state, "IDLE");
});

test("LS-6 zwei Titel teilen sich eine Verbindung", async () => {
  const h = welt(OFFEN, STROM, ["AAPL", "NVDA"]);
  await h.Hub.loadIndex();
  const k1 = h.Hub.live("AAPL", () => {});
  await ruhe();
  h.sockets[0].oeffnen();
  const k2 = h.Hub.live("NVDA", () => {});
  await ruhe();

  assert.equal(h.protokoll.opens, 1, "je Titel eine Verbindung waere die Rechnung, die hier vermieden wird");
  const angemeldet = h.sockets[0].befehle("subscribe").reduce((a, n) => a.concat(n.symbols), []);
  assert.deepEqual(angemeldet.sort(), ["AAPL", "NVDA"]);
  k1(); k2();
});

test("LS-7 wer die Seite verlaesst, meldet ab - und der letzte macht das Licht aus", async () => {
  const h = welt(OFFEN, STROM, ["AAPL", "NVDA"]);
  await h.Hub.loadIndex();
  const k1 = h.Hub.live("AAPL", () => {});
  const k2 = h.Hub.live("NVDA", () => {});
  await ruhe();
  h.sockets[0].oeffnen();
  await ruhe();

  k1();
  assert.deepEqual(h.sockets[0].befehle("unsubscribe")[0].symbols, ["AAPL"]);
  assert.equal(h.sockets[0].geschlossen, false, "NVDA sieht noch jemand an");
  k2();
  assert.equal(h.sockets[0].geschlossen, true, "ohne Zuschauer keine Verbindung");
  assert.equal(h.Hub.liveState().state, "IDLE");
});

test("LS-8 ein Abriss faellt auf den Snapshot zurueck und versucht es erneut", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 123.45, Date.parse(OFFEN)]] });
  assert.equal(a.letzte().freshness.freshnessState, "LIVE");

  h.sockets[0].abbruch();
  const p = a.letzte();
  assert.equal(p.live.state, "RECONNECTING");
  assert.equal(p.live.reason, "disconnected");
  assert.equal(p.snapshot.points.length, 7, "der Snapshot-Pfad ist unberuehrt");

  /* Unmittelbar nach dem Abriss ist die letzte Zahl null Sekunden alt.
     Sie als veraltet zu beschriften waere genauso falsch wie sie ewig
     als live zu fuehren - das Etikett haengt am ALTER des Kurses, nicht
     am Zustand der Leitung. Der Widerruf kommt mit dem Verfall. */
  assert.equal(p.label.label, "Markt geöffnet · Live", "null Sekunden alt ist frisch");

  h.vor(95000);
  h.feuere("timeout");
  const spaeter = a.letzte();
  assert.equal(spaeter.live.fresh, false);
  assert.equal(spaeter.label.label.indexOf("Stand") !== -1, true,
    "nach dem Verfall gilt wieder die Beschriftung des Snapshots");

  assert.equal(h.protokoll.opens >= 2, true, "und es wird erneut versucht");
});

test("LS-9 eine Ablehnung wird benannt, nicht verschwiegen", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "denied", symbol: "AAPL", reason: "budgetProtect" });

  const p = a.letzte();
  assert.equal(p.live.reason, "budgetProtect");
  assert.equal(p.live.price, null);
  assert.equal(p.snapshot.points.length, 7);
  assert.equal(p.label.label.indexOf("Stand") !== -1, true);
});

test("LS-10 erschoepftes Kontingent heisst Rueckfall, nicht Rechnung", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "budget", verdict: "WARNING" });
  assert.equal(h.sockets[0].geschlossen, false, "gewarnt ist nicht abgeschaltet");

  /* PROTECT ist das Ende, nicht die Vorstufe zum Ende (Owner-Regel
     17.09.2026). Zwischen 85 und 100 Prozent waere der Strom zwar noch
     moeglich, aber sein Ende dann ein Abbruch statt eines Rueckfalls. */
  h.sockets[0].sagt({ op: "budget", verdict: "PROTECT" });
  assert.equal(h.sockets[0].geschlossen, true);
  assert.equal(a.letzte().live.reason, "budgetProtect");
  assert.equal(h.protokoll.opens, 1, "kein Wiederanlauf gegen eine Grenze");
  assert.equal(a.letzte().snapshot.points.length, 7);
});

test("LS-11 Handelsschluss waehrend der Sitzung schliesst den Strom", async () => {
  const h = welt(OFFEN, STROM);
  await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "session", session: "AFTER" });
  assert.equal(h.sockets[0].geschlossen, true);
  assert.equal(h.Hub.liveState().state, "IDLE");
  assert.equal(h.Hub.liveState().reason, "marketClosed");
});

test("LS-12 ein verstecktes Fenster streamt nicht", async () => {
  const h = welt(OFFEN, STROM);
  await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.w.document.visibilityState = "hidden";
  h.w.document._h.visibilitychange();
  assert.equal(h.sockets[0].geschlossen, true);

  h.w.document.visibilityState = "visible";
  h.w.document._h.visibilitychange();
  assert.equal(h.protokoll.opens, 2, "sichtbar heisst wieder verbinden");
});

test("LS-13 der Strom nennt nie einen Abschluss", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 123.45, Date.parse(OFFEN), 120, 124, 119, 123.45]] });
  const text = JSON.stringify(a.letzte());
  for (const verboten of ["Last Trade", "Last Sale", "Official", "Schlusskurs des Handels"]) {
    assert.equal(text.indexOf(verboten), -1, "gefunden: " + verboten);
  }
  assert.equal(a.letzte().live.note.indexOf("Kein offizieller Abschluss") !== -1, true);
});

test("LS-14 die Zaehlung stimmt und reset() laesst nichts offen", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 1, Date.parse(OFFEN)]] });
  h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 2, Date.parse(OFFEN)]] });
  const s = h.Hub.liveStats();
  assert.equal(s.ticks, 2);
  assert.equal(s.opens, 1);
  assert.equal(s.connected, true);
  a.kuendigen();
  h.Hub.reset();
  assert.equal(h.sockets[0].geschlossen, true);
  assert.equal(h.Hub.liveStats().connected, false);
  assert.equal(h.Hub.liveStats().ticks, 0);
});

test("LS-15 die Kette steht im Befund: Anbieter, Cloudflare, Browser", () => {
  /* Owner §19: Provider Timestamp, Cloudflare Receive, VU State, Client
     Receive, Chart Render. Die ersten drei muessen im Rueckruf ankommen,
     sonst ist die Latenz, die spaeter im Bericht steht, eine Zahl ueber
     die halbe Strecke. */
  const h = welt(OFFEN, STROM);
  return aufAktienseite(h).then((a) => {
    h.sockets[0].oeffnen();
    const providerAt = Date.parse(OFFEN) - 300;
    const cloudflareAt = Date.parse(OFFEN) - 120;
    h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 123.45, cloudflareAt, 120, 124, 119, 123.45, providerAt]] });

    const l = a.letzte().live;
    assert.equal(l.providerAt, new Date(providerAt).toISOString());
    assert.equal(l.providerLagMs, 180, "Anbieter -> Cloudflare");
    assert.equal(typeof l.clientLagMs, "number", "Cloudflare -> Browser");
    assert.equal(l.fresh, true);
  });
});

test("LS-16 ohne Anbieterzeitstempel wird nichts erfunden", () => {
  const h = welt(OFFEN, STROM);
  return aufAktienseite(h).then((a) => {
    h.sockets[0].oeffnen();
    h.sockets[0].sagt({ op: "u", schemaVersion: "vu-live-update-1.1.0", semantics: [SEM("TRADE")], v: [["AAPL", 123.45, Date.parse(OFFEN)]] });
    const l = a.letzte().live;
    assert.equal(l.providerAt, null);
    assert.equal(l.providerLagMs, null, "keine Zahl ist besser als eine geratene");
    assert.equal(l.price, 123.45);
  });
});

/* ---------------------------------------- Verlauf aus dem Strom (13.11.2026) */

/* Welt, in der der Snapshot der laufenden Sitzung noch fehlt: nur der Vortag (16.09.) liegt vor. */
function weltOhneHeute(now, stream, mitVortag) {
  const antworten = {}, eintraege = {};
  if (mitVortag) {
    const s = snap("AAPL", 78, true); s.sessionDate = "2026-09-16"; s.asOf = "2026-09-16T20:00:00.000Z";
    antworten["/snap/AAPL.json"] = s; eintraege.AAPL = eintrag("AAPL", s);
  }
  antworten["/idx.json"] = idx(eintraege, { sessionDate: "2026-09-17", isComplete: false });
  return fenster(antworten, now, stream);
}
/* Ein bestaetigter Trade (Schema 1.1.0, wie quant/api/live-relay-client.js#decode ihn verlangt); quote() ist ein Kursangebot. */
const SEM = (priceType) => ({ priceType, messageForm: "iexTyped", candlePriceType: "REALTIME_REFERENCE" });
const tick = (sym, preis, ms) => ({ op: "u", schemaVersion: "vu-live-update-1.1.0", v: [[sym, preis, ms, preis, preis, preis, preis]], semantics: [SEM("TRADE")] });
const quote = (sym, preis, ms) => ({ op: "u", schemaVersion: "vu-live-update-1.1.0", v: [[sym, preis, ms, preis, preis, preis, preis]], semantics: [SEM("QUOTE")] });
const MIN = 60000;

test("LS-17 ohne Snapshot der laufenden Sitzung baut der Strom den Verlauf (Minutentakt, ab dem zweiten Punkt; Vortag bleibt Original)", async () => {
  const h = weltOhneHeute(OFFEN, STROM, true);
  const a = await aufAktienseite(h);
  assert.equal(a.letzte().snapshot.sessionDate, "2026-09-16", "vor dem ersten Tick: der Vortag, wie bisher");
  h.sockets[0].oeffnen();
  h.sockets[0].sagt(tick("AAPL", 200.1, Date.parse(OFFEN) + 2 * MIN));     /* 10:02 */
  assert.equal(a.letzte().snapshot.fromStream, true, "schon der erste Tick ersetzt den Vortag (Kopf und Kurs sind live)");
  assert.equal(a.letzte().snapshot.points.length, 1);
  h.sockets[0].sagt(tick("AAPL", 200.4, Date.parse(OFFEN) + 2 * MIN + 5000)); /* 10:02, gleiche Minute */
  h.sockets[0].sagt(tick("AAPL", 201.0, Date.parse(OFFEN) + 7 * MIN));     /* 10:07 */
  h.vor(7 * MIN);
  const p = a.letzte();
  assert.equal(p.snapshot.sessionDate, "2026-09-17");
  assert.equal(p.snapshot.fromStream, true);
  assert.equal(p.snapshot.fromStreamSince, "10:02");
  assert.deepEqual(p.snapshot.points, [["10:02", 200.4], ["10:07", 201.0]]);
  assert.equal(p.snapshot.regularComplete, false);
  assert.equal(p.snapshotVorStrom.sessionDate, "2026-09-16", "das Original bleibt Original");
  assert.deepEqual(h.w.VURealtime.IntradaySnapshot.validate(p.snapshot).findings, [], "der Chart verlangt einen gueltigen Snapshot");
  assert.equal(p.live.fromStream, true);
  assert.equal(p.live.priceType, "REALTIME_REFERENCE");
  assert.equal(p.freshness.freshnessState, "LIVE");
});

test("LS-18 ganz ohne Snapshot (neuer Titel) entsteht der Verlauf aus dem Strom, schon ab dem ersten Tick", async () => {
  const h = weltOhneHeute(OFFEN, STROM, false);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt(tick("AAPL", 55.5, Date.parse(OFFEN) + 1 * MIN));
  h.sockets[0].sagt(tick("AAPL", 55.7, Date.parse(OFFEN) + 2 * MIN));
  const p = a.letzte();
  assert.ok(p && p.snapshot, "es gibt einen Verlauf");
  assert.equal(p.snapshot.fromStream, true);
  assert.equal(p.snapshot.points.length, 2);
  assert.equal(p.live.price, 55.7);
});

test("LS-19 Ist der Snapshot der laufenden Sitzung da, bleibt er der Verlauf: der Strom ersetzt ihn nicht", async () => {
  const h = welt(OFFEN, STROM);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt(tick("AAPL", 123.45, Date.parse(OFFEN)));
  const p = a.letzte();
  assert.equal(p.snapshot.fromStream, undefined);
  assert.equal(p.snapshot.points.length, 7);
  assert.equal(p.snapshotVorStrom, undefined);
});

test("LS-20 ein Tick von gestern oder geschlossene Boerse erzeugt keinen Verlauf", async () => {
  const h = weltOhneHeute(OFFEN, STROM, true);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt(tick("AAPL", 200, Date.parse(OFFEN) - 24 * 60 * MIN));   /* Tick von gestern */
  assert.equal(a.letzte().snapshot.sessionDate, "2026-09-16");
  assert.equal(a.letzte().snapshot.fromStream, undefined);
  const g = weltOhneHeute(SAMSTAG, STROM, true);
  const b = await aufAktienseite(g);
  assert.equal(g.protokoll.opens, 0);
  assert.equal(b.letzte().snapshot.fromStream, undefined);
});

test("LS-22 ein Kursangebot (QUOTE) aendert weder Kopfkurs noch Frische noch Linie, ein bestaetigter Trade alles (Steuerung 25.11.2026)", async () => {
  const h = weltOhneHeute(OFFEN, STROM, true);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt(quote("AAPL", 9999, Date.parse(OFFEN) + 2 * MIN));       /* 10:02 Angebot */
  h.sockets[0].sagt(quote("AAPL", 9999, Date.parse(OFFEN) + 7 * MIN));       /* 10:07 Angebot */
  let p = a.letzte();
  assert.equal(p.snapshot.fromStream, undefined, "Angebote bauen keinen Verlauf: der Vortag bleibt");
  assert.equal(p.snapshot.sessionDate, "2026-09-16");
  assert.notEqual(p.live && p.live.price, 9999, "das Angebot ist nicht der Kopfkurs");
  assert.ok(!(p.live && p.live.fresh), "ein Angebot macht den Kurs nicht frisch");
  h.sockets[0].sagt(tick("AAPL", 200.4, Date.parse(OFFEN) + 2 * MIN));       /* 10:02 Trade */
  h.sockets[0].sagt(quote("AAPL", 9999, Date.parse(OFFEN) + 4 * MIN));
  h.sockets[0].sagt(tick("AAPL", 201.0, Date.parse(OFFEN) + 7 * MIN));       /* 10:07 Trade */
  p = a.letzte();
  assert.equal(p.snapshot.fromStream, true);
  assert.deepEqual(p.snapshot.points, [["10:02", 200.4], ["10:07", 201.0]], "nur die Trades stehen in der Linie");
  assert.equal(p.live.price, 201.0, "der Kopfkurs ist der letzte Trade");
  assert.equal(p.live.fresh, true);
});

test("LS-23 derselbe Nachrichtenablauf ergibt in Discover (Hub) und in Quant/Technical (Relay-Client) dieselben Trades und damit dieselbe Punktzahl", async () => {
  const { createRequire } = await import("node:module");
  const decode = createRequire(import.meta.url)(join(root, "quant/api/live-relay-client.js")).decode;
  const t0 = Date.parse(OFFEN);
  /* Zeilen mit 8 Spalten wie der Worker sie sendet (providerAt in Spalte 8, vor dem Empfang) */
  const zeile = (preis, ms, art) => ({ op: "u", schemaVersion: "vu-live-update-1.1.0", v: [["AAPL", preis, ms, preis, preis, preis, preis, ms - 50]], semantics: [SEM(art)] });
  const ablauf = [zeile(200.1, t0 + 2 * MIN, "TRADE"), zeile(9999, t0 + 3 * MIN, "QUOTE"), zeile(200.9, t0 + 7 * MIN, "TRADE"), zeile(9999, t0 + 8 * MIN, "QUOTE")];
  const quant = ablauf.flatMap((m) => decode(m, "AAPL", m.v[0][2] + 100)); /* jede Nachricht im Moment ihres Eintreffens */
  const h = weltOhneHeute(OFFEN, STROM, true);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  ablauf.forEach((m) => h.sockets[0].sagt(m));
  const discover = a.letzte().snapshot.points;
  assert.equal(quant.length, 2);
  assert.equal(discover.length, quant.length, "gleiche Punktzahl");
  assert.deepEqual(discover.map((x) => x[1]), quant.map((x) => x.price), "gleiche Preise");
});

test("LS-24 dieselbe Regel in allen drei Welten: ein QUOTE aendert weder Kopf noch Etikett, ein TRADE aendert beides (Hub und Relay-Client)", async () => {
  const { createRequire } = await import("node:module");
  const decode = createRequire(import.meta.url)(join(root, "quant/api/live-relay-client.js")).decode;
  const t0 = Date.parse(OFFEN);
  const zeile = (preis, ms, art) => ({ op: "u", schemaVersion: "vu-live-update-1.1.0", v: [["AAPL", preis, ms, preis, preis, preis, preis, ms - 50]], semantics: [SEM(art)] });
  const angebot = zeile(9999, t0 + 2 * MIN, "QUOTE"), handel = zeile(200.1, t0 + 3 * MIN, "TRADE");
  /* Quant/Technical (Relay-Client): nur der Trade ergibt einen Kurs */
  assert.equal(decode(angebot, "AAPL", t0 + 2 * MIN + 100).length, 0);
  assert.equal(decode(handel, "AAPL", t0 + 3 * MIN + 100).length, 1);
  /* Discover (Hub): Angebot -> kein Kurs, nicht frisch, Etikett des Vortags; Trade -> Kurs, frisch, Live-Etikett */
  const h = weltOhneHeute(OFFEN, STROM, true);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  h.sockets[0].sagt(angebot);
  let p = a.letzte();
  assert.ok(!(p.live && p.live.fresh) && !(p.live && p.live.price === 9999), "Angebot: Kopf unveraendert, nicht frisch");
  const SS = createRequire(import.meta.url)(join(root, "quant/engines/realtime/source-state.js"));
  const vorher = SS.bestimme({ resolution: p.resolution, snapshot: p.snapshot, live: p.live, now: new Date(t0 + 2 * MIN + 100) });
  assert.match(vorher.label, /heutige Kurse fehlen/);
  h.sockets[0].sagt(handel);
  p = a.letzte();
  assert.equal(p.live.price, 200.1);
  assert.equal(p.live.fresh, true);
});

test("LS-25 Nachrichten ganz ohne Semantik (aelterer ausgelieferter Worker) gelten wie bisher; mit Semantik zaehlt nur ein Trade (Uebergang bis zum Worker-Deploy)", async () => {
  const h = weltOhneHeute(OFFEN, STROM, true);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  const alt = (preis, ms) => ({ op: "u", t: ms, v: [["AAPL", preis, ms, preis, preis, preis, preis, ms - 50]] });  /* Form des produktiven Workers vom 25.11.2026 */
  h.sockets[0].sagt(alt(200.1, Date.parse(OFFEN) + 2 * MIN));
  h.sockets[0].sagt(alt(200.9, Date.parse(OFFEN) + 7 * MIN));
  let p = a.letzte();
  assert.equal(p.snapshot.fromStream, true, "ohne Semantik: wie bisher ein Verlauf aus dem Strom");
  assert.deepEqual(p.snapshot.points, [["10:02", 200.1], ["10:07", 200.9]]);
  assert.equal(p.live.price, 200.9);
  /* sobald der Worker die Semantik sendet, gilt nur noch TRADE */
  h.sockets[0].sagt(quote("AAPL", 9999, Date.parse(OFFEN) + 8 * MIN));
  p = a.letzte();
  assert.equal(p.live.price, 200.9, "ein Angebot mit Semantik aendert den Kopf nicht");
  assert.deepEqual(p.snapshot.points, [["10:02", 200.1], ["10:07", 200.9]]);
  h.sockets[0].sagt(tick("AAPL", 201.5, Date.parse(OFFEN) + 9 * MIN));
  assert.equal(a.letzte().live.price, 201.5);
});

test("LS-26 Rahmen ohne Typfeld (UNSPECIFIED/iexNoTypeField, Worker seit 30.11.) zaehlen wie vor dem Deploy; ein ausdrueckliches QUOTE bleibt verworfen", async () => {
  const h = weltOhneHeute(OFFEN, STROM, true);
  const a = await aufAktienseite(h);
  h.sockets[0].oeffnen();
  const ohneTyp = (preis, ms) => ({ op: "u", schemaVersion: "vu-live-update-1.1.0", t: ms, v: [["AAPL", preis, ms, preis, preis, preis, preis, ms - 50]], semantics: [{ priceType: "UNSPECIFIED", messageForm: "iexNoTypeField", candlePriceType: "REALTIME_REFERENCE" }] });
  h.sockets[0].sagt(ohneTyp(200.1, Date.parse(OFFEN) + 2 * MIN));
  assert.equal(a.letzte().live.price, 200.1, "Rahmen ohne Typfeld bewegt den Kopf");
  h.sockets[0].sagt(quote("AAPL", 9999, Date.parse(OFFEN) + 3 * MIN));
  assert.equal(a.letzte().live.price, 200.1, "ein QUOTE aendert nichts");
  h.sockets[0].sagt(tick("AAPL", 201.5, Date.parse(OFFEN) + 4 * MIN));
  assert.equal(a.letzte().live.price, 201.5, "ein TRADE zaehlt weiter");
});

test("LS-27 der Kopf des Zeitraum-Charts (1J usw.) fuehrt bei offener Boerse und frischem Tick den Live-Kurs mit Etikett nach, der Schluss bleibt sonst", () => {
  const d = src("discover/ui/detail.js");
  /* Haken im Tick-Weg: heroNachfuehren ruft den Kopf des Zeitraum-Charts mit */
  assert.match(d, /function heroNachfuehren\(detail, state\) \{\s*var knoten = state && state\.heroPreisKnoten; if \(state && state\.chartKopfLive\) state\.chartKopfLive\(\);/);
  /* der Kopf nimmt heroKurs (nur frischer Tick bei offener Boerse) und die Quelle aus SourceState */
  assert.match(d, /state\.chartKopfLive = kopfPreis \? function \(\) \{\s*var k = heroKurs\(state\.detail, state\);\s*if \(!k\.hat \|\| !isNum\(k\.preis\)\) return;/);
  assert.match(d, /SS\.bestimme\(\{ resolution: D\.LiveHub/);
  /* Zeitraumwechsel: beide Zeichner setzen den Haken zurueck, 1T fuehrt sich selbst nach; dazu der Europa-1T (letzter Handelstag, ohne Live-Kurs) */
  assert.equal((d.match(/state\.chartKopfLive = null;/g) || []).length, 3);
});

test("LS-21 die Detailseite beschriftet den Verlauf aus dem Strom ehrlich und holt die Startlinie aus der Tagesreihe", () => {
  const d = src("discover/ui/detail.js");
  assert.match(d, /Verlauf ab " \+ uhr\.zeit\(snap\.fromStreamSince\) \+ " aus dem Live-Strom/, "Uhrzeit in deutscher Zeit (Owner 10.12.2026)");
  assert.match(d, /snap\.fromStream && letzterTag < snap\.sessionDate/);
  assert.match(d, /Der Verlauf beginnt gleich/, "mit nur einem Punkt: Kopf live, Linie folgt");
  assert.match(d, /vortagSchlussAusTagesreihe\(state && state\.dailyPoints, heute\)/, "Tagesveraenderung gegen den Vortagesschluss der Tagesreihe");
});
