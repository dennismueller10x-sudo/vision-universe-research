/* =========================================================================
   VISION UNIVERSE — workers/vu-ask/tests/vu-ask.test.mjs

   Aus Pappe sind nur der Speicher des Durable Object und die Anthropic-
   API. Tor, Budget, Uebersetzung und Validierung laufen im Original.
   ========================================================================= */
import test from "node:test";
import assert from "node:assert/strict";
import { AskGate, cleanQuestion, cacheText, followUpPrompt } from "../src/gate.mjs";
import worker from "../src/index.mjs";
import { admit, costOf, limitsFrom, worstCase } from "../src/budget.mjs";
import { translate, statusOf } from "../src/translate.mjs";
import { OUTPUT_SCHEMA, FIELD_IDS, SYSTEM_PROMPT, CHARTBILD_TOOL } from "../src/catalog.mjs";
import { buildRequest, cleanWorkspaceId } from "../src/claude.mjs";

function memoryStorage() {
  const m = new Map();
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  return {
    map: m,
    async get(k) { return Array.isArray(k) ? new Map(k.filter((x) => m.has(x)).map((x) => [x, clone(m.get(x))])) : clone(m.get(k)); },
    async put(k, v) { if (typeof k === "object") for (const [a, b] of Object.entries(k)) m.set(a, clone(b)); else m.set(k, clone(v)); },
    async delete(k) { for (const x of [].concat(k)) m.delete(x); },
    async list({ prefix = "", limit = Infinity, reverse = false } = {}) {
      let keys = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      if (reverse) keys.reverse();
      return new Map(keys.slice(0, limit).map((k) => [k, clone(m.get(k))]));
    },
  };
}

const MINERVINI_ANSWER = {
  kind: "screen", understood: "Aktien auf neuem 52-Wochen-Hoch mit 300 Mio. bis 2 Mrd. $ Marktkapitalisierung im Minervini-Raster.",
  filters: [
    { field: "newHigh52w", op: "is", value: null, value2: null, values: [], flag: true },
    { field: "marketCap", op: "between", value: 3e8, value2: 2e9, values: [], flag: null },
  ],
  tickers: [], show: ["qualityFactor", "growthFactor", "momentumFactor", "valueFactor"],
  supertrader: { strategy: "MINERVINI_VCP", mode: "require" }, chartbild: false,
  sort: { field: "marketCap", dir: "desc" }, limit: 25,
  missing: [{ wish: "Quant-Gesamtscore", type: "withheld" }], notes: [],
};

function anthropic(output, { status = 200, stop = "end_turn", usage = { input_tokens: 5000, output_tokens: 300 } } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    if (status !== 200) return new Response(JSON.stringify({ type: "error", error: { type: "overloaded_error" } }), { status });
    return new Response(JSON.stringify({ stop_reason: stop, usage, content: [{ type: "text", text: JSON.stringify(output) }] }), { status: 200 });
  };
  fn.calls = calls;
  return fn;
}

const ENV = { VU_ASK_ENABLED: "true", ANTHROPIC_API_KEY: "sk-test", VU_ASK_ADMIN_KEY: "admin-geheim" };

function makeGate(env = ENV, fetchImpl = anthropic(MINERVINI_ANSWER), now = Date.parse("2026-09-29T12:00:00Z")) {
  const storage = memoryStorage();
  const clock = { t: now };
  const gate = new AskGate({ storage }, env, { fetchImpl, now: () => clock.t });
  return { gate, storage, fetchImpl, clock };
}

function ask(gate, question, { ip = "1.2.3.4", clientId = "client-aaaaaaaa", token } = {}) {
  return gate.fetch(new Request("https://gate/ask", {
    method: "POST", headers: { "x-vu-ip": ip },
    body: JSON.stringify({ question, clientId, turnstileToken: token }),
  })).then(async (r) => ({ status: r.status, body: await r.json() }));
}

/* ------------------------------------------------------------ Katalog */

test("Das Antwortschema kennt nur freigegebene Screener-Felder", () => {
  assert.ok(FIELD_IDS.includes("newHigh52w"));
  assert.ok(FIELD_IDS.includes("fcfGrowth"));
  assert.ok(!FIELD_IDS.includes("quantScore"), "der zurueckgehaltene Gesamtscore darf nicht filterbar sein");
  assert.match(SYSTEM_PROMPT, /quantScore \| /, "als nicht verfuegbar benannt, damit er als Luecke gemeldet wird");
  const json = JSON.stringify(OUTPUT_SCHEMA);
  assert.ok(!/minimum|maximum|minLength|maxLength/.test(json), "Structured Outputs kennen keine Zahlengrenzen");
});

test("Die Anfrage an Anthropic ist Haiku mit erzwungenem Schema und ohne Schluessel im Text", () => {
  const req = buildRequest({ model: "claude-haiku-4-5", question: "Test", maxOutputTokens: 1200 });
  assert.equal(req.model, "claude-haiku-4-5");
  assert.equal(req.output_config.format.type, "json_schema");
  assert.equal(req.max_tokens, 1200);
  assert.ok(!("thinking" in req));
});

/* ---------------------------------------------------------- Uebersetzung */

