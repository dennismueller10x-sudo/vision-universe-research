/* 1-Tages-Chart „Variante G“ (Owner 12.12.2026): Regel core/day-view.js und Zeichnung assets/vu-day-chart.js. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const DV = require("../day-view.js");
const cal = JSON.parse(fs.readFileSync(new URL("../../quant/config/market-calendar.json", import.meta.url)));
const at = (iso) => Date.parse(iso);
const hm = (ms) => DV.berlinHm(ms);

test("DV-1 Achse fest 07:30-23:00 Uhr deutsche Zeit, auch in Wochen mit versetzter US-Sommerzeit", () => {
  for (const iso of ["2026-12-14T15:00:00Z", "2026-03-16T15:00:00Z", "2026-10-28T15:00:00Z", "2026-07-15T15:00:00Z"]) {
    const s = DV.state(at(iso), cal);
    assert.equal(hm(s.axis.from), "07:30", iso);
    assert.equal(hm(s.axis.to), "23:00", iso);
  }
  /* Normale Woche: Hauptsitzung 15:30-22:00; versetzte Woche (März, US schon Sommerzeit): 14:30-21:00. */
  const dez = DV.state(at("2026-12-14T15:00:00Z"), cal), mrz = DV.state(at("2026-03-16T15:00:00Z"), cal);
  assert.deepEqual([hm(dez.session.open), hm(dez.session.close)], ["15:30", "22:00"]);
  assert.deepEqual([hm(mrz.session.open), hm(mrz.session.close)], ["14:30", "21:00"]);
  assert.deepEqual(DV.axisTicks(dez).map((t) => t.label), ["07:30", "11:30", "15:30", "19:15", "23:00"]);
});

test("DV-2 Gezeigter Tag: ab 07:30 der heutige Handelstag, davor, am Wochenende und an Feiertagen der letzte vollständige", () => {
  const früh = DV.state(at("2026-12-14T06:00:00Z"), cal);     // Mo 07:00 Berlin
  assert.equal(früh.day, "2026-12-11"); assert.equal(früh.live, false);
  const morgen = DV.state(at("2026-12-14T07:00:00Z"), cal);   // Mo 08:00 Berlin
  assert.equal(morgen.day, "2026-12-14"); assert.equal(morgen.live, true);
  const sa = DV.state(at("2026-12-12T12:00:00Z"), cal);
  assert.equal(sa.day, "2026-12-11"); assert.equal(sa.live, false);
  const weihnacht = DV.state(at("2026-12-25T12:00:00Z"), cal);
  assert.equal(weihnacht.day, "2026-12-24");
  const spät = DV.state(at("2026-12-14T22:30:00Z"), cal);     // 23:30 Berlin: Tag fertig
  assert.equal(spät.day, "2026-12-14"); assert.equal(spät.live, false);
});

test("DV-3 Box: Vorbörse 02:00-15:30, keine in der Hauptsitzung, Nachbörse 22:00-02:00, Wochenende letzte Nachbörse", () => {
  const box = (iso) => DV.state(at(iso), cal).box;
  assert.equal(box("2026-12-14T08:00:00Z"), "pre");
  assert.equal(box("2026-12-14T14:29:00Z"), "pre");
  assert.equal(box("2026-12-14T15:00:00Z"), null);
  assert.equal(box("2026-12-14T21:01:00Z"), "post");
  assert.equal(box("2026-12-15T00:59:00Z"), "post");
  assert.equal(box("2026-12-15T01:01:00Z"), "pre");
  assert.equal(box("2026-12-12T12:00:00Z"), "post");
  /* Bezug: Vorbörse gegen den Vortagsschluss, Nachbörse gegen den heutigen Schluss. */
  assert.equal(DV.state(at("2026-12-14T08:00:00Z"), cal).refSession, "2026-12-11");
  assert.equal(DV.state(at("2026-12-14T21:30:00Z"), cal).refSession, "2026-12-14");
  assert.equal(DV.state(at("2026-12-12T12:00:00Z"), cal).refSession, "2026-12-11");
});

const SNAP = { sessionDate: "2026-12-14", sessionOpenLocal: "09:30", sessionCloseLocal: "16:00", previousClose: 100,
  points: [["09:30", 101], ["09:35", 102], ["15:55", 103]] };

test("DV-4 Eine Linie: Hauptsitzung aus dem Tagesverlauf, Vor-/Nachbörse nur außerhalb, Live-Punkte höchstens alle 15 s", () => {
  const st = DV.state(at("2026-12-14T21:30:00Z"), cal);
  const reg = DV.snapshotPoints(SNAP);
  assert.equal(reg.length, 3);
  const ext = DV.barsPoints({ usage: "DISPLAY_ONLY", points: [["2026-12-14T09:00:00Z", 99, "PRE_MARKET"], ["2026-12-14T15:00:00Z", 555, "PRE_MARKET"],
    ["2026-12-14T21:05:00Z", 104, "AFTER_HOURS"], ["2026-12-14T15:00:00Z", 1, "REGULAR"], ["2026-12-13T05:00:00Z", 98, "OVERNIGHT"]] });
  const line = DV.mergeLine(st, reg, ext, [[at("2026-12-14T21:10:00Z"), 105], [at("2026-12-14T21:10:05Z"), 106], [at("2026-12-14T21:10:30Z"), 107]]);
  /* 555 liegt in der Hauptsitzung (verworfen), 98 vor der Achse (verworfen), 106 ersetzt 105 (gleiches 15-s-Fenster). */
  assert.deepEqual(line.map((p) => p[1]), [99, 101, 102, 103, 104, 106, 107]);
  for (let i = 1; i < line.length; i++) assert.ok(line[i][0] > line[i - 1][0]);
});

