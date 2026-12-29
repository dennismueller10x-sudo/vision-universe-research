// Benzinga-Abgleich: Deckel, Zeiger, Seiten, nur US und nur Anzeige-Felder. Synthetische Fixture (TI-1).
import test from "node:test";
import assert from "node:assert/strict";
import { toRow, allowance, deltaSince, run, markdown, universeTickers, DELTA_MONTHLY_CAP, FILL_TOTAL_CAP } from "../benzinga-ratings-sync.mjs";

const rec = (i, extra = {}) => ({ id: "bz" + i, ticker: "AAA", exchange: "NASDAQ", date: "2026-12-01", time: "08:00:00", analyst: "Beispielbank", analyst_name: "Erika Muster",
  notes: "Text", url: "https://x", firm_id: "f1", action_company: "Upgrades", action_pt: "Raises", rating_prior: "Hold", rating_current: "Buy", pt_prior: "10", pt_current: "12", currency: "USD", updated: 1000 + i, ...extra });

test("BS-1 · Zeile: nur Anzeige-Felder, nur US-Boersen, Ticker mit Bindestrich", () => {
  const r = toRow(rec(1, { ticker: "brk.b" }));
  assert.equal(r.ticker, "BRK-B"); assert.equal(r.firm, "Beispielbank");
  for (const k of ["analyst_name", "notes", "url", "name"]) assert.ok(!(k in r), k);
  assert.equal(toRow(rec(2, { exchange: "TSX" })), null);
  assert.equal(toRow(rec(3, { date: "gestern" })), null);
  assert.equal(toRow(rec(4, { id: null })), null);
});

test("BS-2 · Deckel: Delta 180 im Monat, Fill 2.700 gesamt", () => {
  assert.equal(DELTA_MONTHLY_CAP, 180); assert.equal(FILL_TOTAL_CAP, 2700);
  assert.equal(allowance("delta", 120, { monthDelta: 90 }), 90);
  assert.equal(allowance("delta", 60, { monthDelta: 180 }), 0);
  assert.equal(allowance("fill", 2700, { fillTotal: 2100 }), 600);
  assert.equal(deltaSince({ maxUpdated: 10000 }), 6400);
  assert.equal(deltaSince({}, 14 * 86400000), 7 * 86400);
});

function fakeIo(pages, state = {}) {
  const ops = [], fc = [];
  return { ops, fc, io: {
    ops: async (m, p, b) => { ops.push([m, p, b]); return p.endsWith("/state") ? state : p.endsWith("/ingest") ? { stored: b.rows.length } : {}; },
    firecrawl: async (o) => { fc.push(o); const n = pages[o.page] ?? 0; return { status: 200, json: { data: { ratings: Array.from({ length: n }, (_, i) => rec(o.page * 1000 + i)) } } }; },
  } };
}

test("BS-3 · Delta: Seiten bis zur kurzen Seite, Zeiger nur bei Vollstaendigkeit, Credits je Abruf verbucht", async () => {
  const f = fakeIo([998, 309], { monthDelta: 30, maxUpdated: 5000 });
  const r = await run({ mode: "delta", budget: 180, io: f.io, pauseMs: 0 });
  assert.equal(r.calls, 2); assert.equal(r.credits, 60); assert.equal(r.complete, true); assert.equal(r.stored, 1307);
  assert.equal(f.fc[0]["parameters[updated]"], 5000 - 3600);
  const recs = f.ops.filter((o) => o[1].endsWith("/record")).map((o) => o[2]);
  assert.deepEqual(recs.map((x) => x.credits), [30, 30]);
  assert.equal(recs[0].maxUpdated, null); assert.ok(recs[1].maxUpdated > 0);
  const g = fakeIo([998, 998, 998], { monthDelta: 120 });
  const r2 = await run({ mode: "delta", budget: 180, io: g.io, pauseMs: 0 });
  assert.equal(r2.calls, 2, "Deckel 180 - 120 = 60"); assert.equal(r2.complete, false);
  assert.ok(g.ops.filter((o) => o[1].endsWith("/record")).every((o) => o[2].maxUpdated === null), "Zeiger bleibt");
});

test("BS-4 · Fill: eine Abfrage seitenweise, Fortsetzung ab Seite, Bericht ohne Rohdaten", async () => {
  const f = fakeIo([998, 998, 998, 40], { fillTotal: 0 });
  const r = await run({ mode: "fill", budget: 60, io: f.io, now: Date.parse("2026-12-22T00:00:00Z"), pauseMs: 0 });
  assert.equal(r.calls, 2); assert.equal(r.nextPage, 2); assert.equal(r.from, "2025-12-22");
  const r2 = await run({ mode: "fill", budget: 90, io: fakeIo([998, 998, 998, 40]).io, startPage: 2, pauseMs: 0 });
  assert.equal(r2.calls, 2); assert.equal(r2.complete, true);
  const md = markdown(r2);
  assert.ok(!/Beispielbank|Erika|AAA/.test(md));
});

test("BS-5 · Fehler: Credit verbucht, Abbruch", async () => {
  const ops = [];
  const io = { ops: async (m, p, b) => { ops.push([p, b]); return p.endsWith("/state") ? {} : {}; }, firecrawl: async () => ({ status: 402, json: { success: false, error: "Payment required" } }) };
  const r = await run({ mode: "delta", budget: 90, io, pauseMs: 0 });
  assert.equal(r.calls, 1); assert.ok(r.fatal); assert.equal(ops.filter((o) => o[0].endsWith("/record")).length, 1);
});

test("BS-6 · Universum: US-Titel ohne rg=EU", () => {
  const u = universeTickers();
  assert.ok(u.length > 4000 && u.includes("NVDA") && !u.some((t) => t.endsWith(".DE")));
});