test("Die Minervini-Beispielfrage wird zu einer gueltigen Screener-Abfrage", () => {
  const r = translate(MINERVINI_ANSWER);
  const f = r.query.groups[0].filters;
  assert.deepEqual(f.map((x) => [x.field, x.op, x.value, x.value2]), [["newHigh52w", "is", true, null], ["marketCap", "between", 3e8, 2e9]]);
  assert.deepEqual(r.supertrader, { strategy: "MINERVINI_VCP", mode: "require" });
  assert.equal(statusOf(r), "partial", "Quant-Gesamtscore fehlt -> teilweise beantwortet");
});

test("Ungueltige Filter werden weggelassen und benannt, nicht repariert", () => {
  const r = translate({ ...MINERVINI_ANSWER, filters: [{ field: "pe", op: "in", value: null, value2: null, values: ["x"], flag: null },
    { field: "marketCap", op: "gt", value: null, value2: null, values: [], flag: null }] });
  assert.equal(r.query.groups[0].filters.length, 0);
  assert.deepEqual(r.dropped, ["pe", "marketCap"]);
  assert.ok(r.notes.some((n) => n.includes("pe")));
});

test("Einzelwertfrage: Ticker werden geprueft, Luecken fuehren zu 'gap'", () => {
  const stock = translate({ ...MINERVINI_ANSWER, kind: "stock", filters: [], tickers: ["nvda", "<script>"], show: ["fcfGrowth"], supertrader: { strategy: "NONE", mode: "none" }, missing: [] });
  assert.deepEqual(stock.tickers, ["NVDA"]);
  assert.equal(stock.query, null);
  assert.equal(statusOf(stock), "ok");
  const gap = translate({ ...MINERVINI_ANSWER, kind: "stock", filters: [], tickers: [], show: [], missing: [{ wish: "Insiderkaeufe", type: "field" }] });
  assert.equal(statusOf(gap), "gap");
});

test("Chartbild-Werkzeug: registriert, nur lesend, nur fuer bestimmte Aktien", () => {
  assert.equal(CHARTBILD_TOOL.name, "getChartbildLage");
  assert.equal(CHARTBILD_TOOL.readOnly, true);
  assert.ok(OUTPUT_SCHEMA.required.includes("chartbild"));
  assert.match(SYSTEM_PROMPT, /getChartbildLage/);
  assert.match(SYSTEM_PROMPT, /soll ich kaufen.*bleibt forecast/);
  assert.match(SYSTEM_PROMPT, /tiStructure: .*CORRECTION_IN_UPTREND \(Rücksetzer im Aufwärtstrend\)/);
  for (const id of ["tiOutlook", "tiStructure", "tiElliottApplicable"]) assert.ok(FIELD_IDS.includes(id), id);
  const stock = { ...MINERVINI_ANSWER, kind: "stock", filters: [], tickers: ["nvda"], show: [], supertrader: { strategy: "NONE", mode: "none" }, missing: [] };
  assert.equal(translate({ ...stock, chartbild: true }).chartbild, true);
  assert.equal(translate({ ...stock, chartbild: "ja" }).chartbild, false, "nur echtes true");
  assert.equal(translate({ ...stock, tickers: [], chartbild: true }).chartbild, false, "ohne Ticker kein Werkzeug");
  assert.equal(translate({ ...MINERVINI_ANSWER, chartbild: true }).chartbild, false, "Suche ruft das Werkzeug nicht auf");
  const screen = translate({ ...MINERVINI_ANSWER, supertrader: { strategy: "NONE", mode: "none" }, filters: [{ field: "tiStructure", op: "in", value: null, value2: null, values: ["CORRECTION_IN_UPTREND"], flag: null }] });
  assert.deepEqual(screen.query.groups[0].filters.map((f) => [f.field, f.value]), [["tiStructure", ["CORRECTION_IN_UPTREND"]]]);
  assert.match(followUpPrompt("und Elliott?", { question: "Chartbild NVDA", kind: "stock", tickers: ["NVDA"], chartbild: true }), /"chartbild":true/);
});

test("Fuellwoerter und Satzzeichen teilen sich einen Cache-Eintrag", () => {
  assert.equal(cacheText("Äh, zeig mir bitte mal Aktien auf 52W-Hoch!"), cacheText("zeig mir Aktien auf 52W-Hoch"));
  assert.notEqual(cacheText("KGV unter 15"), cacheText("KGV unter 1.5"));
  assert.equal(cleanQuestion("  a  "), null);
  assert.equal(cleanQuestion("x".repeat(401)), null);
});

/* ---------------------------------------------------------------- Budget */

test("Kosten: echte Token nach Haiku-Preisen, unbekanntes Modell ohne Preis", () => {
  assert.equal(costOf("claude-haiku-4-5", { input_tokens: 1e6, output_tokens: 0 }), 1);
  assert.equal(costOf("claude-haiku-4-5", { input_tokens: 0, output_tokens: 1e6 }), 5);
  assert.equal(costOf("claude-opus-5-5", { input_tokens: 1 }), null);
  assert.equal(worstCase("claude-opus-5-5", 100, 100), null);
});