test("DV-5 Box-Inhalt: jüngster Kurs nach dem Schluss, Prozent gegen den Schluss der Bezugssitzung (amtlich vor vorläufig)", () => {
  const st = DV.state(at("2026-12-14T21:30:00Z"), cal);
  const ext = [[at("2026-12-14T21:05:00Z"), 104], [at("2026-12-14T21:20:00Z"), 104.5]];
  const vorl = DV.refClose(st, { value: 99, date: "2026-12-11" }, SNAP);
  assert.equal(vorl, 103);
  const v = DV.boxView(st, { price: 105, at: "2026-12-14T21:25:00Z", phase: "AFTER_HOURS" }, ext, vorl);
  assert.equal(v.label, "Nachbörse"); assert.equal(v.price, 105);
  assert.equal(v.changePct.toFixed(4), ((105 / 103 - 1) * 100).toFixed(4));
  assert.equal(DV.refClose(st, { value: 103.2, date: "2026-12-14" }, SNAP), 103.2);
  /* Ein Kurs aus der Hauptsitzung ist kein Box-Kurs. */
  assert.equal(DV.boxView(st, { price: 1, at: "2026-12-14T20:00:00Z", phase: "REGULAR" }, [], 103), null);
  assert.equal(DV.boxView(DV.state(at("2026-12-14T15:00:00Z"), cal), { price: 1, at: "2026-12-14T15:00:00Z", phase: "PRE_MARKET" }, [], 103), null);
  const pre = DV.state(at("2026-12-14T08:00:00Z"), cal);
  assert.equal(DV.boxView(pre, { price: 101, at: "2026-12-14T07:59:00Z", phase: "OVERNIGHT" }, [], 100).label, "Vorbörse");
});

test("DV-6 Zeichnung: weiße Linie, zarte Sitzungsfläche, gestrichelter Vortagsschluss mit Wert, grüner pulsierender Punkt nur live", () => {
  const C = require("../../assets/vu-day-chart.js");
  const st = DV.state(at("2026-12-14T19:00:00Z"), cal);
  const pts = DV.mergeLine(st, DV.snapshotPoints(SNAP), [], []);
  const live = C.svg({ st, points: pts, base: 100, live: true }, { width: 390 });
  assert.match(live.svg, /class="vu-day-session"/);
  assert.match(live.svg, /class="vu-day-line"/);
  assert.match(live.svg, /class="vu-day-base"/);
  assert.match(live.svg, /vu-day-label-base[^>]*>100,00</);
  assert.match(live.svg, /vu-day-pulse/);
  assert.match(live.svg, /vu-day-label-live[^>]*>103,00</);
  for (const t of ["07:30", "11:30", "15:30", "19:15", "23:00"]) assert.ok(live.svg.includes(">" + t + "<"), t);
  assert.doesNotMatch(live.svg, /Vorbörse|Nachbörse|Hauptsitzung<|Nachthandel/);
  const ruhig = C.svg({ st, points: pts, base: 100, live: false }, { width: 390 });
  assert.doesNotMatch(ruhig.svg, /vu-day-pulse/);
  assert.equal(live.geometry.h, 190);
  /* Linie füllt sich von links nach rechts: letzter Punkt 15:55 New York = 21:55 Berlin, nicht am rechten Rand. */
  assert.ok(live.geometry.lastX < 390 - 62 - 10);
  assert.match(C.boxHtml({ label: "Vorbörse", price: 125.7, changePct: 0.06 }, "USD"), /Vorbörse.*125,70 \$.*\+0,06 %/);
});

test("DV-7 ADR-002: Regel und Zeichnung schreiben keine Reihe, keinen Schluss und keinen Score", () => {
  for (const f of ["../day-view.js", "../../assets/vu-day-chart.js"]) {
    const src = fs.readFileSync(new URL(f, import.meta.url), "utf8");
    assert.doesNotMatch(src, /published-close|return-series|writeFile|localStorage\.setItem/);
  }
});

test("DV-8 Box-Zeit: deutsche Zeit, an einem anderen deutschen Tag mit Wochentag; Werte hinter dem Etikett", () => {
  /* Sa 12.12. 00:59 UTC = Sa 01:59 Berlin (Nachbörse Freitag New York). */
  assert.equal(DV.stamp(at("2026-12-12T00:59:00Z"), at("2026-12-12T07:00:00Z")), "01:59 Uhr");
  assert.equal(DV.stamp(at("2026-12-12T00:59:00Z"), at("2026-12-13T09:00:00Z")), "Sa 01:59 Uhr");
  assert.equal(DV.stamp(at("2026-12-11T22:30:00Z"), at("2026-12-12T07:00:00Z")), "Fr 23:30 Uhr");
  assert.equal(DV.stamp(at("2026-12-11T23:30:00Z"), at("2026-12-12T07:00:00Z")), "00:30 Uhr");
  const C = require("../../assets/vu-day-chart.js");
  const html = C.boxHtml({ label: "Nachbörse", price: 128.29, changePct: 0.6, at: at("2026-12-12T00:59:00Z") }, "USD", at("2026-12-13T09:00:00Z"));
  assert.match(html, /Nachbörse<\/span><span class="vu-day-box-v"><b>128,29 \$<\/b>.*\+0,60 %.*vu-day-box-t">· Sa 01:59 Uhr/);
  const css = fs.readFileSync(new URL("../../assets/vu-day-chart.js", import.meta.url), "utf8");
  assert.match(css, /\.vu-day-box\{[^}]*justify-content:flex-start/);
  assert.doesNotMatch(css, /\.vu-day-box\{[^}]*space-between/);
});