test("admit: jede Grenze greift fuer sich", () => {
  const limits = limitsFrom({ ...ENV, VU_ASK_MONTHLY_USD: "1", VU_ASK_TOTAL_USD: "2", VU_ASK_GLOBAL_DAILY: "5" });
  const base = { limits, reserve: 0.01, user: { llm: 0 }, day: { llm: 0 }, month: { usd: 0 }, total: { usd: 0 } };
  assert.deepEqual(admit(base), { ok: true });
  assert.equal(admit({ ...base, user: { llm: 1 } }).reason, "USER_DAILY_LIMIT");
  assert.equal(admit({ ...base, day: { llm: 5 } }).reason, "GLOBAL_DAILY_LIMIT");
  assert.equal(admit({ ...base, month: { usd: 0.995 } }).reason, "MONTHLY_BUDGET");
  assert.equal(admit({ ...base, total: { usd: 1.995 } }).reason, "TOTAL_BUDGET");
  assert.equal(admit({ ...base, reserve: null }).reason, "UNPRICED_MODEL");
  assert.equal(admit({ ...base, limits: limitsFrom({}) }).reason, "DISABLED", "ohne ausdrueckliches Einschalten aus");
});

/* ------------------------------------------------------------------ Tor */

test("Eine Frage pro Nutzer und Tag; die zweite erreicht Anthropic nicht", async () => {
  const { gate, fetchImpl } = makeGate();
  const a = await ask(gate, "Welche Aktien stehen auf einem neuen Jahreshoch und passen zu Minervini?");
  assert.equal(a.status, 200);
  assert.equal(a.body.source, "claude");
  assert.equal(a.body.quota.remainingToday, 0);
  const b = await ask(gate, "Und welche Tech-Aktien haben eine hohe Marge?");
  assert.equal(b.status, 429);
  assert.equal(b.body.reason, "USER_DAILY_LIMIT");
  assert.equal(fetchImpl.calls.length, 1);
});

test("Neue Browserkennung am selben Anschluss hilft nicht - neuer Tag schon", async () => {
  const { gate, clock } = makeGate();
  await ask(gate, "Frage eins zu Aktien");
  const sameIp = await ask(gate, "Frage zwei zu Aktien", { clientId: "client-bbbbbbbb" });
  assert.equal(sameIp.body.reason, "USER_DAILY_LIMIT");
  clock.t += 864e5;
  const tomorrow = await ask(gate, "Frage zwei zu Aktien", { clientId: "client-bbbbbbbb" });
  assert.equal(tomorrow.status, 200);
});

test("Dieselbe Frage (anders geschrieben) kommt aus dem Cache: kostenlos, ohne Kontingent", async () => {
  const { gate, fetchImpl } = makeGate();
  await ask(gate, "Zeig mir Aktien auf 52-Wochen-Hoch", { ip: "1.1.1.1" });
  const again = await ask(gate, "äh zeig mir bitte Aktien auf 52-Wochen-Hoch!", { ip: "2.2.2.2", clientId: "client-cccccccc" });
  assert.equal(again.body.source, "cache");
  assert.equal(again.body.quota.remainingToday, 1);
  assert.equal(fetchImpl.calls.length, 1);
});

test("Monatsbudget: die Reservierung des schlechtesten Falls sperrt vor dem Aufruf", async () => {
  /* Grenze knapp ueber dem schlechtesten Fall einer Frage (Systemtext + Schema, ca. 0,0203 $; Europa-Suchen 20.12.2026). */
  const env = { ...ENV, VU_ASK_MONTHLY_USD: "0.025", VU_ASK_PER_USER_DAILY: "100" };
  const { gate, fetchImpl, storage } = makeGate(env, anthropic(MINERVINI_ANSWER, { usage: { input_tokens: 5000, output_tokens: 1200 } }));
  let refused = null;
  for (let i = 0; i < 10 && !refused; i++) {
    const r = await ask(gate, "Frage Nummer " + i + " zu Aktien");
    if (r.status !== 200) refused = r;
  }
  assert.equal(refused.body.reason, "MONTHLY_BUDGET");
  const month = storage.map.get("m:2026-09");
  assert.ok(month.usd <= 0.025, "gebucht " + month.usd + " liegt nicht ueber der Grenze");
  assert.ok(fetchImpl.calls.length >= 1 && fetchImpl.calls.length < 10);
});

test("Gleichzeitige Fragen koennen die Grenze nicht gemeinsam ueberschreiten", async () => {
  const env = { ...ENV, VU_ASK_GLOBAL_DAILY: "3", VU_ASK_PER_USER_DAILY: "100" };
  const { gate, fetchImpl } = makeGate(env);
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => ask(gate, "Parallele Frage " + i, { ip: "9.9.9." + i })));
  assert.equal(all.filter((r) => r.status === 200).length, 3);
  assert.equal(fetchImpl.calls.length, 3);
});

test("Anthropic-Fehler: keine Kosten, Kontingent zurueck, Tagesgrenze bleibt belastet", async () => {
  const { gate, storage } = makeGate(ENV, anthropic(null, { status: 529 }));
  const r = await ask(gate, "Welche Aktien sind guenstig bewertet?");
  assert.equal(r.status, 502);
  assert.equal(r.body.code, "UPSTREAM_overloaded_error");
  assert.match(r.body.detail, /^529/);
  assert.equal(r.body.quota.remainingToday, 1);
  assert.equal(storage.map.get("m:2026-09").usd, 0);
  assert.equal(storage.map.get("d:2026-09-29").llm, 1);
});

test("Berechneter Fehlschlag (abgeschnitten) gibt das Nutzerkontingent NICHT zurueck", async () => {
  const { gate } = makeGate(ENV, anthropic({}, { stop: "max_tokens" }));
  const r = await ask(gate, "Welche Aktien sind guenstig bewertet?");
  assert.equal(r.status, 502);
  assert.equal(r.body.quota.remainingToday, 0);
  const r2 = await ask(gate, "Eine andere Frage zu Aktien bitte");
  assert.equal(r2.status, 429);
  assert.equal(r2.body.reason, "USER_DAILY_LIMIT");
});

test("Ohne Schalter, ohne Schluessel: keine Anfrage hinaus", async () => {
  for (const env of [{ ...ENV, VU_ASK_ENABLED: "false" }, { ...ENV, ANTHROPIC_API_KEY: "" }]) {
    const { gate, fetchImpl } = makeGate(env);
    const r = await ask(gate, "Irgendeine Frage zu Aktien");
    assert.notEqual(r.status, 200);
    assert.equal(fetchImpl.calls.length, 0);
  }
});

test("Bot-Pruefung: ohne gueltiges Turnstile-Token geht nichts an Anthropic", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    if (url.includes("turnstile")) return new Response(JSON.stringify({ success: false }));
    return anthropic(MINERVINI_ANSWER)(url, init);
  };
  const { gate, storage } = makeGate({ ...ENV, TURNSTILE_SECRET: "ts" }, fetchImpl);
  const r = await ask(gate, "Frage ohne Token zu Aktien", { token: "falsch" });
  assert.equal(r.body.reason, "BOT_CHECK");
  assert.ok(!calls.some((u) => u.includes("anthropic")));
  assert.equal(storage.map.get("m:2026-09"), undefined, "nichts reserviert");
});

test("Dauerfeuer von einem Anschluss wird auch fuer Cache-Treffer gebremst", async () => {
  const { gate } = makeGate({ ...ENV, VU_ASK_REQUESTS_PER_IP_DAILY: "3" });
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await ask(gate, "Zeig mir Aktien auf 52-Wochen-Hoch")).status);
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
});

test("Es wird keine IP-Adresse gespeichert", async () => {
  const { gate, storage } = makeGate();
  await ask(gate, "Welche Aktien haben starkes Momentum?", { ip: "203.0.113.77" });
  assert.ok(![...storage.map.keys()].some((k) => k.includes("203.0.113.77")));
  assert.ok(!JSON.stringify([...storage.map.values()]).includes("203.0.113.77"));
});

/* ------------------------------------------------------------- Lernen */

test("Lernbericht: fehlende Daten nach Haeufigkeit, nicht verstandene Fragen", async () => {
  const gapAnswer = { ...MINERVINI_ANSWER, kind: "stock", filters: [], tickers: [], show: [], supertrader: { strategy: "NONE", mode: "none" },
    missing: [{ wish: "Insiderkaeufe", type: "field" }] };
  const { gate } = makeGate({ ...ENV, VU_ASK_PER_USER_DAILY: "100" }, anthropic(gapAnswer));
  await ask(gate, "Wo haben Insider zuletzt gekauft?");
  await ask(gate, "Bei welchen Firmen kaufen die Chefs selbst Aktien?");
  const report = await gate.report(50);
  assert.equal(report.missingData[0].wish, "Insiderkaeufe");
  assert.equal(report.missingData[0].count, 2);
  assert.equal(report.missingData[0].examples.length, 2);
  assert.equal(report.byStatus.gap, 2);
  assert.equal(report.notUnderstood.length, 2);
  assert.ok(report.spend.totalUsd > 0);
});

/* ---------------------------------------------------------- Eingang */

function fakeEnv(env = ENV) {
  const { gate } = makeGate(env);
  return { ...env, VU_ASK_GATE: { idFromName: () => "id", get: () => ({ fetch: (u, init) => gate.fetch(new Request(u, init)) }) } };
}

test("Eingang: fremde Herkunft und fehlender Admin-Key werden abgewiesen", async () => {
  const env = fakeEnv();
  const foreign = await worker.fetch(new Request("https://ask.example/v1/ask", { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" }), env);
  assert.equal(foreign.status, 403);
  const report = await worker.fetch(new Request("https://ask.example/v1/admin/report", { headers: { authorization: "Bearer falsch" } }), env);
  assert.equal(report.status, 401);
  const ok = await worker.fetch(new Request("https://ask.example/v1/admin/report", { headers: { authorization: "Bearer admin-geheim" } }), env);
  assert.equal(ok.status, 200);
  const big = await worker.fetch(new Request("https://ask.example/v1/ask", { method: "POST", headers: { origin: "https://research.visionuniverse.de" }, body: "x".repeat(9000) }), env);
  assert.equal(big.status, 413);
});

test("Eingang: eigene Seite bekommt Antwort mit CORS-Kopf", async () => {
  const env = fakeEnv();
  const r = await worker.fetch(new Request("https://ask.example/v1/ask", {
    method: "POST", headers: { origin: "https://research.visionuniverse.de", "cf-connecting-ip": "5.5.5.5" },
    body: JSON.stringify({ question: "Welche Aktien stehen auf einem Jahreshoch?", clientId: "client-dddddddd" }),
  }), env);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "https://research.visionuniverse.de");
  const body = await r.json();
  assert.equal(body.result.kind, "screen");
});

test("Ohne eingerichtetes Salz erzeugt das Tor selbst eines und behaelt es", async () => {
  const { gate, storage } = makeGate();
  await ask(gate, "Erste Frage zu Aktien");
  const salt = storage.map.get("salt");
  assert.match(salt, /^[0-9a-f]{64}$/);
  await ask(gate, "Zweite Frage zu Aktien", { ip: "8.8.8.8", clientId: "client-eeeeeeee" });
  assert.equal(storage.map.get("salt"), salt);
});

/* ------------------------------------------------------- Zugangsschranke */

test("Zugangsschranke: ohne oder mit falschem Passwort kein Zugriff, nichts gezaehlt", async () => {
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256").update("VU-TEST-PASS-WORT").digest("hex");
  const env = fakeEnv({ ...ENV, VU_ASK_ACCESS_HASH: hash });
  const req = (pw) => new Request("https://ask.example/v1/ask", {
    method: "POST", headers: { origin: "https://research.visionuniverse.de", "cf-connecting-ip": "6.6.6.6", ...(pw ? { "x-vu-access": pw } : {}) },
    body: JSON.stringify({ question: "Welche Aktien stehen auf einem Jahreshoch?", clientId: "client-ffffffff" }),
  });
  assert.equal((await worker.fetch(req(), env)).status, 401);
  assert.equal((await worker.fetch(req("falsch"), env)).status, 401);
  const q = await worker.fetch(new Request("https://ask.example/v1/quota?client=x", { headers: { "x-vu-access": "falsch" } }), env);
  assert.equal(q.status, 401);
  const ok = await worker.fetch(req("VU-TEST-PASS-WORT"), env);
  assert.equal(ok.status, 200);
  const pre = await worker.fetch(new Request("https://ask.example/v1/ask", { method: "OPTIONS", headers: { origin: "https://research.visionuniverse.de" } }), env);
  assert.match(pre.headers.get("access-control-allow-headers"), /x-vu-access/);
});

test("Zugangsschranke: eigenes Passwort als Secret gilt zusaetzlich zum Hash", async () => {
  const env = fakeEnv({ ...ENV, VU_ASK_ACCESS_HASH: "0".repeat(64), VU_ASK_ACCESS_PASSWORD: "mein-passwort" });
  const r = await worker.fetch(new Request("https://ask.example/v1/quota?client=x", { headers: { "x-vu-access": "mein-passwort" } }), env);
  assert.equal(r.status, 200);
});

test("Konfiguration: Beta-Grenzen (harte Geldgrenze ist das Prepaid-Guthaben)", async () => {
  const { readFileSync } = await import("node:fs");
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const v = (k) => Number((toml.match(new RegExp(k + ' = "([^"]+)"')) || [])[1]);
  assert.ok(v("VU_ASK_MONTHLY_USD") > 0 && v("VU_ASK_GLOBAL_DAILY") > 0);
  assert.match(toml, /VU_ASK_MODEL = "claude-haiku-4-5"/);
  assert.equal(v("VU_ASK_PER_USER_DAILY"), 10);
  assert.match(toml, /VU_ASK_ACCESS_HASH = "[0-9a-f]{64}"/);
});

test("Zugangsschranke: der Admin-Key oeffnet sie fuer den Live-Test", async () => {
  const env = fakeEnv({ ...ENV, VU_ASK_ACCESS_HASH: "0".repeat(64) });
  const r = await worker.fetch(new Request("https://ask.example/v1/quota?client=x", { headers: { "x-vu-access": "admin-geheim" } }), env);
  assert.equal(r.status, 200);
});

test("Leeres Anthropic-Guthaben: saubere Meldung, keine Kosten, 15 Minuten keine weiteren Aufrufe", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } }), { status: 400 });
  };
  const { gate, storage, clock } = makeGate({ ...ENV, VU_ASK_PER_USER_DAILY: "100" }, fetchImpl);
  const a = await ask(gate, "Erste Frage zu Aktien");
  assert.equal(a.body.reason, "CREDIT_EXHAUSTED");
  assert.match(a.body.message, /aufgebraucht/);
  assert.equal(a.body.quota.remainingToday, 100, "Kontingent zurueck");
  assert.equal(storage.map.get("m:2026-09").usd, 0);
  await ask(gate, "Zweite Frage zu Aktien");
  assert.equal(calls.length, 1, "innerhalb von 15 Minuten kein zweiter Aufruf");
  clock.t += 16 * 60e3;
  await ask(gate, "Dritte Frage zu Aktien");
  assert.equal(calls.length, 2, "danach ein neuer Versuch - eine Aufladung wirkt ohne Eingriff");
});

test("Modell: nur Haiku hat einen Preis - jedes andere Modell wird nicht aufgerufen", async () => {
  const { gate, fetchImpl } = makeGate({ ...ENV, VU_ASK_MODEL: "claude-fable-5-1" });
  const r = await ask(gate, "Welche Aktien stehen auf einem Jahreshoch?");
  assert.notEqual(r.status, 200);
  assert.equal(fetchImpl.calls.length, 0);
});

test("Workspace-ID wird mitgeschickt, wenn gesetzt - sonst nicht", async () => {
  const withWs = makeGate({ ...ENV, ANTHROPIC_WORKSPACE_ID: "wrkspc_test" });
  await ask(withWs.gate, "Welche Aktien stehen auf einem Jahreshoch?");
  assert.equal(withWs.fetchImpl.calls[0].headers["anthropic-workspace-id"], "wrkspc_test");
  const without = makeGate();
  await ask(without.gate, "Welche Aktien stehen auf einem Jahreshoch?");
  assert.ok(!("anthropic-workspace-id" in without.fetchImpl.calls[0].headers));
});

test("Workspace-ID: nur die Form wrkspc_… wird verwendet, Leerzeichen entfernt", () => {
  assert.equal(cleanWorkspaceId(" wrkspc_01AbC \n"), "wrkspc_01AbC");
  assert.equal(cleanWorkspaceId("Default"), null);
  assert.equal(cleanWorkspaceId("sk-ant-api03-xyz"), null);
  assert.equal(cleanWorkspaceId(""), null);
});

test("Nachfrage: vorherige Frage und Interpretation gehen mit, neuer Cache-Schluessel", async () => {
  const { gate, fetchImpl } = makeGate({ ...ENV, VU_ASK_PER_USER_DAILY: "100" });
  await ask(gate, "Aktien mit hohem Umsatzwachstum");
  const r = await gate.fetch(new Request("https://gate/ask", { method: "POST", headers: { "x-vu-ip": "1.2.3.4" },
    body: JSON.stringify({ question: "nicht 20 Prozent, sondern positiv", clientId: "client-aaaaaaaa",
      previous: { question: "Aktien mit hohem Umsatzwachstum", kind: "screen", filters: [["revenueGrowth", "gt", 0.2, null]], tickers: [], show: [], supertrader: null } }) }));
  assert.equal(r.status, 200);
  assert.equal(fetchImpl.calls.length, 2);
  const sent = fetchImpl.calls[1].body.messages[0].content;
  assert.match(sent, /VORHERIGE FRAGE: Aktien mit hohem Umsatzwachstum/);
  assert.match(sent, /revenueGrowth/);
  assert.match(sent, /NEUE NACHRICHT \(Korrektur oder Ergaenzung\): nicht 20 Prozent, sondern positiv/);
});

test("Nachfrage: unbrauchbarer Kontext wird ignoriert", async () => {
  const { followUpPrompt } = await import("../src/gate.mjs");
  assert.equal(followUpPrompt("Frage zu Aktien", null), "Frage zu Aktien");
  assert.equal(followUpPrompt("Frage zu Aktien", { question: "x" }), "Frage zu Aktien");
  assert.ok(followUpPrompt("Neu", { question: "Alte Frage", filters: "kaputt" }).includes("VORHERIGE FRAGE: Alte Frage"));
});

test("spoken misrecognitions are interpreted by sound, not marked unclear", () => {
  assert.match(SYSTEM_PROMPT, /SPRACHEINGABE/);
  assert.match(SYSTEM_PROMPT, /"Ganzow".*-> Quant Score/);
  assert.match(SYSTEM_PROMPT, /NICHT unclear/);
});

test("the cache key carries a prompt fingerprint so a changed prompt never serves old answers", async () => {
  const { PROMPT_FINGERPRINT } = await import("../src/gate.mjs");
  assert.match(PROMPT_FINGERPRINT, /^[0-9a-f]{1,8}$/);
});

/* ------------------------------------------------- App-Herkunft (Strang P) */

test("Eingang: die Capacitor-App (iOS und Android) darf fragen, auch wenn die Variable sie nicht nennt", async () => {
  const env = fakeEnv({ ...ENV, VU_ASK_ALLOWED_ORIGINS: "https://research.visionuniverse.de" });
  for (const origin of ["capacitor://localhost", "https://localhost"]) {
    const pre = await worker.fetch(new Request("https://ask.example/v1/ask", { method: "OPTIONS", headers: { origin } }), env);
    assert.equal(pre.status, 204, origin);
    assert.equal(pre.headers.get("access-control-allow-origin"), origin);
    const r = await worker.fetch(new Request("https://ask.example/v1/ask", {
      method: "POST", headers: { origin, "cf-connecting-ip": "7.7.7.7" },
      body: JSON.stringify({ question: "Welche Aktien stehen auf einem Jahreshoch?", clientId: "client-app00001" }),
    }), env);
    assert.equal(r.status, 200, origin);
    assert.equal(r.headers.get("access-control-allow-origin"), origin);
  }
});

test("Eingang: fremde Herkunft bekommt einen Klartext statt nur eines Codes", async () => {
  const r = await worker.fetch(new Request("https://ask.example/v1/ask", { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" }), fakeEnv());
  const body = await r.json();
  assert.equal(body.reason, "ORIGIN_NOT_ALLOWED");
  assert.ok(body.message.length > 10);
});

test("wrangler.toml nennt die App-Herkuenfte", async () => {
  const fs = await import("node:fs");
  const toml = fs.readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const line = toml.split("\n").find((l) => l.startsWith("VU_ASK_ALLOWED_ORIGINS"));
  for (const o of ["https://research.visionuniverse.de", "capacitor://localhost", "https://localhost"]) assert.ok(line.includes(o), o);
});

test("Zustandsbericht fuers Protokoll enthaelt nie Fragetexte", async () => {
  const { summarize } = await import("../scripts/report-summary.mjs");
  const report = {
    generatedAt: "2026-11-09T00:00:00Z", spend: { totalUsd: 0.1, monthUsd: 0.1, todayQuestions: 1 },
    limits: { enabled: true, model: "claude-haiku-4-5", apiKeyPresent: true, botCheck: false, perUserDaily: 10 },
    logged: 2, byStatus: { error: 1, ok: 1 },
    notUnderstood: [{ at: "t1", question: "GEHEIME-FRAGE Max Mustermann", status: "error", error: "UPSTREAM_authentication_error | 401 invalid x-api-key" }],
    recent: [{ at: "t1", question: "GEHEIME-FRAGE Max Mustermann", status: "error", source: "claude", fields: ["marketCap"] }],
    missingData: [{ wish: "x", examples: ["GEHEIME-FRAGE"] }],
  };
  const out = JSON.stringify(summarize(report));
  assert.ok(!out.includes("GEHEIME-FRAGE"));
  assert.match(out, /UPSTREAM_authentication_error/);
  assert.match(out, /"apiKeyPresent":true/);
});

/* ------------------------------------------- Konto-Limit und Turnstile-Schalter (21.11.2026) */

function askAs(gate, question, { ip = "1.2.3.4", clientId = "client-aaaaaaaa", account } = {}) {
  return gate.fetch(new Request("https://gate/ask", {
    method: "POST", headers: { "x-vu-ip": ip, ...(account ? { "x-vu-account": account } : {}) },
    body: JSON.stringify({ question, clientId }),
  })).then(async (r) => ({ status: r.status, body: await r.json() }));
}

test("Konto-Limit: Konten zaehlen je Konto, nicht je Anschluss", async () => {
  const env = { ...ENV, VU_ASK_PER_USER_DAILY: "1", VU_ASK_PER_ACCOUNT_DAILY: "2" };
  const { gate } = makeGate(env);
  const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
  /* zwei Konten hinter derselben Adresse sperren sich nicht gegenseitig */
  assert.equal((await askAs(gate, "Aktien mit hohem Momentum bitte", { account: A })).status, 200);
  assert.equal((await askAs(gate, "Aktien mit niedrigem KGV bitte", { account: A })).status, 200);
  const dritte = await askAs(gate, "Aktien mit hoher Dividende bitte", { account: A });
  assert.equal(dritte.status, 429);
  assert.equal(dritte.body.reason, "USER_DAILY_LIMIT");
  assert.equal(dritte.body.quota.account, true);
  assert.equal(dritte.body.quota.perUserDaily, 2);
  assert.equal((await askAs(gate, "Aktien mit Gewinnwachstum bitte", { account: B })).status, 200, "anderes Konto, gleiche IP");
  /* anonym bleibt bei 1 je Anschluss/Browser */
  assert.equal((await askAs(gate, "Aktien mit Umsatzwachstum bitte", { ip: "9.9.9.9", clientId: "client-bbbbbbbb" })).status, 200);
  assert.equal((await askAs(gate, "Aktien mit Cashflow bitte", { ip: "9.9.9.9", clientId: "client-bbbbbbbb" })).status, 429);
});

test("Konto-Limit: das globale Tageslimit bleibt der oberste Deckel", async () => {
  const env = { ...ENV, VU_ASK_PER_ACCOUNT_DAILY: "50", VU_ASK_GLOBAL_DAILY: "2" };
  const { gate } = makeGate(env);
  const konten = ["aaaaaaaa-1111-4111-8111-111111111111", "bbbbbbbb-1111-4111-8111-111111111111", "cccccccc-1111-4111-8111-111111111111"];
  const codes = [];
  for (const [i, a] of konten.entries()) codes.push((await askAs(gate, "Frage nummer " + i + " zu Aktien", { account: a })).status);
  assert.deepEqual(codes, [200, 200, 429]);
});

test("Konto-ID wird nur als Tages-Hash gespeichert", async () => {
  const { gate, storage } = makeGate({ ...ENV, VU_ASK_PER_ACCOUNT_DAILY: "2" });
  const A = "33333333-3333-4333-8333-333333333333";
  await askAs(gate, "Aktien mit starkem Momentum bitte", { account: A });
  assert.ok(![...storage.map.keys()].some((k) => k.includes(A)));
  assert.ok([...storage.map.keys()].some((k) => /^u:\d{4}-\d\d-\d\d:a/.test(k)));
});

async function bauToken(claims, { kid = "k1", alg = "ES256", tamper = false } = {}) {
  const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid, alg };
  const head = b64({ alg, kid, typ: "JWT" }), body = b64(claims);
  const sig = Buffer.from(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, pair.privateKey, new TextEncoder().encode(head + "." + body))).toString("base64url");
  return { token: head + "." + body + "." + (tamper ? sig.slice(0, -4) + "AAAA" : sig), jwks: { get: async (k) => (k === kid ? jwk : null) } };
}

test("accountOf: gueltiges Token wird Konto, alles andere bleibt anonym, Schalter aus = immer anonym", async () => {
  const { accountOf } = await import("../src/index.mjs");
  const now = Date.parse("2026-11-21T12:00:00Z");
  const claims = { iss: "https://proj.supabase.co/auth/v1", aud: "authenticated", role: "authenticated",
    sub: "44444444-4444-4444-8444-444444444444", exp: Math.floor(now / 1000) + 600 };
  const ok = await bauToken(claims);
  const req = (t) => new Request("https://ask/v1/ask", { headers: { authorization: "Bearer " + t } });
  const env = { VU_ASK_ACCOUNT_LIMITS: "true", SUPABASE_URL: "https://proj.supabase.co", __jwks: ok.jwks };
  assert.equal(await accountOf(req(ok.token), env, now), claims.sub);
  assert.equal(await accountOf(req(ok.token), { ...env, VU_ASK_ACCOUNT_LIMITS: "false" }, now), null, "Schalter aus");
  assert.equal(await accountOf(new Request("https://ask/v1/ask"), env, now), null, "ohne Token");
  assert.equal(await accountOf(req("müll"), env, now), null, "kein Token");
  const manip = await bauToken(claims, { tamper: true });
  assert.equal(await accountOf(req(manip.token), { ...env, __jwks: manip.jwks }, now), null, "Signatur kaputt");
  const abgelaufen = await bauToken({ ...claims, exp: Math.floor(now / 1000) - 3600 });
  assert.equal(await accountOf(req(abgelaufen.token), { ...env, __jwks: abgelaufen.jwks }, now), null, "abgelaufen");
  const fremd = await bauToken({ ...claims, iss: "https://anderes.supabase.co/auth/v1" });
  assert.equal(await accountOf(req(fremd.token), { ...env, __jwks: fremd.jwks }, now), null, "falscher Aussteller");
  const anon = await bauToken({ ...claims, is_anonymous: true });
  assert.equal(await accountOf(req(anon.token), { ...env, __jwks: anon.jwks }, now), null, "anonymes Supabase-Konto");
});

test("Turnstile-Schalter: Secret allein wirkt nicht, wenn VU_ASK_TURNSTILE=false; mit true wird geprueft", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    if (url.includes("turnstile")) return new Response(JSON.stringify({ success: false }));
    return anthropic(MINERVINI_ANSWER)(url, init);
  };
  const aus = makeGate({ ...ENV, TURNSTILE_SECRET: "ts", VU_ASK_TURNSTILE: "false" }, fetchImpl);
  assert.equal((await ask(aus.gate, "Frage zu Aktien ohne Token")).status, 200, "Schalter aus: keine Pruefung");
  const an = makeGate({ ...ENV, TURNSTILE_SECRET: "ts", VU_ASK_TURNSTILE: "true" }, fetchImpl);
  assert.equal((await ask(an.gate, "Frage zu Aktien ohne Token")).body.reason, "BOT_CHECK");
});

test("Europa-Suche: universe EUROPE geht ueber screener/europe-query.js, US-Abfragen bleiben unveraendert", () => {
  assert.deepEqual(OUTPUT_SCHEMA.properties.universe.enum, ["US_REAL", "EUROPE"]);
  assert.ok(OUTPUT_SCHEMA.required.includes("universe"));
  assert.match(SYSTEM_PROMPT, /kind screen mit universe EUROPE/);
  assert.doesNotMatch(SYSTEM_PROMPT, /Suchen ueber europaeische Aktien \(screen\) gibt es noch nicht/);
  const base = { kind: "screen", understood: "DAX-Aktien nach Kursveraenderung im letzten Monat", tickers: [], show: [], chartbild: false,
    supertrader: { strategy: "NONE", mode: "none" }, sort: { field: "perf1m", dir: "desc" }, limit: 10, missing: [], notes: ["'im Dezember' als ein Monat verstanden"] };
  const eu = translate({ ...base, universe: "EUROPE", filters: [
    { field: "index", op: "in", value: null, value2: null, values: ["DAX"], flag: null },
    { field: "peTtm", op: "lt", value: 20, value2: null, values: [], flag: null }] });
  assert.equal(eu.query, null);
  assert.deepEqual(eu.europe.indexes, ["DAX"]);
  assert.deepEqual(eu.europe.sort, { field: "perf1m", col: "r1m", dir: "desc" });
  assert.deepEqual(eu.dropped, ["peTtm"]);
  assert.match(eu.notes.at(-1), /Fuer europaeische Aktien nicht vorhanden: peTtm/);
  assert.equal(statusOf(eu), "partial");
  /* US: dieselbe Antwort mit und ohne universe-Feld, kein europe-Schluessel. */
  const filters = [{ field: "perf1m", op: "gt", value: 0, value2: null, values: [], flag: null }];
  const us = translate({ ...base, universe: "US_REAL", filters }), alt = translate({ ...base, filters });
  const ohneId = (x) => JSON.parse(JSON.stringify(x, (k, v) => (k === "id" ? undefined : v)));
  assert.deepEqual(ohneId(us), ohneId(alt), "Filter-Ids sind zufaellig, sonst gleich");
  assert.equal("europe" in us, false);
  assert.ok(us.query && us.query.universe === "US_REAL");
});

test("Nachfrage zu einer Europa-Suche traegt universe EUROPE, US-Nachfragen unveraendert", () => {
  const prev = { question: "Welche DAX-Aktien liefen im Dezember am besten?", kind: "screen", filters: [["index", "in", ["DAX"], null]], tickers: [], show: [], supertrader: null, chartbild: false };
  assert.match(followUpPrompt("nur MDAX", { ...prev, universe: "EUROPE" }), /"universe":"EUROPE"/);
  assert.doesNotMatch(followUpPrompt("nur Tech", prev), /universe/);
});
